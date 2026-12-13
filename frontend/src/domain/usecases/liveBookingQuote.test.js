import test from 'node:test';
import assert from 'node:assert/strict';
import { getLiveBookingQuote } from './liveBookingQuote.js';

test('multi-month quote shows contract total separately from first payment, including a promotion', () => {
  const result = getLiveBookingQuote({
    baseMonthlyRate: 850000, durationMonths: 3, rentSubtotal: 2550000,
    depositAmount: 850000, bookingFee: 50000, discountAmount: 100000,
    vatRatePercent: 8, taxAmount: 64000, totalTaxAmount: 200000,
    firstPaymentAmount: 1714000, totalContractAmount: 3550000,
    appliedPromotionCode: 'PROMO100',
  });
  assert.equal(result.total, result.storage + result.deposit + result.bookingFee + result.tax - result.discount);
  assert.equal(result.total, 3550000);
  assert.equal(result.firstPayment, 1714000);
  assert.notEqual(result.firstPayment, result.total);
  // First-period VAT must stay distinct from full-contract VAT
  assert.equal(result.firstPeriodTax, 64000);
  assert.equal(result.tax, 200000);
  assert.equal(result.contractTaxableSubtotal, 2500000); // 2,550,000 - 100,000 + 50,000
  assert.equal(
    result.firstMonthRentNet + result.bookingFee + result.firstPeriodTax + result.deposit,
    result.firstPayment
  );
});

test('1-month, 2-month, and 12-month quotes preserve exact first-period vs full-contract math', () => {
  const oneMonth = getLiveBookingQuote({
    baseMonthlyRate: 1000000, durationMonths: 1, rentSubtotal: 1000000,
    depositAmount: 1000000, bookingFee: 50000, discountAmount: 0,
    vatRatePercent: 10, taxAmount: 105000, totalTaxAmount: 105000,
    firstPaymentAmount: 2155000, totalContractAmount: 2155000,
  });
  assert.equal(oneMonth.remainingMonths, 0);
  assert.equal(oneMonth.firstPayment, oneMonth.total);
  assert.equal(oneMonth.firstPeriodTax, 105000);
  assert.equal(oneMonth.contractTaxableSubtotal, 1050000);

  const twoMonths = getLiveBookingQuote({
    baseMonthlyRate: 1200000, durationMonths: 2, rentSubtotal: 2400000,
    depositAmount: 1200000, bookingFee: 0, discountAmount: 0,
    vatRatePercent: 0, taxAmount: 0, totalTaxAmount: 0,
    firstPaymentAmount: 2400000, totalContractAmount: 3600000,
  });
  assert.equal(twoMonths.remainingMonths, 1);
  assert.equal(twoMonths.firstPayment, 2400000);
  assert.equal(twoMonths.total, 3600000);

  const twelveMonths = getLiveBookingQuote({
    baseMonthlyRate: 1000000, durationMonths: 12, rentSubtotal: 12000000,
    depositAmount: 1000000, bookingFee: 50000, discountAmount: 0,
    vatRatePercent: 0, taxAmount: 0, totalTaxAmount: 0,
    firstPaymentAmount: 2050000, totalContractAmount: 13050000,
  });
  assert.equal(twelveMonths.remainingMonths, 11);
  assert.equal(twelveMonths.contractTaxableSubtotal, 12050000);
  assert.equal(twelveMonths.firstPeriodTax, 0);
  assert.equal(twelveMonths.firstPayment, 2050000);
  assert.equal(twelveMonths.total, 13050000);
});

test('term savings apply monthly, protection is charged once in the first installment', () => {
  const q = getLiveBookingQuote({
    baseMonthlyRate: 2000, durationMonths: 3, rentSubtotal: 6000, depositAmount: 2000,
    bookingFee: 1000, monthlyDiscount: 100, termDiscountAmount: 300, insuranceAmount: 150000,
    firstPaymentAmount: 154900, totalContractAmount: 158700,
  });
  assert.equal(q.firstMonthRentNet,1900);
  assert.equal(q.termDiscount,300);
  assert.equal(q.insurance,150000);
  assert.equal(q.total,q.firstPayment+q.firstMonthRentNet*q.remainingMonths);
});
