import test from "node:test";
import assert from "node:assert/strict";
import { apiErrorPair, apiErrorText } from "./apiErrorText.js";

const apiError = (errorCode, message) => ({ status: 400, message, raw: { success: false, errorCode, message } });

test("known codes are shown in the selected language", () => {
  const err = apiError("Auth.InvalidCredentials", "Incorrect email or password.");
  assert.equal(apiErrorText(err, "vi"), "Email hoặc mật khẩu không đúng.");
  assert.equal(apiErrorText(err, "en"), "Incorrect email or password.");
});

test("issue #53: prohibited goods and PIN lockout are translated, PIN text names no single action", () => {
  assert.match(apiErrorText(apiError("StoredItem.ProhibitedItemDetected", "Hazardous ..."), "vi"), /hàng cấm/);
  const lock = apiError("Rental.PinLockout", "Too many incorrect PIN attempts. PIN change is temporarily locked for 15 minutes.");
  assert.equal(apiErrorText(lock, "vi"), "Bạn đã nhập sai mã PIN quá nhiều lần. Vui lòng thử lại sau 15 phút.");
  assert.doesNotMatch(apiErrorText(lock, "en"), /change/i);
});

test("OTP limits keep the numbers from the server message", () => {
  assert.equal(apiErrorText(apiError("Auth.OtpCooldown", "Please wait 42 seconds before requesting a new OTP code."), "vi"),
    "Vui lòng chờ 42 giây trước khi yêu cầu mã OTP mới.");
  assert.match(apiErrorText(apiError("Auth.OtpRemainingAttempts", "Incorrect or expired OTP code. You have 2 attempt(s) remaining."), "vi"), /còn 2 lần/);
  assert.match(apiErrorText(apiError("Auth.OtpMaxAttempts", "You have entered incorrect OTP 5 consecutive times ... locked for 15 minutes."), "vi"), /5 lần.*15 phút/);
  assert.match(apiErrorText(apiError("Auth.OtpCooldown", "Please wait a bit."), "vi"), /chờ một chút/);
});

test("unknown codes and network errors fall back", () => {
  assert.equal(apiErrorPair(apiError("Some.Other", "x")), null);
  assert.equal(apiErrorPair({ status: 0, message: "offline" }), null);
  assert.equal(apiErrorText(apiError("Some.Other", "Server text"), "vi", "Server text"), "Server text");
});

test("issue #60: move-out date and duplicate move-out errors are translated", () => {
  const date = apiError("Rental.InvalidMoveOutDate", "Requested move-out date cannot be earlier than today.");
  assert.equal(apiErrorText(date, "vi"), "Ngày trả kho không được trước hôm nay.");
  assert.equal(apiErrorText(date, "en"), "The move-out date cannot be earlier than today.");
  const dup = { status: 409, message: "A move-out request is already pending.", raw: { errorCode: "Rental.MoveOutAlreadyRequested" } };
  assert.match(apiErrorText(dup, "vi"), /đã có yêu cầu trả kho/);
});

test("#74: PIN, voucher and start date errors are shown in Vietnamese", () => {
  assert.equal(apiErrorText(apiError("Rental.InvalidCurrentPin", "The current PIN entered is incorrect."), "vi"), "Mã PIN hiện tại không đúng.");
  assert.match(apiErrorText(apiError("Catalog.InvalidVoucher", "The voucher is invalid, expired, or its conditions are not met."), "vi"), /^Mã khuyến mại không hợp lệ/);
  assert.match(apiErrorText(apiError("Reservation.PromotionInvalidOrExpired", "x"), "vi"), /Mã khuyến mại/);
  assert.match(apiErrorText(apiError("Reservation.PromotionUsageLimitReached", "x"), "vi"), /hết lượt/);
  assert.equal(apiErrorText(apiError("Reservation.StartDateInPast", "x"), "vi"), "Ngày bắt đầu thuê không được trước hôm nay.");
});

test("issue #153: renewal length error shows the range from the BOM renewal policy", () => {
  const err = apiError("Rental.InvalidRenewalMonths", "Renewal months must be between 2 and 6.");
  assert.equal(apiErrorText(err, "vi"), "Số tháng gia hạn phải từ 2 đến 6 tháng.");
  assert.equal(apiErrorText(err, "en"), "Renewal length must be between 2 and 6 months.");
  assert.equal(apiErrorText(apiError("Rental.InvalidRenewalMonths", "Bad length."), "vi"), "Số tháng gia hạn không hợp lệ.");
});
