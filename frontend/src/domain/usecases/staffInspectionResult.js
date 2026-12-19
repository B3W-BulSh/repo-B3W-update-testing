// #314: Normalize StaffInspectionResultDto (extraPenalty, damageCost, refundAmount)
// so immediate post-submit UI matches reloaded server state and payout badges reflect actual settlement.

export function normalizeInspectionSubmitResult(result) {
  const penaltyAmount = Math.max(0, Number(result?.extraPenalty ?? result?.penaltyAmount ?? 0) || 0);
  const damageCost = Math.max(0, Number(result?.damageCost ?? 0) || 0);
  const refundAmount = Math.max(0, Number(result?.refundAmount ?? 0) || 0);
  const hasDamage = Boolean(result?.hasDamage) || damageCost > 0 || penaltyAmount > 0;
  return { refundAmount, penaltyAmount, damageCost, hasDamage };
}

export function getInspectionPayoutBadgeKind(item) {
  const penaltyAmount = Number(
    item?.penaltyAmount ?? item?.inspectionResult?.extraPenalty ?? item?.inspectionResult?.penaltyAmount ?? 0
  );
  const refundAmount = Number(item?.refundAmount ?? item?.inspectionResult?.refundAmount ?? 0);

  if (penaltyAmount > 0) return "awaiting_penalty_payment";
  if (refundAmount > 0) {
    return item?.refundMethod === "cash" ? "cash_paid" : "pending_transfer";
  }
  return null;
}
