const viLabel = (vi) => vi;
const enLabel = (_, en) => en;
export const operationsLabel = (lang) => lang === "vi" ? viLabel : enLabel;

export function facilityStatuses(label) {
  return {
    active: label("Hoạt động", "Active"),
    suspended_new_bookings: label("Ngừng nhận đơn mới", "Bookings suspended"),
    maintenance: label("Bảo trì", "Maintenance"),
    inactive: label("Ngừng hoạt động", "Inactive"),
  };
}

export function cityLabel(city, lang) {
  if (lang !== "vi") return city;
  return ({ "Ho Chi Minh City": "TP. Hồ Chí Minh", "Ho Chi Minh": "TP. Hồ Chí Minh", "Ha Noi": "Hà Nội", "Thu Duc City": "TP. Thủ Đức" })[city] ?? city;
}

export function operationsError(error, fallback, label) {
  const message = error?.message;
  if (!message) return fallback;
  if (/already exists|duplicate|already in use/i.test(message)) {
    return label("Thông tin đã tồn tại. Vui lòng kiểm tra lại mã hoặc phiên bản.", message);
  }
  if (/invalid json|JSON.parse|unexpected token/i.test(message)) {
    return label("Nội dung JSON không hợp lệ.", "Invalid JSON content.");
  }
  const isVietnamese = /[À-ÖØ-öø-ÿĂăĐđĨĩŨũƠơƯưẠ-ỹ]/u.test(message);
  return isVietnamese ? label(message, fallback) : label(fallback, message);
}

export function localizeInvalidField(event) {
  const field = event.target;
  if (!field.validity) return;
  const label = operationsLabel(document.documentElement.lang);
  const { valueMissing, rangeUnderflow, rangeOverflow } = field.validity;
  field.setCustomValidity(valueMissing ? label("Vui lòng điền trường này.", "Please fill out this field.")
    : rangeUnderflow ? label("Giá trị tối thiểu là ", "Minimum value is ") + field.min
    : rangeOverflow ? label("Giá trị tối đa là ", "Maximum value is ") + field.max
    : label("Vui lòng nhập giá trị hợp lệ.", "Enter a valid value."));
}

export function clearFieldError(event) {
  event.target.setCustomValidity?.("");
}
