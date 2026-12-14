// Pure helpers for the staff weekly timetable (FAP-style grid: rows = shift types, columns = Mon..Sun).
// Shift times from /staff/shifts are local wall-clock times stored as UTC (same as StaffShiftSchedule),
// so dates and hours are read with the UTC getters.

export const SHIFT_KINDS = ["morning", "afternoon", "night", "full"];

export const SHIFT_KIND_INFO = {
  morning: { vi: "Ca sáng", en: "Morning shift", hours: "06:00 – 14:00" },
  afternoon: { vi: "Ca chiều", en: "Afternoon shift", hours: "14:00 – 22:00" },
  night: { vi: "Ca đêm", en: "Night shift", hours: "22:00 – 06:00" },
  full: { vi: "Ca 24h", en: "24h shift", hours: "08:00 – 08:00" },
};

const pad = (n) => String(n).padStart(2, "0");

export function dayKey(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function utcDayKey(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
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

export function classifyShift(shift) {
  const name = String(shift?.shiftName || "").toLowerCase();
  if (name.includes("24")) return "full";
  if (name.includes("morning") || name.includes("sáng")) return "morning";
  if (name.includes("afternoon") || name.includes("chiều")) return "afternoon";
  if (name.includes("night") || name.includes("đêm") || name.includes("tối")) return "night";
  const start = new Date(shift?.startsAt);
  const end = new Date(shift?.endsAt);
  if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime()) && end - start >= 20 * 3600000) return "full";
  const hour = Number.isNaN(start.getTime()) ? 8 : start.getUTCHours();
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 20) return "afternoon";
  return "night";
}

export function shiftStatus(shift, now = new Date()) {
  // Wall-clock "now" expressed in the same UTC-as-local convention as the shift times.
  const nowAsUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours(), now.getMinutes());
  const start = new Date(shift?.startsAt).getTime();
  const end = new Date(shift?.endsAt).getTime();
  if (Number.isNaN(start) || Number.isNaN(end)) return "upcoming";
  if (nowAsUtc >= end) return "past";
  if (nowAsUtc >= start) return "current";
  return "upcoming";
}

// grid[kind][dayKey] = [shift, ...] for the 7 days of the week.
export function buildWeekGrid(shifts, weekStart) {
  const keys = new Set(weekDays(weekStart).map(dayKey));
  const grid = Object.fromEntries(SHIFT_KINDS.map((k) => [k, {}]));
  let count = 0;
  let minutes = 0;
  for (const s of shifts || []) {
    const k = utcDayKey(s?.startsAt);
    if (!keys.has(k)) continue;
    const kind = classifyShift(s);
    (grid[kind][k] ||= []).push(s);
    count += 1;
    const span = new Date(s.endsAt) - new Date(s.startsAt);
    if (Number.isFinite(span) && span > 0) minutes += Math.round(span / 60000);
  }
  return { grid, count, hours: Math.round(minutes / 60) };
}

export function formatShiftTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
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

export function buildShiftBandsByDay(shifts, weekStart) {
  const days = weekDays(weekStart);
  const bandsByDay = Object.fromEntries(days.map((d) => [dayKey(d), []]));

  for (const s of shifts || []) {
    const start = new Date(s?.startsAt);
    const end = new Date(s?.endsAt);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) continue;

    const startKey = utcDayKey(s.startsAt);
    const endKey = utcDayKey(s.endsAt);
    const startMin = start.getUTCHours() * 60 + start.getUTCMinutes();
    const endMin = end.getUTCHours() * 60 + end.getUTCMinutes();
    const kind = classifyShift(s);
    const timeLabel = `${formatShiftTime(s.startsAt)} – ${formatShiftTime(s.endsAt)}`;
    const crossesDay = endKey !== startKey && end > start;

    if (crossesDay) {
      if (bandsByDay[startKey]) {
        bandsByDay[startKey].push({
          shiftId: s.shiftId,
          kind,
          startMinutes: startMin,
          endMinutes: 1440,
          timeLabel,
          shift: s,
        });
      }
      const nextDate = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + 1));
      const nextKey = `${nextDate.getUTCFullYear()}-${pad(nextDate.getUTCMonth() + 1)}-${pad(nextDate.getUTCDate())}`;
      if (bandsByDay[nextKey] && endMin > 0) {
        bandsByDay[nextKey].push({
          shiftId: s.shiftId,
          kind,
          startMinutes: 0,
          endMinutes: endMin,
          timeLabel,
          shift: s,
        });
      }
    } else if (bandsByDay[startKey]) {
      const clampedEnd = Math.max(startMin + 30, Math.min(1440, endMin || 1440));
      bandsByDay[startKey].push({
        shiftId: s.shiftId,
        kind,
        startMinutes: startMin,
        endMinutes: clampedEnd,
        timeLabel,
        shift: s,
      });
    }
  }

  for (const key of Object.keys(bandsByDay)) {
    bandsByDay[key].sort((a, b) => a.startMinutes - b.startMinutes);
  }
  return bandsByDay;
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
  shifts = [],
  tasks = [],
  reservations = [],
  moveOuts = [],
  tickets = [],
}) {
  const days = weekDays(weekStart);
  const validKeys = new Set(days.map(dayKey));
  const shiftsByDay = buildShiftBandsByDay(shifts, weekStart);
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
    const unitCode = extractUnitCode(task, linkedTicket);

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
      const dayShift = (shiftsByDay[k] || [])[0];
      const baseMin = dayShift && dayShift.startMinutes > 540
        ? Math.min(1260, dayShift.startMinutes + 60)
        : 540;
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

  return { eventsByDay, shiftsByDay, totalEvents };
}
