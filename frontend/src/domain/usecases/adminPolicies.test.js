import test from "node:test";
import assert from "node:assert/strict";
import {
  APPLIED_POLICY_TYPES,
  DEFAULT_POLICY_CONTENT,
  canActivatePolicy,
  canReusePolicy,
  formatPolicyContentItems,
  formatPolicyDate,
  parsePolicyFormValues,
  policyRangeLabel,
  policyStateLabel,
  serializePolicyFormValues,
  validatePolicyFormValues,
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
  assert.deepEqual(APPLIED_POLICY_TYPES, ["overdue", "rental_terms", "renewal", "deposit", "cancellation", "insurance"]);
  for (const type of APPLIED_POLICY_TYPES) {
    const parsed = JSON.parse(DEFAULT_POLICY_CONTENT[type]);
    assert.equal(typeof parsed, "object");
  }
});

test("parsePolicyFormValues and serializePolicyFormValues round-trip all policy types", () => {
  const deposit = parsePolicyFormValues("deposit", '{"deposit_months":2}');
  assert.equal(deposit.deposit_months, 2);
  assert.equal(serializePolicyFormValues("deposit", deposit), '{"deposit_months":2}');

  const cancel = parsePolicyFormValues("cancellation", '{"full_refund_min_days":7,"partial_refund_min_days":2,"partial_refund_percent":40}');
  assert.equal(cancel.full_refund_min_days, 7);
  assert.equal(cancel.partial_refund_min_days, 2);
  assert.equal(cancel.partial_refund_percent, 40);
  assert.equal(
    serializePolicyFormValues("cancellation", cancel),
    '{"full_refund_min_days":7,"partial_refund_min_days":2,"partial_refund_percent":40}',
  );

  const renewal = parsePolicyFormValues("renewal", '{"invoice_days_before_expiry":10,"min_months":2,"max_months":6}');
  assert.equal(renewal.invoice_days_before_expiry, 10);
  assert.equal(renewal.min_months, 2);
  assert.equal(renewal.max_months, 6);

  const overdue = parsePolicyFormValues("overdue", '{"grace_days":5,"default_after_days":45}');
  assert.equal(overdue.grace_days, 5);
  assert.equal(overdue.default_after_days, 45);
});

test("validatePolicyFormValues enforces FR-4-06 bounds", () => {
  assert.notEqual(validatePolicyFormValues("deposit", { deposit_months: 4 }), "");
  assert.equal(validatePolicyFormValues("deposit", { deposit_months: 2 }), "");
  assert.notEqual(validatePolicyFormValues("cancellation", { full_refund_min_days: 2, partial_refund_min_days: 5, partial_refund_percent: 50 }), "");
  assert.notEqual(validatePolicyFormValues("renewal", { invoice_days_before_expiry: 7, min_months: 6, max_months: 3 }), "");
  assert.notEqual(validatePolicyFormValues("overdue", { grace_days: 40, default_after_days: 30 }), "");
});

test("formatPolicyContentItems formats policy JSON into readable Vietnamese and English", () => {
  const overdueVi = formatPolicyContentItems(
    "overdue",
    '{"grace_days":0,"late_fee_from_day":1,"suspend_access_from_day":1,"default_after_days":30}',
    "vi",
  );
  assert.deepEqual(overdueVi, [
    { label: "Số ngày ân hạn", value: "0 ngày" },
    { label: "Tính phí trễ hạn từ", value: "Ngày thứ 1" },
    { label: "Tạm khóa ra vào từ", value: "Ngày thứ 1" },
    { label: "Chuyển nợ xấu sau", value: "30 ngày" },
  ]);

  const overdueEn = formatPolicyContentItems(
    "overdue",
    '{"grace_days":1,"late_fee_from_day":2,"default_after_days":30}',
    "en",
  );
  assert.deepEqual(overdueEn, [
    { label: "Grace period", value: "1 day" },
    { label: "Late fee starts", value: "Day 2" },
    { label: "Default after", value: "30 days" },
  ]);

  const depositVi = formatPolicyContentItems("deposit", '{"refund_after_checkout":1,"manager_approval":0}', "vi");
  assert.deepEqual(depositVi, [
    { label: "Hoàn cọc sau trả kho", value: "Có" },
    { label: "Cần quản lý duyệt", value: "Không" },
  ]);

  const rentalEn = formatPolicyContentItems("rental_terms", '{"minimum_months":1,"billing_cycle":"monthly"}', "en");
  assert.deepEqual(rentalEn, [
    { label: "Minimum rental", value: "1 month" },
    { label: "Billing cycle", value: "Monthly" },
  ]);

  const cancelVi = formatPolicyContentItems("cancellation", '{"full_refund_min_days":3,"partial_refund_min_days":1,"partial_refund_percent":50}', "vi");
  assert.deepEqual(cancelVi, [
    { label: "Báo trước hoàn 100%", value: "≥ 3 ngày" },
    { label: "Báo trước hoàn một phần", value: "≥ 1 ngày" },
    { label: "Tỷ lệ hoàn một phần", value: "50%" },
  ]);

  const insEn = formatPolicyContentItems(
    "insurance",
    '{"plans":[{"code":"BASIC","label":"Cơ bản","monthlyFee":0,"coverCap":100000},{"code":"CUSTOM","label":"Custom Plan","monthlyFee":5000,"coverCap":1000000}]}',
    "en",
  );
  assert.deepEqual(insEn, [
    { label: "Basic (BASIC)", value: "Free · Up to 100,000 VND" },
    { label: "Custom Plan (CUSTOM)", value: "5,000 VND/month · Up to 1,000,000 VND" },
  ]);

  assert.deepEqual(formatPolicyContentItems("rental_terms", "Plain text policy", "en"), [{ value: "Plain text policy" }]);
  assert.deepEqual(formatPolicyContentItems("deposit", "", "vi"), [{ value: "Không có nội dung" }]);
  assert.deepEqual(formatPolicyContentItems("move_out", '{"custom_flag":true}', "en"), [{ label: "Custom flag", value: "Yes" }]);
});
