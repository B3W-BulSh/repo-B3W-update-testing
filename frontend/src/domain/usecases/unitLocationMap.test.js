import test from "node:test";
import assert from "node:assert/strict";
import {
  ILLUSTRATIVE_UNIT_COUNT,
  ISO_CONFIG,
  buildIllustrativeSlots,
  buildCustomerSlots,
  classifyUnitLocationState,
  formatCustomerUnitName,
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
  assert.equal(formatCustomerUnitTooltip("Gobox1-COLD-C2", "vi"), "Kho của bạn · GoBox - C2-C");
  assert.equal(formatCustomerUnitTooltip("Gobox1-COLD-C2", "en"), "Your unit · GoBox - C2-C");
});

test("four map orientations keep the same unit identities, areas and valid screen coordinates", () => {
  const units = make12Units();
  const views = [0,1,2,3].map(turn => buildIllustrativeSlots(units, turn));
  assert.equal(new Set(views.map(v => v[0].centerX)).size, 4);
  for (const slots of views) {
    assert.equal(slots.find(s => s.isCustomerUnit).unitId, 28);
    assert.equal(new Set(slots.map(s => [s.u,s.v].join(","))).size, 12);
    for (const slot of slots) {
      assert.equal(slot.du * slot.dv, ISO_CONFIG.bayWidthU * ISO_CONFIG.bayDepthV);
      assert.ok(slot.centerX > 0 && slot.centerX < ISO_CONFIG.viewWidth);
      assert.ok(slot.centerY > 0 && slot.centerY < ISO_CONFIG.viewHeight);
    }
  }
  assert.equal(buildIllustrativeSlots(units.slice(0,5), 1, true).length, 5);
});

test("Manager and Customer use the same six models and positions at every turn", () => {
  const codes = ["STD-S", "STD-M", "STD-L", "FRZ-S", "FRZ-M", "FRZ-L"];
  const units = make12Units().map((unit, index) => ({...unit, unitTypeCode: codes[Math.floor(index/2)]}));
  for (let turns = 0; turns < 4; turns++) {
    const customer = buildIllustrativeSlots(units, turns);
    const manager = buildIllustrativeSlots(units.map(({unitId, unitTypeCode, unitCode}) =>
      ({unitId, unitTypeCode, unitCode})), turns, true);
    assert.deepEqual(manager.map(s => s.model), units.map(u => u.unitTypeCode));
    assert.ok(manager.every(s => !s.isCustomerUnit));
    assert.deepEqual(manager, customer.map(s => ({...s, isCustomerUnit:false})));
  }
});

test("customer unit names show brand and location without changing fallback identifiers", () => {
  assert.equal(formatCustomerUnitName("Gobox1-C2"), "GoBox - C2");
  assert.equal(formatCustomerUnitName("Gobox2-A1"), "GoBox - A1");
  assert.equal(formatCustomerUnitName("Gobox2-COLD-A1"), "GoBox - A1-C");
  assert.equal(formatCustomerUnitName("Gobox1-FRZ-B2"), "GoBox - B2-C");
  assert.equal(formatCustomerUnitName("#AGR-01"), "#AGR-01");
  assert.equal(formatCustomerUnitName("Other-B2"), "Other-B2");
});

test("customer map distinguishes frozen units while preserving original codes", () => {
  const slots = buildCustomerSlots(make12Units());
  assert.equal(slots[0].shortName, "A1");
  assert.equal(slots[6].shortName, "A1-C");
  assert.equal(slots[6].label, "GoBox - A1-C");
  assert.equal(slots[6].unitCode, "Gobox1-COLD-A1");
});
