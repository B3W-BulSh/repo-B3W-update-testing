export const transferGroups = {
  all: ["Tất cả", "All"],
  pending: ["Chờ duyệt", "Pending review"],
  active: ["Đang thực hiện", "In progress"],
  history: ["Lịch sử", "History"],
};

export const transferStates = {
  pending: ["pending", "Chờ duyệt", "Pending review"],
  pending_payment: ["active", "Chờ thanh toán", "Awaiting payment"],
  paid: ["active", "Đã thanh toán", "Paid"],
  approved: ["active", "Đã duyệt", "Approved"],
  scheduled: ["active", "Đã lên lịch", "Scheduled"],
  moved_out_in_transit: ["active", "Đang vận chuyển", "In transit"],
  completed: ["history", "Hoàn tất", "Completed"],
  rejected: ["history", "Đã từ chối", "Rejected"],
  cancelled: ["history", "Đã hủy", "Cancelled"],
  cancelled_overdue_move_out: ["history", "Hủy do quá hạn trả ô", "Cancelled • overdue move-out"],
};

export const transferDirections = {
  local: ["Nội bộ cơ sở", "Same facility"],
  outgoing: ["Chuyển đi", "Outgoing"],
  incoming: ["Chuyển đến", "Incoming"],
  unknown: ["Chưa rõ cơ sở", "Facility unknown"],
};

// Preserve the original decision controls independently of the display groups.
export function hasTransferActions(status) {
  return ["pending", "pending_payment", "paid"].includes(status?.toLowerCase());
}

export function transferDirection(request, facilityId, ownCodes) {
  if (request.requestedFacilityId && String(request.requestedFacilityId) !== String(facilityId)) return "outgoing";
  if (!ownCodes.size || !request.fromUnitCode) return "unknown";
  return ownCodes.has(request.fromUnitCode) ? "local" : "incoming";
}

export function matchesTransfer(request, query) {
  const term = query.trim().toLowerCase();
  return !term || [request.customerName, request.customerPhone, request.agreementNo,
    request.fromUnitCode, request.toUnitCode, request.requestedUnitTypeName, request.id]
    .some(value => String(value ?? "").toLowerCase().includes(term));
}

export function compareTransfers(a, b) {
  const created = r => Date.parse(r.createdAt || r.requestedAt || r.requestedEffectiveDate) || 0;
  return Number(hasTransferActions(b.status)) - Number(hasTransferActions(a.status))
    || created(a) - created(b) || Number(a.id) - Number(b.id);
}
