// Use Case 8: compact RFID/Vision count verification for one compartment (read-only, from the bridge's RAM).
import { ShieldCheck, ShieldAlert, Camera } from 'lucide-react';
import { getQuantityNotice } from '../utils/rfidVerification';

const LABELS = {
  FULLY_VERIFIED: 'Fully verified',
  POSSIBLE_FALSE_POSITIVE: 'Possible RFID false positive',
  POSSIBLE_FALSE_NEGATIVE: 'Possible RFID false negative',
  UNABLE_TO_VERIFY: 'Unable to verify',
  VERIFICATION_UNAVAILABLE: 'Verification unavailable',
};
const TONE = { FULLY_VERIFIED: 'success', POSSIBLE_FALSE_POSITIVE: 'danger', POSSIBLE_FALSE_NEGATIVE: 'danger' };

function visionText(r) {
  if (r.vision_box_count !== null && r.vision_box_count !== undefined) return String(r.vision_box_count);
  if (Array.isArray(r.vision_box_range)) return `${r.vision_box_range[0]}–${r.vision_box_range[1]}`;
  return '—';
}

function Note({ children }) {
  return (
    <div className="p-3 rounded-4 border mb-3 small text-muted d-flex align-items-center gap-2">
      <Camera size={14} /> {children}
    </div>
  );
}

export function RfidVerificationPanel({ verification, locationId }) {
  const { status, enabled, issue, mapping = {}, results = {}, pending = {} } = verification;
  if (status === 'checking') return <Note>Checking the Vision bridge…</Note>;
  if (status === 'offline') return <Note>Vision verification unavailable: the Vision bridge is not reachable.</Note>;
  if (status === 'denied') return <Note>Vision verification results are only shown on the bridge laptop.</Note>;
  if (!enabled || !mapping[locationId]) {
    return <Note>Vision verification is not set up for this compartment{issue ? ` (${issue})` : ''}.</Note>;
  }
  const result = results[locationId];
  const busy = pending[locationId];
  if (!result) {
    return <Note>{busy ? `Vision verification: ${busy.stage}…` : 'No verification yet. Upload a PDA scan of this compartment to start one.'}</Note>;
  }
  const notice = getQuantityNotice(result);
  const matches = notice?.icon === 'success';
  const tone = matches ? 'success' : TONE[result.status] || 'warning';
  const Icon = tone === 'success' ? ShieldCheck : ShieldAlert;
  const when = result.observed_at || result.created_at;
  return (
    <div className={`rfid-verification p-3 rounded-4 border border-${tone}-subtle mb-3`} role="status">
      <div className="d-flex justify-content-between align-items-center gap-2 flex-wrap mb-2">
        <div className={`fw-bold d-flex align-items-center gap-2 text-${tone}-emphasis`}>
          <Icon size={18} /> {notice?.title || LABELS[result.status] || result.status}
        </div>
        <span className="mono text-muted" style={{ fontSize: 11 }}>
          {mapping[locationId]} • {when ? new Date(when).toLocaleTimeString() : ''}
        </span>
      </div>
      <div className="rfid-verification-counts mb-3">
        <div><span className="small text-muted">RFID boxes</span><strong>{result.rfid_box_count ?? '—'}</strong></div>
        <div><span className="small text-muted">Vision boxes</span><strong>{visionText(result)}</strong></div>
      </div>
      {notice && <div className="small mb-2">Compartment {locationId} · Difference (RFID − Vision): {notice.difference > 0 ? '+' : ''}{notice.difference}</div>}
      {notice && <div className="small mb-2">{notice.message}</div>}
      <div className="small text-muted">{notice?.provisional
        ? 'Provisional comparison. PDA upload completion and individual tag identities are not confirmed.'
        : result.message}</div>
      {result.evidence?.pair_attempts?.length > 0 && result.status !== 'FULLY_VERIFIED' && (
        <details className="mono text-muted mt-3" style={{ fontSize: 11 }}>
          <summary>Camera evidence</summary>
          {result.evidence.cameras && <div>Back {result.evidence.cameras.back} • Front {result.evidence.cameras.front}</div>}
          {result.evidence.pair_attempts.map((a) => (
            <div key={a.pair}>
              Pair {a.pair}: {a.back_class ? `Back ${a.back_class} ${a.back_confidence}% • Front ${a.front_class} ${a.front_confidence}% → ` : ''}{a.outcome}
            </div>
          ))}
        </details>
      )}
      {busy && <div className="small text-muted mt-1">New scan in progress: {busy.stage}…</div>}
    </div>
  );
}
