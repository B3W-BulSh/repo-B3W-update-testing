import test from "node:test";
import assert from "node:assert/strict";
import { notificationText } from "./notificationText.js";

test("payment confirmation notification follows the selected language", () => {
  assert.equal(notificationText("Đã xác nhận thanh toán", "en"), "Payment confirmed");
  assert.equal(notificationText("Đơn đặt kho RSV-20261219-01026 đã được xác nhận.", "en"), "Booking RSV-20261219-01026 has been confirmed.");
  assert.equal(notificationText("Đã xác nhận thanh toán", "vi"), "Đã xác nhận thanh toán");
});

test("amounts, dates and names are kept from the server text", () => {
  assert.equal(notificationText("Đã nhận 1,000 đ. Số tiền còn lại: 2,000 đ.", "en"), "Received 1,000 VND. Remaining: 2,000 VND.");
  assert.equal(
    notificationText("Quản lý cơ sở đã giao đơn nhận kho RSV-1 (Nguyễn Minh Anh, ngày 19/12/2026) cho bạn.", "en"),
    "The facility manager assigned check-in RSV-1 (Nguyễn Minh Anh, 19/12/2026) to you.");
  assert.equal(notificationText("Quản lý cơ sở đã cập nhật ô kho của bạn từ chưa gán sang A2.", "en"), "The facility manager changed your unit from unassigned to A2.");
});

test("the English check-in notification is shown in Vietnamese, unknown text is kept", () => {
  assert.equal(notificationText("Check-in completed", "vi"), "Đã hoàn tất check-in");
  assert.equal(notificationText("Check-in completed", "en"), "Check-in completed");
  assert.equal(notificationText("Thông báo khác", "en"), "Thông báo khác");
  assert.equal(notificationText(undefined, "en"), "");
});
