// Shared pure domain rules for the unified Pricing -> Booking -> Payment flow.
// Keeps filter state, URL serialization (no PII), draft/reservation storage isolation,
// and payment status classification consistent across Guest and Customer screens.

import { SEPAY_ORDER_STORAGE_KEY } from "../../constants/sepayConfig.js";
import { GOODS_CATEGORIES, isCategoryAllowedForStorage } from "./bookingGoods.js";
import { parseValidAgreementId } from "./storageEntryAccess.js";

export const DEFAULT_PRICING_FILTERS = Object.freeze({
  facilityId: "all",
  minAreaM2: "",
  startDate: "",
  durationMonths: "",
  onlyAvailable: false,
});

export const PRICING_DURATION_OPTIONS = Object.freeze([
  { months: 1, percent: 0, vi: "1 tháng", en: "1 month" },
  { months: 3, percent: 5, vi: "3 tháng", en: "3 months" },
  { months: 6, percent: 10, vi: "6 tháng", en: "6 months" },
  { months: 12, percent: 15, vi: "12 tháng", en: "12 months" },
]);

export const DEFAULT_ARRIVAL_TIME = "09:00";

// FR-2-01 / #199: expected arrival slots from openingTime to 1 hour before closingTime (hourly).
export function buildArrivalTimeOptions(openingTime, closingTime) {
  const parseHour = (raw, fallback) => {
    const m = /^(\d{1,2}):(\d{2})/.exec(String(raw || "").trim());
    if (!m) return fallback;
    const h = Number(m[1]);
    return Number.isInteger(h) && h >= 0 && h <= 23 ? h : fallback;
  };
  const openH = parseHour(openingTime, 7);
  const closeH = parseHour(closingTime, 21);
  const lastH = Math.max(openH, closeH - 1);
  const slots = [];
  for (let h = openH; h <= lastH; h += 1) {
    slots.push(`${String(h).padStart(2, "0")}:00`);
  }
  return slots.length ? slots : [DEFAULT_ARRIVAL_TIME];
}

// Clamp persisted/selected arrivalTime to valid slots for the active facility's opening hours.
export function resolveEffectiveArrivalTime(rawArrivalTime, openingTime, closingTime) {
  const slots = buildArrivalTimeOptions(openingTime, closingTime);
  const trimmed = typeof rawArrivalTime === "string" ? rawArrivalTime.trim() : "";
  if (trimmed && slots.includes(trimmed)) return trimmed;
  if (slots.includes(DEFAULT_ARRIVAL_TIME)) return DEFAULT_ARRIVAL_TIME;
  return slots[0];
}

export const BOOKING_DRAFT_STORAGE_KEY = "gobox:booking-draft-v2";
export const PENDING_BOOKING_STORAGE_KEY = "gobox:pending-booking-reservation-v1";
export const PENDING_SELECTION_STORAGE_KEY = "gobox:pending-booking-selection-v1";
export function isValidIsoDateString(value) {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
  const [y, m, d] = trimmed.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function parseIsoDateToLocal(iso) {
  if (!isValidIsoDateString(iso)) return undefined;
  const [y, m, d] = iso.trim().split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function formatIsoDateDisplay(iso, lang = "vi") {
  const dt = parseIsoDateToLocal(iso);
  if (!dt) return "";
  return dt.toLocaleDateString(lang === "en" ? "en-US" : "vi-VN");
}

export function parseDurationMonths(raw) {
  if (raw === "" || raw == null) return "";
  const n = Number(String(raw).trim());
  if (!PRICING_DURATION_OPTIONS.some(opt => opt.months === n)) return "";
  return String(n);
}

export function parseMinAreaM2(raw) {
  if (raw === "" || raw == null) return "";
  const cleaned = String(raw).trim().replace(/,/g, ".");
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return "";
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n <= 0) return "";
  return String(n);
}

export function parsePricingFiltersFromParams(searchParams) {
  const get = (k) => (typeof searchParams?.get === "function" ? searchParams.get(k) : null);
  const rawFacility = (get("facilityId") || "").trim();
  const facilityId = rawFacility && rawFacility !== "all" ? rawFacility : "all";
  const minAreaM2 = parseMinAreaM2(get("minSize"));
  const rawDate = (get("startDate") || "").trim();
  const startDate = isValidIsoDateString(rawDate) ? rawDate : "";
  const durationMonths = parseDurationMonths(get("months"));
  const onlyAvailable = get("available") === "true";
  const mode = ["standard", "frozen"].includes(get("mode")) ? get("mode") : "all";
  return {
    filters: { facilityId, minAreaM2, startDate, durationMonths, onlyAvailable },
    mode,
  };
}

export function writePricingFiltersToParams(currentParams, filters, mode = "all") {
  const next = new URLSearchParams(currentParams);
  if (filters.facilityId && filters.facilityId !== "all") next.set("facilityId", String(filters.facilityId));
  else next.delete("facilityId");

  const validMinArea = parseMinAreaM2(filters.minAreaM2);
  if (validMinArea) next.set("minSize", validMinArea);
  else next.delete("minSize");

  if (isValidIsoDateString(filters.startDate)) next.set("startDate", filters.startDate);
  else next.delete("startDate");

  const validMonths = parseDurationMonths(filters.durationMonths);
  if (validMonths) next.set("months", validMonths);
  else next.delete("months");

  if (filters.onlyAvailable) next.set("available", "true");
  else next.delete("available");

  if (mode === "standard" || mode === "frozen") next.set("mode", mode);
  else next.delete("mode");

  return next;
}

export function countActivePricingFilters(filters = DEFAULT_PRICING_FILTERS) {
  let count = 0;
  if (filters.facilityId && filters.facilityId !== "all") count += 1;
  if (parseMinAreaM2(filters.minAreaM2)) count += 1;
  if (isValidIsoDateString(filters.startDate)) count += 1;
  if (parseDurationMonths(filters.durationMonths)) count += 1;
  if (filters.onlyAvailable) count += 1;
  return count;
}

export function hasCompleteRentalPeriod(filters = DEFAULT_PRICING_FILTERS) {
  return isValidIsoDateString(filters.startDate) && Boolean(parseDurationMonths(filters.durationMonths));
}

export function addressSearchKey(value) {
  return String(value || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/đ/g, "d").replace(/[^a-z0-9]/g, "");
}

export function cityTag(city) {
  const key = addressSearchKey(city);
  if (["hochiminhcity", "hochiminh", "tphcm", "hcm", "thanhphohochiminh"].includes(key)) return "TP.HCM";
  if (["hanoi", "hanoicity"].includes(key)) return "Hà Nội";
  return city || "";
}

export function facilityAddressLabel(facility) {
  return [cityTag(facility.city), facility.address || facility.addressLine, facility.name].filter(Boolean).join(" · ");
}

export function getAppliedFilterTags(filters = DEFAULT_PRICING_FILTERS, facilities = [], lang = "vi") {
  const isEn = lang === "en";
  const tags = [];

  if (filters.facilityId && filters.facilityId !== "all") {
    const fac = facilities.find((f) => String(f.id) === String(filters.facilityId));
    tags.push({
      key: "facilityId",
      label: fac ? facilityAddressLabel(fac) : `${isEn ? "Location" : "Cơ sở"} #${filters.facilityId}`,
      removePatch: { facilityId: "all" },
    });
  }

  const validMinArea = parseMinAreaM2(filters.minAreaM2);
  if (validMinArea) {
    tags.push({
      key: "minAreaM2",
      label: `${isEn ? "Size" : "Kích thước"}: ≥ ${validMinArea} m²`,
      removePatch: { minAreaM2: "" },
    });
  }

  if (isValidIsoDateString(filters.startDate)) {
    tags.push({
      key: "startDate",
      label: `${isEn ? "Start" : "Bắt đầu"}: ${formatIsoDateDisplay(filters.startDate, lang)}`,
      removePatch: { startDate: "" },
    });
  }

  const validMonths = parseDurationMonths(filters.durationMonths);
  if (validMonths) {
    const opt = PRICING_DURATION_OPTIONS.find((o) => String(o.months) === validMonths);
    const durationLabel = opt ? (isEn ? opt.en : opt.vi) : `${validMonths} ${isEn ? "months" : "tháng"}`;
    tags.push({
      key: "durationMonths",
      label: `${isEn ? "Term" : "Thời hạn"}: ${durationLabel}`,
      removePatch: { durationMonths: "" },
    });
  }

  if (filters.onlyAvailable) {
    tags.push({
      key: "onlyAvailable",
      label: isEn ? "Available only" : "Chỉ hiện kho còn trống",
      removePatch: { onlyAvailable: false },
    });
  }

  return tags;
}

export function buildPricingReturnPath({ facilityId = "all", startDate = "", durationMonths = "", onlyAvailable = false, mode = "all" } = {}) {
  const params = writePricingFiltersToParams(new URLSearchParams(), { facilityId, startDate, durationMonths, onlyAvailable }, mode);
  const qs = params.toString();
  return qs ? `/storage?${qs}` : "/storage";
}

// Never puts PII (name, email, phone, home address) into URL query strings.
export function buildBookingSelectionPath({ facilityId, unitTypeId, startDate = "", durationMonths = "", step = "details" } = {}) {
  const facId = parseValidAgreementId(facilityId);
  const typeId = parseValidAgreementId(unitTypeId);
  if (!facId || !typeId) return null;

  const params = new URLSearchParams();
  params.set("step", step === "quote" ? "quote" : "details");
  params.set("facilityId", String(facId));
  params.set("unitTypeId", String(typeId));

  if (isValidIsoDateString(startDate)) {
    params.set("startDate", startDate.trim());
  }
  const validMonths = parseDurationMonths(durationMonths);
  if (validMonths) {
    params.set("months", validMonths);
  }
  return `/customer/booking?${params.toString()}`;
}

export function parseBookingSelectionFromParams(searchParams) {
  const get = (k) => (typeof searchParams?.get === "function" ? searchParams.get(k) : null);
  const facilityId = parseValidAgreementId(get("facilityId"));
  const unitTypeId = parseValidAgreementId(get("unitTypeId"));
  const rawStep = (get("step") || "details").trim().toLowerCase();
  const step = rawStep === "quote" ? "quote" : "details";
  const rawDate = (get("startDate") || "").trim();
  const startDate = isValidIsoDateString(rawDate) ? rawDate : "";
  const durationMonths = parseDurationMonths(get("months"));

  if (!facilityId || !unitTypeId) return null;
  return { facilityId, unitTypeId, step, startDate, durationMonths };
}

export function monthsToBookingDuration(months) {
  const n = Number(months);
  if (!Number.isInteger(n) || n < 1 || n > 12) return "1 tháng";
  if (n === 12) return "12 tháng";
  return `${n} tháng`;
}

export function partitionGoodsForStorageMode(categories = [], storageMode = "standard") {
  const kept = [];
  const incompatible = [];
  for (const id of categories || []) {
    const item = GOODS_CATEGORIES.find((c) => c.id === id);
    if (!item || isCategoryAllowedForStorage(item, storageMode)) {
      kept.push(id);
    } else {
      incompatible.push(id);
    }
  }
  return { kept, incompatible };
}

export function readScopedStorage(key, ownerUserId, storage = typeof sessionStorage !== "undefined" ? sessionStorage : null) {
  if (!storage || !ownerUserId) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || String(parsed.ownerUserId) !== String(ownerUserId)) {
      storage.removeItem(key);
      return null;
    }
    return parsed;
  } catch {
    try { storage.removeItem(key); } catch { /* ignore */ }
    return null;
  }
}

export function writeScopedStorage(key, ownerUserId, payload, storage = typeof sessionStorage !== "undefined" ? sessionStorage : null) {
  if (!storage || !ownerUserId) return;
  try {
    storage.setItem(key, JSON.stringify({ ...payload, ownerUserId: String(ownerUserId), updatedAt: Date.now() }));
  } catch { /* ignore storage quota errors */ }
}

export function clearBookingSessionData(storage = typeof sessionStorage !== "undefined" ? sessionStorage : null) {
  if (!storage) return;
  for (const key of [BOOKING_DRAFT_STORAGE_KEY, PENDING_BOOKING_STORAGE_KEY, PENDING_SELECTION_STORAGE_KEY, SEPAY_ORDER_STORAGE_KEY]) {
    try { storage.removeItem(key); } catch { /* ignore */ }
  }
}

export function getActivePendingReservation(ownerUserId, bookingKey, now = Date.now(), storage = typeof sessionStorage !== "undefined" ? sessionStorage : null) {
  const record = readScopedStorage(PENDING_BOOKING_STORAGE_KEY, ownerUserId, storage);
  if (!record || !record.reservation?.reservationId) return null;
  const holdUntilMs = record.order?.expiresAt || (record.reservation.holdUntil ? new Date(record.reservation.holdUntil).getTime() : 0);
  if (!holdUntilMs || holdUntilMs <= now) {
    try { storage?.removeItem(PENDING_BOOKING_STORAGE_KEY); } catch { /* ignore */ }
    return null;
  }
  if (bookingKey && record.bookingKey !== bookingKey) return null;
  return record;
}

export function classifyPaymentOutcome(statusDto, leftSeconds = 1) {
  const paymentStatus = String(statusDto?.paymentStatus || statusDto?.status || "").trim().toLowerCase();
  const reservationStatus = String(statusDto?.reservationStatus || "").trim().toLowerCase();
  const invoiceStatus = String(statusDto?.invoiceStatus || "").trim().toLowerCase();

  if (statusDto?.requiresReconciliation) return "reconciliation";
  if (["succeeded", "paid"].includes(paymentStatus) || reservationStatus === "confirmed" || reservationStatus === "converted") {
    return "succeeded";
  }
  if (paymentStatus === "cancelled" || reservationStatus === "cancelled" || invoiceStatus === "voided") {
    return "cancelled";
  }
  if (paymentStatus === "expired" || reservationStatus === "expired" || leftSeconds <= 0) {
    return "expired";
  }
  if (["failed", "declined", "error"].includes(paymentStatus)) {
    return "failed";
  }
  return "pending";
}
