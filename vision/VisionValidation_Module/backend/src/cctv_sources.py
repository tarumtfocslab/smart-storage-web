"""Local CCTV source resolution for dashboard previews.

Real camera sources may contain credentials. They are read from the protected local
environment (``EDGE_CCTV_0x_SOURCE`` in vision/.env, the same override the native
processor uses) or, for older installs, from a saved ``cctv_cameras.rtsp_url``. They stay
inside the bridge process: clients only ever see the credential-free ROI binding
(``rtsp://host:554/path`` or ``device:N``), which is also what installed ROIs are bound to.
"""
import os
import threading
import time
from typing import Any, Callable, Dict, Mapping, Optional

from .autonomous_edge import source_binding

CCTV_IDS = ('CCTV_01', 'CCTV_02', 'CCTV_03')


def _binding(source: Any) -> Optional[str]:
    try:
        return source_binding(str(source).strip())
    except (ValueError, TypeError):
        return None


class CctvSources:
    def __init__(self, saved_loader: Callable[[], Dict[str, str]], env: Optional[Mapping[str, str]] = None,
                 ttl: float = 30.0, clock: Callable[[], float] = time.monotonic):
        self._saved_loader = saved_loader
        self._env = env
        self._ttl = ttl
        self._clock = clock
        self._lock = threading.Lock()
        self._saved: Dict[str, str] = {}
        self._saved_at: Optional[float] = None

    def _saved_sources(self) -> Dict[str, str]:
        # Previews poll ~10/s per camera; cache the device-admin read instead of querying per frame.
        with self._lock:
            now = self._clock()
            if self._saved_at is None or now - self._saved_at >= self._ttl:
                try:
                    loaded = self._saved_loader()
                    self._saved = dict(loaded) if isinstance(loaded, dict) else {}
                except Exception:
                    self._saved = {}
                self._saved_at = now
            return self._saved

    def _lookup(self, camera_id: Optional[str]):
        """(source, origin). Local environment wins, matching the native processor."""
        if camera_id not in CCTV_IDS:
            return None, None
        env = os.environ if self._env is None else self._env
        value = str(env.get('EDGE_' + camera_id + '_SOURCE') or '').strip()
        if value:
            return value, 'env'
        value = str(self._saved_sources().get(camera_id) or '').strip()
        return (value, 'saved') if value else (None, None)

    def resolve(self, camera_id: Optional[str], requested: Optional[str]) -> Optional[str]:
        """Real source for a preview request, or None to leave the request unchanged.

        A request with no source, or whose source has the same binding as the local source
        (the credential-free form the dashboard holds), is served from the local source.
        """
        source, _ = self._lookup(camera_id)
        if source is None or _binding(source) is None:
            return None
        if not str(requested or '').strip() or _binding(requested) == _binding(source):
            return source
        return None

    def bindings(self) -> Dict[str, Dict[str, Any]]:
        """Credential-free view for the dashboard: never includes the source itself."""
        view: Dict[str, Dict[str, Any]] = {}
        for camera_id in CCTV_IDS:
            source, origin = self._lookup(camera_id)
            binding = _binding(source) if source else None
            row: Dict[str, Any] = {'configured': binding is not None, 'origin': origin, 'binding': binding}
            if source and binding is None:
                row['error'] = f'EDGE_{camera_id}_SOURCE is not an RTSP URL or webcam index' if origin == 'env' \
                    else 'Saved camera source is not an RTSP URL or webcam index'
            elif not source:
                row['error'] = f'No local source; set EDGE_{camera_id}_SOURCE in vision/.env and restart the bridge'
            view[camera_id] = row
        return view

    def redact(self, camera_id: str, payload: Dict[str, Any]) -> Dict[str, Any]:
        """Strip source text (masked URLs still show the user name) from a bridge-resolved frame reply."""
        source, _ = self._lookup(camera_id)
        result = dict(payload)
        result['source'] = _binding(source) if source else None
        if result.get('status') != 'success':
            result['error'] = (f'{camera_id}: camera stream unavailable; check the camera power and network, '
                               f'and EDGE_{camera_id}_SOURCE in vision/.env')
        return result
