import DatePicker from "@/components/ui/date-picker";
import { createPortal } from "react-dom";
import { useEffect, useMemo, useRef, useState } from "react";
import rentalService from "../api/customerRentalService";
import facilityService from "../api/facilityService";
import SupportDropdown from "./SupportDropdown";
import { useLanguage } from "../context/LanguageContext";
import { TRANSFER_PAID_STATUSES, TRANSFER_CLOSED_STATUSES, transferBlockReason, transferQrUrl } from "../domain/usecases/transferPayment";
import { useStorageNames } from "../hooks/useStorageNames";

function localDate() {
  const date = new Date();
  const offset = date.getTimezoneOffset() * 60000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 10);
}

function resolveUnitCategory(typeOrUnit) {
  const cat = typeOrUnit?.storageCategory || typeOrUnit?.categoryName;
  if (cat && typeof cat === "string" && cat.trim()) return cat.trim();
  const n = (typeOrUnit?.name || "").toLowerCase();
  const c = (typeOrUnit?.code || "").toLowerCase();
  if (n.includes("climate") || c.includes("climate")) return "Kho mát điều hòa";
  if (n.includes("seafood") || n.includes("freeze") || n.includes("cold") || c.includes("seafood")) return "Kho lạnh / Thủy hải sản";
  if (n.includes("warm") || n.includes("heat") || c.includes("warm")) return "Kho sưởi ấm";
  return "Kho hàng khô";
}

function formatUnitDimension(len, wid, area) {
  const l = Number(len || 0);
  const w = Number(wid || 0);
  const a = Number(area || (l * w) || 0);
  return `${l}m × ${w}m (${a} m²)`;
}

export default function UnitTransferRequest({ agreementId, unitId, facilityId, currentFacilityName = "", embedded = false, portalContainerRef }) {
  const resolvedAgreementId = agreementId || unitId;
  const { t, translateStatus, lang } = useLanguage();
  const isVi = lang === "vi";
  const names = useStorageNames();
  const perMonth = isVi ? "đ/tháng" : "VND/month";
  const currency = isVi ? "đ" : "VND";
  const [open, setOpen] = useState(embedded);
  const [facilities, setFacilities] = useState([]);
  const [facilitiesLoading, setFacilitiesLoading] = useState(false);
  const [transferMode, setTransferMode] = useState("same_facility");
  const [selectedFacilityId, setSelectedFacilityId] = useState(facilityId ? String(facilityId) : "");
  const [unitTypes, setUnitTypes] = useState([]);
  const [typesLoading, setTypesLoading] = useState(false);
  const [requestedUnitTypeId, setRequestedUnitTypeId] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [selectedSize, setSelectedSize] = useState("");

  const targetFacilityId = useMemo(() => {
    return Number(selectedFacilityId) || Number(facilityId) || null;
  }, [selectedFacilityId, facilityId]);

  const [facilityUnits, setFacilityUnits] = useState([]);
  const [facilityUnitsLoading, setFacilityUnitsLoading] = useState(false);

  // Fetch real available units for the selected target facility
  useEffect(() => {
    if (!open || !targetFacilityId) return;
    let active = true;
    setFacilityUnitsLoading(true);
    facilityService
      .getAvailableUnits(targetFacilityId)
      .then((units) => {
        if (!active) return;
        setFacilityUnits(Array.isArray(units) ? units : []);
      })
      .catch((err) => {
        console.warn("Failed to load available units for facility", targetFacilityId, err);
        if (active) setFacilityUnits([]);
      })
      .finally(() => {
        if (active) setFacilityUnitsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, targetFacilityId]);

  // Real categories available in this facility
  const categoryOptions = useMemo(() => {
    const seen = new Set();
    const list = [];

    // 1. From real units in this facility
    if (facilityUnits.length > 0) {
      facilityUnits.forEach((u) => {
        const cat = resolveUnitCategory(u);
        if (cat && !seen.has(cat)) {
          seen.add(cat);
          list.push({ value: cat, label: names.unitType(cat) });
        }
      });
    }

    // 2. Fallback if facilityUnits is empty
    if (list.length === 0 && unitTypes.length > 0) {
      unitTypes.forEach((t) => {
        const cat = resolveUnitCategory(t);
        if (cat && !seen.has(cat)) {
          seen.add(cat);
          list.push({ value: cat, label: names.unitType(cat) });
        }
      });
    }

    return list;
  }, [facilityUnits, unitTypes, names]);

  // Real dimensions & sizes for the selected category in this facility
  const sizeOptions = useMemo(() => {
    if (!selectedCategory) return [];

    const seen = new Set();
    const list = [];

    // 1. From real units in this facility
    if (facilityUnits.length > 0) {
      const unitsInCat = facilityUnits.filter(
        (u) => resolveUnitCategory(u) === selectedCategory
      );

      unitsInCat.forEach((u) => {
        const len = Number(u.length ?? u.customLengthM ?? 0);
        const wid = Number(u.width ?? u.customWidthM ?? 0);
        const area = Number(u.areaM2 ?? u.area ?? (len * wid));
        const key = `${u.unitTypeId}`;
        if (!seen.has(key)) {
          seen.add(key);
          list.push({
            value: String(u.unitTypeId),
            label: formatUnitDimension(len, wid, area),
            area,
            unitTypeId: u.unitTypeId,
          });
        }
      });
    }

    // 2. Fallback to unitTypes
    if (list.length === 0 && unitTypes.length > 0) {
      const matchingTypes = unitTypes.filter(
        (t) => resolveUnitCategory(t) === selectedCategory
      );

      matchingTypes.forEach((t) => {
        const len = Number(t.lengthM || 0);
        const wid = Number(t.widthM || 0);
        const area = Number(t.areaM2 || (len * wid));
        const key = `${t.id}`;
        if (!seen.has(key)) {
          seen.add(key);
          list.push({
            value: String(t.id),
            label: formatUnitDimension(len, wid, area),
            area,
            unitTypeId: t.id,
          });
        }
      });
    }

    return list.sort((a, b) => a.area - b.area);
  }, [facilityUnits, unitTypes, selectedCategory]);

  const selectedUnitType = useMemo(() => {
    return unitTypes.find((t) => String(t.id) === String(requestedUnitTypeId));
  }, [unitTypes, requestedUnitTypeId]);

  // Synchronize category selection when facility / categoryOptions change
  useEffect(() => {
    if (categoryOptions.length > 0) {
      const exists = categoryOptions.some((c) => c.value === selectedCategory);
      if (!exists) {
        handleCategoryChange(categoryOptions[0].value);
      }
    } else {
      setSelectedCategory("");
      setSelectedSize("");
      setRequestedUnitTypeId("");
    }
  }, [categoryOptions]);

  // Synchronize size selection when category / sizeOptions change
  useEffect(() => {
    if (sizeOptions.length > 0) {
      const exists = sizeOptions.some((s) => s.value === String(requestedUnitTypeId));
      if (!exists) {
        setSelectedSize(sizeOptions[0].value);
        setRequestedUnitTypeId(sizeOptions[0].value);
      }
    } else {
      setSelectedSize("");
      setRequestedUnitTypeId("");
    }
  }, [sizeOptions]);

  const handleCategoryChange = (cat) => {
    setSelectedCategory(cat);
    const matchingUnit = facilityUnits.find((u) => resolveUnitCategory(u) === cat);
    if (matchingUnit) {
      setSelectedSize(String(matchingUnit.unitTypeId));
      setRequestedUnitTypeId(String(matchingUnit.unitTypeId));
    } else {
      const matchingType = unitTypes.find((t) => resolveUnitCategory(t) === cat);
      if (matchingType) {
        setSelectedSize(String(matchingType.id));
        setRequestedUnitTypeId(String(matchingType.id));
      } else {
        setSelectedSize("");
        setRequestedUnitTypeId("");
      }
    }
  };

  const handleSizeChange = (sz) => {
    setSelectedSize(sz);
    setRequestedUnitTypeId(sz);
  };
  const [requestedEffectiveDate, setRequestedEffectiveDate] = useState(localDate);
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);
  const [preview, setPreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [copiedField, setCopiedField] = useState(null);
  const lock = useRef(false);
  const [paymentCheckError, setPaymentCheckError] = useState("");
  const [checkingPayment, setCheckingPayment] = useState(false);
  const [paymentRefresh, setPaymentRefresh] = useState(0);
  const [paymentNotice, setPaymentNotice] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);
  const previousPaymentStatus = useRef(null);

  useEffect(() => {
    if (previousPaymentStatus.current === "pending_payment" && TRANSFER_PAID_STATUSES.includes(result?.status)) setPaymentNotice(true);
    if (TRANSFER_CLOSED_STATUSES.includes(result?.status)) setPaymentNotice(false);
    previousPaymentStatus.current = result?.status;
  }, [result?.status]);

  // Recover the existing request after navigation/reload rather than creating a second payment.
  useEffect(() => {
    if (!open || !resolvedAgreementId) return;
    let active = true;
    rentalService.getLatestTransferRequest(resolvedAgreementId).then((data) => {
      if (active && data?.id && !TRANSFER_CLOSED_STATUSES.includes(data.status) && data.status !== "completed") setResult(data);
    }).catch(() => {});
    return () => { active = false; };
  }, [open, resolvedAgreementId]);

  // Confirm payment against the server; do not infer success from QR display or elapsed time.
  useEffect(() => {
    if (!result?.id || result.status !== "pending_payment") return;
    let active = true;
    let timer;
    let inFlight = false;
    const refresh = async () => {
      if (!active || inFlight) return;
      if (document.hidden) { timer = setTimeout(refresh, 3000); return; }
      inFlight = true;
      setCheckingPayment(true);
      try {
        const snapshot = await rentalService.getLatestTransferRequest(resolvedAgreementId);
        if (active && snapshot?.id === result.id) {
          setResult((current) => ({ ...current, ...snapshot }));
          setPaymentCheckError("");
        } else if (active) {
          setPaymentCheckError(t("transfer.payment_status_changed", "Yêu cầu đã thay đổi. Vui lòng tải lại trang để kiểm tra."));
        }
      } catch (err) {
        if (active) setPaymentCheckError(err?.message || t("transfer.payment_check_error", "Chưa kiểm tra được thanh toán. Hệ thống sẽ tự thử lại."));
      } finally {
        inFlight = false;
        if (active) {
          setCheckingPayment(false);
          timer = setTimeout(refresh, 3000);
        }
      }
    };
    const onVisible = () => {
      if (!document.hidden) { clearTimeout(timer); refresh(); }
    };
    refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => { active = false; clearTimeout(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, [result?.id, result?.status, resolvedAgreementId, paymentRefresh, t]);

  useEffect(() => {
    if (facilityId && transferMode === "same_facility") {
      setSelectedFacilityId(String(facilityId));
    }
  }, [facilityId, transferMode]);

  // Keep both catalogue requests in one lifecycle. Updating either list must
  // not cancel the other request's loading-state cleanup.
  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    setFacilitiesLoading(true);
    setTypesLoading(true);
    setError("");

    Promise.allSettled([
      facilityService.getFacilities(),
      facilityService.getUnitTypes(),
    ]).then(([facilityResult, typeResult]) => {
      if (!active) return;
      if (facilityResult.status === "fulfilled") {
        setFacilities(Array.isArray(facilityResult.value) ? facilityResult.value : []);
      }
      if (typeResult.status === "fulfilled") {
        setUnitTypes(Array.isArray(typeResult.value) ? typeResult.value : []);
      }
      const failed = [facilityResult, typeResult].find((result) => result.status === "rejected");
      if (failed) {
        setError(failed.reason?.message || t("common.error", "Unable to load transfer options. Close and reopen to retry."));
      }
      setFacilitiesLoading(false);
      setTypesLoading(false);
    });

    return () => { active = false; };
  }, [open, t]);

  // Load / Update transfer preview whenever facility, unit type, or date changes
  useEffect(() => {
    if (!open || !resolvedAgreementId) return;
    let active = true;

    const targetFacility = Number(selectedFacilityId) || Number(facilityId);
    const targetUnitType = Number(requestedUnitTypeId) || null;

    setPreview(null);
    setPreviewLoading(true);
    rentalService.getTransferPreview(resolvedAgreementId, {
      requestedFacilityId: targetFacility || undefined,
      requestedUnitTypeId: targetUnitType || undefined,
      moveOutDate: requestedEffectiveDate,
    })
      .then((data) => {
        if (active) {
          setPreview(data);
          if (data && !data.canTransfer && data.disabledReason) {
            setError(data.disabledReason);
          } else {
            setError("");
          }
        }
      })
      .catch((err) => {
        if (active) {
          setPreview(null);
          setError(err?.message || t("common.error", "Unable to load transfer preview"));
        }
      })
      .finally(() => {
        if (active) setPreviewLoading(false);
      });

    return () => { active = false; };
  }, [open, resolvedAgreementId, selectedFacilityId, facilityId, requestedUnitTypeId, requestedEffectiveDate, t]);

  const copyToClipboard = (text, fieldName) => {
    if (!text) return;
    navigator.clipboard?.writeText(text);
    setCopiedField(fieldName);
    setTimeout(() => setCopiedField(null), 2000);
  };

  async function submit(event) {
    event.preventDefault();
    if (loading || typesLoading || facilitiesLoading || previewLoading || !preview) return;
    const targetFacility = Number(selectedFacilityId) || Number(facilityId);
    if (!Number.isInteger(targetFacility) || targetFacility <= 0) {
      setError(t("common.required", "Select target facility"));
      return;
    }

    const unitTypeId = Number(requestedUnitTypeId);
    if (!Number.isInteger(unitTypeId) || unitTypeId <= 0) {
      setError(t("common.required", "Select target unit type"));
      return;
    }

    if (preview && !preview.canTransfer) {
      setError(preview.disabledReason || t("transfer.max_transfers_reached", "Maximum transfers reached"));
      return;
    }

    if (lock.current) return;
    lock.current = true;
    setLoading(true);
    setError("");
    try {
      const data = await rentalService.requestUnitTransfer(resolvedAgreementId, {
        requestedUnitTypeId: unitTypeId,
        requestedFacilityId: targetFacility,
        moveOutDate: requestedEffectiveDate,
        moveInDate: requestedEffectiveDate,
        reason: reason.trim() || t("transfer.title", "Transfer Request"),
      });
      setResult(data);
    } catch (err) {
      const msg = err.message || "";
      setError(msg.toLowerCase().includes("debt") || msg.toLowerCase().includes("overdue")
        ? t("billing.overdue_notice", "Outstanding debt must be settled first")
        : (msg || t("common.error", "Failed to submit request")));
    } finally {
      lock.current = false;
      setLoading(false);
    }
  }

  function handleCancelTransfer() {
    if (!result?.id || cancelling) return;
    setConfirmCancelOpen(true);
  }

  async function executeCancelTransfer() {
    if (!result?.id || cancelling) return;

    setCancelling(true);
    setPaymentCheckError("");
    try {
      await rentalService.cancelTransferRequest(result.id);
      setConfirmCancelOpen(false);
      setResult(null);
      const targetFacility = Number(selectedFacilityId) || Number(facilityId);
      const targetUnitType = Number(requestedUnitTypeId) || null;
      rentalService
        .getTransferPreview(resolvedAgreementId, {
          requestedFacilityId: targetFacility || undefined,
          requestedUnitTypeId: targetUnitType || undefined,
          moveOutDate: requestedEffectiveDate,
        })
        .then((data) => {
          setPreview(data);
          if (data && !data.canTransfer && data.disabledReason) {
            setError(data.disabledReason);
          } else {
            setError("");
          }
        })
        .catch(() => {});
    } catch (err) {
      setPaymentCheckError(
        err?.message || t("transfer.cancel_failed", "Không thể hủy yêu cầu chuyển kho. Vui lòng thử lại.")
      );
      setConfirmCancelOpen(false);
    } finally {
      setCancelling(false);
    }
  }

  const confirmCancelModal = confirmCancelOpen &&
    createPortal(
      <div
        className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs transition-opacity duration-150"
        onClick={(e) => e.target === e.currentTarget && !cancelling && setConfirmCancelOpen(false)}
      >
        <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-2xl space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400">
              <span className="material-symbols-outlined text-[22px]">warning</span>
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-zinc-100">
                {t("transfer.confirm_cancel_title", "Xác nhận hủy chuyển kho")}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-zinc-400">
                {t("transfer.confirm_cancel", "Bạn có chắc chắn muốn hủy yêu cầu chuyển kho này không?")}
              </p>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={cancelling}
              onClick={() => setConfirmCancelOpen(false)}
              className="rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-zinc-300 hover:bg-slate-50 dark:hover:bg-zinc-700 cursor-pointer disabled:opacity-50"
            >
              {t("common.back", "Quay lại")}
            </button>
            <button
              type="button"
              disabled={cancelling}
              onClick={executeCancelTransfer}
              className="rounded-lg bg-rose-600 hover:bg-rose-700 text-white px-3.5 py-1.5 text-xs font-bold disabled:opacity-50 cursor-pointer shadow-xs flex items-center gap-1.5"
            >
              {cancelling ? (
                <>
                  <span className="material-symbols-outlined animate-spin text-[14px]">progress_activity</span>
                  {t("common.processing", "Đang hủy…")}
                </>
              ) : (
                t("common.confirm", "Xác nhận hủy")
              )}
            </button>
          </div>
        </div>
      </div>,
      portalContainerRef?.current || document.body
    );

  if (result) {
    const targetFacilityObj = facilities.find((f) => String(f.id) === String(selectedFacilityId));
    const paid = TRANSFER_PAID_STATUSES.includes(result.status);
    const closed = TRANSFER_CLOSED_STATUSES.includes(result.status);
    const qrUrl = transferQrUrl(result);
    const requiresPayment = result.status === "pending_payment" && Number(result.amountDue ?? result.totalPaidAmount) > 0;

    return (
      <>
        {confirmCancelModal}
        <div role="status" className="rounded-xl border border-blue-200 bg-gradient-to-br from-blue-50/70 to-white dark:from-zinc-900 dark:to-zinc-950 dark:border-blue-900/40 p-4 text-xs space-y-3 shadow-2xs">
        {paymentNotice && createPortal(
          <div role="alert" className="fixed bottom-5 right-4 z-[110] flex max-w-[calc(100vw-2rem)] items-start gap-3 rounded-2xl border border-emerald-200 bg-white p-4 text-emerald-950 shadow-xl sm:right-6">
            <span aria-hidden="true" className="material-symbols-outlined text-2xl text-emerald-600">check_circle</span>
            <div><p className="text-sm font-bold">{t("transfer.payment_success", "Thanh toán chuyển kho thành công")}</p><p className="mt-1 text-xs">{Number(result.paidAmount ?? result.totalPaidAmount).toLocaleString("vi-VN")} VND · #{result.id}</p></div>
            <button type="button" aria-label={t("common.close", "Đóng thông báo")} onClick={() => setPaymentNotice(false)} className="rounded-lg p-1 hover:bg-emerald-50"><span aria-hidden="true" className="material-symbols-outlined text-lg">close</span></button>
          </div>, portalContainerRef?.current || document.body
        )}
        <div className="flex items-center justify-between border-b border-blue-100 dark:border-zinc-800 pb-2.5">
          <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-zinc-100 text-sm">
            <span className="material-symbols-outlined text-emerald-600 text-[20px]">check_circle</span>
            <span>{paid && Number(result.totalPaidAmount) > 0 ? t("transfer.payment_success", "Thanh toán chuyển kho thành công") : t("transfer.request_sent", "Yêu cầu chuyển kho đã được tạo")}</span>
          </div>
          <span className="font-mono font-bold text-xs bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 px-2 py-0.5 rounded-md">
            #{result.id}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 text-slate-600 dark:text-zinc-400">
          <div>
            <span className="block text-[11px] text-slate-500">{t("common.status", "Trạng thái")}:</span>
            <span className="font-bold text-slate-800 dark:text-zinc-200">
              {translateStatus(result.status || "pending")}
            </span>
          </div>
          {targetFacilityObj && (
            <div>
              <span className="block text-[11px] text-slate-500">{t("common.facility", "Cơ sở mới")}:</span>
              <span className="font-semibold text-slate-800 dark:text-zinc-200">{names.facility(targetFacilityObj.name)}</span>
            </div>
          )}
        </div>

        {paid && Number(result.totalPaidAmount) > 0 ? (
          <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900">
            <p className="text-sm font-bold">{t("transfer.payment_received", "Đã nhận thanh toán")} {Number(result.paidAmount ?? result.totalPaidAmount).toLocaleString("vi-VN")} VND</p>
            <p className="mt-2 leading-relaxed">{t("transfer.payment_next_step", "Thanh toán đã được xác nhận. Vui lòng liên hệ nhân viên cơ sở để kiểm tra và bàn giao kho theo lịch chuyển.")}</p>
          </div>
        ) : closed ? (
          <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
            <p>{t("transfer.payment_closed", "Yêu cầu chuyển kho đã hủy hoặc kết thúc thời hạn thanh toán. Nếu bạn đã chuyển tiền, vui lòng kiểm tra Hóa đơn & Thanh toán hoặc liên hệ hỗ trợ; không chuyển lại tiền.")}</p>
            <div className="mt-3 flex justify-end">
              <button
                type="button"
                onClick={() => setResult(null)}
                className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 transition-colors"
              >
                {t("common.close", "Đóng")}
              </button>
            </div>
          </div>
        ) : requiresPayment ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50/80 dark:bg-amber-950/30 dark:border-amber-900/60 p-3.5 space-y-3">
            <div className="flex items-center gap-1.5 font-bold text-amber-900 dark:text-amber-200 text-xs">
              <span className="material-symbols-outlined text-[18px] text-amber-600">payments</span>
              <span>{t("transfer.pay_now_qr", "Quét mã VietQR thanh toán phí chuyển kho")}</span>
            </div>

            <p className="text-[11px] text-amber-800/90 dark:text-amber-300">
              {t("transfer.pay_instructions", "Quý khách vui lòng quét mã VietQR hoặc chuyển khoản đúng nội dung để hệ thống tự động xác nhận chuyển kho.")}
            </p>

            <div className="flex flex-col md:flex-row items-center gap-4 bg-white dark:bg-zinc-900 p-3 rounded-xl border border-amber-200/80 dark:border-zinc-800 shadow-xs">
              <div className="flex flex-col items-center justify-center p-2 rounded-lg bg-slate-50 border border-slate-200">
                {qrUrl ? <img
                  src={qrUrl}
                  alt="VietQR Transfer Payment"
                  className="h-52 w-52 object-contain rounded"
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                /> : <p className="max-w-52 text-center text-xs text-amber-800">{t("transfer.qr_unavailable", "Mã QR chưa khả dụng. Vui lòng kiểm tra lại trạng thái thanh toán.")}</p>}
                <span className="text-[10px] font-semibold text-slate-500 mt-1 flex items-center gap-1">
                  <span className="material-symbols-outlined text-[12px]">qr_code</span> VietQR
                </span>
              </div>

              <div className="flex-1 space-y-2 text-xs w-full">
                <div className="space-y-1 border-b border-slate-100 pb-2 dark:border-zinc-800">
                  <p><span className="text-slate-500">{t("common.bank_name", "Ngân hàng")}: </span><strong>{result.paymentBankCode || (qrUrl ? new URL(qrUrl).searchParams.get("bank") : "—")}</strong></p>
                  <p><span className="text-slate-500">{t("common.account_number", "Số tài khoản")}: </span><strong className="break-all font-mono">{result.paymentAccountNo || (qrUrl ? new URL(qrUrl).searchParams.get("acc") : "—")}</strong></p>
                  <p><span className="text-slate-500">{t("common.account_holder", "Chủ tài khoản")}: </span><strong>{result.paymentAccountName || (qrUrl ? new URL(qrUrl).searchParams.get("holder") : "—")}</strong></p>
                </div>
                <div className="flex items-center justify-between border-b border-slate-100 dark:border-zinc-800 pb-1.5">
                  <span className="text-slate-500">{t("billing.amount", "Số tiền")}:</span>
                  <span className="font-extrabold text-base text-amber-600 dark:text-amber-400">
                    {Number(result.amountDue ?? result.totalPaidAmount).toLocaleString("vi-VN")} VND
                  </span>
                </div>

                {result.paymentContent && (
                  <div className="flex items-center justify-between border-b border-slate-100 dark:border-zinc-800 pb-1.5">
                    <span className="text-slate-500">{t("billing.memo", "Nội dung CK")}:</span>
                    <div className="flex items-center gap-1">
                      <span className="font-mono font-bold text-slate-800 dark:text-zinc-200">{result.paymentContent}</span>
                      <button
                        type="button"
                        onClick={() => copyToClipboard(result.paymentContent, "memo")}
                        className="p-1 rounded hover:bg-slate-100 dark:hover:bg-zinc-800 text-slate-500 cursor-pointer"
                        title="Copy memo"
                      >
                        <span className="material-symbols-outlined text-[14px]">
                          {copiedField === "memo" ? "check" : "content_copy"}
                        </span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="space-y-1 text-[11px] text-slate-500">
                  {result.diffRentAmount > 0 && (
                    <div className="flex justify-between">
                      <span>{t("transfer.diff_rent", "Tiền thuê chênh lệch:")}</span>
                      <span>+{Number(result.diffRentAmount).toLocaleString()} {currency}</span>
                    </div>
                  )}
                  {result.diffDepositAmount > 0 && (
                    <div className="flex justify-between">
                      <span>{t("transfer.diff_deposit", "Tiền cọc chênh lệch:")}</span>
                      <span>+{Number(result.diffDepositAmount).toLocaleString()} {currency}</span>
                    </div>
                  )}
                  {result.cleaningFee > 0 && (
                    <div className="flex justify-between">
                      <span>{t("transfer.cleaning_fee", "Phí dọn dẹp vệ sinh kho cũ:")}</span>
                      <span>+{Number(result.cleaningFee).toLocaleString()} {currency}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
            <p className="text-[11px] leading-relaxed text-amber-900">{t("transfer.qr_prefilled", "Dùng ứng dụng ngân hàng quét QR để điền sẵn tài khoản, số tiền và nội dung chuyển khoản. Giữ nguyên nội dung để hệ thống nhận diện giao dịch.")}</p>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-200 pt-3">
              <button
                type="button"
                disabled={cancelling}
                onClick={handleCancelTransfer}
                className="rounded-lg border border-rose-300 bg-white px-3.5 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 hover:border-rose-400 disabled:opacity-50 transition-colors flex items-center gap-1.5 shadow-2xs"
              >
                <span className="material-symbols-outlined text-[15px]">close</span>
                {cancelling ? t("common.processing", "Đang hủy…") : t("common.cancel", "Hủy")}
              </button>
              <button
                type="button"
                disabled={checkingPayment}
                onClick={() => setPaymentRefresh((value) => value + 1)}
                className="rounded-lg border border-amber-300 bg-white px-3.5 py-2 text-xs font-bold text-amber-900 hover:bg-amber-50 disabled:opacity-50 transition-colors shadow-2xs"
              >
                {checkingPayment ? t("common.loading", "Đang kiểm tra…") : t("transfer.check_payment", "Tôi đã thanh toán · Kiểm tra lại")}
              </button>
            </div>
            {paymentCheckError && <p role="alert" className="text-xs text-red-700">{paymentCheckError}</p>}
          </div>
        ) : (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-800 text-xs">
            <p>
              {Number(result.totalPaidAmount) <= 0
                ? t("transfer.fee_notice", "Yêu cầu chuyển kho miễn phí đã được tiếp nhận và nhân viên sẽ xử lý.")
                : t("transfer.payment_updating", "Đang cập nhật trạng thái yêu cầu chuyển kho. Vui lòng kiểm tra Hóa đơn & Thanh toán trước khi chuyển thêm tiền.")}
            </p>
            {result.status === "pending" && (
              <div className="mt-2.5 flex justify-end">
                <button
                  type="button"
                  disabled={cancelling}
                  onClick={handleCancelTransfer}
                  className="rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-50 disabled:opacity-50 transition-colors flex items-center gap-1"
                >
                  <span className="material-symbols-outlined text-[14px]">close</span>
                  {cancelling ? t("common.processing", "Đang hủy…") : t("common.cancel", "Hủy")}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}

const otherFacilities = facilities.filter((f) => String(f.id) !== String(facilityId));

return (
  <>
    {confirmCancelModal}
    <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)} className={`text-xs group ${embedded ? "rental-embedded-form" : ""}`}>
      <summary className="cursor-pointer font-semibold text-zinc-900 dark:text-zinc-100 hover:text-blue-600 dark:hover:text-blue-400 flex items-center justify-between transition-colors select-none py-0.5">
        <span className="flex items-center gap-2">
          <span className="material-symbols-outlined text-[18px] text-blue-600">swap_horiz</span>
          <span className="font-bold text-slate-800 dark:text-zinc-200">{t("transfer.title", "Yêu cầu chuyển kho")}</span>
        </span>
        <div className="flex items-center gap-2">
          {preview && (
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
              preview.transferCount >= preview.maxTransfers
                ? "bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:border-red-900"
                : "bg-slate-100 text-slate-700 border-slate-300 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700"
            }`}>
              {t("transfer.transfers_count", "Lượt chuyển:")} {preview.transferCount} / {preview.maxTransfers}
            </span>
          )}
          <span className="material-symbols-outlined text-[18px] text-slate-400 group-open:rotate-180 transition-transform">expand_more</span>
        </div>
      </summary>

      <div className="pt-3 border-t border-slate-100 dark:border-zinc-800 mt-2.5">
        <form onSubmit={submit} className="space-y-2.5">
        {/* Limit Warning if max reached */}
        {preview && !preview.canTransfer && (
          <div role="alert" className="rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 p-2.5 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
            <span className="material-symbols-outlined text-[18px] text-amber-600 shrink-0 mt-0.5">warning</span>
            <span>{transferBlockReason(preview.disabledReason, lang) || t("transfer.max_transfers_reached", "Hợp đồng đã đạt giới hạn tối đa 2 lần chuyển kho.")}</span>
          </div>
        )}

        <div className="space-y-1.5">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setTransferMode("same_facility");
                setSelectedFacilityId(String(facilityId));
              }}
              className={`flex items-center justify-center gap-1.5 rounded-xl border p-2 text-xs font-bold transition cursor-pointer ${
                transferMode === "same_facility"
                  ? "border-zinc-900 dark:border-zinc-100 bg-zinc-900 text-white shadow-xs"
                  : "border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 hover:border-slate-300 hover:bg-slate-50"
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">domain</span>
              {t("transfer.same_facility", "Same Facility")}
            </button>

            <button
              type="button"
              onClick={() => {
                setTransferMode("cross_facility");
                if (otherFacilities.length > 0 && String(selectedFacilityId) === String(facilityId)) {
                  setSelectedFacilityId(String(otherFacilities[0].id));
                }
              }}
              className={`flex items-center justify-center gap-1.5 rounded-xl border p-2 text-xs font-bold transition cursor-pointer ${
                transferMode === "cross_facility"
                  ? "border-zinc-900 dark:border-zinc-100 bg-zinc-900 text-white shadow-xs"
                  : "border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-slate-600 dark:text-zinc-300 hover:border-slate-300 hover:bg-slate-50"
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">swap_horiz</span>
              {t("transfer.cross_facility", "Another Facility")}
            </button>
          </div>
        </div>

        {transferMode === "cross_facility" ? (
          <div className="space-y-1.5">
            <SupportDropdown
              label={t("transfer.target_facility", "Target Facility")}
              icon="warehouse"
              disabled={facilitiesLoading || (preview && !preview.canTransfer)}
              value={selectedFacilityId}
              onChange={setSelectedFacilityId}
              placeholder={facilitiesLoading ? t("common.loading", "Loading...") : t("transfer.target_facility", "Target Facility")}
              options={otherFacilities.map((f) => ({
                value: String(f.id),
                label: `${names.facility(f.name)} (${names.place(f.city || f.address) || t("common.facility", "Branch")})`,
              }))}
            />
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-800/50 p-2.5 flex items-center justify-between text-xs text-slate-600 dark:text-zinc-300">
            <span className="flex items-center gap-1.5 font-medium">
              <span className="material-symbols-outlined text-[16px] text-slate-400">store</span>
              {t("common.facility", "Facility")}:
            </span>
            <span className="font-bold text-slate-800 dark:text-zinc-100">
              {names.facility(currentFacilityName || facilities.find((f) => String(f.id) === String(facilityId))?.name) || t("common.facility", "Current")}
            </span>
          </div>
        )}

        {/* Tách loại kho và kích thước ra 2 dropdown riêng biệt */}
        <div className="space-y-2">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            <SupportDropdown
              label={isVi ? "1. Loại Kho Thực Tế" : "1. Storage Category"}
              icon="category"
              disabled={facilityUnitsLoading || typesLoading || (preview && !preview.canTransfer)}
              value={selectedCategory}
              onChange={handleCategoryChange}
              placeholder={facilityUnitsLoading ? t("common.loading", "Đang tải...") : (isVi ? "Chọn loại kho..." : "Select category...")}
              options={categoryOptions}
            />

            <SupportDropdown
              label={isVi ? "2. Kích Thước Thực Tế" : "2. Dimensions & Area"}
              icon="aspect_ratio"
              disabled={facilityUnitsLoading || typesLoading || (preview && !preview.canTransfer) || !selectedCategory}
              value={selectedSize}
              onChange={handleSizeChange}
              placeholder={
                facilityUnitsLoading
                  ? t("common.loading", "Đang tải...")
                  : !selectedCategory
                  ? (isVi ? "← Chọn loại kho trước" : "← Select category first")
                  : (isVi ? "Chọn kích thước..." : "Select size...")
              }
              options={sizeOptions}
            />
          </div>

          {selectedUnitType && (
            <div className="flex items-center justify-between rounded-xl bg-blue-50/70 dark:bg-zinc-800/60 border border-blue-200 dark:border-zinc-700 p-2.5 text-xs">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-blue-600 text-[18px]">verified</span>
                <div>
                  <p className="font-bold text-slate-900 dark:text-zinc-100">{names.unitType(selectedUnitType.name)}</p>
                  <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                    {selectedUnitType.lengthM}m × {selectedUnitType.widthM}m × {selectedUnitType.heightM}m
                    {selectedUnitType.areaM2 ? ` • ${selectedUnitType.areaM2} m²` : ""}
                    {selectedUnitType.volumeM3 ? ` • ${selectedUnitType.volumeM3} m³` : ""}
                  </p>
                </div>
              </div>
              <span className="font-mono text-[11px] font-bold bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 px-2 py-0.5 rounded">
                {selectedUnitType.code}
              </span>
            </div>
          )}
        </div>

        <label className="block font-semibold text-slate-600 dark:text-zinc-400">
          {t("transfer.effective_date", "Target Date")}
          <DatePicker portalContainerRef={portalContainerRef}
            required
            min={localDate()}
            value={requestedEffectiveDate}
            onChange={(event) => setRequestedEffectiveDate(event.target.value)}
            disabled={preview && !preview.canTransfer}
          />
        </label>

        {/* Live Price Breakdown Box */}
        {preview && requestedUnitTypeId && preview.targetMonthlyRate != null && (
          <div className="rounded-xl border border-blue-200/80 bg-blue-50/60 dark:bg-blue-950/20 dark:border-blue-900/50 p-3 space-y-2 text-xs">
            <div className="flex items-center justify-between font-bold text-blue-950 dark:text-blue-100">
              <span className="flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[16px] text-blue-600">receipt_long</span>
                {t("transfer.price_breakdown", "Chi tiết chi phí chuyển kho")}
              </span>
              <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                preview.totalRequiredPayment > 0
                  ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                  : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
              }`}>
                {preview.totalRequiredPayment > 0 ? t("transfer.payment_pending", "Cần thanh toán thêm") : t("transfer.free_transfer", "Miễn phí")}
              </span>
            </div>

            {preview.availableUnitsCount != null && (
              <div className="flex items-center justify-between py-1.5 px-2.5 rounded-lg bg-white/70 dark:bg-zinc-900/50 border border-blue-100 dark:border-blue-900/30 text-[11px]">
                <span className="text-slate-600 dark:text-zinc-400 flex items-center gap-1">
                  <span className="material-symbols-outlined text-[15px] text-blue-600">warehouse</span>
                  {t("transfer.units_in_stock", "Kho trống khả dụng tại cơ sở:")}
                </span>
                <span className={`font-bold ${preview.availableUnitsCount > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}`}>
                  {preview.availableUnitsCount > 0
                    ? `${preview.availableUnitsCount} ${t("transfer.units_available", "kho sẵn sàng")}`
                    : t("transfer.waiting_availability", "Đang chờ sắp xếp")}
                </span>
              </div>
            )}


            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-blue-100 dark:border-blue-900/40 text-slate-600 dark:text-zinc-400">
              <div>
                <span className="block text-[10px] text-slate-500">{t("transfer.current_rate", "Giá thuê hiện tại:")}</span>
                <span className="font-semibold text-slate-800 dark:text-zinc-200">{Number(preview.currentMonthlyRate || 0).toLocaleString()} {perMonth}</span>
              </div>
              <div>
                <span className="block text-[10px] text-slate-500">{t("transfer.target_rate", "Giá thuê kho mới:")}</span>
                <span className="font-bold text-blue-600 dark:text-blue-400">{Number(preview.targetMonthlyRate || 0).toLocaleString()} {perMonth}</span>
              </div>
            </div>

            <div className="space-y-1 pt-1.5 border-t border-blue-100 dark:border-blue-900/40">
              {preview.diffRentAmount > 0 && (
                <div className="flex justify-between text-slate-600 dark:text-zinc-400">
                  <span>{t("transfer.diff_rent", "Chênh lệch tiền thuê:")}</span>
                  <span className="font-semibold text-slate-800 dark:text-zinc-200">+{Number(preview.diffRentAmount).toLocaleString()} {currency}</span>
                </div>
              )}
              {preview.diffDepositAmount > 0 && (
                <div className="flex justify-between text-slate-600 dark:text-zinc-400">
                  <span>{t("transfer.diff_deposit", "Chênh lệch tiền cọc:")}</span>
                  <span className="font-semibold text-slate-800 dark:text-zinc-200">+{Number(preview.diffDepositAmount).toLocaleString()} {currency}</span>
                </div>
              )}
              {preview.cleaningFee > 0 && (
                <div className="flex justify-between text-slate-600 dark:text-zinc-400">
                  <span>{t("transfer.cleaning_fee", "Phí dọn dẹp kho cũ (chuyển cơ sở):")}</span>
                  <span className="font-semibold text-slate-800 dark:text-zinc-200">+{Number(preview.cleaningFee).toLocaleString()} {currency}</span>
                </div>
              )}
              <div className="flex justify-between font-bold text-sm text-slate-900 dark:text-zinc-100 pt-1.5 border-t border-blue-200 dark:border-blue-900">
                <span>{t("transfer.total_payment", "Tổng thanh toán bổ sung:")}</span>
                <span className={preview.totalRequiredPayment > 0 ? "text-amber-600 dark:text-amber-400 font-extrabold" : "text-emerald-700 dark:text-emerald-400"}>
                  {preview.totalRequiredPayment > 0 ? `${Number(preview.totalRequiredPayment).toLocaleString()} ${currency}` : t("transfer.free_transfer", "0 đ (Miễn phí)")}
                </span>
              </div>
            </div>

            {preview.isDowngrade && (
              <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 p-2 text-emerald-800 dark:text-emerald-300 text-[11px] flex items-start gap-1.5">
                <span className="material-symbols-outlined text-[16px] text-emerald-600 mt-0.5">redeem</span>
                <span>{t("transfer.downgrade_notice", "Kho mới có giá tiết kiệm hơn! Quý khách sẽ nhận được voucher ưu đãi giảm 10% cho kỳ thanh toán tiếp theo.")}</span>
              </div>
            )}
          </div>
        )}

        <label className="block font-semibold text-slate-600 dark:text-zinc-400">
          {t("common.reason", "Reason")}
          <textarea
            required
            rows="2"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            disabled={preview && !preview.canTransfer}
            className="mt-1 block w-full rounded-lg border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 p-2 text-xs text-[#0b1c30] dark:text-zinc-100 focus:border-blue-500 focus:outline-none"
            placeholder={t("common.notes", "Notes...")}
          />
        </label>

        {error && <p role="alert" className="rounded-lg bg-red-50 dark:bg-red-950/40 p-2 text-xs font-medium text-red-700 dark:text-red-400 border border-red-200 dark:border-red-900/50">{transferBlockReason(error, lang)}</p>}

        <button
          type="submit"
          disabled={loading || typesLoading || facilitiesLoading || previewLoading || !preview?.canTransfer || !requestedUnitTypeId || !requestedEffectiveDate || !reason.trim()}
          className="rounded-lg bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white text-white px-3.5 py-2 font-bold transition disabled:opacity-50 cursor-pointer shadow-xs w-full flex items-center justify-center gap-1.5"
        >
          {loading || typesLoading || facilitiesLoading || previewLoading ? (
            t("common.loading", "Loading...")
          ) : (
            <>
              <span className="material-symbols-outlined text-[16px]">send</span>
              {t("transfer.submit", "Submit Transfer Request")}
            </>
          )}
        </button>
      </form>
      </div>
    </details>
  </>
);
}
