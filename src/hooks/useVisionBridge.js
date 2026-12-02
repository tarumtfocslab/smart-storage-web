// Connection check for the local Vision Validation bridge (separate system, see vision/).
// Only GET /health is called, and only its `status` field is read; no vision data is kept here.
import { useCallback, useEffect, useState } from 'react';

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
