import test from "node:test";
import assert from "node:assert/strict";
import { rentalModelCode } from "./rentalModelCode.js";

test("rental illustrations use the catalog code when supplied", () => {
  for (const code of ["STD-S", "STD-M", "STD-L", "FRZ-S", "FRZ-M", "FRZ-L"]) {
    assert.equal(rentalModelCode({ unitTypeCode: code }), code);
  }
});

test("rental summaries without codes use names, then unit prefix and area", () => {
  assert.equal(rentalModelCode({ unitTypeName: "Kho đông lạnh Lớn" }), "FRZ-L");
  assert.equal(rentalModelCode({ unitTypeName: "Kho thường Nhỏ" }), "STD-S");
  assert.equal(rentalModelCode({ unitCode: "A-COLD-B1", areaM2: 20 }), "FRZ-M");
  assert.equal(rentalModelCode({ areaM2: 120 }), "STD-L");
  assert.equal(rentalModelCode({ areaM2: 4 }), "STD-S");
  assert.equal(rentalModelCode({}), "STD-M");
});
