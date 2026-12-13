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

export function rateRangeLabel(validFrom, validTo) {
  const from = formatIsoDate(validFrom);
  const to = isoDay(validTo);
  if (!to) return `Từ ${from}, đến khi có giá mới`;
  return `${from} → hết ngày ${formatIsoDate(shiftIso(to, -1))}`;
}

const toMoney = (raw) => {
  const text = String(raw ?? "").trim();
  if (text === "") return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : NaN;
};

/**
 * Builds the PUT /manager/facilities/{id}/pricing/rates body for a new version that replaces the current one.
 * Returns { payload } or { error } (Vietnamese text). An empty deposit means "use the deposit policy" (#151).
 */
export function buildReplaceRatePayload(form, { facilityId, today }) {
  const unitTypeId = Number(form?.unitTypeId);
  if (!facilityId) return { error: "Chọn cơ sở trước khi đặt giá." };
  if (!Number.isInteger(unitTypeId) || unitTypeId <= 0) return { error: "Chọn loại kho." };

  const monthlyRate = toMoney(form?.monthlyRate);
  if (monthlyRate === null || Number.isNaN(monthlyRate) || monthlyRate <= 0)
    return { error: "Tiền thuê tháng phải là số lớn hơn 0." };
  const depositAmount = toMoney(form?.depositAmount);
  if (Number.isNaN(depositAmount) || (depositAmount !== null && depositAmount < 0))
    return { error: "Tiền cọc không được âm (để trống để tính theo chính sách cọc)." };
  const bookingFee = toMoney(form?.bookingFee) ?? 0;
  if (Number.isNaN(bookingFee) || bookingFee < 0) return { error: "Phí đặt chỗ không được âm." };

  const validFrom = isoDay(form?.validFrom);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(validFrom)) return { error: "Chọn ngày bắt đầu áp dụng." };
  if (validFrom < today) return { error: "Giá mới phải bắt đầu từ hôm nay trở đi." };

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

const RATE_ERROR_TEXT = {
  "Operations.PriceOutsideRange": "Tiền thuê nằm ngoài khung giá BOM đặt cho loại kho này.",
  "Operations.RateOverlap": "Loại kho này đã có giá hẹn bắt đầu từ ngày đó hoặc muộn hơn. Chọn ngày sớm hơn giá hẹn đó.",
  "Operations.RateInUse": "Đã có đơn đặt kho dùng giá hiện tại bắt đầu từ ngày đó trở đi, nên không đổi giá từ ngày đó được. Chọn ngày muộn hơn.",
  "Operations.RateReplaceInvalid": "Giá mới phải bắt đầu từ hôm nay trở đi và không đặt ngày kết thúc.",
  "Operations.UnitTypeNotFound": "Loại kho không tồn tại hoặc đã ngừng dùng.",
  "Operations.FacilityNotFound": "Không tìm thấy cơ sở.",
};

export function rateErrorText(err, fallback = "Không lưu được giá.") {
  const code = err?.raw?.errorCode ?? err?.errorCode;
  return RATE_ERROR_TEXT[code] ?? err?.raw?.message ?? err?.message ?? fallback;
}
