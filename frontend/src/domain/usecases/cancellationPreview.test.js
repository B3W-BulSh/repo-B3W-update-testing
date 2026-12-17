import test from "node:test";
import assert from "node:assert/strict";
import { cancellationConfirmText } from "./cancellationPreview.js";

const money = (v) => `${v.toLocaleString("en-US")} đ`;
const paid = { canCancel: true, isPaid: true, daysBeforeStart: 2, rentRefundPercent: 50, depositRefund: 1000000, rentRefund: 550000, nonRefundable: 605000, refundTotal: 1550000 };

test("paid reservation: shows the total, the deposit, the rent percentage and what is kept", () => {
  const { confirm } = cancellationConfirmText(paid, money);
  assert.match(confirm, /trước ngày nhận kho 2 ngày/);
  assert.match(confirm, /được hoàn 1,550,000 đ: cọc 1,000,000 đ \+ 50% tiền thuê \(550,000 đ\)/);
  assert.match(confirm, /Không hoàn: 605,000 đ \(phí đặt chỗ và phần tiền thuê còn lại\)/);
});

test("same-day cancellation shows the premium separately in both languages", () => {
  const sameDay = { ...paid, daysBeforeStart: 0, rentRefundPercent: 0, rentRefund: 0,
    insuranceRefund: 24000, nonRefundable: 1155000, refundTotal: 1024000 };
  assert.match(cancellationConfirmText(sameDay, money).confirm, /1,024,000 đ.*0% tiền thuê.*phí bảo hiểm 24,000 đ/);
  assert.match(cancellationConfirmText(sameDay, money, "en").confirm, /1,024,000 đ.*0% of the rent.*insurance premium 24,000 đ/);
  assert.doesNotMatch(cancellationConfirmText(paid, money).confirm, /bảo hiểm/);
});

test("full tier only keeps the booking fee; the start date says so", () => {
  const full = cancellationConfirmText({ ...paid, daysBeforeStart: 5, rentRefundPercent: 100, rentRefund: 1100000, nonRefundable: 55000, refundTotal: 2100000 }, money).confirm;
  assert.match(full, /Không hoàn: 55,000 đ \(phí đặt chỗ\)/);
  const sameDay = cancellationConfirmText({ ...paid, daysBeforeStart: 0, rentRefundPercent: 0, rentRefund: 0, nonRefundable: 1155000, refundTotal: 1000000 }, money).confirm;
  assert.match(sameDay, /đúng ngày nhận kho/);
  assert.match(sameDay, /0% tiền thuê/);
});

test("blocked and unpaid reservations", () => {
  assert.deepEqual(cancellationConfirmText({ canCancel: false, blockedReason: "Đã qua ngày nhận kho" }, money), { blocked: "Đã qua ngày nhận kho" });
  assert.equal(cancellationConfirmText({ canCancel: true, isPaid: false, refundTotal: 0 }, money).confirm, "Bạn có chắc muốn hủy đơn đặt chỗ này?");
  assert.match(cancellationConfirmText({ canCancel: true, isPaid: false, refundTotal: 300000 }, money).confirm, /300,000 đ sẽ được hoàn/);
});

test("english text", () => {
  assert.match(cancellationConfirmText(paid, money, "en").confirm, /refunds 1,550,000 đ: deposit 1,000,000 đ \+ 50% of the rent/);
});
