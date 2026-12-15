export function getTicketStage(ticket) {
  const rawStatus = String(ticket.status || "").toLowerCase();
  const isClosed = rawStatus === "closed" || rawStatus === "cancelled";
  const isResolved =
    !isClosed &&
    (rawStatus === "resolved" ||
      rawStatus === "completed" ||
      ticket.reportResult === "Resolved");
  const isSevere =
    !isClosed &&
    !isResolved &&
    (ticket.reportResult === "Severe_Need_Relocation" ||
      rawStatus.includes("severe") ||
      rawStatus.includes("relocation"));
  const isAssigned =
    !isClosed &&
    !isResolved &&
    !isSevere &&
    (rawStatus === "assigned" ||
      rawStatus === "in_progress" ||
      Boolean(ticket.assignedEmployeeId || ticket.assignedEmployeeName));
  const isPendingReview = !isClosed && !isResolved && !isSevere && !isAssigned;

  return {
    isClosed,
    isResolved,
    isSevere,
    isAssigned,
    isPendingReview,
  };
}

export function bucket(ticket) {
  const s = getTicketStage(ticket);
  if (s.isClosed || s.isResolved) return "history";
  return ticket.assignedEmployeeId ||
    ticket.assignedEmployeeName ||
    s.isAssigned
    ? "working"
    : "waiting";
}

export function rank(ticket) {
  if (bucket(ticket) === "history") return 5;
  if (getTicketStage(ticket).isSevere) return 0;
  return { urgent: 1, high: 2 }[ticket.priority?.toLowerCase()] ?? 3;
}

export function normalize(value) {
  return String(value ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replaceAll("đ", "d")
    .trim();
}

export async function collectPages(fetchPage) {
  const first = await fetchPage({ pageNumber: 1, pageSize: 100 });
  if (Array.isArray(first)) return first;
  if (!Array.isArray(first?.items)) throw Error("Không tải được danh sách.");
  const rows = [...first.items];
  const size = first.pageSize || rows.length || 100;
  const pages = first.totalPages ?? Math.ceil(first.totalCount / size);
  for (let pageNumber = 2; pageNumber <= pages; pageNumber++) {
    const part = await fetchPage({ pageNumber, pageSize: 100 });
    if (!part.items.length) break;
    rows.push(...part.items);
  }
  return rows;
}
