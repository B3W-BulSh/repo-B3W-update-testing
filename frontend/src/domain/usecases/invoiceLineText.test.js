import { test } from "node:test";
import assert from "node:assert/strict";
import { invoiceLineText } from "./invoiceLineText.js";

const names = { "Kho thường Nhỏ": "Small standard storage" };
const name = (value, lang) => lang === "en"
  ? names[value] ?? value
  : Object.keys(names).find((vi) => names[vi] === value) ?? value;

test("English lines from the reservation invoice show in Vietnamese", () => {
  assert.equal(invoiceLineText("Rental fee for Kho thường Nhỏ (2026-12-18 - 2027-01-18)", "vi", name),
    "Tiền thuê Kho thường Nhỏ (2026-12-18 - 2027-01-18)");
  assert.equal(invoiceLineText("First-month rental fee for Kho thường Nhỏ (2026-12-18 - 2027-01-18)", "vi", name),
    "Tiền thuê tháng đầu Kho thường Nhỏ (2026-12-18 - 2027-01-18)");
  assert.equal(invoiceLineText("Security deposit at the configured facility rate", "vi"), "Tiền cọc theo mức của cơ sở");
  assert.equal(invoiceLineText("Reservation booking fee", "vi"), "Phí giữ chỗ");
  assert.equal(invoiceLineText("Promotion voucher discount (WELCOME10)", "vi"), "Giảm giá mã khuyến mãi (WELCOME10)");
  assert.equal(invoiceLineText("Transfer deposit difference #12", "vi"), "Chênh lệch tiền cọc chuyển kho #12");
});

test("Vietnamese lines show in English, including the unit type name", () => {
  assert.equal(invoiceLineText("Rental fee for Kho thường Nhỏ (2026-12-18 - 2027-01-18)", "en", name),
    "Rental fee for Small standard storage (2026-12-18 - 2027-01-18)");
  assert.equal(invoiceLineText("Gia hạn hợp đồng #AGR-1 (3 tháng, đến 18/03/2027)", "en"),
    "Renewal of agreement #AGR-1 (3 months, until 18/03/2027)");
  assert.equal(invoiceLineText("Gia hạn hợp đồng (1 tháng)", "en"), "Agreement renewal (1 month)");
  assert.equal(invoiceLineText("Ưu đãi 6 tháng (−10%) · tháng đầu", "en"), "6-month discount (−10%) · first month");
  assert.equal(invoiceLineText("Ưu đãi 6 tháng (−10%)", "en"), "6-month discount (−10%)");
  assert.equal(invoiceLineText("Tiền thuê kho định kỳ tháng thứ 2 - Hợp đồng #AGR-1", "en"), "Monthly rent, month 2 - agreement #AGR-1");
  assert.equal(invoiceLineText("Phí phạt quá hạn ngày 2026-12-18 (HĐ #AGR-1)", "en"), "Late fee for 2026-12-18 (agreement #AGR-1)");
  assert.equal(invoiceLineText("Phí chuyển đổi / vệ sinh kho liên cơ sở #7", "en"), "Inter-facility transfer / cleaning fee #7");
});

test("lines in the selected language and unknown text stay as stored", () => {
  assert.equal(invoiceLineText("Phí giữ chỗ", "vi"), "Phí giữ chỗ");
  assert.equal(invoiceLineText("Custom adjustment by manager", "vi"), "Custom adjustment by manager");
  assert.equal(invoiceLineText("", "en"), "");
  assert.equal(invoiceLineText(null, "en"), "");
});
