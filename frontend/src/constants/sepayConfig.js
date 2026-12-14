// SePay / VietQR third-party QR configuration for customer QR checkout.
// Override any field in fe/.env.local using VITE_SEPAY_* variables.
// #107: no default account number or holder name. The repo is public; set VITE_SEPAY_ACCOUNT_NO
// and VITE_SEPAY_ACCOUNT_NAME locally. Live orders use the account returned by the backend.
export const SEPAY_ORDER_STORAGE_KEY = "gobox:qr-payment-order";

const env = (typeof import.meta !== "undefined" && import.meta.env) || {};

export const SEPAY_CONFIG = Object.freeze({
  qrBaseUrl: (env.VITE_SEPAY_QR_BASE_URL || "https://qr.sepay.vn/img").replace(/\/+$/, ""),
  fallbackBaseUrl: "https://vietqr.app/img",
  bankCode: env.VITE_SEPAY_BANK_CODE || "Techcombank",
  bankDisplayName: env.VITE_SEPAY_BANK_NAME || "Techcombank (Ngân hàng Kỹ Thương Việt Nam)",
  accountNo: env.VITE_SEPAY_ACCOUNT_NO || "",
  accountName: env.VITE_SEPAY_ACCOUNT_NAME || "",
  template: env.VITE_SEPAY_QR_TEMPLATE || "compact",
});

export function durationToMonths(duration) {
  if (!duration || duration === "unknown") return 1;
  if (String(duration).includes("1+")) return 12;
  const match = String(duration).match(/(\d+)/);
  if (!match) return 1;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed >= 1 ? Math.min(12, parsed) : 1;
}

export const DEFAULT_FACILITY_TIMEZONE = "Asia/Ho_Chi_Minh";

// #78: "today" for a booking is the facility's date, not the browser's. The backend checks
// the start date in the facility time zone, so a browser in UTC must not offer yesterday.
// Returns a local Date at 00:00 whose year/month/day are the facility's current date.
export function todayInTimeZone(timeZone = DEFAULT_FACILITY_TIMEZONE, now = new Date()) {
  let parts;
  try {
    parts = new Intl.DateTimeFormat("en-US", { timeZone: timeZone || DEFAULT_FACILITY_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  } catch {
    parts = new Intl.DateTimeFormat("en-US", { timeZone: DEFAULT_FACILITY_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  }
  const get = (type) => Number(parts.find((p) => p.type === type)?.value);
  return new Date(get("year"), get("month") - 1, get("day"));
}

export function toLocalIsoDate(date) {
  if (!date) return "";
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function buildSePayQrUrl({ amount, description, bankCode, accountNo, template } = {}) {
  const params = new URLSearchParams({
    acc: accountNo || SEPAY_CONFIG.accountNo,
    bank: bankCode || SEPAY_CONFIG.bankCode,
    template: template || SEPAY_CONFIG.template,
  });
  const cleanAmount = Math.round(Number(amount) || 0);
  if (cleanAmount > 0) params.set("amount", String(cleanAmount));
  if (description) params.set("des", String(description));
  return `${SEPAY_CONFIG.qrBaseUrl}?${params.toString()}`;
}

export function buildVietQrFallbackUrl({ amount, description, bankCode, accountNo, accountName } = {}) {
  const params = new URLSearchParams({
    bank: bankCode || SEPAY_CONFIG.bankCode,
    acc: accountNo || SEPAY_CONFIG.accountNo,
    template: "qronly",
    showinfo: "false",
    holder: accountName || SEPAY_CONFIG.accountName,
  });
  const cleanAmount = Math.round(Number(amount) || 0);
  if (cleanAmount > 0) params.set("amount", String(cleanAmount));
  if (description) params.set("des", String(description));
  return `${SEPAY_CONFIG.fallbackBaseUrl}?${params.toString()}`;
}

export function buildBookingQrOrder({
  draft,
  facility,
  selectedSize,
  serviceName,
  quote,
  promoCode,
  reservation,
  checkout,
  ownerUserId,
  selection,
}) {
  const d = draft?.date ? new Date(draft.date) : null;
  const stamp = d
    ? `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`
    : "";
  const randomSuffix = String(Math.floor(Math.random() * 100000)).padStart(5, "0");
  const durationLabel = draft?.duration === "unknown" ? "Chưa xác định (1 tháng)" : draft?.duration || "";
  const dateLabel = d ? d.toLocaleDateString("vi-VN") : "";
  const now = Date.now();
  const isPickup = draft?.service === "pickup";
  const isLiveOrder = Boolean(reservation?.reservationId && checkout?.paymentId);

  const vietQr = checkout?.vietQr || null;
  const orderCode = reservation?.reservationCode || `RSV${stamp}${randomSuffix}`;
  const transferContent =
    vietQr?.transferContent || (checkout?.invoiceId ? `DH${checkout.invoiceId}` : orderCode);
  const payableAmount =
    checkout?.amount ?? vietQr?.amount ?? reservation?.firstPaymentAmount ?? quote?.firstPaymentAmount ?? quote?.total ?? 0;

  const expiresAt = reservation?.holdUntil
    ? new Date(reservation.holdUntil).getTime()
    : now + (checkout?.expiresInSeconds || 15 * 60) * 1000;

  const cleanAccountNo = String(vietQr?.accountNo || "").trim();
  const cleanBankCode = String(vietQr?.bankCode || "").trim();
  const cleanAccountName = String(vietQr?.accountName || "").trim();

  return {
    isLiveOrder,
    ...(ownerUserId != null ? { ownerUserId: String(ownerUserId) } : {}),
    ...(selection ? { selection } : {}),
    reservationId: reservation?.reservationId || null,
    paymentId: checkout?.paymentId || null,
    invoiceId: checkout?.invoiceId || reservation?.invoiceId || null,
    invoiceNo: checkout?.invoiceNo || reservation?.invoiceNo || "",
    code: orderCode,
    transferContent,
    amount: payableAmount,
    bankCode: isLiveOrder ? cleanBankCode : cleanBankCode || SEPAY_CONFIG.bankCode,
    bankName: isLiveOrder
      ? cleanBankCode
      : cleanBankCode && cleanBankCode !== "Techcombank"
        ? cleanBankCode
        : SEPAY_CONFIG.bankDisplayName,
    accountNo: isLiveOrder ? cleanAccountNo : cleanAccountNo || SEPAY_CONFIG.accountNo,
    accountName: isLiveOrder ? cleanAccountName : cleanAccountName || SEPAY_CONFIG.accountName,
    qrImageUrl: String(vietQr?.qrImageUrl || "").trim(),
    createdAt: now,
    expiresAt,
    facility: isPickup ? "Lấy hàng tận nhà" : reservation?.facilityName || facility?.name || "",
    size: reservation?.unitTypeName || selectedSize?.name || "",
    duration: durationLabel,
    date: dateLabel,
    email: draft?.email?.trim() || "",
    customer: {
      name: draft?.name?.trim() || "",
      email: draft?.email?.trim() || "",
      phone: draft?.phone?.trim() || "",
      pickupAddress: isPickup ? (draft?.pickupAddress || "").trim() : "",
    },
    storage: {
      serviceId: draft?.service || "",
      serviceName: serviceName || (isPickup ? "Lấy hàng tận nhà" : "Giao tại kho"),
      facilityName: reservation?.facilityName || facility?.name || "",
      facilityCode: facility?.code || "",
      facilityAddress: [facility?.address, facility?.city].filter(Boolean).join(", "),
      unitCode: reservation?.unitCode || "",
      sizeName: reservation?.unitTypeName || selectedSize?.name || "",
      dimensions: selectedSize?.dimensions || "",
      volume: selectedSize?.volume ?? draft?.volume ?? "",
      storageMode: draft?.storageMode || "",
      ac: Boolean(draft?.ac),
      duration: durationLabel,
      date: dateLabel,
    },
    breakdown: quote
      ? {
          insurance: quote.insuranceAmount ?? 0,
          termDiscount: quote.termDiscountAmount ?? 0,
          storage: quote.rentSubtotal ?? quote.storage ?? 0,
          shipping: quote.shipping ?? 0,
          bookingFee: quote.bookingFee ?? reservation?.bookingFee ?? 0,
          subtotal: quote.rentSubtotal ?? quote.subtotal ?? 0,
          tax: quote.totalTaxAmount ?? quote.tax ?? reservation?.taxAmount ?? 0,
          deposit: quote.depositAmount ?? quote.deposit ?? reservation?.securityDeposit ?? 0,
          discount: quote.discountAmount ?? quote.discount ?? reservation?.discountAmount ?? 0,
          promoCode: quote.appliedPromotionCode || promoCode || "",
          total: payableAmount,
          totalContract: quote.totalContractAmount ?? reservation?.quotedTotal ?? payableAmount,
        }
      : null,
  };
}

export function isUsableQrImageUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    if (parsed.searchParams.has("acc") && !parsed.searchParams.get("acc")?.trim()) return false;
    return true;
  } catch {
    return false;
  }
}

export function resolveOrderQrCandidates(order) {
  if (!order) return [];
  const memo = String(order.transferContent || order.code || "").trim();
  const bankCode = String(order.bankCode || "").trim();
  const accountNo = String(order.accountNo || "").trim();
  const accountName = String(order.accountName || "").trim();
  const amount = Number(order.amount) || 0;
  const candidates = [];
  const pushUnique = (url) => {
    if (url && !candidates.includes(url)) candidates.push(url);
  };

  if (bankCode && accountNo) {
    pushUnique(buildSePayQrUrl({ amount, description: memo, bankCode, accountNo }));
    const fallbackUrl = buildVietQrFallbackUrl({ amount, description: memo, bankCode, accountNo, accountName });
    if (isUsableQrImageUrl(order.qrImageUrl) && !order.qrImageUrl.startsWith(SEPAY_CONFIG.fallbackBaseUrl)) {
      pushUnique(order.qrImageUrl.trim());
    }
    pushUnique(fallbackUrl);
  } else if (isUsableQrImageUrl(order.qrImageUrl)) {
    pushUnique(order.qrImageUrl.trim());
  }

  return candidates;
}

export function isConfirmedPaidStatus(result) {
  if (!result || result.requiresReconciliation) return false;
  const paymentStatus = String(result.paymentStatus || result.status || "").trim().toLowerCase();
  if (!["succeeded", "paid"].includes(paymentStatus)) return false;

  const invoiceStatus = String(result.invoiceStatus || "").trim().toLowerCase();
  if (invoiceStatus && invoiceStatus !== "paid") return false;

  const reservationStatus = String(result.reservationStatus || "").trim().toLowerCase();
  if (reservationStatus && !["confirmed", "converted"].includes(reservationStatus)) return false;

  return true;
}
