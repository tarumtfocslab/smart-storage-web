// A matching count is distinct from a confirmed PDA upload or verified identities.
export function hasMatchingCounts(result) {
  return ['UNABLE_TO_VERIFY', 'FULLY_VERIFIED'].includes(result.status)
    && Number.isInteger(result.rfid_box_count) && result.rfid_box_count >= 0
    && result.rfid_box_count === result.vision_box_count
    && !result.vision_box_range
    && (result.status === 'FULLY_VERIFIED' || result.provisional_comparison === 'MATCH');
}

export function getQuantityNotice(result) {
  const matches = hasMatchingCounts(result);
  const rfid = result.rfid_box_count;
  const vision = result.vision_box_count;
  const mismatch = result.status === 'UNABLE_TO_VERIFY'
    && Number.isInteger(rfid) && rfid >= 0 && Number.isInteger(vision) && vision >= 0
    && !result.vision_box_range
    && ((result.provisional_comparison === 'RFID_HIGHER' && rfid > vision)
      || (result.provisional_comparison === 'RFID_LOWER' && rfid < vision));
  if (!matches && !mismatch) return null;
  return {
    title: matches ? 'Quantity Check Successful' : 'Quantity Mismatch',
    message: matches
      ? `RFID and Vision both detected ${rfid} boxes.`
      : `RFID detected ${rfid} boxes, but Vision detected ${vision}. Please scan this compartment again.`,
    icon: matches ? 'success' : 'warning',
    difference: rfid - vision,
    provisional: result.status !== 'FULLY_VERIFIED',
  };
}

// Reuse the poller's session-scoped set; mark only notifications that will be shown.
export function shouldNotifyVerification(result, seen) {
  if (!getQuantityNotice(result)
    && !['POSSIBLE_FALSE_POSITIVE', 'POSSIBLE_FALSE_NEGATIVE'].includes(result.status)) return false;
  if (seen.has(result.verification_id)) return false;
  seen.add(result.verification_id);
  return true;
}
