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

// #330: Shared bilingual summary text for both toast and inspection card so intact units
// with unpaid rent debt never claim "100% deposit refund".
export function formatInspectionSummaryText({
  refundAmount = 0,
  penaltyAmount = 0,
  hasDamage = false,
  unpaidRentDebt = 0,
  formatCurrency = (v) => String(v),
  t = (_key, fallback) => fallback,
}) {
  const penalty = Math.max(0, Number(penaltyAmount) || 0);
  const refund = Math.max(0, Number(refundAmount) || 0);
  const debt = Math.max(0, Number(unpaidRentDebt) || 0);

  if (penalty > 0) {
    return `${t("staff_inspections.over_deposit", "Hư hỏng vượt cọc: Phạt thêm")} ${formatCurrency(penalty)}`;
  }
  if (hasDamage) {
    return `${t("staff_inspections.deduct_damage", "Khấu trừ hư hại: Hoàn lại")} ${formatCurrency(refund)}`;
  }
  if (debt > 0) {
    return `${t("staff_inspections.intact_refund_after_debt", "Kho nguyên vẹn: Hoàn lại")} ${formatCurrency(refund)} (${t("staff_inspections.deducted_unpaid_rent", "đã trừ")} ${formatCurrency(debt)} ${t("staff_inspections.unpaid_rent_suffix", "tiền thuê chưa trả")})`;
  }
  return t("staff_inspections.intact_refund", "Kho nguyên vẹn: Hoàn trả 100% cọc");
}
