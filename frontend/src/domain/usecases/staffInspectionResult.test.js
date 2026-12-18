import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeInspectionSubmitResult,
  getInspectionPayoutBadgeKind,
} from "./staffInspectionResult.js";

test("#314: StaffInspectionResultDto with extraPenalty > 0 maps to over-deposit penalty and awaiting_penalty_payment", () => {
  const apiResult = {
    inspectionId: 10,
    agreementId: 3,
    damageCost: 3000,
    depositAmount: 2000,
    refundAmount: 0,
    extraPenalty: 1000,
  };

  const normalized = normalizeInspectionSubmitResult(apiResult);
  assert.deepEqual(normalized, {
    refundAmount: 0,
    penaltyAmount: 1000,
    damageCost: 3000,
    hasDamage: true,
  });
  assert.equal(
    getInspectionPayoutBadgeKind({ ...normalized, refundMethod: "bank_transfer" }),
    "awaiting_penalty_payment"
  );
});

test("#314: StaffInspectionResultDto with damageCost > 0 and extraPenalty = 0 maps to partial refund and pending_transfer", () => {
  const apiResult = {
    inspectionId: 11,
    agreementId: 4,
    damageCost: 500,
    depositAmount: 2000,
    refundAmount: 1500,
    extraPenalty: 0,
  };

  const normalized = normalizeInspectionSubmitResult(apiResult);
  assert.deepEqual(normalized, {
    refundAmount: 1500,
    penaltyAmount: 0,
    damageCost: 500,
    hasDamage: true,
  });
  assert.equal(
    getInspectionPayoutBadgeKind({ ...normalized, refundMethod: "bank_transfer" }),
    "pending_transfer"
  );
});

test("#314: zero refund and zero penalty shows no payout badge", () => {
  const apiResult = {
    damageCost: 2000,
    depositAmount: 2000,
    refundAmount: 0,
    extraPenalty: 0,
  };

  const normalized = normalizeInspectionSubmitResult(apiResult);
  assert.equal(normalized.hasDamage, true);
  assert.equal(normalized.penaltyAmount, 0);
  assert.equal(normalized.refundAmount, 0);
  assert.equal(
    getInspectionPayoutBadgeKind({ ...normalized, refundMethod: "bank_transfer" }),
    null
  );
});

test("#314: intact unit with cash refund returns cash_paid and hasDamage=false", () => {
  const normalized = normalizeInspectionSubmitResult({
    damageCost: 0,
    refundAmount: 2000,
    extraPenalty: 0,
  });
  assert.equal(normalized.hasDamage, false);
  assert.equal(
    getInspectionPayoutBadgeKind({ ...normalized, refundMethod: "cash" }),
    "cash_paid"
  );
});
