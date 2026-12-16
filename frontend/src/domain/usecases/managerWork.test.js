import test from "node:test";
import assert from "node:assert/strict";
import { localDay, workForDay, workDeadline } from "./managerWork.js";

const now = Date.parse("2026-12-16T20:00:00+07:00");
test("Board includes backlog only on today's view, prioritises urgent requests and preserves progress", () => {
  const schedule = { workItems: [
    { id:1, dueAt:"2026-12-15T21:00:00+07:00" },
    { id:2, dueAt:"2026-12-16T21:00:00+07:00", status:"in_progress", urgent:true },
    { id:3, dueAt:"2026-12-17T21:00:00+07:00" },
    { id:4, dueAt:"2026-12-16T21:00:00+07:00" },
  ] };
  assert.deepEqual(workForDay(schedule, now).map(w => [w.id,w.state]), [[2,"in_progress"],[1,"overdue"],[4,"open"]]);
  assert.deepEqual(workForDay(schedule, now,"2026-12-17").map(w=>w.id), [3]);
  assert.equal(workForDay(null, now), null);
});
test("Local midnight and closing time use UTC+7 even in a different browser zone", () => {
  assert.equal(localDay("2026-12-16T17:01:00Z"), "2026-12-17");
  assert.equal(workDeadline("2026-12-16","19:30:00",now), "2026-12-17T19:30:00+07:00");
  assert.equal(workDeadline("2026-12-16","21:00:00",now), "2026-12-16T21:00:00+07:00");
});
