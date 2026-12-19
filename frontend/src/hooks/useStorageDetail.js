import { getGoodsError } from "../domain/usecases/bookingGoods";
import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import catalogApi from "../services/api/catalogApi";
import reservationApi from "../services/api/reservationApi";
import paymentApi from "../services/api/paymentApi";
import { getStorageUnitPhoto } from "../constants/assets";
import BUSINESS_CONFIG from "../config/businessConfig";
import { useLanguage } from "../context/LanguageContext";

const WEEKDAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function toISODate(date) {
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 10);
}

const WEEKDAYS_SHORT_VI = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

function formatDateCompact(date, isVi = false) {
  const dayStr = String(date.getDate()).padStart(2, "0");
  const monthStr = String(date.getMonth() + 1).padStart(2, "0");
  if (isVi) return `${WEEKDAYS_SHORT_VI[date.getDay()]}, ${dayStr}/${monthStr}/${date.getFullYear()}`;
  return `${WEEKDAYS_SHORT[date.getDay()]}, ${monthStr}/${dayStr}/${date.getFullYear()}`;
}

function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

function nextFriday(base) {
  const day = base.getDay();
  let diff = (5 - day + 7) % 7 || 7;
  if (diff <= 1) diff += 7;
  return addDays(base, diff);
}

export function useStorageDetail() {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { t, lang } = useLanguage();
  const isVi = lang === "vi";
  const unitFromState = location.state?.unit || null;

  const [unit, setUnit] = useState(unitFromState);
  const [unitLoading, setUnitLoading] = useState(!unitFromState);
  const [unitError, setUnitError] = useState("");

  useEffect(() => {
    if (unitFromState) {
      setUnit(unitFromState);
      setUnitLoading(false);
      return;
    }

    const qFacilityId = Number(searchParams.get("facilityId"));
    const qUnitId = Number(searchParams.get("unitId"));

    let active = true;
    setUnitLoading(true);
    setUnitError("");

    async function hydrateUnit() {
      try {
        const [facilities, unitTypes] = await Promise.all([
          catalogApi.getFacilities(),
          catalogApi.getUnitTypes(),
        ]);

        const targetFacility = qFacilityId
          ? facilities.find((f) => f.id === qFacilityId) || facilities[0]
          : facilities[0];

        if (!targetFacility) {
          if (active) setUnitError("No active storage facilities found.");
          return;
        }

        const available = await catalogApi.getAvailableUnits(targetFacility.id);
        const picked = qUnitId
          ? available.find((u) => u.id === qUnitId) || available[0]
          : available[0];

        if (!picked) {
          if (active) setUnitError("No available units found at this facility.");
          return;
        }

        const unitType = unitTypes.find((ut) => ut.id === picked.unitTypeId);
        const categoryName = picked.storageCategory || picked.categoryName || unitType?.categoryName || unitType?.name || "Kho hàng khô";
        const length = picked.customLengthM ?? picked.length ?? unitType?.lengthM ?? 2;
        const width = picked.customWidthM ?? picked.width ?? unitType?.widthM ?? 1.5;
        const height = picked.customHeightM ?? picked.height ?? unitType?.heightM ?? 2.5;
        const area = picked.customAreaM2 ?? picked.area ?? picked.areaM2 ?? unitType?.areaM2 ?? Number((length * width).toFixed(1));
        const dimension = `${length}m × ${width}m`;

        if (active) {
          setUnit({
            id: picked.id,
            facilityId: picked.facilityId,
            unitTypeId: picked.unitTypeId,
            unitCode: picked.unitCode,
            facilityName: targetFacility.name,
            address: targetFacility.address,
            floorLabel: picked.floorLabel || "1",
            zoneLabel: picked.zoneLabel || "A",
            floor: [picked.floorLabel && `Tầng ${picked.floorLabel}`, picked.zoneLabel && `Khu ${picked.zoneLabel}`]
              .filter(Boolean)
              .join(" • "),
            dimension,
            sizeLabel: dimension,
            length,
            width,
            height: `${height}m`,
            area,
            areaM2: area,
            volume: picked.volume || `${(area * height).toFixed(1)} m³`,
            categoryName,
            typeName: categoryName,
            fitNote: unitType?.description || "",
            storageMode: picked.storageMode ?? unitType?.storageMode ?? (unitType?.code?.startsWith("FRZ-") || (picked.unitCode?.includes("-FRZ-") || picked.unitCode?.includes("-COLD-")) ? "frozen" : null),
            rentPrice: picked.monthlyRate ?? picked.monthlyPrice ?? 0,
            image: picked.imageUrl || getStorageUnitPhoto(unitType?.code, picked.id),
          });
        }
      } catch (err) {
        if (active) setUnitError(err?.message || "Unable to load selected storage unit.");
      } finally {
        if (active) setUnitLoading(false);
      }
    }

    hydrateUnit();
    return () => {
      active = false;
    };
  }, [unitFromState, searchParams]);

  const [moveInOption, setMoveInOption] = useState("today");
  const [durationMonths, setDurationMonths] = useState(1);
  const [voucherInput, setVoucherInput] = useState("");
  const [appliedVoucher, setAppliedVoucher] = useState("");
  const [agreeTerms, setAgreeTerms] = useState(true);
  const [agreeLock, setAgreeLock] = useState(true);

  const holdMinutes = BUSINESS_CONFIG.RESERVATION.HOLD_TIMEOUT_MINUTES;

  const today = useMemo(() => new Date(new Date().setHours(0, 0, 0, 0)), []);
  const tomorrow = useMemo(() => addDays(today, 1), [today]);
  const friday = useMemo(() => nextFriday(today), [today]);
  const minCustomDateISO = toISODate(today);
  const [customDate, setCustomDate] = useState(minCustomDateISO);

  const moveInOptions = useMemo(
    () => [
      { id: "today", label: `${isVi ? "Hôm nay" : "Today"} (${formatDateCompact(today, isVi)})` },
      { id: "tomorrow", label: `${isVi ? "Ngày mai" : "Tomorrow"} (${formatDateCompact(tomorrow, isVi)})` },
      { id: "fri", label: formatDateCompact(friday, isVi) },
      { id: "custom", label: t("booking.custom_date", "Custom Date") },
    ],
    [today, tomorrow, friday, t, isVi]
  );

  const resolvedStartDate = useMemo(() => {
    if (moveInOption === "tomorrow") return tomorrow;
    if (moveInOption === "fri") return friday;
    if (moveInOption === "custom") {
      const parsed = customDate ? new Date(`${customDate}T00:00:00`) : null;
      return parsed && !Number.isNaN(parsed.getTime()) ? parsed : today;
    }
    return today;
  }, [moveInOption, today, tomorrow, friday, customDate]);

  const isCustomDateInvalid = moveInOption === "custom" && (!customDate || customDate < minCustomDateISO);
  // Pre-confirmation screen displays the hold policy duration statically; live countdown starts after booking confirmation.
  const holdCountdownStr = `${String(holdMinutes).padStart(2, "0")}:00`;
  const resolvedStartDateLabel = formatDateCompact(resolvedStartDate, isVi);

  const [pricing, setPricing] = useState(null);
  const [pricingLoading, setPricingLoading] = useState(false);
  const [pricingError, setPricingError] = useState("");

  useEffect(() => {
    if (!unit?.facilityId || !unit?.unitTypeId || isCustomDateInvalid) {
      setPricingLoading(false);
      return;
    }
    let active = true;
    setPricingLoading(true);
    setPricingError("");
    catalogApi
      .getPricingQuote({
        facilityId: unit.facilityId,
        unitTypeId: unit.unitTypeId,
        startDate: toISODate(resolvedStartDate),
        durationMonths,
        promotionCode: appliedVoucher.trim() || undefined,
      })
      .then((data) => {
        if (active) setPricing(data);
      })
      .catch((err) => {
        if (active) {
          setPricingError(err?.message || "Unable to calculate pricing quote.");
          if (appliedVoucher) setPricing(null);
        }
      })
      .finally(() => {
        if (active) setPricingLoading(false);
      });
    return () => {
      active = false;
    };
  }, [unit?.facilityId, unit?.unitTypeId, durationMonths, appliedVoucher, resolvedStartDate, isCustomDateInvalid]);

  const handleApplyVoucher = () => {
    setAppliedVoucher(voucherInput.trim());
  };

  const handleClearVoucher = () => {
    setVoucherInput("");
    setAppliedVoucher("");
  };

  const [goods, setGoods] = useState({ goodsCategories: [], goodsDescription: "" });
  const patchGoods = values => setGoods(old => ({ ...old, ...values }));
  const [booking, setBooking] = useState(null);
  const [bookingLoading, setBookingLoading] = useState(false);
  const [bookingError, setBookingError] = useState("");

  const unitStorageMode = unit?.storageMode ?? ((unit?.unitCode?.includes("-FRZ-") || unit?.unitCode?.includes("-COLD-")) ? "frozen" : null);
  const canSubmit = !getGoodsError(goods.goodsCategories, goods.goodsDescription, lang, unitStorageMode) && Boolean(unit) && agreeTerms && agreeLock && !pricingLoading && !bookingLoading && !isCustomDateInvalid && !pricingError;

  const submitBooking = async () => {
    if (!canSubmit) return null;
    setBookingLoading(true);
    setBookingError("");
    const idempotencyKey = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `rsv-${Date.now()}`;
    try {
      const reservation = await reservationApi.createReservation({
        facilityId: unit.facilityId,
        unitTypeId: unit.unitTypeId,
        storageUnitId: Number.isInteger(unit.id) ? unit.id : undefined,
        startDate: toISODate(resolvedStartDate),
        durationMonths,
        promotionCode: appliedVoucher.trim() || undefined,
        idempotencyKey,
        ...goods,
      });
      const checkout = await paymentApi.createCheckout({
        reservationId: reservation.reservationId,
        paymentMethod: "bank_transfer",
      });
      setBooking({ reservation, checkout });
      navigate("/customer/checkout", { state: { checkout, reservation } });
      return { reservation, checkout };
    } catch (err) {
      if (err?.status === 409) {
        setBookingError("Ô kho hoặc ngày bạn chọn vừa được người khác đặt trước. Vui lòng chọn ngày hoặc ô kho khác.");
      } else if (err?.status === 401) {
        setBookingError("Vui lòng đăng nhập để đặt chỗ.");
      } else {
        setBookingError(err?.message || "Đặt chỗ thất bại. Vui lòng thử lại.");
      }
      throw err;
    } finally {
      setBookingLoading(false);
    }
  };

  return {
    goods, patchGoods,
    unit,
    unitLoading,
    unitError,
    moveInOptions,
    moveInOption,
    setMoveInOption,
    customDate,
    setCustomDate,
    minCustomDateISO,
    isCustomDateInvalid,
    resolvedStartDate,
    resolvedStartDateLabel,
    holdMinutes,
    holdCountdownStr,
    durationMonths,
    setDurationMonths,
    voucherInput,
    setVoucherInput,
    appliedVoucher,
    handleApplyVoucher,
    handleClearVoucher,
    agreeTerms,
    setAgreeTerms,
    agreeLock,
    setAgreeLock,
    canSubmit,
    pricing,
    pricingLoading,
    pricingError,
    booking,
    bookingLoading,
    bookingError,
    submitBooking,
  };
}
