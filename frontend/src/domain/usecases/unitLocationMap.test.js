import test from "node:test";
import assert from "node:assert/strict";
import {
  ILLUSTRATIVE_UNIT_COUNT,
  ISO_CONFIG,
  buildCoordinateSlots,
  buildIllustrativeSlots,
  classifyUnitLocationState,
  formatCustomerUnitTooltip,
  isColdUnitCode,
  projectIso,
} from "./unitLocationMap.js";

function make12Units(highlightUnitId = 28) {
  const codes = [
    [7, "Gobox1-A1"], [8, "Gobox1-A2"], [11, "Gobox1-B1"], [12, "Gobox1-B2"],
    [15, "Gobox1-C1"], [16, "Gobox1-C2"], [19, "Gobox1-COLD-A1"], [20, "Gobox1-COLD-A2"],
    [23, "Gobox1-COLD-B1"], [24, "Gobox1-COLD-B2"], [27, "Gobox1-COLD-C1"], [28, "Gobox1-COLD-C2"],
  ];
  return codes.map(([unitId, unitCode], idx) => ({
    unitId,
    unitCode,
    rowIndex: Math.floor(idx / 4),
    colIndex: idx % 4,
    isCustomerUnit: unitId === highlightUnitId,
  }));
}

test("classifyUnitLocationState handles ready, unassigned, non-12 mismatch, duplicate IDs, and not-in-map honestly", () => {
  assert.equal(
    classifyUnitLocationState({ hasAssignedUnit: false, hasMapLayout: false, units: [] }),
    "unassigned"
  );

  assert.equal(
    classifyUnitLocationState({
      hasAssignedUnit: true,
      hasMapLayout: false,
      expectedUnitCount: 12,
      actualUnitCount: 10,
      layoutIssueCode: "unit_count_mismatch",
      units: [],
    }),
    "count_mismatch"
  );

  const dupUnits = make12Units(28).map((u, idx) => (idx === 1 ? { ...u, unitId: 7 } : u));
  assert.equal(
    classifyUnitLocationState({
      hasAssignedUnit: true,
      hasMapLayout: true,
      expectedUnitCount: 12,
      actualUnitCount: 12,
      units: dupUnits,
    }),
    "count_mismatch"
  );

  assert.equal(
    classifyUnitLocationState({
      hasAssignedUnit: true,
      hasMapLayout: false,
      expectedUnitCount: 12,
      actualUnitCount: 12,
      units: make12Units(999),
    }),
    "not_in_map"
  );

  assert.equal(
    classifyUnitLocationState({
      hasAssignedUnit: true,
      hasMapLayout: true,
      expectedUnitCount: 12,
      actualUnitCount: 12,
      units: make12Units(28),
    }),
    "ready"
  );
});

test("buildIllustrativeSlots produces 12 equal-sized isometric bays with cold classification and deterministic coordinates", () => {
  const slots = buildIllustrativeSlots(make12Units(28));
  assert.equal(slots.length, ILLUSTRATIVE_UNIT_COUNT);

  // All 12 bays share identical display dimensions (du, dv, dz)
  assert.equal(new Set(slots.map((s) => s.du)).size, 1);
  assert.equal(new Set(slots.map((s) => s.dv)).size, 1);
  assert.equal(new Set(slots.map((s) => s.dz)).size, 1);

  assert.equal(isColdUnitCode("Gobox1-A1"), false);
  assert.equal(isColdUnitCode("Gobox1-COLD-C2"), true);
  assert.equal(isColdUnitCode("V2-HCM-TD-FRZ-S-1"), true);
  assert.equal(isColdUnitCode("V2-HCM-TD-STD-S-1"), false);
  assert.equal(slots[0].isCold, false);
  assert.equal(slots[11].isCold, true);

  // Every projected bay center stays well inside the isometric SVG viewBox
  for (const s of slots) {
    assert.ok(s.centerX > 40 && s.centerX < ISO_CONFIG.viewWidth - 40);
    assert.ok(s.centerY > 40 && s.centerY < ISO_CONFIG.viewHeight - 40);
  }

  // Verify no row-to-row wall overlap: Row 1 back-top edge stays below Row 0 front-bottom edge
  const row0FrontBottom = projectIso(0, slots[0].v + slots[0].dv, 0);
  const row1BackTop = projectIso(0, slots[4].v, slots[4].dz);
  assert.ok(row1BackTop.y > row0FrontBottom.y, "Cutaway walls must not occlude front facade of row behind");
});

test("formatCustomerUnitTooltip formats Vietnamese and English labels cleanly", () => {
  assert.equal(formatCustomerUnitTooltip("Gobox1-COLD-C2", "vi"), "Kho của bạn · Gobox1-COLD-C2");
  assert.equal(formatCustomerUnitTooltip("Gobox1-COLD-C2", "en"), "Your unit · Gobox1-COLD-C2");
});

test("coordinate map supports non-12 unit counts and preserves saved x/y layout", () => {
  const units = [
    { unitId: 1, unitCode: "Gobox1-A1", x: 5, y: 5, width: 22, height: 16, isCustomerUnit: false },
    { unitId: 2, unitCode: "Gobox1-A2", x: 32, y: 5, width: 22, height: 16, isCustomerUnit: false },
    { unitId: 3, unitCode: "Gobox1-COLD-A1", x: 5, y: 26, width: 22, height: 16, isCustomerUnit: true },
  ];

  assert.equal(
    classifyUnitLocationState({
      hasAssignedUnit: true,
      hasMapLayout: true,
      isIllustrative: false,
      expectedUnitCount: 3,
      actualUnitCount: 3,
      units,
    }),
    "ready"
  );

  const { slots, viewWidth, viewHeight } = buildCoordinateSlots(units);
  assert.equal(slots.length, 3);
  assert.ok(slots[0].centerY < slots[2].centerY);
  assert.ok(slots[0].centerX < slots[1].centerX);
  for (const s of slots) {
    assert.ok(s.centerX > 0 && s.centerX < viewWidth);
    assert.ok(s.centerY > 0 && s.centerY < viewHeight);
  }
});
