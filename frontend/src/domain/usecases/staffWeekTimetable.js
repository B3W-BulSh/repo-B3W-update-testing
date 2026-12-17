// Pure helpers for the staff weekly job calendar (columns = Mon..Sun, 24h grid). Staff shifts are not used (FR-5-16).

const pad = (n) => String(n).padStart(2, "0");

export function dayKey(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// Monday 00:00 (local calendar) of the week containing `date`.
export function startOfWeek(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const offset = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - offset);
  return d;
}

export function addDays(date, days) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() + days);
  return d;
}

export function weekDays(weekStart) {
  return Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
}

// ISO-8601 week number, shown as "Tuần 50" like the FAP timetable.
export function isoWeekNumber(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
}

export const JOB_TYPES = ["handover", "cleaning", "moveout", "maintenance", "support"];

export function classifyCalendarJobType(task, linkedTicket) {
  const taskType = String(task?.taskType || "").trim().toLowerCase();
  const ticketCategory = String(linkedTicket?.category || "").trim().toLowerCase();
  const text = `${task?.title || ""} ${linkedTicket?.subject || ""} ${linkedTicket?.description || ""}`.toLowerCase();

  if (
    text.includes("vệ sinh") ||
    text.includes("dọn dẹp") ||
    text.includes("lau sàn") ||
    text.includes("clean")
  ) {
    return "cleaning";
  }

  if (
    taskType === "check_in" ||
    text.includes("bàn giao") ||
    text.includes("nhận kho") ||
    text.includes("check-in") ||
    text.includes("check_in")
  ) {
    return "handover";
  }

  if (
    taskType === "check_out" ||
    taskType === "inspection" ||
    text.includes("nghiệm thu") ||
    text.includes("trả kho") ||
    text.includes("move-out")
  ) {
    return "moveout";
  }

  if (
    taskType === "maintenance" ||
    ticketCategory === "maintenance" ||
    ticketCategory === "unit" ||
    text.includes("bảo trì") ||
    text.includes("sự cố") ||
    text.includes("thấm") ||
    text.includes("pin khóa")
  ) {
    return "maintenance";
  }

  return "support";
}

export function formatMinutesHHMM(totalMinutes) {
  const clamped = Math.max(0, Math.min(1440, Math.round(Number(totalMinutes) || 0)));
  const hh = Math.floor(clamped / 60);
  const mm = clamped % 60;
  return `${pad(hh)}:${pad(mm)}`;
}

export function parseMoveOutNote(reason) {
  if (reason == null) return "";
  const raw = String(reason).trim();
  if (!raw) return "";
  if (raw.startsWith("{")) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.note === "string") return parsed.note.trim();
      if (parsed && typeof parsed.reason === "string") return parsed.reason.trim();
      return "";
    } catch {
      return raw;
    }
  }
  return raw;
}

export function layoutDayEvents(events) {
  if (!Array.isArray(events) || events.length === 0) return [];
  const sorted = [...events].sort((a, b) => {
    if (a.startMinutes !== b.startMinutes) return a.startMinutes - b.startMinutes;
    return (b.endMinutes - b.startMinutes) - (a.endMinutes - a.startMinutes);
  });

  const clusters = [];
  let currentCluster = [];
  let clusterEnd = -1;

  for (const ev of sorted) {
    if (currentCluster.length === 0 || ev.startMinutes < clusterEnd) {
      currentCluster.push(ev);
      clusterEnd = Math.max(clusterEnd, ev.endMinutes);
    } else {
      clusters.push(currentCluster);
      currentCluster = [ev];
      clusterEnd = ev.endMinutes;
    }
  }
  if (currentCluster.length > 0) clusters.push(currentCluster);

  const positioned = [];
  for (const cluster of clusters) {
    const colEnds = [];
    const placed = [];
    for (const ev of cluster) {
      let col = colEnds.findIndex((endMin) => endMin <= ev.startMinutes);
      if (col === -1) {
        col = colEnds.length;
        colEnds.push(ev.endMinutes);
      } else {
        colEnds[col] = ev.endMinutes;
      }
      placed.push({ ...ev, col });
    }
    const colCount = Math.max(1, colEnds.length);
    for (const ev of placed) {
      positioned.push({ ...ev, colCount });
    }
  }
  return positioned;
}

function normalizeDateKey(raw) {
  if (!raw) return "";
  const str = String(raw).trim();
  const isoMatch = str.match(/^(\d{4}-\d{2}-\d{2})/);
  if (isoMatch) return isoMatch[1];
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) return "";
  return dayKey(d);
}

function parseClockMinutes(raw) {
  if (!raw) return null;
  const str = String(raw).trim();
  if (/^\d{2}:\d{2}/.test(str)) {
    const hh = Number(str.slice(0, 2));
    const mm = Number(str.slice(3, 5));
    if (Number.isFinite(hh) && Number.isFinite(mm)) {
      return Math.max(0, Math.min(1380, hh * 60 + mm));
    }
  }
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) return null;
  return d.getHours() * 60 + d.getMinutes();
}

function extractUnitCode(task, linkedTicket) {
  if (linkedTicket?.unitCode) return String(linkedTicket.unitCode).trim();
  if (task?.unitCode) return String(task.unitCode).trim();
  const text = `${task?.title || ""} ${linkedTicket?.subject || ""} ${linkedTicket?.description || ""}`;
  const cleaned = text.replace(/#?(?:TCK|RSV|AGR)-[A-Z0-9-]+/gi, " ");
  const mockMatch = cleaned.match(/\bMOCK-[A-Z0-9-]+\b/i);
  if (mockMatch) return mockMatch[0].toUpperCase();
  const unitMatch = cleaned.match(/\b([A-Z]{1,4}-?\d{2,4}[A-Z]?)\b/);
  return unitMatch ? unitMatch[1] : "";
}

function matchTicketForTask(task, ticketsById, ticketsByNo) {
  if (task?.ticketId != null && ticketsById.has(Number(task.ticketId))) {
    return ticketsById.get(Number(task.ticketId));
  }
  const match = String(task?.title || "").match(/#([A-Z0-9-]+)/i);
  if (match && ticketsByNo.has(match[1].toUpperCase())) {
    return ticketsByNo.get(match[1].toUpperCase());
  }
  return null;
}

export function buildCalendarEvents({
  weekStart,
  tasks = [],
  reservations = [],
  moveOuts = [],
  tickets = [],
}) {
  const days = weekDays(weekStart);
  const validKeys = new Set(days.map(dayKey));
  const rawByDay = Object.fromEntries(days.map((d) => [dayKey(d), []]));

  const ticketsById = new Map();
  const ticketsByNo = new Map();
  for (const tk of tickets || []) {
    if (tk?.id != null) ticketsById.set(Number(tk.id), tk);
    if (tk?.ticketNo) ticketsByNo.set(String(tk.ticketNo).toUpperCase(), tk);
  }
  const linkedTicketIds = new Set();

  // 1. Tasks (exclude inspection auto-tasks if moveOuts also exist? Keep tasks linked to tickets/units and operational tasks)
  for (const task of tasks || []) {
    const rawTime = task?.dueAt || task?.createdAt;
    if (!rawTime) continue;
    const d = new Date(rawTime);
    if (Number.isNaN(d.getTime())) continue;
    const k = dayKey(d);
    if (!validKeys.has(k)) continue;

    const linkedTicket = matchTicketForTask(task, ticketsById, ticketsByNo);
    if (linkedTicket?.id != null) linkedTicketIds.add(Number(linkedTicket.id));

    const startMinutes = Math.max(0, Math.min(1380, d.getHours() * 60 + d.getMinutes()));
    const endMinutes = Math.min(1440, startMinutes + 60);
    const jobType = classifyCalendarJobType(task, linkedTicket);
    const unitCode = task.maintenanceLocation || extractUnitCode(task, linkedTicket);

    rawByDay[k].push({
      id: `task-${task.id}`,
      sourceType: "task",
      jobType,
      dayKey: k,
      startMinutes,
      endMinutes,
      timeLabel: `${formatMinutesHHMM(startMinutes)} – ${formatMinutesHHMM(endMinutes)}`,
      isEstimatedTime: false,
      unitCode,
      title: String(task.title || "").replace(/^\[UI-MOCK\]\s*/i, ""),
      status: task.status || "todo",
      task,
      ticket: linkedTicket,
    });
  }

  // 2. Reservations (check-in / handover)
  const resSlotCountByDay = {};
  for (const rsv of reservations || []) {
    const k = normalizeDateKey(rsv?.startDate);
    if (!k || !validKeys.has(k)) continue;

    const explicitMin = parseClockMinutes(rsv?.expectedArrivalTime || rsv?.scheduledAt || rsv?.checkInAt);
    let startMinutes = explicitMin;
    let isEstimatedTime = false;
    if (startMinutes == null) {
      isEstimatedTime = true;
      const baseMin = 540; // 09:00
      const offsetIndex = resSlotCountByDay[k] || 0;
      resSlotCountByDay[k] = offsetIndex + 1;
      startMinutes = Math.min(1380, baseMin + offsetIndex * 60);
    }
    const endMinutes = Math.min(1440, startMinutes + 60);

    rawByDay[k].push({
      id: `rsv-${rsv.reservationId}`,
      sourceType: "reservation",
      jobType: "handover",
      dayKey: k,
      startMinutes,
      endMinutes,
      timeLabel: `${formatMinutesHHMM(startMinutes)} – ${formatMinutesHHMM(endMinutes)}`,
      isEstimatedTime,
      unitCode: rsv.assignedUnitCode || "",
      title: rsv.customerName || rsv.reservationCode || "",
      status: rsv.status || "confirmed",
      reservation: rsv,
    });
  }

  // 3. Move-outs (trả kho & nghiệm thu)
  const moveOutSlotCountByDay = {};
  for (const mo of moveOuts || []) {
    const k = normalizeDateKey(mo?.requestedMoveOutDate);
    if (!k || !validKeys.has(k)) continue;
    const offsetIndex = moveOutSlotCountByDay[k] || 0;
    moveOutSlotCountByDay[k] = offsetIndex + 1;
    const startMinutes = Math.min(1380, 840 + offsetIndex * 60); // 14:00+
    const endMinutes = Math.min(1440, startMinutes + 60);

    rawByDay[k].push({
      id: `moveout-${mo.id}`,
      sourceType: "moveout",
      jobType: "moveout",
      dayKey: k,
      startMinutes,
      endMinutes,
      timeLabel: `${formatMinutesHHMM(startMinutes)} – ${formatMinutesHHMM(endMinutes)}`,
      isEstimatedTime: true,
      unitCode: mo.unitCode || "",
      title: mo.customerName || mo.agreementNo || "",
      status: mo.status || "inspection_pending",
      moveOut: mo,
    });
  }

  // 4. Unlinked assigned tickets in this week
  for (const tk of tickets || []) {
    if (tk?.id != null && linkedTicketIds.has(Number(tk.id))) continue;
    const d = new Date(tk?.createdAt);
    if (Number.isNaN(d.getTime())) continue;
    const k = dayKey(d);
    if (!validKeys.has(k)) continue;

    const startMinutes = Math.max(0, Math.min(1380, d.getHours() * 60 + d.getMinutes()));
    const endMinutes = Math.min(1440, startMinutes + 60);
    const jobType = classifyCalendarJobType(null, tk);

    rawByDay[k].push({
      id: `ticket-${tk.id}`,
      sourceType: "ticket",
      jobType,
      dayKey: k,
      startMinutes,
      endMinutes,
      timeLabel: `${formatMinutesHHMM(startMinutes)} – ${formatMinutesHHMM(endMinutes)}`,
      isEstimatedTime: false,
      unitCode: tk.unitCode || "",
      title: tk.subject || `#${tk.ticketNo}`,
      status: tk.status || "assigned",
      ticket: tk,
    });
  }

  const eventsByDay = {};
  let totalEvents = 0;
  for (const d of days) {
    const k = dayKey(d);
    const placed = layoutDayEvents(rawByDay[k]);
    eventsByDay[k] = placed;
    totalEvents += placed.length;
  }

  return { eventsByDay, totalEvents };
}
