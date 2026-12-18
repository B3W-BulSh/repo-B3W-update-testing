import { test } from "node:test";
import assert from "node:assert/strict";
import { blankZone, generateZone, copyZone, summarize, slotCode } from "./warehousePlan.js";
import { buildCustomerSlots } from "./unitLocationMap.js";

test("generate fills only unoccupied slots without overflow", () => {
  const published = blankZone();
  published[1] = { typeId: 4 };
  const result = generateZone(published, { 5: 2 });
  assert.equal(result.length, 12);
  assert.deepEqual(result.slice(0, 4), [5,4,5,null]);
  assert.equal(generateZone(published, { 4: 12 }), null);
  assert.equal(generateZone(published, { 5: -1 }), null);
});

test("copy keeps positions and types only, code is local", () => {
  const zone = blankZone();
  zone[7] = { id: 42, typeId: 3, status: "occupied", code: "old" };
  const result = copyZone(zone, blankZone());
  assert.equal(result[7], 3);
  assert.equal(result.filter(Boolean).length, 1);
  assert.equal(copyZone(zone, zone), null);
  assert.equal(slotCode(2, 1, 7), "GB2-Z02-08");
});

test("preview counts new units and blocks missing rates without inventing revenue", () => {
  const types = [{ id: 1, bookable: true, areaM2: 3, rate: 100 },{ id: 2, name: "L", bookable: true }];
  const plan = summarize([[1,1,2]], [[{ typeId: 1 }]], types);
  assert.deepEqual(plan, { count:3, additions:2, area:6, revenue:null, blocked:["L"] });
  assert.equal(summarize([[1,1]], [], types).revenue, 200);
});

test("customer sparse zone keeps the exact row and column", () => {
  const slots = buildCustomerSlots([{unitId: 3, unitCode:"GB1-Z02-08", rowIndex:1, colIndex:3}]);
  assert.equal(slots.length, 1);
  assert.equal(slots[0].rowIndex, 1);
  assert.equal(slots[0].colIndex, 3);
});
