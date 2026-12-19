import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Box,
  CalendarDays,
  Clock,
  MapPin,
  Package,
  Phone,
  RefreshCw,
  Snowflake,
  UserRound,
  Headset,
  X,
} from "lucide-react";
import { useCustomerText } from "../hooks/useCustomerText";
import { useAuth } from "../context/AuthContext";
import RentalContractDialog from "../components/RentalContractDialog";
import { buildContractPreview, reviewedPrices } from "../domain/usecases/rentalContract";
import { getLiveBookingQuote } from "../domain/usecases/liveBookingQuote";
import { getGoodsError } from "../domain/usecases/bookingGoods";
import { apiErrorText } from "../domain/usecases/apiErrorText";
import {
  BOOKING_DRAFT_STORAGE_KEY,
  DEFAULT_ARRIVAL_TIME,
  PENDING_BOOKING_STORAGE_KEY,
  PRICING_DURATION_OPTIONS,
  buildArrivalTimeOptions,
  buildBookingSelectionPath,
  buildPricingReturnPath,
  getActivePendingReservation,
  monthsToBookingDuration,
  parseBookingSelectionFromParams,
  parseIsoDateToLocal,
  partitionGoodsForStorageMode,
  readScopedStorage,
  resolveEffectiveArrivalTime,
  writeScopedStorage,
} from "../domain/usecases/pricingBookingFlow";
import BookingGoods from "../components/BookingGoods";
import BookingGlassButton from "../components/BookingGlassButton";
import { TERMS_VERSION } from "../domain/usecases/rentalTerms";
import BookingTerms from "../components/BookingTerms";
import BookingQuote from "../components/BookingQuote";
import BookingInvoicePreview from "../components/BookingInvoicePreview";
import BookingStepper from "../components/BookingStepper";
import ZaloLogo from "../components/ZaloLogo";
import Header from "../components/Header";
import { useInsurancePlans } from "../hooks/useInsurancePlans";
import { coverageOptions } from "../domain/usecases/bookingProtection";
import { BookingDate, BookingProtection } from "../components/BookingProtection";
import { SUPPORT_CONTACT } from "../data/helpTopics";
import { TYPE_INFO, isFrozen, num, useStorageCatalog } from "../data/storageCatalog";
import catalogApi from "../services/api/catalogApi";
import reservationApi from "../services/api/reservationApi";
import paymentApi from "../services/api/paymentApi";
import {
  SEPAY_ORDER_STORAGE_KEY,
  buildBookingQrOrder,
  toLocalIsoDate,
  todayInTimeZone,
} from "../constants/sepayConfig";
import "../styles/booking.css";
import "../styles/booking-stack.css";
import { useStorageNames } from "../hooks/useStorageNames";

function Panel({ title, icon: Icon, children, className = "" }) {
  return (
    <section className={`booking-panel ${className}`.trim()}>
      {title && (
        <h2>
          {Icon && <Icon size={21} aria-hidden="true" />}
          {title}
        </h2>
      )}
      {children}
    </section>
  );
}

function BookingSupport({ isEn }) {
  const id = useId();
  const label = isEn ? "GoBox support" : "Hỗ trợ GoBox";
  return (
    <>
      <button type="button" className="booking-help-trigger" popoverTarget={id} aria-label={label} title={label}>
        <Headset size={24} aria-hidden="true" />
      </button>
      <aside id={id} popover="auto" className="booking-help-menu" aria-label={label}>
        <div className="booking-help-title">
          <strong>{label}</strong>
          <button type="button" popoverTarget={id} popoverTargetAction="hide" aria-label={isEn ? "Close" : "Đóng"}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <a href={SUPPORT_CONTACT.zalo} target="_blank" rel="noreferrer">
          <ZaloLogo size={24} /> {isEn ? "Chat via Zalo" : "Nhắn tin qua Zalo"}
        </a>
        <a href={`tel:${SUPPORT_CONTACT.phone}`}>
          <Phone size={19} aria-hidden="true" /> {SUPPORT_CONTACT.phoneDisplay}
        </a>
      </aside>
    </>
  );
}

export default function CustomerStorageBooking() {
  const names = useStorageNames();
  const { tx, lang, money: localizedMoney } = useCustomerText();
  const isEn = lang === "en";
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const headingRef = useRef(null);
  const formRef = useRef(null);
  const fieldIdPrefix = useId();

  const selection = useMemo(() => parseBookingSelectionFromParams(params), [params]);

  // Fallback redirect URL if booking link is legacy (?step=service/space) or missing facilityId/unitTypeId.
  const fallbackPricingPath = useMemo(() => {
    const rawFac = params.get("facilityId");
    const rawDate = params.get("startDate") || "";
    const rawMonths = params.get("months") || "";
    return buildPricingReturnPath({
      facilityId: rawFac || "all",
      startDate: rawDate,
      durationMonths: rawMonths,
    });
  }, [params]);

  const { facilities, types, offers, loading: catalogLoading, error: catalogError, retry: retryCatalog } = useStorageCatalog();

  const facility = useMemo(
    () => (selection ? facilities.find((f) => Number(f.id) === selection.facilityId) || null : null),
    [facilities, selection]
  );

  const selectedCatalogType = useMemo(
    () => (selection ? types.find((t) => Number(t.id) === selection.unitTypeId) || null : null),
    [types, selection]
  );

  const selectedOffer = useMemo(() => {
    if (!facility || !selectedCatalogType) return null;
    return offers.find((o) => Number(o.facility.id) === Number(facility.id) && Number(o.type.id) === Number(selectedCatalogType.id)) || null;
  }, [offers, facility, selectedCatalogType]);

  const storageMode = selectedCatalogType ? (isFrozen(selectedCatalogType) ? "frozen" : "standard") : "standard";
  const today = useMemo(
    () => todayInTimeZone(facility?.timezone || facility?.timeZone),
    [facility?.timezone, facility?.timeZone]
  );
  const maxAdvanceDate = useMemo(() => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 30);
    return d;
  }, [today]);

  // Restore user-scoped non-PII draft on initial mount (strictly isolated by user.id).
  const initialDraft = useMemo(() => {
    const saved = readScopedStorage(BOOKING_DRAFT_STORAGE_KEY, user?.id);
    const urlDate = selection?.startDate ? parseIsoDateToLocal(selection.startDate) : undefined;
    const savedDate = saved?.startDate ? parseIsoDateToLocal(saved.startDate) : undefined;
    const urlMonths = selection?.durationMonths ? Number(selection.durationMonths) : null;
    const savedMonths = saved?.durationMonths ? Number(saved.durationMonths) : null;
    const durationMonths = urlMonths || (PRICING_DURATION_OPTIONS.some(o => o.months === savedMonths) ? savedMonths : 1);
    return {
      // Home pickup is locked (FB9), so a draft saved with "pickup" starts with no method chosen.
      deliveryMethod: saved?.deliveryMethod === "dropoff" ? "dropoff" : "",
      pickupAddress: saved?.pickupAddress || "",
      pickupNote: saved?.pickupNote || "",
      durationMonths,
      date: urlDate || savedDate || undefined,
      arrivalTime: typeof saved?.arrivalTime === "string" && saved.arrivalTime ? saved.arrivalTime : DEFAULT_ARRIVAL_TIME,
      goodsCategories: Array.isArray(saved?.goodsCategories) ? saved.goodsCategories : [],
      goodsDescription: typeof saved?.goodsDescription === "string" ? saved.goodsDescription : "",
      promoCode: typeof saved?.promoCode === "string" ? saved.promoCode : "",
      insurancePlan: "BASIC",
      declaredValue: "",
      paymentTiming: "now",
      paymentMethod: "qr",
    };
  }, [user?.id, selection?.startDate, selection?.durationMonths]);

  // Keep contact overrides in memory, separate from the persisted booking draft.
  const [edits, setEdits] = useState(null);
  const [editingId, setEditingId] = useState(false);
  const changes = edits?.owner === user?.id ? edits : null;
  const contactFields = [
    ["fullName", isEn ? "Full name" : "Họ và tên", "text", 150],
    ["phoneNumber", isEn ? "Phone number" : "Số điện thoại", "tel", 25],
    ["identityNumber", isEn ? "ID / Passport" : "CCCD / Hộ chiếu", "text", 30],
    ["email", "Email", "email", 254],
    ["address", isEn ? "Address" : "Địa chỉ", "text", 500],
  ];
  const contactValue = key => changes?.values[key] ?? user?.[key] ?? "";
  const contact = Object.fromEntries(contactFields.map(([key]) => [key, contactValue(key).trim()]));
  const contactErrors = {
    phoneNumber: !/^\+?[0-9 ()-]{7,25}$/.test(contact.phoneNumber) || contact.phoneNumber.replace(/\D/g,"").length < 7
      ? (isEn ? "Enter a valid phone number." : "Nhập số điện thoại hợp lệ.") : "",
    identityNumber: !/^[a-zA-Z0-9]{6,30}$/.test(contact.identityNumber)
      ? (isEn ? "Enter 6–30 letters or digits." : "Nhập từ 6 đến 30 chữ cái hoặc chữ số.") : "",
    email: !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email)
      ? (isEn ? "Enter a valid email." : "Nhập email hợp lệ.") : "",
  };
  const validContact = contactFields.every(([key,,,max]) => contact[key] && contact[key].length <= max && !contactErrors[key]);
  const [proofs, setProofs] = useState([]);
  const [compressing, setCompressing] = useState(false);
  const [draft, setDraft] = useState(initialDraft);
  const [goodsConfirmed, setGoodsConfirmed] = useState(false);
  const { plans, planError, retry } = useInsurancePlans();
  const [reviewKey, setReviewKey] = useState(null);
  const [termsOpen, setTermsOpen] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(null);
  const termsKey = JSON.stringify([TERMS_VERSION, plans, facility?.id, selectedCatalogType?.id, draft.date, draft.durationMonths, draft.insurancePlan, draft.declaredValue]);
  const termsAccepted = acceptedTerms === termsKey;
  const confirmed = goodsConfirmed && termsAccepted;
  const [dependencyNotice, setDependencyNotice] = useState("");
  const [showMissingSummary, setShowMissingSummary] = useState(false);

  // Live availability check on Details step (by date + duration)
  const [dateAvailability, setDateAvailability] = useState({ status: "idle", count: null, error: "" });
  const dateAvailSeqRef = useRef(0);

  // Live quote on Review & payment step
  const [livePricing, setLivePricing] = useState(null);
  const [pricingLoading, setPricingLoading] = useState(false);
  const [pricingError, setPricingError] = useState("");
  const [pricingRetry, setPricingRetry] = useState(0);
  const quoteSeqRef = useRef(0);
  const ownerUserId = user?.id;

  // Price-change alert state (when backend returns 409 Reservation.QuoteChanged)
  const [priceChangedNotice, setPriceChangedNotice] = useState(null); // { previousAmount, currentAmount }

  // Submission & pending-hold duplicate guards
  const [submitting, setSubmitting] = useState(false);
  const [cancellingPending, setCancellingPending] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const submitErrorRef = useRef(null);
  const submittingRef = useRef(false);
  const reservationRef = useRef(null);
  const [pendingVersion, setPendingVersion] = useState(0);

  useEffect(() => {
    if (submitError && submitErrorRef.current) {
      submitErrorRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [submitError]);

  const patch = (values) => {
    setSubmitError("");
    setPriceChangedNotice(null);
    setDraft((old) => {
      const next = { ...old, ...values };
      if (user?.id) {
        writeScopedStorage(BOOKING_DRAFT_STORAGE_KEY, user.id, {
          deliveryMethod: next.deliveryMethod,
          pickupAddress: next.pickupAddress,
          pickupNote: next.pickupNote,
          durationMonths: next.durationMonths,
          startDate: toLocalIsoDate(next.date),
          arrivalTime: next.arrivalTime,
          goodsCategories: next.goodsCategories,
          goodsDescription: next.goodsDescription,
          promoCode: next.promoCode,
        });
      }
      return next;
    });
  };

  // Re-validate dependent draft fields whenever the selected facility or unit type changes (e.g. after "Đổi lựa chọn").
  useEffect(() => {
    if (!selectedCatalogType || !facility) return;
    const notices = [];
    const { kept, incompatible } = partitionGoodsForStorageMode(draft.goodsCategories, storageMode);
    const hasPastDate = Boolean(draft.date && draft.date < today);

    if (incompatible.length === 0 && !hasPastDate) return;

    const next = { ...draft };
    if (incompatible.length > 0) {
      next.goodsCategories = kept;
      if (!kept.includes("other")) next.goodsDescription = "";
      notices.push(
        isEn
          ? "Some frozen-only goods categories were removed because you switched to standard storage. Please review your declared goods."
          : "Một số loại hàng chỉ phù hợp kho đông lạnh đã được bỏ chọn khi bạn đổi sang kho thường. Vui lòng kiểm tra lại phần khai báo đồ."
      );
    }

    if (hasPastDate) {
      next.date = undefined;
      notices.push(
        isEn
          ? "Your previously selected start date is now in the past for this facility. Please choose a new date."
          : "Ngày bắt đầu thuê trước đó đã qua so với múi giờ của cơ sở này. Vui lòng chọn lại ngày mới."
      );
    }

    if (user?.id) {
      writeScopedStorage(BOOKING_DRAFT_STORAGE_KEY, user.id, {
        deliveryMethod: next.deliveryMethod,
        pickupAddress: next.pickupAddress,
        pickupNote: next.pickupNote,
        durationMonths: next.durationMonths,
        startDate: toLocalIsoDate(next.date),
        goodsCategories: next.goodsCategories,
        goodsDescription: next.goodsDescription,
        promoCode: next.promoCode,
      });
    }

    setDraft(next);
    setDependencyNotice(notices.join(" "));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCatalogType, facility, storageMode, today, isEn, user?.id]);

  // Sync non-PII date & duration back into URL query params so Refresh / Back always restore the exact rental period.
  const startDateIso = toLocalIsoDate(draft.date);
  useEffect(() => {
    if (!selection) return;
    const curStart = params.get("startDate") || "";
    const curMonths = params.get("months") || "";
    const nextStart = startDateIso || "";
    const nextMonths = String(draft.durationMonths || 1);
    if (curStart === nextStart && curMonths === nextMonths) return;

    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        if (nextStart) next.set("startDate", nextStart);
        else next.delete("startDate");
        next.set("months", nextMonths);
        return next;
      },
      { replace: true }
    );
  }, [selection, startDateIso, draft.durationMonths, params, setParams]);

  const isQuoteStep = selection?.step === "quote";

  // Check date/duration availability while on Details step
  useEffect(() => {
    if (!facility || !selectedCatalogType || !startDateIso || draft.deliveryMethod === "pickup") {
      setDateAvailability({ status: "idle", count: null, error: "" });
      return undefined;
    }
    if (draft.date && draft.date < today) {
      setDateAvailability({ status: "idle", count: null, error: "" });
      return undefined;
    }

    const seq = ++dateAvailSeqRef.current;
    let active = true;
    setDateAvailability({ status: "loading", count: null, error: "" });

    catalogApi
      .getAvailableUnits(facility.id, {
        unitTypeId: selectedCatalogType.id,
        startDate: startDateIso,
        durationMonths: draft.durationMonths,
      })
      .then((units) => {
        if (!active || seq !== dateAvailSeqRef.current) return;
        const count = Array.isArray(units) ? units.length : 0;
        setDateAvailability({ status: count > 0 ? "available" : "full", count, rate: units?.[0]?.monthlyRate, error: "" });
      })
      .catch((err) => {
        if (!active || seq !== dateAvailSeqRef.current) return;
        setDateAvailability({
          status: "error",
          count: null,
          error: apiErrorText(err, lang, err?.message || (isEn ? "Could not check unit availability." : "Không kiểm tra được chỗ trống cho ngày đã chọn.")),
        });
      });

    return () => { active = false; };
  }, [facility, selectedCatalogType, startDateIso, draft.date, draft.durationMonths, draft.deliveryMethod, today, lang, isEn]);

  const goodsError = getGoodsError(draft.goodsCategories, draft.goodsDescription, lang, storageMode);
  const hasValidDate = Boolean(draft.date && draft.date >= today && draft.date <= maxAdvanceDate);
  const datePeriodFull = dateAvailability.status === "full";
  const selectedPlanObj = coverageOptions(draft.declaredValue, draft.insurancePlan, plans).selected;
  const hasCoverage = Boolean(selectedPlanObj);
  const protectedGoods = draft.declaredValue > 0 && hasCoverage && proofs.length > 0 && !compressing;
  const validDetails =
    draft.deliveryMethod === "dropoff" &&
    Boolean(facility && selectedCatalogType && selectedOffer) &&
    !goodsError &&
    hasValidDate &&
    validContact && protectedGoods && confirmed &&
    PRICING_DURATION_OPTIONS.some(o => o.months === draft.durationMonths) &&
    !datePeriodFull &&
    dateAvailability.status !== "loading";

  // Guard: if user opens ?step=quote directly without valid details (after catalog loads), send back to step=details
  useEffect(() => {
    if (catalogLoading || catalogError || !selection || !facility || !selectedCatalogType) return;
    if (isQuoteStep && (draft.deliveryMethod !== "dropoff" || goodsError || !hasValidDate || !validContact || !protectedGoods || !confirmed)) {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set("step", "details");
          return next;
        },
        { replace: true }
      );
    }
  }, [catalogLoading, catalogError, selection, facility, selectedCatalogType, isQuoteStep, draft.deliveryMethod, goodsError, hasValidDate, validContact, protectedGoods, confirmed, setParams]);

  // Focus heading on step transitions
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [isQuoteStep]);

  const pricingKey = JSON.stringify([
    facility?.id,
    selectedCatalogType?.id,
    startDateIso,
    draft.durationMonths,
    draft.insurancePlan,
    pricingRetry,
  ]);

  const arrivalTimeSlots = useMemo(
    () => buildArrivalTimeOptions(facility?.openingTime, facility?.closingTime),
    [facility?.openingTime, facility?.closingTime]
  );
  const effectiveArrivalTime = resolveEffectiveArrivalTime(
    draft.arrivalTime,
    facility?.openingTime,
    facility?.closingTime
  );

  const appliedCode = livePricing?.key === pricingKey ? livePricing.data.appliedPromotionCode : undefined;
  const bookingKey = JSON.stringify([
    termsKey,
    changes?.revision,
    facility?.id,
    selectedCatalogType?.id,
    startDateIso,
    effectiveArrivalTime,
    draft.durationMonths,
    draft.insurancePlan, draft.declaredValue, proofs.map(p => p.fingerprint),
    appliedCode || "",
    draft.goodsCategories,
    draft.goodsDescription.trim(),
  ]);

  const activePendingHold = useMemo(
    () => getActivePendingReservation(user?.id, bookingKey),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user?.id, bookingKey, pendingVersion]
  );

  // Live availability re-check + authoritative backend quote on Step 2 (Kiểm tra & thanh toán)
  useEffect(() => {
    if ((!isQuoteStep && !termsOpen) || !hasCoverage || !facility || !selectedCatalogType || !startDateIso || draft.deliveryMethod !== "dropoff") {
      setLivePricing(null);
      setPricingLoading(false);
      setPricingError("");
      return undefined;
    }

    const seq = ++quoteSeqRef.current;
    let active = true;
    setLivePricing(null);
    setPricingLoading(true);
    setPricingError("");

    catalogApi
      .getAvailableUnits(facility.id, {
        unitTypeId: selectedCatalogType.id,
        startDate: startDateIso,
        durationMonths: draft.durationMonths,
      })
      .then((units) => {
        if (!Array.isArray(units) || units.length === 0) {
          throw new Error(
            isEn
              ? "No units are available for the selected rental dates. Please adjust your dates or choose another unit."
              : "Không còn ô kho trống cho khoảng thời gian bạn chọn. Vui lòng đổi ngày thuê hoặc chọn kho khác."
          );
        }
        const request = {
          facilityId: Number(facility.id),
          unitTypeId: Number(selectedCatalogType.id),
          startDate: startDateIso,
          durationMonths: Number(draft.durationMonths),
          insurancePlan: draft.insurancePlan,
        };
        const code = readScopedStorage(BOOKING_DRAFT_STORAGE_KEY, ownerUserId)?.promoCode;
        if (!code) return catalogApi.getPricingQuote(request).then(data => ({ data }));
        return catalogApi.getPricingQuote({ ...request, promotionCode: code })
          .then(data => ({ data }))
          .catch(async err => {
            if ((err?.raw?.errorCode ?? err?.errorCode) !== "Catalog.InvalidVoucher") throw err;
            // An expired or unavailable voucher must never block the normal quote.
            return { data: await catalogApi.getPricingQuote(request), voucherError: apiErrorText(err, lang) };
          });
      })
      .then(({ data, voucherError }) => {
        if (!active || seq !== quoteSeqRef.current) return;
        setLivePricing({ key: pricingKey, data, voucherError });
        setPriceChangedNotice((prev) =>
          prev && prev.previousAmount != null
            ? { previousAmount: prev.previousAmount, currentAmount: data.firstPaymentAmount }
            : prev
        );
      })
      .catch((err) => {
        if (!active || seq !== quoteSeqRef.current) return;
        setPricingError(
          apiErrorText(
            err,
            lang,
            err?.message || (isEn ? "Unable to load quote." : "Không tải được báo giá.")
          )
        );
      })
      .finally(() => {
        if (active && seq === quoteSeqRef.current) {
          setPricingLoading(false);
        }
      });

    return () => { active = false; };
  }, [isQuoteStep, termsOpen, hasCoverage, facility, selectedCatalogType, startDateIso, draft.durationMonths, draft.deliveryMethod, pricingKey, lang, isEn, ownerUserId, draft.insurancePlan]);
  // Step 1 order summary: backend quote for the current date/term/plan, refreshed as the form changes.
  const [previewPricing, setPreviewPricing] = useState(null);
  const previewKey = JSON.stringify([facility?.id, selectedCatalogType?.id, startDateIso, draft.durationMonths, draft.insurancePlan]);
  const canPreview = !isQuoteStep && hasCoverage && hasValidDate && Boolean(facility && selectedCatalogType && startDateIso);
  useEffect(() => {
    if (!canPreview) return undefined;
    let active = true;
    const timer = setTimeout(() => {
      catalogApi
        .getPricingQuote({
          facilityId: Number(facility.id),
          unitTypeId: Number(selectedCatalogType.id),
          startDate: startDateIso,
          durationMonths: Number(draft.durationMonths),
          insurancePlan: draft.insurancePlan,
        })
        .then((data) => { if (active) setPreviewPricing({ key: previewKey, data }); })
        .catch((err) => {
          if (active) setPreviewPricing({
            key: previewKey,
            error: apiErrorText(err, lang, isEn ? "Could not load the price." : "Không tải được giá."),
          });
        });
    }, 350);
    return () => { active = false; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canPreview, previewKey, lang]);
  const previewCurrent = canPreview && previewPricing?.key === previewKey ? previewPricing : null;
  const previewQuote = previewCurrent?.data ? getLiveBookingQuote(previewCurrent.data) : null;
  const previewLoading = canPreview && !previewCurrent;

  // Redirect to unified Pricing if URL is missing valid facilityId / unitTypeId (or legacy ?step=service / ?step=space)
  if (!selection) {
    return <Navigate to={fallbackPricingPath} replace />;
  }

  const liveQuote = (isQuoteStep || termsOpen) && !pricingError && livePricing?.key === pricingKey ? livePricing.data : null;
  const quote = liveQuote ? getLiveBookingQuote(liveQuote) : null;


  async function changePromotion(code) {
    const seq = quoteSeqRef.current;
    const data = await catalogApi.getPricingQuote({
      facilityId: Number(facility.id),
      unitTypeId: Number(selectedCatalogType.id),
      startDate: startDateIso,
      durationMonths: Number(draft.durationMonths),
      insurancePlan: draft.insurancePlan,
      promotionCode: code || undefined,
    });
    if (seq !== quoteSeqRef.current) return;
    if (code && !data.appliedPromotionCode) throw new Error("Promotion was not applied");
    patch({ promoCode: data.appliedPromotionCode || "" });
    setLivePricing((current) => current?.key === pricingKey ? { key: pricingKey, data } : current);
    setPriceChangedNotice(null);
    setSubmitError("");
  }

  const selectedSize = selectedCatalogType
    ? {
        id: selectedCatalogType.code,
        name: (isEn ? TYPE_INFO[selectedCatalogType.code]?.en : TYPE_INFO[selectedCatalogType.code]?.vi) || selectedCatalogType.name,
        area: Number(selectedCatalogType.areaM2),
        volume: Number(selectedCatalogType.volumeM3),
        dimensions: `${num(selectedCatalogType.lengthM)} × ${num(selectedCatalogType.widthM)} × ${num(selectedCatalogType.heightM)} m`,
      }
    : null;

  const missingItems = [];
  if (!hasValidDate) missingItems.push(isEn ? "Rental start date" : "Ngày bắt đầu thuê");
  if (datePeriodFull) missingItems.push(isEn ? "Selected dates have no available units" : "Ngày đã chọn đã hết chỗ");
  if (!draft.declaredValue || Number(draft.declaredValue) <= 0 || !hasCoverage) {
    missingItems.push(isEn ? "Declared goods value & eligible protection plan" : "Giá trị hàng gửi & gói bảo hiểm phù hợp");
  }
  if (proofs.length === 0) missingItems.push(isEn ? "Proof of value (1–5 files)" : "Chứng từ giá trị hàng hóa (1–5 tệp)");
  if (goodsError) missingItems.push(goodsError);
  if (!validContact) missingItems.push(isEn ? "Customer contact information" : "Thông tin liên hệ khách hàng");
  if (!draft.deliveryMethod) missingItems.push(isEn ? "Delivery method" : "Cách gửi đồ");
  else if (draft.deliveryMethod === "pickup") missingItems.push(isEn ? "Switch delivery method to Self drop-off for online payment" : "Chọn 'Tự mang đến kho' để thanh toán trực tuyến");
  if (!goodsConfirmed) missingItems.push(isEn ? "Prohibited goods declaration checkbox" : "Cam kết không gửi hàng cấm");
  if (!termsAccepted) missingItems.push(isEn ? "Rental and goods handling terms checkbox" : "Đồng ý điều khoản thuê kho");

  const activeMonthlyRate = Number(dateAvailability.rate ?? selectedOffer?.fromRate ?? 0);
  const termOption = PRICING_DURATION_OPTIONS.find(o => o.months === draft.durationMonths) || PRICING_DURATION_OPTIONS[0];
  const estRentTotal = activeMonthlyRate > 0
    ? Math.round(activeMonthlyRate * (1 - (termOption?.percent || 0) / 100)) * draft.durationMonths
    : 0;
  const estInsuranceTotal = selectedPlanObj ? selectedPlanObj.fee * draft.durationMonths : 0;

  const durationLabel = monthsToBookingDuration(draft.durationMonths);
  const canConfirm = Boolean(
    validDetails &&
    !submitting &&
    !pricingLoading &&
    liveQuote &&
    draft.deliveryMethod === "dropoff" &&
    draft.paymentTiming === "now" &&
    draft.paymentMethod === "qr"
  );

  const navigateStep = (targetStep) => {
    const targetUrl = buildBookingSelectionPath({
      facilityId: selection.facilityId,
      unitTypeId: selection.unitTypeId,
      startDate: startDateIso,
      durationMonths: draft.durationMonths,
      step: targetStep,
    });
    if (targetUrl) navigate(targetUrl);
  };

  const handleChangeSelection = () => {
    if (user?.id) {
      writeScopedStorage(BOOKING_DRAFT_STORAGE_KEY, user.id, {
        deliveryMethod: draft.deliveryMethod,
        pickupAddress: draft.pickupAddress,
        pickupNote: draft.pickupNote,
        durationMonths: draft.durationMonths,
        startDate: startDateIso,
        arrivalTime: draft.arrivalTime,
        goodsCategories: draft.goodsCategories,
        goodsDescription: draft.goodsDescription,
        promoCode: draft.promoCode,
      });
    }
    navigate(
      buildPricingReturnPath({
        facilityId: facility ? String(facility.id) : "all",
        startDate: startDateIso,
        durationMonths: String(draft.durationMonths),
        mode: storageMode,
      })
    );
  };

  const handleContinueExistingHold = () => {
    if (!activePendingHold?.order) return;
    try {
      sessionStorage.setItem(SEPAY_ORDER_STORAGE_KEY, JSON.stringify(activePendingHold.order));
    } catch { /* ignore */ }
    navigate("/customer/qr-payment", { state: { order: activePendingHold.order } });
  };

  const handleCancelExistingHold = async () => {
    if (!activePendingHold?.reservation?.reservationId || cancellingPending) return;
    setCancellingPending(true);
    setSubmitError("");
    try {
      await reservationApi.cancelReservation(activePendingHold.reservation.reservationId, "Customer cancelled previous hold to re-book");
      reservationRef.current = null;
      try {
        sessionStorage.removeItem(PENDING_BOOKING_STORAGE_KEY);
        sessionStorage.removeItem(SEPAY_ORDER_STORAGE_KEY);
      } catch { /* ignore */ }
      setPendingVersion((v) => v + 1);
      setPricingRetry((n) => n + 1);
    } catch (err) {
      setSubmitError(apiErrorText(err, lang, err?.message || (isEn ? "Could not cancel previous hold." : "Không hủy được giữ chỗ cũ.")));
    } finally {
      setCancellingPending(false);
    }
  };

  const payByQr = async () => {
    if (submittingRef.current || submitting || !canConfirm) return;
    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError("");

    try {
      // Reuse valid unexpired pending hold for the exact same bookingKey on refresh/Back/retry
      const existingHold = getActivePendingReservation(user?.id, bookingKey);
      if (existingHold?.order && existingHold.reservation?.reservationId) {
        try {
          sessionStorage.setItem(SEPAY_ORDER_STORAGE_KEY, JSON.stringify(existingHold.order));
        } catch { /* ignore */ }
        navigate("/customer/qr-payment", { state: { order: existingHold.order } });
        return;
      }

      if (!reservationRef.current || reservationRef.current.key !== bookingKey) {
        reservationRef.current = { key: bookingKey, idempotencyKey: crypto.randomUUID() };
      }
      const pending = reservationRef.current;

      const reservation =
        pending.reservation ||
        (await reservationApi.createReservation({
          acceptedTermsVersion: TERMS_VERSION,
          acceptedContract: reviewedPrices(liveQuote),
          acceptedPlans: plans.map(({code, vi, fee, limit}) => ({code, label: vi, fee, limit})),
          contact,
          facilityId: Number(facility.id),
          unitTypeId: Number(selectedCatalogType.id),
          startDate: startDateIso,
          arrivalTime: effectiveArrivalTime,
          durationMonths: Number(draft.durationMonths),
          insurancePlan: draft.insurancePlan,
          declaredValue: Number(draft.declaredValue),
          evidenceImages: proofs.map(p => p.src.split(",")[1]),
          promotionCode: appliedCode || undefined,
          idempotencyKey: pending.idempotencyKey,
          expectedFirstPaymentAmount: liveQuote.firstPaymentAmount,
          goodsCategories: draft.goodsCategories,
          goodsDescription: draft.goodsDescription.trim() || undefined,
        }));

      pending.reservation = reservation;

      // Persist reservation immediately before createCheckout so a checkout retry never creates a second reservation
      if (user?.id) {
        writeScopedStorage(PENDING_BOOKING_STORAGE_KEY, user.id, {
          bookingKey,
          idempotencyKey: pending.idempotencyKey,
          reservation,
          order: null,
        });
        setPendingVersion((v) => v + 1);
      }

      const checkout = await paymentApi.createCheckout({
        reservationId: reservation.reservationId,
        paymentMethod: "bank_transfer",
      });

      const order = buildBookingQrOrder({
        draft: {
          ...draft,
          arrivalTime: effectiveArrivalTime,
          service: "dropoff",
          storageMode,
          duration: durationLabel,
          name: contact.fullName,
          email: contact.email,
          phone: contact.phoneNumber,
        },
        facility,
        selectedSize,
        serviceName: isEn ? "Warehouse drop-off" : "Tôi mang đồ đến kho",
        quote: liveQuote,
        promoCode: appliedCode,
        reservation,
        checkout,
        ownerUserId: user?.id,
        selection: {
          facilityId: Number(facility.id),
          unitTypeId: Number(selectedCatalogType.id),
          startDate: startDateIso,
          arrivalTime: effectiveArrivalTime,
          durationMonths: Number(draft.durationMonths),
        },
      });

      if (user?.id) {
        writeScopedStorage(PENDING_BOOKING_STORAGE_KEY, user.id, {
          bookingKey,
          idempotencyKey: pending.idempotencyKey,
          reservation,
          order,
        });
        setPendingVersion((v) => v + 1);
      }

      sessionStorage.setItem(SEPAY_ORDER_STORAGE_KEY, JSON.stringify(order));
      navigate("/customer/qr-payment", { state: { order } });
    } catch (err) {
      const errorCode = err?.raw?.errorCode || err?.errorCode;
      if (err?.status === 409 && (errorCode === "Reservation.QuoteChanged" || /price changed|giá đã thay đổi/i.test(err?.message || ""))) {
        // Price changed on backend: invalidate stale hold/key, reload authoritative quote, require user confirmation.
        reservationRef.current = null;
        try { sessionStorage.removeItem(PENDING_BOOKING_STORAGE_KEY); } catch { /* ignore */ }
        setPendingVersion((v) => v + 1);
        setPriceChangedNotice({ previousAmount: liveQuote.firstPaymentAmount, currentAmount: null });
        setPricingRetry((n) => n + 1);
      } else {
        setSubmitError(
          apiErrorText(
            err,
            lang,
            err?.message || (isEn ? "Could not create reservation. Please try again." : "Không tạo được đơn đặt chỗ. Vui lòng thử lại.")
          )
        );
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  // A changed quote or contact requires a new review. Never persist the contact in the hold key.
  const contractKey = canConfirm ? JSON.stringify([bookingKey, contact, reviewedPrices(liveQuote), lang]) : null;
  const handleSubmit = (event) => {
    event.preventDefault();
    if (!isQuoteStep) {
      if (!validDetails) {
        setShowMissingSummary(true);
        formRef.current?.reportValidity();
        const invalidTarget =
          (!hasValidDate ? formRef.current?.querySelector(".start-picker .rdp-day_button:enabled") : null) ||
          // Point at the field that is actually wrong: the value/plan, or the missing proof files.
          (!(Number(draft.declaredValue) > 0) || !hasCoverage ? formRef.current?.querySelector("#stored-value") : null) ||
          (proofs.length === 0 ? formRef.current?.querySelector(".proof-upload .proof-add") : null) ||
          (goodsError ? formRef.current?.querySelector(".goods-trigger") : null) ||
          formRef.current?.querySelector(":invalid, [aria-invalid='true']") ||
          (!draft.deliveryMethod ? formRef.current?.querySelector("input[name='deliveryMethod']") : null);
        if (invalidTarget) {
          invalidTarget.scrollIntoView({ behavior: "smooth", block: "center" });
          invalidTarget.focus?.({ preventScroll: true });
        }
        return;
      }
      setShowMissingSummary(false);
      navigateStep("quote");
      return;
    }
    if (canConfirm && event.nativeEvent.submitter?.name === "confirmPayment") {
      setReviewKey(contractKey);
    }
  };

  const invalidSelection = !catalogLoading && !catalogError && (!facility || !selectedCatalogType || !selectedOffer);

  return (
    <div className="booking-page booking-top-controls booking-storage">
      <Header active="rent" />
      <BookingStepper
        backAction={!catalogLoading && !catalogError && !invalidSelection && (
          <BookingGlassButton glass={!isQuoteStep}
            type="button"
            disabled={submitting}
            onClick={() => (isQuoteStep ? navigateStep("details") : handleChangeSelection())}
          >
            <ArrowLeft size={16} aria-hidden="true" />
            {isQuoteStep ? (isEn ? "Back to details" : "Quay lại thông tin") : (isEn ? "Change selection" : "Đổi lựa chọn")}
          </BookingGlassButton>
        )}
        nextAction={!isQuoteStep && !catalogLoading && !catalogError && !invalidSelection && (
          <BookingGlassButton type="submit" form="booking-form" disabled={submitting}>
            {isEn ? "Review & payment" : "Kiểm tra & thanh toán"} <ArrowRight size={16} aria-hidden="true" />
          </BookingGlassButton>
        )}
        currentStep={isQuoteStep ? 2 : 1}
        lang={lang}
        canNavigateStep={(step) => step === 1 && isQuoteStep && !submitting}
        onStepSelect={(step) => {
          if (step === 1 && isQuoteStep && !submitting) {
            navigateStep("details");
          }
        }}
      />
      <main className="booking-main">

        {catalogLoading ? (
          <Panel>
            <p role="status">{isEn ? "Loading selected storage…" : "Đang tải thông tin kho đã chọn…"}</p>
          </Panel>
        ) : catalogError ? (
          <Panel>
            <div role="alert" className="quote-error">
              <p>{tx(catalogError)}</p>
            </div>
            <button type="button" className="booking-secondary-btn" onClick={retryCatalog}>
              {tx("Thử lại")}
            </button>
          </Panel>
        ) : invalidSelection ? (
          <Panel title={isEn ? "Selected storage is unavailable" : "Lựa chọn kho không khả dụng"}>
            <p className="booking-hint">
              {isEn
                ? "The selected facility or storage type could not be found. Please choose an available unit from Pricing."
                : "Không tìm thấy cơ sở hoặc loại kho tương ứng với đường dẫn này. Vui lòng chọn lại từ Bảng giá."}
            </p>
            <div className="booking-invalid-actions">
              <Link to="/storage" className="booking-primary-link">
                {isEn ? "Choose storage at Pricing" : "Chọn kho tại Bảng giá"}
                <ArrowRight size={16} aria-hidden="true" />
              </Link>
            </div>
          </Panel>
        ) : (
          <div key={isQuoteStep ? "quote" : "details"} className="booking-step-stage">
            <h1 className={isQuoteStep ? "sr-only" : undefined} ref={headingRef} tabIndex={-1}>
              {isQuoteStep
                ? (isEn ? "Review & payment" : "Kiểm tra & thanh toán")
                : (isEn ? "Booking details" : "Thông tin đặt kho")}
            </h1>

            <form ref={formRef} id="booking-form" onSubmit={handleSubmit} noValidate>
              {!isQuoteStep && (
                <>
                  <div className="booking-details-layout">
                  <div className="booking-details booking-stack">
                    {dependencyNotice && (
                      <div role="status" className="booking-dependency-notice">
                        <AlertTriangle size={18} aria-hidden="true" />
                        <span>{dependencyNotice}</span>
                      </div>
                    )}
                    <Panel title={isEn ? "Rental start date" : "Ngày bắt đầu thuê"} icon={CalendarDays}>
                      <BookingDate en={isEn} date={draft.date} today={today} maxDate={maxAdvanceDate} onChange={date => patch({ date })}/>
                      <div className="booking-arrival-field">
                        <label htmlFor="booking-arrival-time">
                          {isEn ? "Expected arrival time" : "Giờ đến nhận kho dự kiến"}
                        </label>
                        <select
                          id="booking-arrival-time"
                          value={effectiveArrivalTime}
                          onChange={(e) => patch({ arrivalTime: e.target.value })}
                        >
                          {arrivalTimeSlots.map((slot) => (
                            <option key={slot} value={slot}>{slot}</option>
                          ))}
                        </select>
                      </div>
                      {facility.openingTime && facility.closingTime && <p className="booking-hint">
                        {isEn
                          ? `Check-in desk hours: ${facility.openingTime.slice(0,5)} – ${facility.closingTime.slice(0,5)} (notified to staff; not a restricted slot)`
                          : `Giờ quầy nhận kho: ${facility.openingTime.slice(0,5)} – ${facility.closingTime.slice(0,5)} (gửi thông báo cho nhân viên chuẩn bị, không giới hạn khung giờ)`}
                      </p>}
                      {dateAvailability.status === "loading" && (
                        <p role="status" className="booking-avail-loading">
                          {isEn ? "Checking unit availability for selected dates…" : "Đang kiểm tra chỗ trống cho ngày đã chọn…"}
                        </p>
                      )}
                      {dateAvailability.status === "available" && (
                        <p role="status" className="booking-avail-ok">
                          {isEn
                            ? `${dateAvailability.count === 1 ? "1 unit" : `${dateAvailability.count} units`} available from ${draft.date?.toLocaleDateString("en-GB")} (${draft.durationMonths} ${draft.durationMonths === 1 ? "month" : "months"}).`
                            : `Còn ${dateAvailability.count} ô trống từ ngày ${draft.date?.toLocaleDateString("vi-VN")} (${draft.durationMonths} tháng).`}
                        </p>
                      )}
                      {dateAvailability.status === "full" && (
                        <div role="alert" className="booking-avail-full">
                          <p>
                            {isEn
                              ? "No units are available for this start date and duration. Choose different dates or switch units."
                              : "Hết chỗ cho ngày bắt đầu và thời hạn này. Vui lòng đổi ngày thuê hoặc chọn kho khác."}
                          </p>
                          <button type="button" className="booking-secondary-btn" onClick={handleChangeSelection}>
                            {isEn ? "Change selection" : "Đổi lựa chọn"}
                          </button>
                        </div>
                      )}
                      {dateAvailability.status === "error" && (
                        <p role="alert" className="quote-error">{dateAvailability.error}</p>
                      )}
                    </Panel>

                    <Panel title={isEn ? "Storage unit details" : "Thông tin khoang kho"} icon={Box}>
                      <div className="booking-selected-summary">
                        <div className="booking-selected-meta">
                          <div className="booking-selected-badges">
                            <span className={`booking-mode-pill ${storageMode === "frozen" ? "is-frozen" : "is-standard"}`}>
                              {storageMode === "frozen" ? <Snowflake size={14} aria-hidden="true" /> : <Package size={14} aria-hidden="true" />}
                              {storageMode === "frozen" ? tx("Kho đông lạnh") : tx("Kho thường")}
                            </span>
                            <span className="booking-size-pill">
                              {names.unitType(selectedSize?.name)} · {num(selectedCatalogType.areaM2)} m²
                            </span>
                          </div>
                          <h3 className="booking-selected-facility">
                            <MapPin size={17} aria-hidden="true" />
                            {names.facility(facility.name)}
                          </h3>
                          <p className="booking-selected-address">
                            {names.address(facility.address, facility.city)}
                            {facility.openingTime ? ` · ${facility.openingTime.slice(0, 5)} - ${(facility.closingTime || "").slice(0, 5)}` : ""}
                          </p>
                          <p className="booking-selected-dims">
                            <Box size={15} aria-hidden="true" />
                            {selectedSize?.dimensions} · {num(selectedCatalogType.volumeM3)} m³
                          </p>
                          <strong className="unit-base-rate">
                            {isEn ? "Monthly rate" : "Đơn giá tháng"} · {localizedMoney(dateAvailability.rate ?? selectedOffer.fromRate)}
                          </strong>
                        </div>
                        <button type="button" className="booking-change-selection" onClick={handleChangeSelection}>
                          {isEn ? "Change selection" : "Đổi lựa chọn"}
                        </button>
                      </div>
                    </Panel>

                    <Panel title={isEn ? "Rental term & protection" : "Thời hạn thuê & bảo hiểm"} icon={Clock}>
                      {planError && <div role="alert">
                        {isEn ? "Could not load protection plans. " : "Không tải được các gói bảo hiểm. "}
                        <button type="button" className="underline" onClick={retry}>{isEn ? "Retry" : "Thử lại"}</button>
                      </div>}
                      {!planError && !plans.length && <p role="status">{isEn ? "Loading plans…" : "Đang tải gói bảo hiểm…"}</p>}
                      {plans.length > 0 && <BookingProtection plans={plans} draft={draft} patch={patch} en={isEn} rate={dateAvailability.rate ?? selectedOffer.fromRate}
                        proofs={proofs} setProofs={setProofs} busy={compressing} setBusy={setCompressing}
                        showMissing={showMissingSummary}/>}
                    </Panel>

                    <BookingGoods
                      categories={draft.goodsCategories}
                      description={draft.goodsDescription}
                      storageMode={storageMode}
                      onChange={patch}
                    />

                    <Panel title={isEn ? "Customer information" : "Thông tin khách hàng"} icon={UserRound} className="booking-customer">
                      <div className="booking-profile-grid">
                        {contactFields.map(([key,label,type,max]) => {
                          const identity = key === "identityNumber";
                          const value = contactValue(key);
                          const error = !value.trim() ? (isEn ? "Required" : "Vui lòng nhập thông tin.") : contactErrors[key];
                          return <div key={key}>
                            <label htmlFor={"booking-"+key}>{label}</label>
                            <input id={"booking-"+key} type={type} required maxLength={max} autoComplete="off"
                              value={identity && !editingId ? value.replace(/.(?=.{4})/g, "•") : value}
                              aria-invalid={!!error} aria-describedby={error ? "error-"+key : undefined}
                              onFocus={() => { if (identity) setEditingId(true); }}
                              onBlur={() => { if (identity) setEditingId(false); }}
                              onChange={event => setEdits({owner:user?.id, revision:crypto.randomUUID(),
                                values:{...changes?.values, [key]:event.target.value}})} />
                            {error && <small id={"error-"+key}>{error}</small>}
                          </div>;
                        })}
                      </div>
                      <p className="booking-contact-note">{isEn ? "Changes apply to this booking only. Your account profile stays the same." : "Thông tin chỉnh sửa chỉ áp dụng cho đơn này. Hồ sơ tài khoản vẫn giữ nguyên."}</p>
                      {changes && <button type="button" className="booking-inline-link" onClick={()=>setEdits(null)}>
                        {isEn ? "Use profile information" : "Dùng lại thông tin hồ sơ"}
                      </button>}
                    </Panel>

                    <Panel title={isEn ? "Delivery method" : "Cách gửi đồ"} icon={Package} className="booking-delivery-panel">
                      <fieldset className="booking-delivery-group">
                        <legend className="sr-only">{isEn ? "Delivery method" : "Cách gửi đồ"}</legend>
                        {[
                          ["dropoff", isEn ? "Self drop-off at facility" : "Tự mang đến kho", false],
                          // FB9 (#237): home pickup is locked until transport pricing and dispatch exist.
                          ["pickup", isEn ? "GoBox home pickup" : "GoBox lấy tận nhà", true],
                        ].map(([method, label, comingSoon]) => (
                          <label key={method} className={`booking-delivery-option${draft.deliveryMethod === method ? " is-selected" : ""}${comingSoon ? " is-locked" : ""}`}>
                            <input type="radio" name="deliveryMethod" value={method} required disabled={comingSoon}
                              checked={draft.deliveryMethod === method} onChange={() => patch({ deliveryMethod: method })} />
                            {label}
                            {comingSoon && <span className="booking-coming-soon">Coming soon</span>}
                          </label>
                        ))}
                      </fieldset>
                      {!draft.deliveryMethod && (
                        <p className="booking-hint">
                          {isEn ? "Please select how you will bring your items to the facility." : "Vui lòng chọn hình thức gửi đồ để tiếp tục."}
                        </p>
                      )}

                      {draft.deliveryMethod === "pickup" && (
                        <div className="booking-pickup-panel">
                          <div className="booking-field">
                            <label htmlFor={`${fieldIdPrefix}-pickup-address`}>
                              {isEn ? "Pickup address" : "Địa chỉ lấy hàng"}
                            </label>
                            <textarea
                              id={`${fieldIdPrefix}-pickup-address`}
                              rows={2}
                              maxLength={400}
                              placeholder={isEn ? "House number, street, ward, district, city" : "Số nhà, tên đường, phường/xã, quận/huyện, thành phố"}
                              value={draft.pickupAddress}
                              onChange={(e) => patch({ pickupAddress: e.target.value })}
                            />
                          </div>

                          <div className="booking-field">
                            <label htmlFor={`${fieldIdPrefix}-pickup-note`}>
                              {isEn ? "Pickup notes & preferred time" : "Ghi chú lấy hàng & khung giờ dự kiến"}
                            </label>
                            <textarea
                              id={`${fieldIdPrefix}-pickup-note`}
                              rows={2}
                              maxLength={400}
                              placeholder={isEn ? "Floor/elevator access, bulky items, preferred pickup date/time" : "Tầng/thang máy, đồ cồng kềnh, ngày giờ muốn lấy hàng"}
                              value={draft.pickupNote}
                              onChange={(e) => patch({ pickupNote: e.target.value })}
                            />
                          </div>

                          <div role="status" className="booking-pickup-unavailable">
                            <AlertTriangle size={18} aria-hidden="true" />
                            <div>
                              <strong>
                                {isEn
                                  ? "Online booking for home pickup is not available yet"
                                  : "Lấy hàng tận nhà chưa hỗ trợ thanh toán trực tuyến"}
                              </strong>
                              <p>
                                {isEn
                                  ? "Backend transport pricing, service zone validation and pickup dispatch are not yet connected. GoBox will not charge a placeholder fee or convert this into drop-off."
                                  : "Hệ thống chưa có bảng phí vận chuyển, kiểm tra phạm vi phục vụ và lịch điều phối lấy hàng. GoBox không mặc định phí 0 đ và không tự chuyển sang giao tại kho."}
                              </p>
                              <div className="booking-pickup-actions">
                                <button
                                  type="button"
                                  className="booking-primary-btn"
                                  disabled
                                  onClick={() =>
                                    navigate("/contact", {
                                      state: {
                                        topic: "pickup_consultation",
                                        facilityId: facility.id,
                                        facilityName: facility.name,
                                        unitTypeName: selectedSize?.name,
                                        pickupAddress: draft.pickupAddress,
                                        pickupNote: draft.pickupNote,
                                        startDate: startDateIso,
                                        durationMonths: draft.durationMonths,
                                      },
                                    })
                                  }
                                >
                                  {isEn ? "Request pickup consultation" : "Yêu cầu tư vấn lấy hàng"}
                                  <span className="booking-coming-soon">Coming soon</span>
                                </button>
                                <button
                                  type="button"
                                  className="booking-secondary-btn"
                                  onClick={() => patch({ deliveryMethod: "dropoff" })}
                                >
                                  {isEn ? "Switch to drop-off at facility" : "Chuyển sang mang đồ đến kho"}
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      )}
                      <div className="booking-consents">
                        <label>
                          <input type="checkbox" required checked={goodsConfirmed} onChange={e => setGoodsConfirmed(e.target.checked)} />
                          <span>{isEn ? "I will not store " : "Tôi cam kết không lưu trữ "}
                            <strong>{isEn ? "flammable or explosive materials, contraband, toxic chemicals or prohibited goods" : "chất dễ cháy nổ, hàng lậu, hóa chất độc hại hoặc hàng cấm"}</strong>
                            {isEn ? " under applicable law and GoBox rules." : " theo quy định của pháp luật và nội quy GoBox."}
                          </span>
                        </label>
                        <label>
                          <input type="checkbox" required checked={termsAccepted} onChange={e => e.target.checked ? setTermsOpen(true) : setAcceptedTerms(null)} />
                          <span>{isEn ? "I have read and agree to the GoBox rental and goods handling terms." : "Tôi đã đọc và đồng ý với điều khoản thuê kho và xử lý tài sản của GoBox."}</span>
                        </label>
                        <button type="button" className="bt-open" aria-haspopup="dialog" onClick={()=>setTermsOpen(true)}>
                          {isEn ? "View rental and goods handling terms" : "Xem điều khoản thuê kho và xử lý tài sản"}
                        </button>
                        {termsOpen && <BookingTerms plans={plans} en={isEn}
                          onClose={()=>setTermsOpen(false)}
                          onAccept={()=>{setAcceptedTerms(termsKey);setTermsOpen(false);}}/>}
                      </div>
                    </Panel>

                    {showMissingSummary && missingItems.length > 0 && (
                      <div role="alert" className="booking-missing-banner">
                        <strong>
                          <AlertTriangle size={18} aria-hidden="true" />
                          {isEn ? "Please complete the following required information:" : "Vui lòng hoàn thiện các thông tin bắt buộc sau:"}
                        </strong>
                        <ul>
                          {missingItems.map((item) => <li key={item}>{item}</li>)}
                        </ul>
                      </div>
                    )}
                  </div>
                  <BookingInvoicePreview
                    isEn={isEn}
                    money={localizedMoney}
                    facilityName={names.facility(facility.name)}
                    unitLabel={[selectedSize?.name ? tx(selectedSize.name) : null, `${num(selectedCatalogType.areaM2)} m²`].filter(Boolean).join(" · ")}
                    date={hasValidDate ? draft.date : null}
                    months={draft.durationMonths}
                    plan={selectedPlanObj}
                    declaredValue={draft.declaredValue}
                    quote={previewQuote}
                    loading={previewLoading}
                    error={previewCurrent?.error}
                    estimate={{ rent: estRentTotal, insurance: estInsuranceTotal }}
                  />
                  </div>
                </>
              )}

              {isQuoteStep && (
                <>
                  {activePendingHold && (
                    <div role="status" className="booking-pending-banner">
                      <div>
                        <strong>
                          {isEn
                            ? `You have an active unpaid hold (${activePendingHold.reservation.reservationCode})`
                            : `Bạn đang có đơn giữ chỗ chờ thanh toán (${activePendingHold.reservation.reservationCode})`}
                        </strong>
                        <p>
                          {isEn
                            ? "Continue to your existing QR payment instead of creating a duplicate reservation, or cancel the old hold first."
                            : "Tiếp tục thanh toán mã QR hiện có để tránh tạo đơn trùng, hoặc hủy giữ chỗ cũ nếu muốn tạo lại."}
                        </p>
                      </div>
                      <div className="booking-pending-actions">
                        <button type="button" className="booking-primary-btn" onClick={handleContinueExistingHold}>
                          {isEn ? "Continue QR payment" : "Tiếp tục thanh toán QR"}
                        </button>
                        <button
                          type="button"
                          disabled={cancellingPending}
                          className="booking-secondary-btn"
                          onClick={handleCancelExistingHold}
                        >
                          {cancellingPending
                            ? (isEn ? "Cancelling…" : "Đang hủy…")
                            : (isEn ? "Cancel previous hold" : "Hủy giữ chỗ cũ")}
                        </button>
                      </div>
                    </div>
                  )}

                  {priceChangedNotice && (
                    <div role="alert" className="booking-price-changed">
                      <AlertTriangle size={20} aria-hidden="true" />
                      <div>
                        <strong>
                          {isEn ? "Price updated from server" : "Giá thanh toán đã thay đổi"}
                        </strong>
                        <p>
                          {priceChangedNotice.currentAmount != null
                            ? (isEn
                              ? `First payment changed from ${localizedMoney(priceChangedNotice.previousAmount)} to ${localizedMoney(priceChangedNotice.currentAmount)}. Please review the updated breakdown below and confirm again.`
                              : `Thanh toán lần đầu đã thay đổi từ ${localizedMoney(priceChangedNotice.previousAmount)} sang ${localizedMoney(priceChangedNotice.currentAmount)}. Vui lòng kiểm tra lại bảng giá mới bên dưới và nhấn xác nhận lại.`)
                            : (isEn
                              ? "The unit price changed. Refreshing the latest quote from GoBox…"
                              : "Giá đã thay đổi. Đang tải lại báo giá mới nhất từ hệ thống…")}
                        </p>
                      </div>
                    </div>
                  )}

                  {pricingError && (
                    <Panel>
                      <div role="alert" className="quote-error">
                        <p>{isEn ? "Unable to load the quote. No reservation or payment was created." : "Không tải được báo giá. Chưa tạo đơn đặt chỗ hoặc thanh toán."}</p>
                        <p>{pricingError}</p>
                      </div>
                      <div className="booking-invalid-actions">
                        <button
                          type="button"
                          className="booking-secondary-btn"
                          onClick={() => {
                            setPricingError("");
                            setLivePricing(null);
                            setPricingRetry((n) => n + 1);
                          }}
                        >
                          <RefreshCw size={15} aria-hidden="true" />
                          {tx("Thử lại")}
                        </button>
                        <button type="button" className="booking-secondary-btn" onClick={handleChangeSelection}>
                          {isEn ? "Change selection" : "Đổi lựa chọn"}
                        </button>
                      </div>
                    </Panel>
                  )}

                  {submitError && (
                    <div ref={submitErrorRef} role="alert" className="booking-submit-error">
                      {submitError}
                    </div>
                  )}

                  {pricingLoading && !quote && !pricingError && (
                    <Panel>
                      <p role="status">{isEn ? "Checking availability and calculating quote…" : "Đang kiểm tra chỗ trống và tính báo giá…"}</p>
                    </Panel>
                  )}

                  {!pricingError && quote && (
                    <BookingQuote
                      submitting={submitting}
                      paymentAction={(
                        <button className="booking-next quote-pay-button" type="submit" name="confirmPayment" disabled={!canConfirm}>
                          {submitting
                            ? (isEn ? "Processing…" : "Đang tạo mã QR…")
                            : priceChangedNotice?.currentAmount != null
                              ? (isEn ? "Confirm new price" : "Xác nhận giá mới")
                              : (isEn ? "Preview agreement" : "Xem trước hợp đồng")}
                          <ArrowRight size={16} aria-hidden="true" />
                        </button>
                      )}
                      onEditDetails={() => navigateStep("details")}
                      onEditGoods={() => navigateStep("details")}
                      draft={{
                        ...draft,
                        arrivalTime: effectiveArrivalTime,
                        contact,
                        storageMode,
                        duration: durationLabel,
                        volume: num(selectedCatalogType.volumeM3),
                      }}
                      patch={patch}
                      facility={facility}
                      size={selectedSize}
                      quote={quote}
                      initialVoucherError={livePricing.voucherError}
                      onChangePromotion={changePromotion}
                    />
                  )}
                </>
              )}
            </form>
            {isQuoteStep && contractKey && reviewKey === contractKey && (
              <RentalContractDialog
                preview={buildContractPreview({
                  facility, type: selectedCatalogType, size: selectedSize, contact, start: startDateIso,
                  months: draft.durationMonths, plans, planCode: draft.insurancePlan,
                  declaredValue: Number(draft.declaredValue), quote: liveQuote,
                }, isEn)}
                onClose={() => setReviewKey(null)}
                onConfirm={() => { setReviewKey(null); payByQr(); }}
              />
            )}
          </div>
        )}
      </main>
      {!isQuoteStep && !invalidSelection && !catalogLoading && !catalogError && <BookingSupport isEn={isEn} />}
    </div>
  );
}
