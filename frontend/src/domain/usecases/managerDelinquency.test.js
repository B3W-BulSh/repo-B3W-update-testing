import test from "node:test";
import assert from "node:assert/strict";
import { canLiquidateCase, isOpenDelinquencyCase } from "./managerDelinquency.js";

test("#307: liquidation opens only for an open case whose agreement is defaulted", () => {
  assert.equal(canLiquidateCase({ status: "termination_started", agreementStatus: "defaulted" }), true);
  assert.equal(canLiquidateCase({ status: "open", agreementStatus: "Defaulted" }), true);
});

test("#307: no liquidation while the agreement is only overdue or still active", () => {
  assert.equal(canLiquidateCase({ status: "open", agreementStatus: "overdue" }), false);
  assert.equal(canLiquidateCase({ status: "termination_started", agreementStatus: "overdue" }), false);
  assert.equal(canLiquidateCase({ status: "grace", agreementStatus: "active" }), false);
  assert.equal(canLiquidateCase({ status: "open" }), false);
});

test("#307: no liquidation for closed cases or missing data", () => {
  assert.equal(canLiquidateCase({ status: "cured", agreementStatus: "defaulted" }), false);
  assert.equal(canLiquidateCase({ status: "waived", agreementStatus: "defaulted" }), false);
  assert.equal(canLiquidateCase(null), false);
  assert.equal(canLiquidateCase(undefined), false);
});

test("closed cases are cured or waived, case-insensitive", () => {
  assert.equal(isOpenDelinquencyCase({ status: "open" }), true);
  assert.equal(isOpenDelinquencyCase({ status: "Cured" }), false);
  assert.equal(isOpenDelinquencyCase({ status: "waived" }), false);
  assert.equal(isOpenDelinquencyCase(null), false);
});
