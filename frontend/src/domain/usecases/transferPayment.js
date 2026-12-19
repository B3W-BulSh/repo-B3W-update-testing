export const TRANSFER_PAID_STATUSES = ["paid", "approved", "scheduled", "moved_out_in_transit", "completed"];
export const TRANSFER_CLOSED_STATUSES = ["cancelled", "rejected", "cancelled_overdue_move_out"];

export function transferQrUrl(result) {
  if (!result?.paymentQrUrl || !result.paymentContent || result.status !== "pending_payment") return null;
  try {
    const url = new URL(result.paymentQrUrl);
    if (!["https:", "http:"].includes(url.protocol)) return null;
    // Also correct QR URLs returned by an older API while it is being restarted.
    url.searchParams.delete("memo");
    url.searchParams.set("des", result.paymentContent);
    url.searchParams.set("amount", String(result.amountDue ?? result.totalPaidAmount));
    return url.toString();
  } catch {
    return null;
  }
}

// The transfer preview explains why a transfer is blocked in Vietnamese (CustomerRentalService.GetTransferPreview).
// Show those reasons in English when English is selected; other text is returned unchanged.
const BLOCK_REASONS = [
  [/^Hợp đồng chưa nhận bàn giao ô kho \(Chưa check-in\)\.?$/, () => "You can transfer after you have checked in to your unit."],
  [/^Hợp đồng đang có hóa đơn quá hạn chưa thanh toán\.?$/, () => "This agreement has an overdue invoice. Pay it before requesting a transfer."],
  [/^Hợp đồng đang có yêu cầu chuyển kho đang chờ xử lý\.?$/, () => "This agreement already has a transfer request in progress."],
  [/^Hợp đồng đã đạt giới hạn tối đa (\d+) lần chuyển kho\.?$/, (max) => `This agreement has reached the limit of ${max} transfers.`],
];

export function transferBlockReason(reason, lang) {
  const text = String(reason ?? "").trim();
  if (lang !== "en" || !text) return text;
  for (const [pattern, english] of BLOCK_REASONS) {
    const match = pattern.exec(text);
    if (match) return english(match[1]);
  }
  return text;
}
