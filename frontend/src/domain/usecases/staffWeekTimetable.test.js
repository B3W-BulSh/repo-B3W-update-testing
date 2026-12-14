import test from "node:test";
import assert from "node:assert/strict";
import {
  startOfWeek,
  weekDays,
  dayKey,
  isoWeekNumber,
  classifyCalendarJobType,
  layoutDayEvents,
  buildCalendarEvents,
} from "./staffWeekTimetable.js";

test("week starts on Monday and has 7 days", () => {
  const start = startOfWeek(new Date(2026, 11, 8)); // Tue 08/12/2026
  assert.equal(dayKey(start), "2026-12-07");
  const days = weekDays(start).map(dayKey);
  assert.equal(days.length, 7);
  assert.equal(days[6], "2026-12-13");
  assert.equal(dayKey(startOfWeek(new Date(2026, 11, 13))), "2026-12-07"); // Sunday stays in same week
  assert.equal(isoWeekNumber(new Date(2026, 11, 8)), 50);
});

test("classifyCalendarJobType separates cleaning, handover, moveout, maintenance, and support", () => {
  assert.equal(classifyCalendarJobType({ taskType: "other", title: "Vệ sinh sàn ô MOCK-CLN-01" }), "cleaning");
  assert.equal(classifyCalendarJobType({ taskType: "check_in", title: "Chuẩn bị bàn giao ca chiều" }), "handover");
  assert.equal(classifyCalendarJobType({ taskType: "inspection", title: "Nghiệm thu trả kho" }), "moveout");
  assert.equal(classifyCalendarJobType({ taskType: "maintenance", title: "Thay pin khóa" }, { category: "maintenance" }), "maintenance");
  assert.equal(classifyCalendarJobType({ taskType: "support", title: "Hỗ trợ khách mở cổng" }), "support");
});

test("layoutDayEvents places overlapping events side-by-side and non-overlapping events full width", () => {
  const placed = layoutDayEvents([
    { id: "a", startMinutes: 540, endMinutes: 600 },
    { id: "b", startMinutes: 570, endMinutes: 630 },
    { id: "c", startMinutes: 720, endMinutes: 780 },
  ]);
  const a = placed.find((e) => e.id === "a");
  const b = placed.find((e) => e.id === "b");
  const c = placed.find((e) => e.id === "c");
  assert.equal(a.colCount, 2);
  assert.equal(b.colCount, 2);
  assert.notEqual(a.col, b.col);
  assert.equal(c.colCount, 1);
  assert.equal(c.col, 0);
});

test("buildCalendarEvents maps tasks with ticket unitCode, reservations, and move-outs", () => {
  const ws = startOfWeek(new Date(2026, 11, 14));
  const dueLocal = new Date(2026, 11, 14, 10, 30, 0);
  const { eventsByDay, totalEvents } = buildCalendarEvents({
    weekStart: ws,
    tasks: [
      { id: 10, ticketId: 50, taskType: "other", title: "[UI-MOCK] Vệ sinh sàn #TCK-MOCK-004", dueAt: dueLocal.toISOString(), status: "todo" },
    ],
    tickets: [
      { id: 50, ticketNo: "TCK-MOCK-004", unitCode: "MOCK-CLN-01", category: "unit", subject: "Vệ sinh" },
    ],
    reservations: [
      { reservationId: 21, reservationCode: "RSV-MOCK-UI-001", assignedUnitCode: "MOCK-RSV-01", customerName: "Nguyen Minh Anh", startDate: "2026-12-14", status: "confirmed" },
    ],
    moveOuts: [
      { id: 31, agreementNo: "AGR-MOCK-UI-002", unitCode: "MOCK-INSP-01", customerName: "Tran Gia Binh", requestedMoveOutDate: "2026-12-14", status: "inspection_pending" },
    ],
  });

  const dayEvents = eventsByDay["2026-12-14"];
  assert.equal(totalEvents, 3);
  assert.equal(dayEvents.length, 3);

  const cleaning = dayEvents.find((e) => e.sourceType === "task");
  assert.equal(cleaning.jobType, "cleaning");
  assert.equal(cleaning.unitCode, "MOCK-CLN-01");
  assert.equal(cleaning.timeLabel, "10:30 – 11:30");

  const handover = dayEvents.find((e) => e.sourceType === "reservation");
  assert.equal(handover.jobType, "handover");
  assert.equal(handover.unitCode, "MOCK-RSV-01");
  assert.equal(handover.timeLabel, "09:00 – 10:00");

  const moveout = dayEvents.find((e) => e.sourceType === "moveout");
  assert.equal(moveout.jobType, "moveout");
  assert.equal(moveout.unitCode, "MOCK-INSP-01");
  assert.equal(moveout.timeLabel, "14:00 – 15:00");
});

test("reservations without an arrival time get 09:00 estimates spaced 60 minutes, with no shift input", () => {
  const ws = startOfWeek(new Date(2026, 11, 14));
  const { eventsByDay } = buildCalendarEvents({
    weekStart: ws,
    reservations: [
      { reservationId: 1, startDate: "2026-12-15", status: "confirmed" },
      { reservationId: 2, startDate: "2026-12-15", status: "confirmed" },
      { reservationId: 3, startDate: "2026-12-15", expectedArrivalTime: "14:30", status: "confirmed" },
    ],
  });
  const byId = Object.fromEntries(eventsByDay["2026-12-15"].map((e) => [e.id, e]));
  assert.equal(byId["rsv-1"].timeLabel, "09:00 – 10:00");
  assert.equal(byId["rsv-1"].isEstimatedTime, true);
  assert.equal(byId["rsv-2"].timeLabel, "10:00 – 11:00");
  assert.equal(byId["rsv-3"].timeLabel, "14:30 – 15:30");
  assert.equal(byId["rsv-3"].isEstimatedTime, false);
});

test("buildCalendarEvents no longer returns shift bands", () => {
  const result = buildCalendarEvents({ weekStart: startOfWeek(new Date(2026, 11, 14)) });
  assert.equal("shiftsByDay" in result, false);
  assert.equal(result.totalEvents, 0);
});
