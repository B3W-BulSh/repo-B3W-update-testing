import test from "node:test";
import assert from "node:assert/strict";
import { canLiquidateCase, isOpenDelinquencyCase } from "./managerDelinquency.js";

test("#307: liquidation opens only for an open case whose agreement is defaulted", () => {
  assert.equal(canLiquidateCase({ status: "termination_started", agreementStatus: "defaulted", canLiquidate: true }), true);
  assert.equal(canLiquidateCase({ status: "open", agreementStatus: "Defaulted", canLiquidate: true }), true);
});

test("#307: no liquidation while the agreement is only overdue or still active", () => {
  assert.equal(canLiquidateCase({ status: "open", agreementStatus: "overdue" }), false);
  assert.equal(canLiquidateCase({ status: "termination_started", agreementStatus: "overdue" }), false);
  assert.equal(canLiquidateCase({ status: "grace", agreementStatus: "active" }), false);
  assert.equal(canLiquidateCase({ status: "open" }), false);
});

test("#307: no liquidation for closed cases or missing data", () => {
  assert.equal(canLiquidateCase({ status: "cured", agreementStatus: "defaulted", canLiquidate: true }), false);
  assert.equal(canLiquidateCase({ status: "waived", agreementStatus: "defaulted", canLiquidate: true }), false);
  assert.equal(canLiquidateCase(null), false);
  assert.equal(canLiquidateCase(undefined), false);
});

test("closed cases are cured or waived, case-insensitive", () => {
  assert.equal(isOpenDelinquencyCase({ status: "open" }), true);
  assert.equal(isOpenDelinquencyCase({ status: "Cured" }), false);
  assert.equal(isOpenDelinquencyCase({ status: "waived" }), false);
  assert.equal(isOpenDelinquencyCase(null), false);
});

test("stale status or missing eligibility cannot authorize liquidation", () => {
  const item = { status: "termination_started", agreementStatus: "defaulted" };
  assert.equal(canLiquidateCase(item), false);
  assert.equal(canLiquidateCase({ ...item, canLiquidate: false }), false);
  assert.equal(canLiquidateCase({ ...item, canLiquidate: true, resolvedAt: "2026-01-01" }), false);
  assert.equal(canLiquidateCase({ ...item, canLiquidate: true, agreementStatus: "overdue" }), false);
});
