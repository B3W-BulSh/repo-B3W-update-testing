import { test } from "node:test";
import assert from "node:assert/strict";
import { feeErrorText, feePayload } from "./feeRules.js";

test("create locks late fees to daily rent and never sends id zero", () => {
  const fee = feePayload({ id: 0, code: " late ", feeType: "late_fee", ratePercent: 125, graceDays: 3 });
  assert.equal(fee.code, "LATE");
  assert.equal("id" in fee, false);
  assert.equal(fee.createOnly, true);
  assert.equal(fee.calculationMethod, "percentage");
  assert.equal(fee.ratePercent, 150);
  assert.equal(fee.graceDays, 0);
  assert.deepEqual(JSON.parse(fee.conditions), { base: "daily_rent", start_day: 1 });
});

test("edit keeps identity, scope and conditions, clears irrelevant percentage", () => {
  const fee = feePayload({ id: 7, facilityId: "3", code: "repair", feeType: "maintenance_fee",
    amount: "45000", ratePercent: 5, calculationMethod: "flat", conditions: '{"x":1}', graceDays: 0 });
  assert.equal(fee.id, 7);
  assert.equal(fee.facilityId, 3);
  assert.equal(fee.amount, 45000);
  assert.equal(fee.ratePercent, null);
  assert.equal(fee.conditions, '{"x":1}');
  assert.equal("createOnly" in fee, false);
});

test("save and toggle report localized codes rather than server text", () => {
  for (const [code, vi, en] of [
    ["FeeOverlap", "cùng mã", "overlaps"], ["FeeNotFound", "Không tìm thấy", "not found"],
    ["InvalidLateFee", "quá hạn", "overdue"], ["InvalidRequest", "chưa hợp lệ", "Invalid fee"],
  ]) {
    const error = { raw: { errorCode: "Operations." + code, message: "server" } };
    assert.ok(feeErrorText(error, "vi").includes(vi));
    assert.ok(feeErrorText(error, "en", "toggle").includes(en));
  }
  assert.match(feeErrorText({ message: "server" }, "vi", "toggle"), /đổi trạng thái/);
  assert.match(feeErrorText(null, "en"), /save/);
});

test("validation combines nested field errors", () => {
  const error = { raw: { errorCode: "Validation.Failed", errors: { "request.ValidTo": [], "$.amount": [] } } };
  assert.match(feeErrorText(error, "vi"), /Ngày kết thúc.*Số tiền/);
  assert.match(feeErrorText(error, "en"), /End date.*VND/);
});

test("status update only sends writable fields and preserves stored terms", () => {
  const stored = { id: 8, facilityId: null, code: "Late", feeType: "late_fee",
    calculationMethod: "percentage", amount: null, ratePercent: 150, graceDays: 0,
    conditions: '{"base":"daily_rent","start_day":1,"extra":true}',
    validFrom: "2026-12-01", validTo: null, isActive: true };
  const dto = { ...stored, facilityName: null, createdAt: "2026-12-01", createOnly: false };
  assert.deepEqual(feePayload(dto, { toggle: true }), { ...stored, isActive: false });
});
