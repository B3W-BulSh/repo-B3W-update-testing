import test from "node:test";
import assert from "node:assert/strict";
import {
  startOfWeek,
  weekDays,
  dayKey,
  isoWeekNumber,
  classifyShift,
  shiftStatus,
  buildWeekGrid,
  formatShiftTime,
  classifyCalendarJobType,
  buildShiftBandsByDay,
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

test("shift kind comes from the template name, then from the start hour", () => {
  assert.equal(classifyShift({ shiftName: "Morning Shift" }), "morning");
  assert.equal(classifyShift({ shiftName: "Afternoon Shift" }), "afternoon");
  assert.equal(classifyShift({ shiftName: "Night Shift" }), "night");
  assert.equal(classifyShift({ shiftName: "24h Shift" }), "full");
  assert.equal(classifyShift({ shiftName: "Ca chiều" }), "afternoon");
  assert.equal(classifyShift({ shiftName: "Custom", startsAt: "2026-12-07T14:00:00Z", endsAt: "2026-12-07T22:00:00Z" }), "afternoon");
  assert.equal(classifyShift({ shiftName: "Custom", startsAt: "2026-12-07T08:00:00Z", endsAt: "2026-12-08T08:00:00Z" }), "full");
});

test("week grid places shifts by kind and day and sums hours", () => {
  const shifts = [
    { shiftId: 1, shiftName: "Afternoon Shift", startsAt: "2026-12-07T14:00:00Z", endsAt: "2026-12-07T22:00:00Z" },
    { shiftId: 2, shiftName: "Morning Shift", startsAt: "2026-12-01T06:00:00Z", endsAt: "2026-12-01T14:00:00Z" }, // previous week
  ];
  const { grid, count, hours } = buildWeekGrid(shifts, startOfWeek(new Date(2026, 11, 8)));
  assert.equal(count, 1);
  assert.equal(hours, 8);
  assert.equal(grid.afternoon["2026-12-07"].length, 1);
  assert.equal(grid.morning["2026-12-01"], undefined);
  assert.equal(formatShiftTime(shifts[0].startsAt), "14:00");
});

test("shift status compares wall-clock now with the shift window", () => {
  const s = { startsAt: "2026-12-07T14:00:00Z", endsAt: "2026-12-07T22:00:00Z" };
  assert.equal(shiftStatus(s, new Date(2026, 11, 8, 12, 0)), "past");
  assert.equal(shiftStatus(s, new Date(2026, 11, 7, 15, 0)), "current");
  assert.equal(shiftStatus(s, new Date(2026, 11, 7, 9, 0)), "upcoming");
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

test("buildShiftBandsByDay splits overnight shifts cleanly across days within 0..1440", () => {
  const ws = startOfWeek(new Date(2026, 11, 14)); // Mon 14/12/2026
  const bands = buildShiftBandsByDay(
    [{ shiftId: 99, shiftName: "Ca đêm", startsAt: "2026-12-17T22:00:00Z", endsAt: "2026-12-18T06:00:00Z" }],
    ws
  );
  assert.equal(bands["2026-12-17"].length, 1);
  assert.equal(bands["2026-12-17"][0].startMinutes, 1320);
  assert.equal(bands["2026-12-17"][0].endMinutes, 1440);
  assert.equal(bands["2026-12-18"].length, 1);
  assert.equal(bands["2026-12-18"][0].startMinutes, 0);
  assert.equal(bands["2026-12-18"][0].endMinutes, 360);
});

test("buildCalendarEvents maps tasks with ticket unitCode, reservations, and move-outs", () => {
  const ws = startOfWeek(new Date(2026, 11, 14));
  const dueLocal = new Date(2026, 11, 14, 10, 30, 0);
  const { eventsByDay, totalEvents } = buildCalendarEvents({
    weekStart: ws,
    shifts: [{ shiftId: 1, shiftName: "Ca sáng", startsAt: "2026-12-14T06:00:00Z", endsAt: "2026-12-14T14:00:00Z" }],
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
