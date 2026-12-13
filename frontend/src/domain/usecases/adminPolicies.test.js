import test from "node:test";
import assert from "node:assert/strict";
import {
  APPLIED_POLICY_TYPES,
  DEFAULT_POLICY_CONTENT,
  canActivatePolicy,
  canReusePolicy,
  formatPolicyDate,
  policyRangeLabel,
  policyStateLabel,
} from "./adminPolicies.js";

test("policyRangeLabel treats validTo as exclusive (last day is the day before)", () => {
  assert.equal(policyRangeLabel("2026-12-13", "2026-12-14"), "13/12/2026 → hết ngày 13/12/2026");
  assert.equal(policyRangeLabel("2026-01-01", "2026-03-01"), "01/01/2026 → hết ngày 28/02/2026");
  assert.equal(policyRangeLabel("2026-12-31", "2027-01-01"), "31/12/2026 → hết ngày 31/12/2026");
  assert.equal(policyRangeLabel("2026-12-13", null), "Từ 13/12/2026, đến khi có phiên bản mới");
});

test("formatPolicyDate ignores bad input", () => {
  assert.equal(formatPolicyDate("2026-12-05"), "05/12/2026");
  assert.equal(formatPolicyDate(""), "");
  assert.equal(formatPolicyDate(undefined), "");
});

test("policyStateLabel maps backend states", () => {
  assert.equal(policyStateLabel({ state: "active" }).label, "Đang áp dụng");
  assert.equal(policyStateLabel({ state: "scheduled" }).label, "Hẹn áp dụng");
  assert.equal(policyStateLabel({ state: "expired" }).label, "Hết hiệu lực");
  assert.equal(policyStateLabel({}).label, "Hết hiệu lực");
});

test("only scheduled versions of applied types can be activated; only expired ones reused", () => {
  assert.equal(canActivatePolicy({ isApplied: true, state: "scheduled" }), true);
  assert.equal(canActivatePolicy({ isApplied: true, state: "active" }), false);
  assert.equal(canActivatePolicy({ isApplied: true, state: "expired" }), false);
  assert.equal(canActivatePolicy({ isApplied: false, state: "scheduled" }), false);
  assert.equal(canReusePolicy({ isApplied: true, state: "expired" }), true);
  assert.equal(canReusePolicy({ isApplied: false, state: "expired" }), false);
  assert.equal(canReusePolicy({ isApplied: true, state: "active" }), false);
});

test("every applied type has default content that is a JSON object", () => {
  assert.deepEqual(APPLIED_POLICY_TYPES, ["overdue", "rental_terms", "renewal", "deposit", "cancellation"]);
  for (const type of APPLIED_POLICY_TYPES) {
    const parsed = JSON.parse(DEFAULT_POLICY_CONTENT[type]);
    assert.equal(typeof parsed, "object");
  }
});
