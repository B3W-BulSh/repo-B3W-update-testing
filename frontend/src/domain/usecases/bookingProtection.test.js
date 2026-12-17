import test from "node:test";
import assert from "node:assert/strict";
import { insurancePlans, coverageOptions } from "./bookingProtection.js";

test("catalog fees, eligibility and maximum use the same effective policy", () => {
  const plans = insurancePlans([
    { code: "ADVANCED", label: "Nâng cao", monthlyFee: 3000, coverCap: 600000 },
    { code: "BASIC", label: "Cơ bản", monthlyFee: 0, coverCap: 90000 },
  ]);
  const result = coverageOptions(95000, "ADVANCED", plans);
  assert.equal(result.selected.fee * 6, 18000);
  assert.equal(result.recommended.code, "ADVANCED");
  assert.equal(result.maximum, 600000);
  assert.equal(coverageOptions(95000, "BASIC", plans).selected, undefined);
  assert.equal(coverageOptions(600001, "ADVANCED", plans).selected, undefined);
});

test("an empty or invalid insurance catalog cannot silently supply a price", () => {
  assert.throws(() => insurancePlans([]));
  assert.throws(() => insurancePlans([{ code: "BASIC", label: "Cơ bản", coverCap: 90000 }]));
  assert.equal(coverageOptions(500, "BASIC", []).selected, undefined);
});
