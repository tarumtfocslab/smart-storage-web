"""Use Case 8: read-only RFID batch -> ESP32 observation-only verification. Results live in RAM only.

Supabase access is GET-only on rfid_tag (+ embedded item category) and storage_location, plus one Realtime
subscription to rfid_tag. Nothing here writes Supabase, runtime inventory, baselines, HOLD states, action
receipts or retry budgets; the native coordinator runs the camera job through AutonomousProcessor.observe_only.

The PDA publishes no batch-completion event, so a batch is detected heuristically (quiet window, then two equal
snapshots). Heuristic results are always provisional: they are reported as UNABLE_TO_VERIFY with the provisional
comparison, never as FULLY_VERIFIED or as an RFID error.
"""
import json
import os
import threading
import time
import urllib.parse
import urllib.request
import uuid
from collections import deque
from datetime import datetime, timezone

from .shelves import SHELF_SET

TOOLBOX_CATEGORY = 'toolboxes'
FULLY_VERIFIED = 'FULLY_VERIFIED'
POSSIBLE_FALSE_POSITIVE = 'POSSIBLE_FALSE_POSITIVE'
POSSIBLE_FALSE_NEGATIVE = 'POSSIBLE_FALSE_NEGATIVE'
UNABLE_TO_VERIFY = 'UNABLE_TO_VERIFY'
VERIFICATION_UNAVAILABLE = 'VERIFICATION_UNAVAILABLE'
BATCH_HEURISTIC = 'HEURISTIC_SETTLED'      # quiet window + two equal snapshots; does not prove completion
BATCH_CONFIRMED = 'CONFIRMED'              # reserved for a future PDA batch-completion event; not produced today
RESCAN = 'Scan this compartment again with the PDA.'
# Camera outcomes that mean "the cameras could not give a trustworthy quantity" (as opposed to "not available").
UNCERTAIN_CODES = {'LOW_CONFIDENCE', 'M2_CONFLICT', 'OCCUPANCY_CHANGED', 'VALIDATION_REJECTED', 'UNSUPPORTED_UPPER_BOX'}
BUSY_CODES = {'VISION_BUSY', 'ACTION_PRIORITY', 'COUNT_CHECK_SKIPPED'}


def _env_seconds(name, default):
    try:
        value = float(os.getenv(name, default))
        return value if 0 < value <= 3600 else default
    except ValueError:
        return default


class Settings:
    """Provisional settling parameters (configurable; defaults from the Use Case 8 brief)."""
    def __init__(self):
        self.quiet = _env_seconds('RFID_QUIET_SECONDS', 3)
        self.gap = _env_seconds('RFID_SNAPSHOT_GAP_SECONDS', 1)
        self.max_settle = _env_seconds('RFID_MAX_SETTLE_SECONDS', 15)
        self.last_seen_tolerance = _env_seconds('RFID_LAST_SEEN_TOLERANCE_SECONDS', 30)
        self.stale_event = _env_seconds('RFID_STALE_EVENT_SECONDS', 120)
        self.job_deadline = _env_seconds('RFID_VISION_DEADLINE_SECONDS', 90)
        self.ttl = _env_seconds('RFID_RESULT_TTL_SECONDS', 600)


def parse_ts(value):
    """ISO-8601 (Postgres/Realtime) -> epoch seconds, or None."""
    if not isinstance(value, str) or not value.strip():
        return None
    text = value.strip().replace(' ', 'T', 1).replace('Z', '+00:00')
    # Postgres may send fewer than 6 fractional digits or a +00 offset; normalise for fromisoformat.
    if len(text) >= 3 and text[-3] in '+-' and text[-2:].isdigit():
        text += ':00'
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed.timestamp()


def iso(epoch):
    return datetime.fromtimestamp(epoch, timezone.utc).isoformat() if isinstance(epoch, (int, float)) else None


def parse_location_map(text):
    """'COMP-A1=SHELF_R1_C1,COMP-A2=SHELF_R1_C2' -> ({location: shelf}, issue). Any bad entry rejects the whole map."""
    if not text or not text.strip():
        return {}, 'RFID_LOCATION_MAP is not set: no RFID compartment is mapped to a Vision shelf'
    mapping = {}
    for part in text.split(','):
        if not part.strip():
            continue
        location, separator, shelf = (piece.strip() for piece in part.partition('='))
        if not separator or not location or shelf not in SHELF_SET:
            return {}, f'RFID_LOCATION_MAP entry {part.strip()!r} is not LOCATION=SHELF_R1_C1..C3'
        if location in mapping or shelf in mapping.values():
            return {}, 'RFID_LOCATION_MAP maps a compartment or a shelf more than once'
        mapping[location] = shelf
    return (mapping, None) if mapping else ({}, 'RFID_LOCATION_MAP has no entries')


class RfidReader:
    """GET-only PostgREST reads with the public key. No method other than GET exists here."""
    TABLES = {'rfid_tag', 'storage_location'}

    def __init__(self, url, key, timeout=5):
        self.url, self.key, self.timeout = url.rstrip('/'), key, timeout
        self.requests = 0

    def get(self, table, query):
        if table not in self.TABLES:
            raise ValueError('RFID reader table not allowed')
        request = urllib.request.Request(f'{self.url}/rest/v1/{table}?{query}', method='GET',
            headers={'apikey': self.key, 'Authorization': 'Bearer ' + self.key, 'Accept': 'application/json'})
        self.requests += 1
        try:
            with urllib.request.urlopen(request, timeout=self.timeout) as response:
                rows = json.loads(response.read(1_000_000))
        except (OSError, ValueError):
            raise ConnectionError('RFID data could not be read from Supabase') from None
        if not isinstance(rows, list):
            raise ConnectionError('Unexpected RFID data from Supabase')
        return rows

    def toolbox_tags(self, location):
        """Toolbox tags (active and inactive) of one compartment; content items are excluded server side."""
        return self.get('rfid_tag', 'select=tag_id,item_id,box_label,is_active,presence_status,last_seen,item!inner(category)'
            f'&location_id=eq.{urllib.parse.quote(location, safe="")}&item.category=eq.{TOOLBOX_CATEGORY}&order=tag_id')

    def compartments(self, locations):
        listed = ','.join(urllib.parse.quote(location, safe='') for location in locations)
        return self.get('storage_location', f'select=location_id,location_type&location_id=in.({listed})')


def fingerprint(rows):
    return tuple(sorted((r.get('tag_id'), r.get('item_id'), r.get('box_label'), r.get('is_active'), r.get('presence_status'),
                         r.get('last_seen')) for r in rows if isinstance(r, dict)))


def rfid_toolbox_count(rows, since, tolerance):
    """Distinct physical toolboxes (box_label) among present toolbox tags; dict(count=.., identities=[labels]) or
    dict(unable=reason).

    Data model: `item` is the product type (every toolbox tag points at a toolbox item such as TB-001, category
    'toolboxes'), and `rfid_tag.box_label` names the physical box within the compartment. So a box is identified by
    its label, not by item_id. `is_active` only says the tag binding is enabled; whether the PDA detected the box is
    `presence_status` (PRESENT / NOT_PRESENT, as the RFID dashboard shows). Present tags must have been refreshed by
    this scan (last_seen within tolerance of the batch start). Several tags with one label count as one box; a present
    tag without a label, an unknown presence status, or one label bound to different toolbox items gives no count."""
    boxes = {}  # normalised label -> (shown label, item_id)
    for row in rows:
        if not isinstance(row, dict) or (row.get('item') or {}).get('category') != TOOLBOX_CATEGORY:
            continue  # content items and untyped tags never count as boxes
        if row.get('is_active') is not True:
            continue
        presence = str(row.get('presence_status') or '').strip().upper()
        if presence == 'NOT_PRESENT':
            continue  # removed box: the PDA scan did not detect it
        tag = row.get('tag_id')
        if presence != 'PRESENT':
            return dict(unable=f'Toolbox tag {tag} has no known presence status')
        label = ' '.join(str(row.get('box_label') or '').split())
        if not label:
            return dict(unable=f'Detected toolbox tag {tag} has no box label')
        seen = parse_ts(row.get('last_seen'))
        if seen is None or seen < since - tolerance:
            return dict(unable=f'{label} is marked detected but this scan did not refresh it (stale last_seen)')
        _, item_id = boxes.setdefault(label.casefold(), (label, row.get('item_id')))
        if item_id != row.get('item_id'):
            return dict(unable=f'{label} is bound to different toolbox items ({item_id}, {row.get("item_id")})')
    return dict(count=len(boxes), identities=sorted(shown for shown, _ in boxes.values()))


def compare(rfid_count, vision, batch_confirmed):
    """(status, message, provisional_comparison) for a trustworthy RFID count and a two-pair Vision observation."""
    total = vision.get('total')
    if total is None:
        low, high = vision.get('count_range') or (None, None)
        return (UNABLE_TO_VERIFY, f'Vision can only see {low}–{high} boxes (a back slot is hidden), so it cannot confirm '
                f'an exact count. Clear the view of the back slot and {RESCAN[0].lower()}{RESCAN[1:]}', None)
    relation = 'MATCH' if rfid_count == total else 'RFID_HIGHER' if rfid_count > total else 'RFID_LOWER'
    if not batch_confirmed:
        said = {'MATCH': 'the counts agree', 'RFID_HIGHER': 'RFID counted more', 'RFID_LOWER': 'RFID counted fewer'}[relation]
        return (UNABLE_TO_VERIFY, f'Provisional only: RFID {rfid_count}, Vision {total} ({said}). The PDA does not report '
                f'when an upload batch is complete, so this cannot be confirmed. If the counts differ, {RESCAN[0].lower()}{RESCAN[1:]}', relation)
    if relation == 'MATCH':
        return (FULLY_VERIFIED, 'Both RFID and Vision confirm that the compartment is empty.' if total == 0 else
                'RFID and Vision counts match. Compartment successfully verified.', relation)
    if relation == 'RFID_HIGHER':
        return POSSIBLE_FALSE_POSITIVE, 'RFID detected more boxes than Vision. Please scan this compartment again.', relation
    return POSSIBLE_FALSE_NEGATIVE, 'RFID detected fewer boxes than Vision. Please scan this compartment again.', relation


class Group:
    """Related rfid_tag notifications for one compartment while a PDA upload settles."""
    def __init__(self, now, committed):
        self.first = self.last = now
        self.since = committed           # server time of the first change: the batch start for last_seen checks
        self.version = 1
        self.stage = 'collecting'
        self.ambiguous = None
        self.snapshot = self.snapshot_at = self.snapshot_version = None


class Job:
    """One queued observation request; the coordinator calls next_job()/finish()."""
    def __init__(self, location, shelf_id, rfid, rows, since, now, deadline):
        self.id = str(uuid.uuid4())
        self.location, self.shelf_id, self.rfid, self.rows, self.since = location, shelf_id, rfid, rows, since
        self.created, self.deadline, self.not_before = now, now + deadline, now
        self._cancelled = threading.Event()
        self.batch_confirmed = False     # no PDA batch-completion contract exists

    def cancelled(self):
        return self._cancelled.is_set()

    def cancel(self):
        self._cancelled.set()


class RfidVerifier:
    def __init__(self, run_id, mapping, reader, settings=None, clock=time.time, vision_blocker=lambda: None, issue=None,
                 log=lambda record: None):
        self.run_id, self.mapping, self.reader = run_id, dict(mapping), reader
        self.settings = settings or Settings()
        self.clock, self.vision_blocker = clock, vision_blocker
        self.log = log  # one dict per stage; never secrets, tokens or images
        self.started_at = clock()
        self.lock = threading.RLock()
        self.groups, self.queue, self.running, self.finished = {}, {}, {}, deque(maxlen=8)
        self.results = {}
        self.seen, self.seen_order = set(), deque()
        self.issue = issue
        self.confirmed = False
        self.connection = 'STOPPED'
        self.stop = threading.Event()
        self.wake = threading.Event()
        self.threads = []
        self.env_file = None             # the .env read at bridge start; settings are not re-read while running
        self.env_loaded_at = self.started_at

    def env_status(self):
        """Which .env the settings came from, and whether it was edited after they were read (restart needed)."""
        if not self.env_file:
            return dict(env_file=None, env_changed_since_start=False)
        try:
            changed = os.path.getmtime(self.env_file) > self.env_loaded_at
        except OSError:
            changed = False
        return dict(env_file=os.path.join(os.path.basename(os.path.dirname(self.env_file)), os.path.basename(self.env_file)),
                    env_changed_since_start=changed)

    # ---- configuration -------------------------------------------------
    def confirm_locations(self):
        """Keep only mapped IDs that really are storage_location compartments (one small read)."""
        rows = self.reader.compartments(sorted(self.mapping))
        found = {r.get('location_id') for r in rows if isinstance(r, dict) and r.get('location_type') == 'compartment'}
        rejected = sorted(set(self.mapping) - found)
        with self.lock:
            self.mapping = {loc: shelf for loc, shelf in self.mapping.items() if loc in found}
            self.issue = (f'Not RFID compartments, ignored: {", ".join(rejected)}' if rejected else None) if self.mapping else \
                'No mapped RFID compartment exists in storage_location'
            self.confirmed = bool(self.mapping)
        return self.confirmed

    # ---- Realtime notifications ------------------------------------------
    def handle_change(self, data):
        """One postgres_changes payload['data']. Returns how it was handled (for tests and diagnostics)."""
        if not isinstance(data, dict) or data.get('table') != 'rfid_tag' or data.get('type') not in ('INSERT', 'UPDATE'):
            return 'ignored'
        record = data.get('record') if isinstance(data.get('record'), dict) else {}
        location, tag = record.get('location_id'), record.get('tag_id')
        if not tag or location not in self.mapping:
            return 'unrelated'
        committed = parse_ts(data.get('commit_timestamp'))
        now = self.clock()
        if committed is None:
            return 'rejected'
        if committed < self.started_at - 5 or now - committed > self.settings.stale_event:
            return 'stale'           # never replay scans from before this bridge run or from a reconnect backlog
        key = (tag, data.get('commit_timestamp'), record.get('is_active'), record.get('last_seen'), location)
        seen_at = parse_ts(record.get('last_seen'))
        with self.lock:
            if key in self.seen:
                return 'duplicate'
            self.seen.add(key); self.seen_order.append(key)
            while len(self.seen_order) > 500:
                self.seen.discard(self.seen_order.popleft())
            group = self.groups.get(location)
            scan_like = seen_at is not None and abs(committed - seen_at) <= self.settings.last_seen_tolerance
            if group is None:
                if not scan_like:
                    return 'unrelated'   # e.g. a Hub binding edit: last_seen untouched, so not a PDA scan
                group = self.groups[location] = Group(now, committed)
                self._supersede(location)
                self.log(dict(stage='rfid_batch_detected', location_id=location, shelf_id=self.mapping[location], first_tag=tag))
            else:
                group.last = now; group.version += 1; group.stage = 'collecting'
                group.since = min(group.since, committed)
            others = [loc for loc in self.groups if loc != location]
            if others:  # one compartment at a time: overlapping uploads cannot be attributed
                reason = 'RFID updates for ' + ', '.join(sorted([location] + others)) + ' arrived together; scan one compartment at a time'
                for loc in [location] + others:
                    self.groups[loc].ambiguous = reason
        self.wake.set()
        return 'grouped'

    def _supersede(self, location):
        """A new scan invalidates the old result and any queued or running camera job for that compartment."""
        self.results.pop(location, None)
        jobs = [self.queue.pop(location, None), self.running.get(location)] + [row[0] for row in self.finished]
        for job in jobs:
            if job is not None and job.location == location:
                job.cancel()

    def connection_lost(self):
        """Notifications may have been missed: unsettled scans cannot be trusted and are never replayed."""
        with self.lock:
            lost, self.groups = list(self.groups), {}
            for location in lost:
                self._result(location, UNABLE_TO_VERIFY, 'The RFID update stream was interrupted during this scan. ' + RESCAN)

    # ---- settling --------------------------------------------------------
    def _read(self, location):
        rows = self.reader.toolbox_tags(location)
        return rows, fingerprint(rows)

    def tick(self):
        now = self.clock()
        with self.lock:
            groups = list(self.groups.items())
        for location, group in groups:
            if now - group.first > self.settings.max_settle:
                with self.lock:
                    if self.groups.get(location) is group:
                        del self.groups[location]
                        self._result(location, UNABLE_TO_VERIFY, f'RFID updates did not settle within {self.settings.max_settle:g} s. ' + RESCAN)
                continue
            due = (group.stage == 'collecting' and now - group.last >= self.settings.quiet) or \
                  (group.stage == 'confirming' and now - group.snapshot_at >= self.settings.gap)
            if not due:
                continue
            version = group.version
            try:
                rows, print_ = self._read(location)
            except ConnectionError as exc:
                with self.lock:
                    if self.groups.get(location) is group:
                        del self.groups[location]
                        self._result(location, VERIFICATION_UNAVAILABLE, str(exc) + '.')
                continue
            with self.lock:
                if self.groups.get(location) is not group or group.version != version:
                    continue  # changed while reading: keep collecting
                if group.stage == 'collecting':
                    group.stage, group.snapshot, group.snapshot_at, group.snapshot_version = 'confirming', print_, now, version
                    continue
                if print_ != group.snapshot or group.snapshot_version != version:
                    group.stage, group.last = 'collecting', now  # still changing: wait for a new quiet window
                    continue
                del self.groups[location]
                self._settled(location, group, rows, now)
        self._finalize()

    def _settled(self, location, group, rows, now):
        if group.ambiguous:
            self._result(location, UNABLE_TO_VERIFY, group.ambiguous + '. ' + RESCAN)
            return
        rfid = rfid_toolbox_count(rows, group.since, self.settings.last_seen_tolerance)
        if 'unable' in rfid:
            self._result(location, UNABLE_TO_VERIFY, rfid['unable'] + '. ' + RESCAN)
            return
        self.log(dict(stage='rfid_settled', location_id=location, shelf_id=self.mapping[location], rfid_box_count=rfid['count'],
                      box_labels=rfid['identities'], batch=BATCH_HEURISTIC))
        blocker = self.vision_blocker()
        if blocker:
            self._result(location, VERIFICATION_UNAVAILABLE, f'Vision unavailable: {blocker}.', rfid_count=rfid['count'])
            return
        self.queue[location] = Job(location, self.mapping[location], rfid, rows, group.since, now, self.settings.job_deadline)

    # ---- coordinator interface ---------------------------------------------
    def next_job(self):
        now = self.clock()
        with self.lock:
            for location, job in sorted(self.queue.items(), key=lambda item: item[1].created):
                if job.cancelled():
                    del self.queue[location]
                elif now >= job.deadline:
                    del self.queue[location]
                    self._result(location, VERIFICATION_UNAVAILABLE, 'Vision stayed busy with Borrow/Return or another camera check. ' + RESCAN,
                                 rfid_count=job.rfid['count'])
                elif now >= job.not_before:
                    del self.queue[location]
                    self.running[location] = job
                    self.log(dict(stage='vision_check_started', location_id=location, shelf_id=job.shelf_id, rfid_box_count=job.rfid['count']))
                    return job
        return None

    def finish(self, job, observation=None, code=None, message=None, diagnostics=None):
        now = self.clock()
        with self.lock:
            if self.running.get(job.location) is job:
                del self.running[job.location]
            if job.cancelled() or code == 'RFID_CHANGED':
                return  # superseded by a newer scan of this compartment; that scan gets its own result
            if code in BUSY_CODES and now < job.deadline:
                job.not_before = now + 2
                self.queue.setdefault(job.location, job)
                return
            self.finished.append((job, observation, code, message, diagnostics))
        self.wake.set()

    def _finalize(self):
        while True:
            with self.lock:
                if not self.finished:
                    return
                job, observation, code, message, diagnostics = self.finished.popleft()
            if observation is None:
                status = UNABLE_TO_VERIFY if code in UNCERTAIN_CODES else VERIFICATION_UNAVAILABLE
                tail = ' Keep hands clear and ' + RESCAN[0].lower() + RESCAN[1:] if status == UNABLE_TO_VERIFY else ''
                with self.lock:
                    if not job.cancelled():
                        self._result(job.location, status, f'Vision: {message or "camera check failed"}{tail}', rfid_count=job.rfid['count'],
                                     diagnostics=diagnostics, code=code)
                continue
            try:
                _, after = self._read(job.location)  # catches RFID changes whose notification was missed
            except ConnectionError as exc:
                with self.lock:
                    if not job.cancelled():
                        self._result(job.location, VERIFICATION_UNAVAILABLE, str(exc) + '.', rfid_count=job.rfid['count'])
                continue
            with self.lock:
                if job.cancelled():
                    continue
                if after != fingerprint(job.rows):
                    self._result(job.location, UNABLE_TO_VERIFY, 'RFID data changed during the camera check. ' + RESCAN,
                                 rfid_count=job.rfid['count'])
                    continue
                status, text, relation = compare(job.rfid['count'], observation, job.batch_confirmed)
                self._result(job.location, status, text, rfid_count=job.rfid['count'], observation=observation,
                             relation=relation, batch=BATCH_CONFIRMED if job.batch_confirmed else BATCH_HEURISTIC)

    def _result(self, location, status, message, rfid_count=None, observation=None, relation=None, batch=BATCH_HEURISTIC,
                diagnostics=None, code=None):
        now = self.clock()
        observation = observation or {}
        diagnostics = diagnostics or observation  # a failed check still reports its cameras and each pair's outcome
        attempts = [{k: (round(v, 1) if isinstance(v, float) else v) for k, v in a.items()}
                    for a in (diagnostics.get('attempts') or [])[:3] if isinstance(a, dict)]
        self.results[location] = dict(
            verification_id=str(uuid.uuid4()), run_id=self.run_id, location_id=location, shelf_id=self.mapping.get(location),
            rfid_box_count=rfid_count, vision_box_count=observation.get('total'),
            vision_box_range=observation.get('count_range') if observation and observation.get('total') is None else None,
            status=status, message=message, provisional_comparison=relation if status == UNABLE_TO_VERIFY else None,
            observed_at=iso(observation.get('observed_at')), created_at=iso(now),
            evidence=dict(rfid_batch=batch, rfid_fresh=rfid_count is not None, vision_pairs=observation.get('pairs'),
                          cameras={k: v for k, v in (diagnostics.get('cameras') or {}).items() if not k.endswith('_ip')} or None,
                          vision_code=code, pair_attempts=attempts or None,
                          back_class=observation.get('back_class'), front_class=observation.get('front_class'),
                          back_confidence=observation.get('back_confidence'), front_confidence=observation.get('front_confidence')),
            expires_at=iso(now + self.settings.ttl), expires_epoch=now + self.settings.ttl)
        record = self.results[location]
        self.log(dict(stage='verification_result', location_id=location, shelf_id=record['shelf_id'],
                      rfid_box_count=rfid_count, camera_pair=diagnostics.get('cameras'), vision_code=code, pair_attempts=attempts or None,
                      tm=dict(back=observation.get('back_class'), back_confidence=observation.get('back_confidence'),
                              front=observation.get('front_class'), front_confidence=observation.get('front_confidence')) if observation else None,
                      vision_box_count=record['vision_box_count'], vision_box_range=record['vision_box_range'],
                      status=status, provisional_comparison=record['provisional_comparison'], message=message,
                      verification_id=record['verification_id']))

    # ---- API ---------------------------------------------------------------
    def snapshot(self):
        now = self.clock()
        with self.lock:
            for location in [loc for loc, r in self.results.items() if r['expires_epoch'] <= now]:
                del self.results[location]
            pending = [dict(location_id=loc, shelf_id=self.mapping.get(loc), stage='Waiting for the RFID upload to finish')
                       for loc in self.groups]
            pending += [dict(location_id=loc, shelf_id=job.shelf_id, stage='Waiting for the cameras') for loc, job in self.queue.items()]
            pending += [dict(location_id=loc, shelf_id=job.shelf_id, stage='Checking with the cameras') for loc, job in self.running.items()]
            env = self.env_status()
            issue = self.issue
            if env['env_changed_since_start']:
                issue = f"{env['env_file']} changed after the bridge started; restart the bridge to apply it" + (f' ({issue})' if issue else '')
            return dict(run_id=self.run_id, enabled=self.confirmed, issue=issue, connection=self.connection, **env,
                        mapping=dict(self.mapping), batch_completion=BATCH_HEURISTIC, authorizes_write=False,
                        results=[{k: v for k, v in r.items() if k != 'expires_epoch'} for r in self.results.values()],
                        pending=pending, now=iso(now))

    # ---- threads -------------------------------------------------------------
    def start(self, realtime_url, key):
        for target, args in ((self._listen, (realtime_url, key)), (self._settle, ())):
            thread = threading.Thread(target=target, args=args, daemon=True, name='RfidVerification')
            self.threads.append(thread); thread.start()

    def close(self):
        self.stop.set(); self.wake.set()
        with self.lock:
            for job in list(self.queue.values()) + list(self.running.values()):
                job.cancel()
        for thread in self.threads:
            thread.join(timeout=5)

    def _settle(self):
        while not self.stop.is_set():
            try:
                self.tick()
            except Exception:
                pass  # one failed tick never stops later ones; results fail closed (no result, never zero)
            self.wake.wait(.25); self.wake.clear()

    def _listen(self, url, key):
        try:
            from websockets.sync.client import connect
        except ImportError:
            self.issue = 'Realtime client missing: install the Python websockets package'; self.connection = 'UNAVAILABLE'
            return
        socket_url = url.replace('https://', 'wss://').replace('http://', 'ws://') + \
            '/realtime/v1/websocket?' + urllib.parse.urlencode(dict(apikey=key, vsn='1.0.0'))
        backoff = 2
        while not self.stop.is_set():
            if not self.confirmed:
                try:
                    if not self.confirm_locations():
                        self.connection = 'UNAVAILABLE'
                        return  # nothing valid to watch; restart the bridge after fixing the mapping
                except ConnectionError:
                    self.issue = 'Could not confirm the mapped RFID compartments; retrying'
                    self.stop.wait(backoff); backoff = min(30, backoff * 2)
                    continue
            try:
                self.connection = 'CONNECTING'
                with connect(socket_url, open_timeout=10, close_timeout=2, max_size=2 ** 20) as ws:
                    ws.send(json.dumps(self.join_message(key)))
                    heartbeat, ref = time.monotonic() + 25, 1
                    while not self.stop.is_set():
                        if time.monotonic() >= heartbeat:
                            ref += 1; heartbeat = time.monotonic() + 25
                            ws.send(json.dumps(dict(topic='phoenix', event='heartbeat', payload={}, ref=str(ref))))
                        try:
                            raw = ws.recv(timeout=1)
                        except TimeoutError:
                            continue
                        if self.on_message(json.loads(raw)) == 'subscribed':
                            backoff = 2
            except Exception:
                pass
            self.connection = 'RECONNECTING' if not self.stop.is_set() else 'STOPPED'
            self.connection_lost()
            self.stop.wait(backoff); backoff = min(30, backoff * 2)

    def join_message(self, key):
        listed = ','.join(sorted(self.mapping))
        changes = [dict(event=event, schema='public', table='rfid_tag', filter=f'location_id=in.({listed})')
                   for event in ('INSERT', 'UPDATE')]
        payload = dict(config=dict(broadcast=dict(self=False), presence=dict(key=''), postgres_changes=changes, private=False))
        if key.count('.') == 2:
            payload['access_token'] = key  # legacy JWT anon key; publishable keys travel in the apikey parameter
        return dict(topic='realtime:uc8-rfid-verification', event='phx_join', payload=payload, ref='1', join_ref='1')

    def on_message(self, message):
        event, payload = message.get('event'), message.get('payload') or {}
        if event == 'postgres_changes':
            return self.handle_change(payload.get('data'))
        if event == 'phx_reply' and message.get('ref') == '1':
            if payload.get('status') == 'ok':
                self.connection = 'SUBSCRIBED'
                return 'subscribed'
            self.issue = 'Realtime rejected the rfid_tag subscription'
            raise ConnectionError(self.issue)
        if event == 'system' and payload.get('status') == 'error':
            self.issue = 'Realtime cannot stream rfid_tag changes (check the supabase_realtime publication)'
            raise ConnectionError(self.issue)
        if event in ('phx_error', 'phx_close'):
            raise ConnectionError('Realtime channel closed')
        return None


def check_main():
    """Read-only dry run for physical testing: `python -B -m src.rfid_verification` from VisionValidation_Module/backend
    with vision/.env loaded. Confirms RFID_LOCATION_MAP and prints each mapped compartment's current toolbox count
    (last_seen freshness is not applied here: there is no batch). Performs GET requests only."""
    from .config_loader import find_and_load_env, get_rfid_supabase_config
    print('env file:', find_and_load_env() or 'none found', '(the bridge reads the same file once, at start)')
    mapping, issue = parse_location_map(os.getenv('RFID_LOCATION_MAP', ''))
    print('RFID_LOCATION_MAP:', mapping or 'INVALID/UNSET', '|', issue or 'ok')
    if not mapping:
        return 1
    public = get_rfid_supabase_config()
    print('RFID Supabase project:', public['url'])
    reader = RfidReader(public['url'], public['key'])
    verifier = RfidVerifier('check', mapping, reader)
    print('compartments confirmed:', verifier.confirm_locations(), verifier.mapping, '|', verifier.issue or 'ok')
    for location, shelf in verifier.mapping.items():
        rows = reader.toolbox_tags(location)
        result = rfid_toolbox_count(rows, float('-inf'), 0)
        active = sum(1 for r in rows if r.get('is_active') is True)
        present = sum(1 for r in rows if r.get('is_active') is True and str(r.get('presence_status') or '').upper() == 'PRESENT')
        print(f'{location} -> {shelf}: toolbox tags={len(rows)} active={active} present={present} ->',
              f"RFID box count {result['count']} {result['identities']}" if 'count' in result else 'UNABLE: ' + result['unable'])
    print('GET requests:', reader.requests, '(no writes)')
    return 0 if verifier.confirmed else 1


if __name__ == '__main__':
    raise SystemExit(check_main())
