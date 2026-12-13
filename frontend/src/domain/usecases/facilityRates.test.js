import test from "node:test";
import assert from "node:assert/strict";
import { buildReplaceRatePayload, rateErrorText, rateRangeLabel, rateState } from "./facilityRates.js";

const today = "2026-12-13";
const form = { unitTypeId: "1", monthlyRate: "1000000", depositAmount: "", bookingFee: "50000", validFrom: "2026-12-14" };

test("rateState treats validTo as exclusive", () => {
  assert.equal(rateState({ validFrom: "2026-01-01", validTo: null }, today), "active");
  assert.equal(rateState({ validFrom: "2026-01-01", validTo: "2026-12-14" }, today), "active");
  assert.equal(rateState({ validFrom: "2026-01-01", validTo: "2026-12-13" }, today), "expired");
  assert.equal(rateState({ validFrom: "2026-12-14", validTo: null }, today), "scheduled");
  assert.equal(rateState({ validFrom: "2026-12-13T00:00:00", validTo: null }, today), "active");
});

test("rateRangeLabel shows the last day in effect", () => {
  assert.equal(rateRangeLabel("2026-01-01", "2026-12-14"), "01/01/2026 → hết ngày 13/12/2026");
  assert.equal(rateRangeLabel("2026-01-01", "2026-03-01"), "01/01/2026 → hết ngày 28/02/2026");
  assert.equal(rateRangeLabel("2026-12-14", null), "Từ 14/12/2026, đến khi có giá mới");
});

test("buildReplaceRatePayload sends one replacing version; empty deposit means the deposit policy", () => {
  const { payload, error } = buildReplaceRatePayload(form, { facilityId: 2, today });
  assert.equal(error, undefined);
  assert.deepEqual(payload, {
    facilityId: 2, unitTypeId: 1, monthlyRate: 1000000, depositAmount: null, bookingFee: 50000,
    validFrom: "2026-12-14", replaceCurrentRate: true,
  });
  assert.equal(buildReplaceRatePayload({ ...form, depositAmount: "750000" }, { facilityId: 2, today }).payload.depositAmount, 750000);
  assert.equal(buildReplaceRatePayload({ ...form, validFrom: today }, { facilityId: 2, today }).payload.validFrom, today);
  assert.equal(buildReplaceRatePayload({ ...form, bookingFee: "" }, { facilityId: 2, today }).payload.bookingFee, 0);
});

test("buildReplaceRatePayload rejects bad input before calling the API", () => {
  const err = (patch, ctx = { facilityId: 2, today }) => buildReplaceRatePayload({ ...form, ...patch }, ctx).error;
  assert.match(err({}, { facilityId: null, today }), /cơ sở/);
  assert.match(err({ unitTypeId: "" }), /loại kho/);
  assert.match(err({ monthlyRate: "0" }), /lớn hơn 0/);
  assert.match(err({ monthlyRate: "abc" }), /lớn hơn 0/);
  assert.match(err({ depositAmount: "-1" }), /không được âm/);
  assert.match(err({ bookingFee: "-5" }), /không được âm/);
  assert.match(err({ validFrom: "" }), /ngày bắt đầu/);
  assert.match(err({ validFrom: "2026-12-12" }), /từ hôm nay/);
});

test("rateErrorText translates the backend codes and falls back to the server message", () => {
  const apiError = (errorCode, message) => ({ status: 409, message, raw: { errorCode, message } });
  assert.match(rateErrorText(apiError("Operations.PriceOutsideRange", "x")), /khung giá/);
  assert.match(rateErrorText(apiError("Operations.RateInUse", "x")), /đơn đặt kho/);
  assert.match(rateErrorText(apiError("Operations.RateOverlap", "x")), /giá hẹn/);
  assert.equal(rateErrorText(apiError("Other.Code", "Server said no")), "Server said no");
  assert.equal(rateErrorText({}, "fallback"), "fallback");
});
