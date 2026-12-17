// #157: facility rate versions on the BOM/Admin pricing screen. valid_to is EXCLUSIVE
// ([validFrom, validTo), like the schema and EffectivePeriod in the backend).

const isoDay = (value) => (typeof value === "string" ? value.slice(0, 10) : "");
const pad = (n) => String(n).padStart(2, "0");

function shiftIso(iso, days) {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;
}

export const formatIsoDate = (value) => {
  const iso = isoDay(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split("-").reverse().join("/") : "";
};

/** "active" | "scheduled" | "expired" on `today` (YYYY-MM-DD). */
export function rateState(rate, today) {
  const from = isoDay(rate?.validFrom);
  const to = isoDay(rate?.validTo);
  if (from > today) return "scheduled";
  if (!to || to > today) return "active";
  return "expired";
}

export const RATE_STATE_LABELS = {
  active: "Đang áp dụng",
  scheduled: "Hẹn áp dụng",
  expired: "Hết hiệu lực",
};

export function rateRangeLabel(validFrom, validTo, lang = "vi") {
  const from = formatIsoDate(validFrom);
  const to = isoDay(validTo);
  if (!to) return lang === "en" ? `From ${from} until the next rate` : `Từ ${from}, đến khi có giá mới`;
  return `${from} → ${lang === "en" ? "through" : "hết ngày"} ${formatIsoDate(shiftIso(to, -1))}`;
}

const toMoney = (raw) => {
  const text = String(raw ?? "").trim();
  if (text === "") return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : NaN;
};

/**
 * Finds the effective price range for (unitTypeId, onDate) from the loaded list.
 */
export function findEffectivePriceRange(priceRanges, unitTypeId, onDate) {
  const id = Number(unitTypeId);
  const day = isoDay(onDate);
  if (!Array.isArray(priceRanges) || !Number.isInteger(id) || id <= 0 || !day) return null;
  return (
    priceRanges.find((r) => {
      if (Number(r?.unitTypeId) !== id) return false;
      const from = isoDay(r?.validFrom);
      const to = isoDay(r?.validTo);
      return from <= day && (!to || to > day);
    }) ?? null
  );
}

/**
 * Builds the PUT /manager/facilities/{id}/pricing/rates body for a new version that replaces the current one.
 * Returns { payload } or { error } (localized text). An empty deposit means "use the deposit policy" (#151).
 */
export function buildReplaceRatePayload(form, { facilityId, today, priceRanges, lang = "vi" }) {
  const unitTypeId = Number(form?.unitTypeId);
  if (!facilityId) return { error: lang === "en" ? "Select a facility first." : "Chọn cơ sở trước khi đặt giá." };
  if (!Number.isInteger(unitTypeId) || unitTypeId <= 0) return { error: lang === "en" ? "Select a unit type." : "Chọn loại kho." };

  const monthlyRate = toMoney(form?.monthlyRate);
  if (monthlyRate === null || Number.isNaN(monthlyRate) || monthlyRate <= 0)
    return { error: lang === "en" ? "Monthly rent must be greater than zero." : "Tiền thuê tháng phải là số lớn hơn 0." };
  const depositAmount = toMoney(form?.depositAmount);
  if (Number.isNaN(depositAmount) || (depositAmount !== null && depositAmount < 0))
    return { error: lang === "en" ? "Deposit cannot be negative. Leave it blank to use the deposit policy." : "Tiền cọc không được âm (để trống để tính theo chính sách cọc)." };
  const bookingFee = toMoney(form?.bookingFee) ?? 0;
  if (Number.isNaN(bookingFee) || bookingFee < 0) return { error: lang === "en" ? "Booking fee cannot be negative." : "Phí đặt chỗ không được âm." };

  const validFrom = isoDay(form?.validFrom);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(validFrom)) return { error: lang === "en" ? "Select an effective date." : "Chọn ngày bắt đầu áp dụng." };
  if (validFrom < today) return { error: lang === "en" ? "The rate must start today or later." : "Giá mới phải bắt đầu từ hôm nay trở đi." };

  const activeRange = findEffectivePriceRange(priceRanges, unitTypeId, validFrom);
  if (
    activeRange &&
    (monthlyRate < Number(activeRange.minMonthlyRate) || monthlyRate > Number(activeRange.maxMonthlyRate))
  ) {
    const minText = Number(activeRange.minMonthlyRate).toLocaleString(lang === "vi" ? "vi-VN" : "en-US");
    const maxText = Number(activeRange.maxMonthlyRate).toLocaleString(lang === "vi" ? "vi-VN" : "en-US");
    return {
      error: lang === "en" ? `Monthly rent must be within the effective range (${minText} - ${maxText} VND).` : `Tiền thuê tháng phải nằm trong khung giá hiệu lực (${minText} - ${maxText} đ).`,
    };
  }

  return {
    payload: {
      facilityId: Number(facilityId),
      unitTypeId,
      monthlyRate,
      depositAmount,
      bookingFee,
      validFrom,
      replaceCurrentRate: true,
    },
  };
}

export function buildCreatePriceRangePayload(form, { today, lang = "vi" }) {
  const unitTypeId = Number(form?.unitTypeId);
  if (!Number.isInteger(unitTypeId) || unitTypeId <= 0) return { error: lang === "en" ? "Select a unit type." : "Chọn loại kho." };

  const minMonthlyRate = toMoney(form?.minMonthlyRate);
  if (minMonthlyRate === null || Number.isNaN(minMonthlyRate) || minMonthlyRate < 0)
    return { error: lang === "en" ? "Minimum price must be non-negative." : "Giá tối thiểu phải là số không âm." };

  const maxMonthlyRate = toMoney(form?.maxMonthlyRate);
  if (maxMonthlyRate === null || Number.isNaN(maxMonthlyRate) || maxMonthlyRate < minMonthlyRate)
    return { error: lang === "en" ? "Maximum price cannot be below the minimum." : "Giá tối đa phải lớn hơn hoặc bằng giá tối thiểu." };

  const validFrom = isoDay(form?.validFrom);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(validFrom)) return { error: lang === "en" ? "Select an effective date." : "Chọn ngày bắt đầu áp dụng." };
  if (validFrom < today) return { error: lang === "en" ? "The price range must start today or later." : "Khung giá mới phải bắt đầu từ hôm nay trở đi." };

  return {
    payload: {
      unitTypeId,
      minMonthlyRate,
      maxMonthlyRate,
      validFrom,
      replaceCurrentRange: true,
    },
  };
}

const RATE_ERROR_TEXT = {
  "Operations.PriceOutsideRange": "Tiền thuê nằm ngoài khung giá BOM đặt cho loại kho này.",
  "Operations.PriceRangeOverlap": "Loại kho này đã có khung giá hẹn bắt đầu từ ngày đó hoặc muộn hơn.",
  "Operations.PriceRangeInvalid": "Khung giá mới phải có giá tối thiểu <= giá tối đa, không âm và từ hôm nay trở đi.",
  "Operations.PriceRangeCloseInvalid": "Ngày đóng khung giá phải từ hôm nay trở đi và sau ngày bắt đầu.",
  "Operations.RateOverlap": "Loại kho này đã có giá hẹn bắt đầu từ ngày đó hoặc muộn hơn. Chọn ngày sớm hơn giá hẹn đó.",
  "Operations.RateInUse": "Đã có đơn đặt kho dùng giá hiện tại bắt đầu từ ngày đó trở đi, nên không đổi giá từ ngày đó được. Chọn ngày muộn hơn.",
  "Operations.RateReplaceInvalid": "Giá mới phải bắt đầu từ hôm nay trở đi và không đặt ngày kết thúc.",
  "Operations.UnitTypeNotFound": "Loại kho không tồn tại hoặc đã ngừng dùng.",
  "Operations.FacilityNotFound": "Không tìm thấy cơ sở.",
};

const RATE_ERROR_EN = {
  "Operations.PriceOutsideRange": "Rent is outside the allowed range for this unit type.",
  "Operations.PriceRangeOverlap": "Another range is already scheduled for this date or later.",
  "Operations.PriceRangeInvalid": "Check the price limits and choose today or a later date.",
  "Operations.PriceRangeCloseInvalid": "The closing date must be after the start date and cannot be in the past.",
  "Operations.RateOverlap": "Choose a date before the next scheduled rate.",
  "Operations.RateInUse": "A booking already uses this rate. Choose a later date.",
  "Operations.RateReplaceInvalid": "Choose today or a later start date and leave the end date blank.",
  "Operations.UnitTypeNotFound": "This unit type is unavailable.",
  "Operations.FacilityNotFound": "Facility not found.",
};

export function rateErrorText(err, fallback, lang = "vi") {
  const code = err?.raw?.errorCode ?? err?.errorCode;
  if (lang === "en") return RATE_ERROR_EN[code] ?? fallback ?? "Unable to save rate.";
  const serverMsg = err?.raw?.message ?? err?.message;
  if (code === "Operations.PriceOutsideRange" && serverMsg && /khung giá|[\d.,]+ - [\d.,]+/i.test(serverMsg)) {
    return serverMsg;
  }
  return RATE_ERROR_TEXT[code] ?? serverMsg ?? fallback ?? "Không lưu được giá.";
}
