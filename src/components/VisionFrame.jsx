// Vision Validation dashboard, embedded unchanged from the local vision bridge.
// The React app only checks that the bridge answers and shows its own /dashboard page in a frame.
// It never reads or writes vision inventory, and it keeps no bridge data except "online/offline".
import { useCallback, useEffect, useRef } from 'react';
import { Boxes, Cctv, Play, RefreshCw, TriangleAlert } from 'lucide-react';
import { VISION_BRIDGE_URL, VISION_DASHBOARD_URL } from '../hooks/useVisionBridge';

const VISION_NAV_ITEMS = [
  { id: 'dashboard', label: 'Inventory', icon: Boxes, badge: 'EdgeNode' },
  { id: 'cctv', label: 'CCTV setup', icon: Cctv, badge: 'Cameras' },
];

function VisionStatusDot({ status }) {
  if (status === 'checking') return <span className="pulse-dot checking" />;
  return <span className={`pulse-dot ${status === 'online' ? '' : 'danger'}`} />;
}

// Sidebar content shown in place of the RFID menu while the Vision view is active.
export function VisionSidebarPanel({ status, onRetry, page = 'dashboard', onSelectPage }) {
  return (
    <>
      <div className="nav-label">VISION VALIDATION</div>
      {VISION_NAV_ITEMS.map((item) => {
        const Icon = item.icon;
        const active = page === item.id;
        return (
          <button
            key={item.id}
            type="button"
            className={`nav-item-btn ${active ? 'active' : ''}`}
            onClick={() => onSelectPage?.(item.id)}
          >
            <span className="d-flex align-items-center gap-2"><Icon size={17} /> {item.label}</span>
            <span className={`badge rounded-pill ${active ? 'bg-primary' : 'bg-light text-secondary'}`}>
              {item.badge}
            </span>
          </button>
        );
      })}
      {status === 'offline' && (
        <button className="nav-item-btn" onClick={onRetry}>
          <span className="d-flex align-items-center gap-2"><RefreshCw size={17} /> Retry connection</span>
        </button>
      )}
      <div className="mt-auto p-3 rounded-4 border bg-light small text-muted">
        Runs locally on this computer through the vision bridge. Its data is separate from the RFID hub.
      </div>
    </>
  );
}

// Main area: the bridge's own dashboard, or a clear message when the bridge cannot be reached.
export function VisionFrame({ status, everOnline, onRetry, page = 'dashboard' }) {
  const frameRef = useRef(null);
  const sendPage = useCallback((nextPage) => {
    const win = frameRef.current?.contentWindow;
    if (!win) return;
    try {
      win.postMessage({ type: 'smart-storage:navigate', page: nextPage }, new URL(VISION_BRIDGE_URL).origin);
    } catch {
      // ignore if frame origin isn't ready yet; onLoad will sync it
    }
  }, []);

  useEffect(() => {
    if (everOnline) sendPage(page);
  }, [everOnline, page, sendPage]);

  if (!everOnline) {
    return (
      <div className="content">
        <div className="modern-card" style={{ maxWidth: 640 }}>
          {status === 'checking' ? (
            <div className="d-flex align-items-center gap-2 text-muted">
              <VisionStatusDot status="checking" /> Connecting to the vision bridge at <span className="mono">{VISION_BRIDGE_URL}</span>…
            </div>
          ) : (
            <>
              <h5 className="fw-bold mb-2 d-flex align-items-center gap-2">
                <TriangleAlert size={18} className="text-danger" /> Vision bridge not running
              </h5>
              <p className="text-muted mb-3">
                The vision dashboard is served by the local bridge at <span className="mono">{VISION_BRIDGE_URL}</span>.
                Start the bridge on this Windows computer using the local launcher.
              </p>
              <a className="btn btn-primary rounded-3 fw-semibold mb-3" href="smartstorage://start">
                <Play size={14} className="me-1" /> Start bridge
              </a>
              <p className="small text-muted mb-3">
                Allow your browser to open the Smart Storage launcher if prompted. This page checks
                the connection automatically every 10 seconds. The launcher starts the bridge on this
                computer, even when the dashboard is hosted elsewhere.
              </p>
              <details className="mb-3">
                <summary className="small">First time? Set up the Windows launcher</summary>
                <p className="small text-muted mt-2">
                  Run these commands once in PowerShell from the repository folder, using the Python
                  environment that runs your bridge. This registers the Smart Storage launcher for your Windows account.
                </p>
                <pre className="p-3 rounded-3 bg-light border small">
{`cd vision
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\\deploy\\install_bridge_launcher.ps1 -PythonExecutable (Resolve-Path .venv\\Scripts\\python.exe).Path`}
                </pre>
              </details>
              <details className="mb-3">
                <summary className="small">Start manually instead</summary>
              <pre className="p-3 rounded-3 bg-light border small mb-3">
{`cd vision
.\\.venv\\Scripts\\python.exe -B VisionValidation_Module/camera_service.py --host 127.0.0.1 --port 8008`}
              </pre>
              </details>
              <p className="small text-muted mb-3">
                If it is already running, open this app at <span className="mono">http://localhost:5173</span> on the
                same computer; some browsers block local addresses from other sites.
              </p>
              <button className="btn btn-primary rounded-3 fw-semibold" style={{ background: '#4f46e5', border: 'none' }} onClick={onRetry}>
                <RefreshCw size={14} className="me-1" /> Retry
              </button>
            </>
          )}
        </div>
      </div>
    );
  }

  const iframeSrc = `${VISION_DASHBOARD_URL}?embed=1`;

  return (
    <>
      {status === 'offline' && (
        <div className="vision-offline-bar">
          <TriangleAlert size={15} /> The vision bridge stopped responding. The dashboard below may be out of date.
          <button className="btn btn-sm btn-light border rounded-3 ms-2" onClick={onRetry}>
            <RefreshCw size={13} className="me-1" /> Retry
          </button>
        </div>
      )}
      <iframe
        ref={frameRef}
        className="vision-frame"
        title="Vision Validation dashboard"
        src={iframeSrc}
        referrerPolicy="no-referrer"
        onLoad={() => sendPage(page)}
      />
    </>
  );
}
