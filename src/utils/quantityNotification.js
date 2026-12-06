import { getQuantityNotice } from './rfidVerification.js';

export function quantityNotificationOptions(result) {
  const notice = getQuantityNotice(result);
  if (!notice) return null;
  return {
    icon: notice.icon,
    iconColor: notice.icon === 'success' ? '#059669' : '#d97706',
    title: notice.title,
    html: `<p class="rfid-match-location"></p>
      <div class="rfid-verification-counts rfid-match-counts">
        <div><span>RFID boxes</span><strong>${result.rfid_box_count}</strong></div>
        <div><span>Vision boxes</span><strong>${result.vision_box_count}</strong></div>
      </div>
      <p class="rfid-quantity-difference">Difference (RFID − Vision): <strong>${notice.difference > 0 ? '+' : ''}${notice.difference}</strong></p>
      <p class="rfid-match-summary">${notice.message}</p>
      ${notice.provisional ? '<p class="rfid-match-note">Provisional comparison. PDA upload completion and individual tag identities are not confirmed.</p>' : ''}`,
    confirmButtonText: 'Done',
    buttonsStyling: false,
    width: 480,
    customClass: {
      popup: `rfid-match-dialog${notice.icon === 'warning' ? ' rfid-quantity-warning' : ''}`,
      title: 'rfid-match-title',
      htmlContainer: 'rfid-match-body',
      confirmButton: 'btn btn-primary rfid-match-confirm',
    },
    didOpen: (popup) => {
      popup.querySelector('.rfid-match-location').textContent = `Compartment ${result.location_id}`;
    },
  };
}
