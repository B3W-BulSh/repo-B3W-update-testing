const VOUCHER_ERROR_VI = {
  "Operations.DuplicatePromotionCode": "Mã voucher đã tồn tại.",
  "Operations.InvalidPromotionRule": "Điều kiện áp dụng voucher không hợp lệ.",
  "Operations.PromotionNotFound": "Không tìm thấy voucher.",
  "Operations.UnitTypeNotFound": "Loại kho không tồn tại.",
};

const VOUCHER_ERROR_EN = {
  "Operations.DuplicatePromotionCode": "A voucher with this code already exists.",
  "Operations.InvalidPromotionRule": "Invalid voucher rule configuration.",
  "Operations.PromotionNotFound": "Voucher not found.",
  "Operations.UnitTypeNotFound": "Unit type not found.",
};

const FIELD_LABELS_VI = {
  code: "Mã voucher",
  validFrom: "Từ ngày",
  validTo: "Đến ngày",
  discountValue: "Giá trị giảm",
  maxDiscountAmount: "Giảm tối đa",
  perCustomerLimit: "Lượt dùng mỗi khách",
  rules: "Điều kiện áp dụng",
};

const FIELD_LABELS_EN = {
  code: "Voucher code",
  validFrom: "Start date",
  validTo: "End date",
  discountValue: "Discount value",
  maxDiscountAmount: "Maximum discount",
  perCustomerLimit: "Uses per customer",
  rules: "Rules",
};

function formatFieldErrors(errors, lang) {
  if (!errors || typeof errors !== "object") return null;
  const labels = lang === "en" ? FIELD_LABELS_EN : FIELD_LABELS_VI;
  const parts = [];
  for (const [rawKey, msgs] of Object.entries(errors)) {
    const normalizedKey = rawKey.charAt(0).toLowerCase() + rawKey.slice(1);
    const fieldLabel = labels[normalizedKey] ?? labels[rawKey] ?? rawKey;
    const firstMsg = Array.isArray(msgs) ? msgs[0] : msgs;
    if (firstMsg) {
      parts.push(`${fieldLabel}: ${firstMsg}`);
    } else {
      parts.push(
        lang === "en"
          ? `${fieldLabel} is invalid.`
          : `${fieldLabel} không hợp lệ.`
      );
    }
  }
  return parts.length > 0 ? parts.join(" ") : null;
}

export function voucherErrorText(err, fallback, lang = "vi") {
  const code = err?.raw?.errorCode ?? err?.errorCode;
  if (code === "Validation.Failed" || (err?.raw?.errors && typeof err.raw.errors === "object")) {
    const fieldText = formatFieldErrors(err?.raw?.errors, lang);
    if (fieldText) return fieldText;
    return lang === "en"
      ? "Please check the highlighted voucher fields."
      : "Dữ liệu voucher chưa hợp lệ, vui lòng kiểm tra lại.";
  }

  const map = lang === "en" ? VOUCHER_ERROR_EN : VOUCHER_ERROR_VI;
  if (code && map[code]) return map[code];

  const defaultFallback = lang === "en" ? "Unable to process voucher." : "Không thể xử lý voucher.";
  return fallback ?? defaultFallback;
}
