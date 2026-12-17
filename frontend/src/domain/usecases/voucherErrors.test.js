import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { voucherErrorText } from "./voucherErrors.js";

describe("voucherErrorText", () => {
  it("translates known Operations.* codes in Vietnamese and English", () => {
    const err = { raw: { errorCode: "Operations.DuplicatePromotionCode", message: "Duplicate" } };
    assert.equal(voucherErrorText(err, null, "vi"), "Mã voucher đã tồn tại.");
    assert.equal(voucherErrorText(err, null, "en"), "A voucher with this code already exists.");

    assert.equal(
      voucherErrorText({ raw: { errorCode: "Operations.InvalidPromotionRule" } }, null, "vi"),
      "Điều kiện áp dụng voucher không hợp lệ."
    );
    assert.equal(
      voucherErrorText({ raw: { errorCode: "Operations.PromotionNotFound" } }, null, "en"),
      "Voucher not found."
    );
    assert.equal(
      voucherErrorText({ raw: { errorCode: "Operations.UnitTypeNotFound" } }, null, "vi"),
      "Loại kho không tồn tại."
    );
  });

  it("formats Validation.Failed field errors", () => {
    const err = {
      raw: {
        errorCode: "Validation.Failed",
        errors: {
          ValidTo: ["ValidTo must be later than ValidFrom."],
          DiscountValue: ["DiscountValue must be <= 100."],
        },
      },
    };
    const vi = voucherErrorText(err, null, "vi");
    assert.ok(vi.includes("Đến ngày"));
    assert.ok(vi.includes("Giá trị giảm"));

    const en = voucherErrorText(err, null, "en");
    assert.ok(en.includes("End date"));
    assert.ok(en.includes("Discount value"));
  });

  it("uses language-aware fallback for unknown errors", () => {
    assert.equal(voucherErrorText({}, "Không thể tạo voucher.", "vi"), "Không thể tạo voucher.");
    assert.equal(voucherErrorText({}, "Failed to change voucher status.", "en"), "Failed to change voucher status.");
    assert.equal(voucherErrorText({}, null, "vi"), "Không thể xử lý voucher.");
    assert.equal(voucherErrorText({}, null, "en"), "Unable to process voucher.");
  });
});
