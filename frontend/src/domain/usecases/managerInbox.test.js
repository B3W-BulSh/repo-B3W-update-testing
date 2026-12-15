import { test } from "node:test";
import assert from "node:assert/strict";
import {
  getTicketStage,
  bucket,
  rank,
  normalize,
  collectPages,
} from "./managerInbox.js";
test("Urgent does not authorize relocation", () => {
  const urgent = { priority: "urgent", status: "open" };
  assert.equal(getTicketStage(urgent).isSevere, false);
  assert.equal(bucket(urgent), "waiting");
  assert.ok(rank(urgent) < rank({ priority: "high" }));
  assert.equal(bucket({ ...urgent, assignedEmployeeId: 5 }), "working");
});
test("History wins over a relocation report and remains read-only", () => {
  const x = { reportResult: "Severe_Need_Relocation", assignedEmployeeId: 1 };
  assert.ok(getTicketStage(x).isSevere);
  for (const status of ["resolved", "completed", "closed", "cancelled"]) {
    assert.equal(bucket({ ...x, status }), "history");
    assert.equal(getTicketStage({ ...x, status }).isSevere, false);
  }
});
test("Search ignores Vietnamese accents", () =>
  assert.equal(normalize(" Đỗ Hồng "), "do hong"));
test("Collect every page using server page size", async () => {
  assert.deepEqual(
    await collectPages(async ({ pageNumber }) => ({
      items: [pageNumber],
      totalCount: 3,
      pageSize: 1,
    })),
    [1, 2, 3],
  );
  assert.deepEqual(await collectPages(async () => [123]), [123]);
  await assert.rejects(collectPages(async () => null));
});
