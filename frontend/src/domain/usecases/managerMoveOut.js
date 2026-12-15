export const groups = {
  all: ["Tất cả", "All"],
  expiring: ["Sắp hết hạn", "Expiring"],
  unassigned: ["Chờ phân công", "Unassigned"],
  inspecting: ["Đang nghiệm thu", "Inspecting"],
  reviewed: ["Sau nghiệm thu", "After inspection"],
};

export const stages = {
  expiring: ["Sắp hết hạn", "Expiring"],
  overdue: ["Quá hạn", "Overdue"],
  unassigned: ["Chờ phân công", "Unassigned"],
  inspecting: ["Đã phân công", "Assigned"],
  reviewed: ["Đã nghiệm thu", "Inspected"],
  waiting_bank_info: ["Chờ thông tin ngân hàng", "Awaiting bank details"],
  waiting_manager_payout: ["Chờ xử lý hoàn cọc", "Awaiting payout"],
  waiting_penalty_payment: ["Chờ thu thêm", "Payment due"],
  refunded: ["Đã hoàn cọc", "Refunded"],
  completed: ["Đã kết thúc", "Closed"],
  unknown: ["Chưa rõ thời hạn", "Unknown end date"],
};

export function daysBetween(from, to) {
  const delta = Date.parse(to?.slice(0,10)) - Date.parse(from?.slice(0,10));
  return Number.isFinite(delta) ? delta / 86400000 : null;
}

export function caseInfo(item, today) {
  const { inspectionStatus, postInspectionStatus: post, status } = item;
  const closed = ["completed","terminated"].includes(status);
  const reviewed = ["inspected","completed"].includes(inspectionStatus);
  const returning = !!item.isMoveOutRequested;
  const endDays = daysBetween(today,item.endDate);
  const overdue = !closed && (status === "overdue" || (endDays != null && endDays < 0));
  let group = null;
  let stage = "unknown";
  if (reviewed || post === "refunded" || post?.startsWith("waiting_")) {
    group = "reviewed";
    stage = Object.hasOwn(stages,post) ? post : "reviewed";
  } else if (closed) {
    stage = "completed";
  } else if (inspectionStatus === "assigned" || post === "inspecting") {
    group = stage = "inspecting";
  } else if (returning) {
    group = stage = "unassigned";
  } else if (overdue) {
    stage = "overdue";
  } else if (endDays != null && endDays <= 14) {
    group = stage = "expiring";
  }
  const moveDate = returning ? item.requestedMoveOutDate : null;
  const due = moveDate || item.endDate;
  const days = daysBetween(today,due);
  const early = daysBetween(moveDate,item.endDate);
  return { group,stage,closed,overdue,moveDate,due,days,endDays,early };
}

// Mirror the existing page's action precedence independently of the display tabs.
export function moveOutAction(item) {
  if (item.postInspectionStatus === "refunded" || item.status === "completed") return null;
  if (item.postInspectionStatus === "waiting_manager_payout") return "refund";
  if (["inspected","completed"].includes(item.inspectionStatus)) return null;
  return "assign";
}

export function matchesDeadline(info,filter) {
  if (!filter) return true;
  if (filter === "overdue") return info.overdue;
  if (filter === "early") return info.early > 0;
  if (info.closed || info.days == null || info.group === "reviewed") return false;
  if (filter === "today") return info.days === 0;
  return info.days >= 0 && info.days <= Number(filter);
}
