// Keep the full contract breakdown separate from the first payment due at checkout,
// preserving first-period tax (taxAmount) distinct from full-contract tax (totalTaxAmount).
export function getLiveBookingQuote(pricing) {
  const months = Math.max(1, Number(pricing?.durationMonths) || 1);
  const storage = Number(pricing?.rentSubtotal ?? 0);
  const baseMonthlyRate =
    pricing?.baseMonthlyRate != null
      ? Number(pricing.baseMonthlyRate)
      : Math.round(storage / months);
  const deposit = Number(pricing?.depositAmount ?? 0);
  const monthlyDiscount = Number(pricing?.monthlyDiscount || 0);
  const termDiscount = Number(pricing?.termDiscountAmount || 0);
  const insurance = Number(pricing?.insuranceAmount || 0);
  const discount = Number(pricing?.discountAmount ?? 0);
  const bookingFee = Number(pricing?.bookingFee ?? 0);
  const vatRatePercent = Number(pricing?.vatRatePercent ?? 0);

  // Backend PricingEngine.cs:
  // - taxAmount = VAT for first billing period (max(0, baseMonthlyRate - monthlyDiscount - discount) + bookingFee) * vatRatePercent / 100
  // - totalTaxAmount = VAT across full contract (max(0, rentSubtotal - termDiscount - discount) + bookingFee) * vatRatePercent / 100
  const hasExplicitFirstTax = pricing?.taxAmount != null;
  const totalTax = Number(pricing?.totalTaxAmount ?? pricing?.taxAmount ?? 0);
  const firstPeriodTax = hasExplicitFirstTax
    ? Number(pricing.taxAmount)
    : months === 1
      ? totalTax
      : 0;

  const contractTaxableSubtotal = Math.max(0, storage - termDiscount - discount) + bookingFee;
  const firstMonthRentNet = Math.max(0, baseMonthlyRate - monthlyDiscount - discount);

  return {
    termDiscount, monthlyDiscount, insurance,
    baseMonthlyRate,
    storage,
    months,
    remainingMonths: Math.max(0, months - 1),
    shipping: 0,
    airConditioning: 0,
    subtotal: storage,
    contractTaxableSubtotal,
    tax: totalTax,
    firstPeriodTax,
    vatRatePercent,
    deposit,
    discount,
    bookingFee,
    firstMonthRentNet,
    total: Number(pricing?.totalContractAmount ?? 0),
    firstPayment: Number(pricing?.firstPaymentAmount ?? 0),
    appliedPromotionCode: pricing?.appliedPromotionCode || "",
  };
}
