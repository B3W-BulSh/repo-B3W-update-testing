// #152 / BR-RSV-05: text the customer confirms before cancelling. The backend preview gives the amounts:
// deposit and premium refunded in full + rentRefundPercent of the rent (with its VAT); the booking fee is not refunded.

/** Returns { blocked: string } when the reservation cannot be cancelled, otherwise { confirm: string }. */
export function cancellationConfirmText(preview, formatMoney, lang = "vi") {
  const en = lang === "en";
  if (!preview?.canCancel) {
    return { blocked: preview?.blockedReason || (en ? "This reservation can no longer be cancelled." : "Đơn này không còn huỷ được.") };
  }
  const money = (v) => formatMoney(Number(v) || 0);
  const total = Number(preview.refundTotal) || 0;

  if (!preview.isPaid) {
    if (total <= 0) return { confirm: en ? "Cancel this reservation?" : "Bạn có chắc muốn hủy đơn đặt chỗ này?" };
    return {
      confirm: en
        ? `Cancel this reservation? The ${money(total)} you paid will be refunded after the facility manager processes it.`
        : `Bạn có chắc muốn hủy đơn này? Số tiền đã trả ${money(total)} sẽ được hoàn sau khi Quản lý cơ sở xử lý.`,
    };
  }

  const days = Number(preview.daysBeforeStart) || 0;
  const when = en
    ? days > 0 ? `${days} day(s) before the move-in date` : "on the move-in date"
    : days > 0 ? `trước ngày nhận kho ${days} ngày` : "đúng ngày nhận kho";
  const kept = Number(preview.nonRefundable) || 0;
  const premium = Number(preview.insuranceRefund) || 0;
  const insurance = premium > 0
    ? (en ? " + insurance premium " : " + phí bảo hiểm ") + money(premium)
    : "";
  const lines = en
    ? [
        `Cancelling now (${when}) refunds ${money(total)}: deposit ${money(preview.depositRefund)} + ${preview.rentRefundPercent}% of the rent (${money(preview.rentRefund)})${insurance}.`,
        kept > 0 ? `Not refunded: ${money(kept)} (booking fee${preview.rentRefundPercent < 100 ? " and the rest of the rent" : ""}).` : null,
        "The refund request goes to the facility manager. Cancel the reservation?",
      ]
    : [
        `Huỷ lúc này (${when}) bạn được hoàn ${money(total)}: cọc ${money(preview.depositRefund)} + ${preview.rentRefundPercent}% tiền thuê (${money(preview.rentRefund)})${insurance}.`,
        kept > 0 ? `Không hoàn: ${money(kept)} (phí đặt chỗ${preview.rentRefundPercent < 100 ? " và phần tiền thuê còn lại" : ""}).` : null,
        "Yêu cầu hoàn tiền sẽ được gửi đến Quản lý cơ sở xử lý. Bạn có chắc muốn huỷ đơn?",
      ];
  return { confirm: lines.filter(Boolean).join("\n") };
}
