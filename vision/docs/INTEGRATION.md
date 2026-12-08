# Integration boundaries

Use [SYSTEM_DOCUMENTATION.md](../SYSTEM_DOCUMENTATION.md) for component ownership
for invariants. Firmware is a separate repository;
no cross-repository or RFID implementation is included here.

## Deployment and ownership

| Boundary | Owner and contract |
| --- | --- |
| Static UI | `index.html`, mirror, two root JS files and `vercel.json`; polling HTTP, no bridge WebSocket transport |
| Bridge | `VisionValidation_Module/camera_service.py`, default port 8008; starts shared native coordinator and child workers |
| Worker | `edge_service/worker.cjs` + `inference.cjs`; newline-delimited JSON over private stdin/stdout; model predictions are not commits |
| Inventory | `runtime_inventory.py`: process-local observations, versions and guarded atomic commits; restart creates new authority |
| Device configuration | `config_loader.py`: Supabase `esp32_cameras`, `cctv_cameras`; `compartments.shelf_id` is identity only |
| Calibration/local metadata | `local_operations.py`, protected local data directory; no cloud ROI/inventory writes |
| MQTT/ESP32 | `mqtt_client.py`, `reference_validator.py`, bridge capture handlers; HTTP receipts and paired inference still required |

Retain fixed shelf/camera identities from `shelves.py` and `camera_slots.py`.
CAM1/angle 1 is Back; CAM2/angle 2 is Front. CCTVs 01/02 identify shelves and time;
CCTV 03 supplies side presence. Do not merge another system's inventory writer
into this authority or reuse camera registrations as proof of hardware health.

## HTTP contracts

`CameraServiceRequestHandler.do_GET/do_POST/do_DELETE` are the exact route and
payload definitions; inspect those handlers when binding a client. This is not a
versioned public inventory-write API. Responses generally use JSON; raw snapshots
and model/static endpoints return bytes. Use the response's HTTP status and error
fields; do not turn an unavailable observation into zero quantity.

| Interface | Consumer/use |
| --- | --- |
| `GET /health`, `/status`, `/edge_status` | Capabilities, setup problems, run identity, loaded models and scan state |
| `GET /shelf_readiness`, `/native_observation`, `/local_operations` | RAM state/readiness, cached latest native pair, bounded activity metadata |
| `GET /api/comparisons/latest` (optional `?id=...`) | Latest-five RAM change records; pictures on demand |
| `GET /local_rois` | Installed source-bound calibration; 409 when unavailable/invalid |
| `POST /local_rois` | Install calibration; see `local_operations.validate_rois` for payload validation |
| `POST /scan_request` with `{"shelf_id":"SHELF_R1_C1"}` | Schedule native retry; no supplied quantity or observation is accepted as authority |
| `POST /cctv_control` with `{"enabled":false}` / `true` | Explicit pause/resume; normal automatic counting remains enabled when paused |
| `GET /test_feed`, `/esp32_nodes`, `/diagnostic_preview` | Monitoring/diagnostics, not transaction evidence; inspect query parameters in handlers |
| `/validation_*`, `/esp32_validate`, internal paired capture/trigger paths | Private coordinator capability/lease lifecycle; do not expose as external writers |
| `/esp32_assign_ips` and camera administration UI | Existing configuration workflow; provisioning and live connectivity remain separate |

Status meanings include 400 invalid input, 401/403 denied access, 409 unavailable
calibration/conflicting readiness and 410 retired firmware/NVS paths. Exact response
codes vary by route. Scan/ROI/CCTV control use local peer or verified application
user checks in `bridge_access.py`; remote application access uses a Bearer token
verified against Supabase Auth. Other routes do not universally share that rule.
Review bind address, firewall, TLS, CORS and each administration route before LAN
or public exposure. Never proxy private camera source URLs into logs or UI errors.

## MQTT and device HTTP

| Topic | Direction | QoS |
| --- | --- | --- |
| `iotlab/storage/{rack_id}/trigger` | Bridge to devices | 1 |
| `iotlab/storage/+/response` | Devices to bridge | 1 |
| `iotlab/storage/+/baseline` | Devices to bridge | 0 |
| `iotlab/storage/health` | Devices to bridge | 0 |
| `iotlab/storage/system/reload_roi` | Reload notification to bridge | 1 |

`MQTTClientNode._on_message` defines decoded message fields. Health uses device
identity, shelf and network/firmware telemetry; trigger responses carry capture
verification information. Preserve firmware payload compatibility and inspect
`publish_trigger` plus `reference_validator.py` rather than inventing new fields.
Device `/status` and capture HTTP calls are implemented in the bridge and reference
validator. A duplicate MQTT response or legacy baseline cannot create an inventory
transaction. Paired captures need current run/shelf/lease/camera-bound receipts.

## RFID Use Case 8: read-only count verification

Implemented in `backend/src/rfid_verification.py`; started by the bridge in service mode.

| Step | Behaviour |
| --- | --- |
| Mapping | `RFID_LOCATION_MAP=COMP-A1=SHELF_R1_C1,...` in `vision/.env`. Unset, unknown shelves, duplicates or IDs that are not `storage_location` compartments switch it off (fail closed). Read once at bridge start (same `find_and_load_env` file as the dry run); after editing `vision/.env`, restart the bridge. `/rfid_verification` reports `env_changed_since_start` until then. Device IDs, MQTT topics and shelf IDs are unchanged (C1: CAM1 Back/CAM2 Front, C2: CAM3/CAM4, C3: CAM5/CAM6). |
| Trigger | Realtime `INSERT`/`UPDATE` on `rfid_tag` filtered to mapped locations. Duplicates, events from before this run, events >120 s old and non-scan edits (`last_seen` untouched) are ignored. Updates for two compartments at once are ambiguous. |
| Settling | No PDA batch-completion event exists, so: 3 s quiet, then two equal snapshots 1 s apart, at most 15 s (`RFID_QUIET_SECONDS`, `RFID_SNAPSHOT_GAP_SECONDS`, `RFID_MAX_SETTLE_SECONDS`). A Realtime reconnect drops unsettled scans; nothing is replayed. |
| RFID count | Distinct `box_label` (trimmed, case-insensitive) of tags with `is_active=true` **and** `presence_status='PRESENT'` whose `item.category='toolboxes'` in that compartment. `item` is the product type (all toolbox tags point at one toolbox item such as `TB-001`); `box_label` names the physical box, so several tags on one label count once. `is_active` is the binding; the PDA marks a removed box `NOT_PRESENT` and leaves `is_active` true. An unknown presence status, a present toolbox tag without a label, or one label bound to different toolbox items gives no count. Present tags not refreshed by this scan (`last_seen` older than the batch start minus 30 s), conflicting box labels or read failures give no count (never zero). |
| Vision | `AutonomousProcessor.observe_only`, lowest scheduler priority after Borrow/Return and scans; yields between pairs to CCTV activity. Needs only the pair models and both ESP32s (no CCTV, calibration or pose). |
| Result | Compared once per batch, kept in RAM (`GET /rfid_verification`, loopback or signed-in app user; expires after 10 min; cleared by a new scan or restart). |

Database egress per batch: two snapshot reads plus one post-capture read of that compartment's toolbox tags
(a few hundred bytes), one compartment check at startup, one Realtime socket. No writes of any kind.

Dry run (GET only): from `VisionValidation_Module/backend`, `python -B -m src.rfid_verification` confirms the map and
prints each mapped compartment's toolbox count. The running bridge prints one `[RFID-UC8]` JSON line per stage
(`rfid_batch_detected`, `rfid_settled`, `vision_check_started`, `verification_result` with location, RFID count, camera
pair, TM classes/confidences, Vision count or range and status). Needs `websockets` (in `requirements.txt`).

Status rules: heuristic batches are always `UNABLE_TO_VERIFY` with a provisional comparison. `FULLY_VERIFIED`,
`POSSIBLE_FALSE_POSITIVE` and `POSSIBLE_FALSE_NEGATIVE` need a confirmed PDA batch-completion contract, which does
not exist yet (tested with fixtures only). A Vision range is `UNABLE_TO_VERIFY`; offline, busy, maintenance or timeout
is `VERIFICATION_UNAVAILABLE`. Count agreement never proves individual tag identities. Zero-tag uploads are not
possible on the PDA and are not simulated.

Integration blockers: review both repository interfaces, database grants/auth,
credential provisioning, model licensing, target-host dependency installation,
same-frame parity and real hardware acceptance. No friend's repository is changed.
