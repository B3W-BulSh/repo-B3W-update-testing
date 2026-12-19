// The backend answers errors in English with a stable errorCode (Domain/Errors/*.cs).
// Translate the codes the customer can meet; numbers (minutes, seconds, attempts) are read from the
// server message so the wording stays correct if the backend limits change.
const nums = (message) => String(message || "").match(/\d+/g) || [];

const TEXT = {
  "Auth.InvalidCredentials": () => ["Email hoặc mật khẩu không đúng.", "Incorrect email or password."],
  "Auth.AccountLocked": () => ["Tài khoản đã bị khóa. Vui lòng liên hệ bộ phận hỗ trợ.", "Your account has been locked. Please contact support."],
  "Auth.AccountNotActivated": () => ["Tài khoản chưa được kích hoạt. Vui lòng nhập mã OTP đã gửi qua email.", "Your account is not activated yet. Please enter the code sent to your email."],
  "Auth.EmailAlreadyInUse": () => ["Email này đã được sử dụng. Vui lòng đăng nhập hoặc dùng email khác.", "This email is already in use. Please sign in or use another email."],
  "Auth.IdentityNumberAlreadyInUse": () => ["Số CCCD này đã được đăng ký cho một tài khoản khác.", "This ID number is already registered to another account."],
  "Auth.AccountAlreadyActivated": () => ["Tài khoản đã được kích hoạt. Vui lòng đăng nhập.", "Your account is already activated. Please sign in."],
  "Auth.UserNotFound": () => ["Không tìm thấy tài khoản với email này.", "No account was found for this email."],
  "Auth.InvalidGoogleToken": () => ["Phiên đăng nhập Google không hợp lệ hoặc đã hết hạn. Vui lòng thử lại.", "Google sign-in is invalid or has expired. Please try again."],
  "Auth.OtpInvalid": () => ["Mã OTP không đúng hoặc đã hết hạn.", "Incorrect or expired code."],
  "Auth.OtpRemainingAttempts": (m) => {
    const [left] = nums(m);
    return left
      ? [`Mã OTP không đúng hoặc đã hết hạn. Bạn còn ${left} lần thử.`, `Incorrect or expired code. You have ${left} attempt(s) left.`]
      : ["Mã OTP không đúng hoặc đã hết hạn.", "Incorrect or expired code."];
  },
  "Auth.OtpMaxAttempts": (m) => {
    const [times, minutes] = nums(m);
    return times && minutes
      ? [`Bạn đã nhập sai mã OTP ${times} lần liên tiếp. Mã này đã bị hủy, vui lòng thử lại sau ${minutes} phút.`, `You entered a wrong code ${times} times in a row. This code was cancelled; please try again in ${minutes} minutes.`]
      : ["Bạn đã nhập sai mã OTP quá nhiều lần. Vui lòng thử lại sau.", "Too many wrong codes. Please try again later."];
  },
  "Auth.OtpLockedOut": (m) => {
    const [minutes] = nums(m);
    return minutes
      ? [`Tài khoản tạm khóa xác thực OTP do nhập sai nhiều lần. Vui lòng thử lại sau ${minutes} phút.`, `Code verification is locked after too many wrong attempts. Please try again in ${minutes} minutes.`]
      : ["Tài khoản tạm khóa xác thực OTP do nhập sai nhiều lần. Vui lòng thử lại sau.", "Code verification is locked after too many wrong attempts. Please try again later."];
  },
  "Auth.OtpCooldown": (m) => {
    const [seconds] = nums(m);
    return seconds
      ? [`Vui lòng chờ ${seconds} giây trước khi yêu cầu mã OTP mới.`, `Please wait ${seconds} seconds before requesting a new code.`]
      : ["Vui lòng chờ một chút trước khi yêu cầu mã OTP mới.", "Please wait a moment before requesting a new code."];
  },
  "Auth.OtpHourlyLimitExceeded": (m) => {
    const [max] = nums(m);
    return max
      ? [`Bạn đã yêu cầu quá ${max} mã OTP trong một giờ. Vui lòng thử lại sau.`, `You have requested more than ${max} codes in an hour. Please try again later.`]
      : ["Bạn đã yêu cầu quá nhiều mã OTP trong một giờ. Vui lòng thử lại sau.", "Too many code requests this hour. Please try again later."];
  },
  // Used for both unlocking the unit and changing the PIN, so the text names neither action.
  "Rental.PinLockout": (m) => {
    const [minutes] = nums(m);
    return minutes
      ? [`Bạn đã nhập sai mã PIN quá nhiều lần. Vui lòng thử lại sau ${minutes} phút.`, `Too many incorrect PIN attempts. Please try again in ${minutes} minutes.`]
      : ["Bạn đã nhập sai mã PIN quá nhiều lần. Vui lòng thử lại sau.", "Too many incorrect PIN attempts. Please try again later."];
  },
  "Rental.MoveOutOutsideContract": () => ["Ngày trả kho phải nằm trong thời hạn hợp đồng.", "The move-out date must be within the rental period."],
  // #153: the allowed renewal length comes from the BOM renewal policy; read it from the server message.
  "Rental.InvalidRenewalMonths": (m) => {
    const [min, max] = nums(m);
    return min && max
      ? [`Số tháng gia hạn phải từ ${min} đến ${max} tháng.`, `Renewal length must be between ${min} and ${max} months.`]
      : ["Số tháng gia hạn không hợp lệ.", "The renewal length is not allowed."];
  },
  "Rental.InvalidMoveOutDate": () => ["Ngày trả kho không được trước hôm nay.", "The move-out date cannot be earlier than today."],
  "Rental.MoveOutAlreadyRequested": () => [
    "Hợp đồng này đã có yêu cầu trả kho đang chờ xử lý.",
    "A move-out request is already pending for this rental.",
  ],
  "Rental.InvalidCurrentPin": () => ["Mã PIN hiện tại không đúng.", "The current PIN entered is incorrect."],
  "Catalog.InvalidVoucher": () => [
    "Mã khuyến mại không hợp lệ, đã hết hạn hoặc chưa đủ điều kiện áp dụng.",
    "The voucher is invalid, expired, or its conditions are not met.",
  ],
  "Reservation.PromotionInvalidOrExpired": () => ["Mã khuyến mại không hợp lệ hoặc đã hết hạn.", "Promotion code is invalid or has expired."],
  "Reservation.PromotionUsageLimitReached": () => ["Mã khuyến mại đã hết lượt sử dụng.", "Promotion code has reached its usage limit."],
  "Reservation.StartDateInPast": () => ["Ngày bắt đầu thuê không được trước hôm nay.", "Rental start date cannot be in the past."],
  "Reservation.StartDateTooFarInAdvance": (m) => {
    const [max] = nums(m);
    return max
      ? [`Ngày bắt đầu thuê không được vượt quá ${max} ngày kể từ hôm nay.`, `Rental start date cannot be more than ${max} days in advance.`]
      : ["Ngày bắt đầu thuê không được vượt quá 30 ngày kể từ hôm nay.", "Rental start date cannot be more than 30 days in advance."];
  },
  "CheckIn.RescheduleDateOutOfRange": () => [
    "Ngày hẹn nhận kho nằm ngoài khoảng cho phép.",
    "The rescheduled check-in date is out of the allowed range.",
  ],
  "CheckIn.RescheduleTimeOutsideOpeningHours": () => [
    "Giờ hẹn nhận kho phải nằm trong giờ mở cửa cơ sở.",
    "The rescheduled check-in time must be within the facility's opening hours.",
  ],
  "Reservation.QuoteChanged": () => [
    "Giá thuê đã thay đổi so với lần báo giá trước. Vui lòng xem lại bảng giá mới trước khi xác nhận.",
    "The price has changed since your last quote. Please review the updated total before confirming.",
  ],
  "Reservation.NoAvailableUnits": () => [
    "Ô kho đã hết chỗ cho khoảng thời gian bạn chọn. Vui lòng đổi ngày thuê hoặc chọn kho khác.",
    "No units are available for your selected dates. Please adjust your dates or choose another unit.",
  ],
  "Booking.Term": () => [
    "Kỳ hạn thuê chỉ hỗ trợ 1, 3, 6 hoặc 12 tháng.",
    "Rental duration only supports 1, 3, 6, or 12 months.",
  ],
  "Booking.Plan": () => [
    "Gói bảo hiểm đã chọn không hợp lệ.",
    "The selected insurance plan is invalid.",
  ],
  "Booking.Value": () => [
    "Giá trị hàng gửi phải là số nguyên dương (VND).",
    "Declared goods value must be a positive whole VND amount.",
  ],
  "Booking.CoverageLimit": () => [
    "Giá trị hàng vượt mức bảo hiểm tối đa của gói đã chọn.",
    "Declared goods value exceeds the maximum coverage of the selected plan.",
  ],
  "Booking.Evidence": () => [
    "Vui lòng tải lên 1–5 chứng từ JPEG (tối đa 600 KiB) hoặc PDF (tối đa 3 MB).",
    "Please upload 1–5 JPEG (max 600 KiB) or PDF (max 3 MB) proof files.",
  ],
  "Rental.IncorrectPin": () => ["Mã PIN mở khóa không chính xác. Vui lòng kiểm tra lại.", "Incorrect PIN. Please check and try again."],
  "StoredItem.ProhibitedItemDetected": () => [
    "Không được gửi hàng nguy hiểm, dễ cháy, dễ nổ hoặc hàng cấm. Vui lòng kiểm tra lại tên và mô tả món đồ.",
    "Hazardous, flammable, explosive or illegal items cannot be stored. Please check the item name and description.",
  ],
};

/** Returns [vi, en] for a known backend errorCode, or null so callers can fall back to the server message. */
export function apiErrorPair(err) {
  const code = err?.raw?.errorCode ?? err?.errorCode;
  const build = code ? TEXT[code] : null;
  return build ? build(err?.raw?.message ?? err?.message) : null;
}

/** Localized text for a known backend error, otherwise `fallback`. */
export function apiErrorText(err, lang, fallback) {
  const pair = apiErrorPair(err);
  if (!pair) return fallback;
  return lang === "en" ? pair[1] : pair[0];
}
