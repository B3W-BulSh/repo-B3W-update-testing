import test from "node:test";
import assert from "node:assert/strict";
import { fetchQuoteWithVoucherFallback } from "./voucherQuoteFallback.js";

test("#73: voucher error keeps the quote and returns a Vietnamese message", async () => {
  const calls = [];
  const fetchQuote = async (params) => {
    calls.push(params);
    if (params.promotionCode) {
      const err = new Error("Invalid code");
      err.code = "Reservation.PromotionInvalidOrExpired";
      throw err;
    }
    return { firstPaymentAmount: 500000 };
  };

  const result = await fetchQuoteWithVoucherFallback(
    fetchQuote,
    { facilityId: 1, unitTypeId: 1, promotionCode: "BADCODE" },
    () => "Mã khuyến mại không hợp lệ hoặc đã hết hạn."
  );

  assert.equal(calls.length, 2);
  assert.equal(calls[1].promotionCode, undefined);
  assert.deepEqual(result.quote, { firstPaymentAmount: 500000 });
  assert.equal(result.voucherError, "Mã khuyến mại không hợp lệ hoặc đã hết hạn.");
});
