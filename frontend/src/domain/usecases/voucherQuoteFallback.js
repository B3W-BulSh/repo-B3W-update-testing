export function isVoucherError(err) {
  const code = String(err?.code || err?.errorCode || err?.data?.code || "");
  if (code.includes("Promotion") || code.includes("Voucher")) return true;
  const msg = String(err?.message || "");
  return /(khuyến mại|khuyến mãi|voucher|promo)/i.test(msg);
}

export async function fetchQuoteWithVoucherFallback(fetchQuote, params, formatError) {
  try {
    const quote = await fetchQuote(params);
    return { quote, voucherError: "" };
  } catch (err) {
    if (!params?.promotionCode || !isVoucherError(err)) {
      throw err;
    }
    const quote = await fetchQuote({ ...params, promotionCode: undefined });
    const voucherError = typeof formatError === "function"
      ? formatError(err)
      : (err?.message || "Mã khuyến mại không hợp lệ hoặc không áp dụng được.");
    return { quote, voucherError };
  }
}
