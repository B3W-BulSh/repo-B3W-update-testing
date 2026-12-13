// #62: display rules for the FM reservation list (/manager/reservations).

export const RESERVATION_STATUS_OPTIONS = [
  { value: "", label: "Tất cả trạng thái" },
  { value: "pending", label: "Chờ thanh toán" },
  { value: "confirmed", label: "Đã xác nhận" },
  { value: "converted", label: "Đã nhận kho" },
  { value: "expired", label: "Hết hạn giữ chỗ" },
  { value: "cancelled", label: "Đã huỷ" },
];

const STATUS_LABELS = {
  pending: "Chờ thanh toán",
  awaiting_deposit: "Chờ đặt cọc",
  confirmed: "Đã xác nhận",
  checked_in: "Đã check-in",
  converted: "Đã nhận kho",
  completed: "Hoàn tất",
  no_show: "Không đến",
  cancelled: "Đã huỷ",
  expired: "Hết hạn giữ chỗ",
};

const STATUS_TONES = {
  pending: "amber",
  awaiting_deposit: "amber",
  confirmed: "blue",
  checked_in: "emerald",
  converted: "emerald",
  completed: "emerald",
  no_show: "rose",
  cancelled: "slate",
  expired: "slate",
};

function normalize(status) {
  return String(status || "").trim().toLowerCase();
}

export function reservationStatusLabel(status) {
  const key = normalize(status);
  return STATUS_LABELS[key] || key || "—";
}

export function reservationStatusTone(status) {
  return STATUS_TONES[normalize(status)] || "slate";
}

function vnd(amount) {
  return `${Math.round(Number(amount) || 0).toLocaleString("vi-VN")}₫`;
}

/** Payment state of the reservation invoice, as one short line and a tone. */
export function reservationPaymentSummary(item) {
  if (!item || item.invoiceId == null) return { label: "Chưa có hoá đơn", tone: "slate" };
  const paid = Number(item.paidAmount) || 0;
  const total = Number(item.invoiceTotal) || 0;
  const invoiceStatus = normalize(item.invoiceStatus);
  if (invoiceStatus === "voided") {
    return paid > 0
      ? { label: `Hoá đơn đã huỷ · đã trả ${vnd(paid)} (hoàn tiền)`, tone: "rose" }
      : { label: "Hoá đơn đã huỷ", tone: "slate" };
  }
  if (invoiceStatus === "paid" || (total > 0 && paid >= total)) return { label: `Đã thanh toán ${vnd(paid)}`, tone: "emerald" };
  if (paid > 0) return { label: `Đã trả ${vnd(paid)} / ${vnd(total)} · còn ${vnd(item.amountDue)}`, tone: "amber" };
  return { label: `Chưa thanh toán · ${vnd(total)}`, tone: "amber" };
}

/** Whole minutes left on the hold of a pending reservation; 0 when it has run out or does not apply. */
export function holdMinutesLeft(item, now = new Date()) {
  if (!item || normalize(item.status) !== "pending" || !item.holdUntil) return 0;
  const end = new Date(item.holdUntil).getTime();
  if (Number.isNaN(end)) return 0;
  const left = end - new Date(now).getTime();
  return left > 0 ? Math.ceil(left / 60000) : 0;
}

/**
 * Query parameters for GET /manager/facilities/{id}/reservations.
 * Returns { params } or { error } when the start-date range is reversed (the API rejects it too).
 */
export function buildReservationQuery({ status = "", search = "", startFrom = "", startTo = "", pageNumber = 1, pageSize = 20 } = {}) {
  if (startFrom && startTo && startFrom > startTo) {
    return { error: "Ngày bắt đầu lọc phải trước hoặc bằng ngày kết thúc lọc." };
  }
  const params = { pageNumber, pageSize };
  if (status) params.status = status;
  if (search.trim()) params.search = search.trim();
  if (startFrom) params.startFrom = startFrom;
  if (startTo) params.startTo = startTo;
  return { params };
}
