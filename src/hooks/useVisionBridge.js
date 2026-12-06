// Connection check for the local Vision Validation bridge (separate system, see vision/).
// GET /health (its `status` field only) and the read-only GET /rfid_verification below; nothing is written.
import { useCallback, useEffect, useRef, useState } from 'react';
import { shouldNotifyVerification } from '../utils/rfidVerification';

const DEFAULT_BRIDGE_URL = 'http://localhost:8008';
const CHECK_INTERVAL_MS = 10000;
const CHECK_TIMEOUT_MS = 4000;

function resolveBridgeUrl() {
  const raw = (import.meta.env.VITE_VISION_BRIDGE_URL || DEFAULT_BRIDGE_URL).trim();
  try {
    const url = new URL(raw);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.origin : DEFAULT_BRIDGE_URL;
  } catch {
    return DEFAULT_BRIDGE_URL;
  }
}

export const VISION_BRIDGE_URL = resolveBridgeUrl();
export const VISION_DASHBOARD_URL = `${VISION_BRIDGE_URL}/dashboard`;

// Polls only while the Vision view is active.
export function useVisionBridgeStatus(active) {
  const [status, setStatus] = useState('checking'); // 'checking' | 'online' | 'offline'
  const [everOnline, setEverOnline] = useState(false);

  const check = useCallback(async () => {
    let online;
    try {
      const res = await fetch(`${VISION_BRIDGE_URL}/health`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
      });
      const body = res.ok ? await res.json() : null;
      online = body?.status === 'ok';
    } catch {
      online = false; // unreachable, timed out, blocked by the browser, or not the vision bridge
    }
    setStatus(online ? 'online' : 'offline');
    if (online) setEverOnline(true);
  }, []);

  useEffect(() => {
    if (!active) return undefined;
    const first = setTimeout(check, 0);
    const timer = setInterval(check, CHECK_INTERVAL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [active, check]);

  const retry = useCallback(() => {
    setStatus('checking');
    check();
  }, [check]);

  return { status, everOnline, retry };
}

// Use Case 8: read-only RFID/Vision count verification results, kept in the bridge's RAM only.
// Polls GET /rfid_verification (local bridge, no Supabase traffic) while the RFID Hub is shown.
// Notify once per quantity comparison or red result, deduplicated by verification_id for this session.
const VERIFY_INTERVAL_MS = 5000;
const SEEN_KEY = 'uc8-alerted';

function loadSeen() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(SEEN_KEY) || '{}');
    return { runId: saved.runId || null, ids: new Set(Array.isArray(saved.ids) ? saved.ids : []) };
  } catch {
    return { runId: null, ids: new Set() };
  }
}

export function useRfidVerification(active, onAlert) {
  const [state, setState] = useState({ status: 'checking', runId: null, enabled: false, issue: null, results: {}, pending: {} });
  const seen = useRef(null);
  const alertRef = useRef(onAlert);
  useEffect(() => { alertRef.current = onAlert; }, [onAlert]);

  const poll = useCallback(async () => {
    let res;
    try {
      res = await fetch(`${VISION_BRIDGE_URL}/rfid_verification`, { cache: 'no-store', signal: AbortSignal.timeout(CHECK_TIMEOUT_MS) });
    } catch {
      setState((s) => ({ ...s, status: 'offline', results: {}, pending: {} }));
      return;
    }
    if (res.status === 401 || res.status === 403) {
      setState((s) => ({ ...s, status: 'denied', results: {}, pending: {} }));
      return;
    }
    const body = res.ok ? await res.json().catch(() => null) : null;
    if (!body || !Array.isArray(body.results)) {
      setState((s) => ({ ...s, status: 'offline', results: {}, pending: {} }));
      return;
    }
    if (!seen.current) seen.current = loadSeen();
    if (seen.current.runId !== body.run_id) seen.current = { runId: body.run_id, ids: new Set() }; // bridge restarted
    const results = {};
    for (const r of body.results) {
      if (r.run_id !== body.run_id) continue; // never show a result from another bridge run
      results[r.location_id] = r;
      if (shouldNotifyVerification(r, seen.current.ids)) {
        alertRef.current?.(r);
      }
    }
    try {
      sessionStorage.setItem(SEEN_KEY, JSON.stringify({ runId: seen.current.runId, ids: [...seen.current.ids].slice(-50) }));
    } catch { /* storage unavailable: duplicates are still suppressed for this page */ }
    const pending = Object.fromEntries((body.pending || []).map((p) => [p.location_id, p]));
    setState({ status: 'online', runId: body.run_id, enabled: !!body.enabled, issue: body.issue || null,
      mapping: body.mapping || {}, results, pending });
  }, []);

  useEffect(() => {
    if (!active) return undefined;
    const first = setTimeout(poll, 0);
    const timer = setInterval(poll, VERIFY_INTERVAL_MS);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [active, poll]);

  return state;
}
