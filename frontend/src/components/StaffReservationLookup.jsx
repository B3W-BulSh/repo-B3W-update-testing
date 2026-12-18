import SelectDropdown from "@/components/ui/select-dropdown";
import CoverageReceipt from "../components/CoverageReceipt";
import { GoodsSummary } from "./BookingGoods";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Search, X } from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import staffCheckInApi from "../services/api/staffCheckInApi";
import MediaUpload from "./MediaUpload";
import ProtectedImage from "./ProtectedImage";
import ReportCheckInIssueModal from "./ReportCheckInIssueModal";

function formatMoney(value) {
  if (value == null) return "—";
  return new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(value);
}

function normalizeSearch(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}

function formatCheckInTime(item) {
  const timeRaw = item?.expectedArrivalTime || item?.scheduledAt || item?.checkInAt;
  if (!timeRaw) return "—";
  const str = String(timeRaw);
  if (/^\d{2}:\d{2}/.test(str)) {
    return str.slice(0, 5);
  }
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    const hh = String(parsed.getHours()).padStart(2, "0");
    const mm = String(parsed.getMinutes()).padStart(2, "0");
    return `${hh}:${mm}`;
  }
  return "—";
}

function formatCheckInDate(item) {
  const dateRaw = item?.startDate;
  if (!dateRaw) return "—";
  const parts = String(dateRaw).slice(0, 10).split("-");
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : String(dateRaw);
}

function checkInSortTimestamp(item) {
  const raw = item?.expectedArrivalTime || item?.scheduledAt || item?.startDate;
  if (raw) {
    const parsed = new Date(String(raw).length === 10 ? `${raw}T09:00:00` : raw);
    if (!Number.isNaN(parsed.getTime())) return parsed.getTime();
  }
  const created = new Date(item?.createdAt || 0);
  return Number.isNaN(created.getTime()) ? 0 : created.getTime();
}

const HANDED_OVER_STATUSES = new Set(["checked_in", "converted", "completed"]);
const RELEVANT_STATUSES = new Set(["confirmed", "pending", "checked_in", "converted", "completed"]);

const DEFAULT_CHECKLIST = [
  { itemName: "Cửa và khóa điện tử", condition: "good", notes: "" },
  { itemName: "Vệ sinh và độ khô bên trong", condition: "good", notes: "" },
];

export default function StaffReservationLookup({ facilityId: propFacilityId = null, reservations = [], onCheckInComplete, bare = false }) {
  const { t, lang } = useLanguage();
  const L = (vi, en) => (lang === "en" ? en : vi);
  const CHECKLIST_LABEL_EN = { "Cửa và khóa điện tử": "Door and smart lock", "Vệ sinh và độ khô bên trong": "Clean and dry inside" };
  const checklistLabel = (name) => (lang === "en" ? CHECKLIST_LABEL_EN[name] || name : name);
  const [resolvedFacilityId, setResolvedFacilityId] = useState(propFacilityId);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [results, setResults] = useState([]);
  const [completedIds, setCompletedIds] = useState(() => new Set());
  const [detailTarget, setDetailTarget] = useState(null);
  const [qrData, setQrData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState("");
  const [toastMsg, setToastMsg] = useState("");

  const [issueModalTarget, setIssueModalTarget] = useState(null);

  // Active Counter Check-in Modal / Panel state
  const [checkInTarget, setCheckInTarget] = useState(null);
  const [handoverPhotos, setHandoverPhotos] = useState([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [kycMethod, setKycMethod] = useState("government_id");
  const [documentNumber, setDocumentNumber] = useState("");
  const [fullNameMatched, setFullNameMatched] = useState(false);
  const [manual, setManual] = useState(false);
  const [code, setCode] = useState("");
  const [verified, setVerified] = useState(null);
  const [checking, setChecking] = useState(false);
  const [codeError, setCodeError] = useState("");
  const attempt = useRef(0);
  const identityReady = fullNameMatched && (manual ? !!documentNumber.trim() : !!verified);

  function resetIdentity(useManual) {
    attempt.current++;
    setChecking(false);
    setCodeError("");
    setError("");
    setManual(useManual);
    setCode("");
    setVerified(null);
    setFullNameMatched(false);
    setDocumentNumber("");
    setKycMethod("government_id");
  }

  async function verifyCode() {
    if (checking || code.length !== 8) return;
    const current = ++attempt.current;
    setChecking(true);
    setCodeError("");
    try {
      const result = await staffCheckInApi.verifyCode(checkInTarget.reservationId, code);
      if (current === attempt.current) {
        setVerified(result);
        setCode("");
      }
    } catch (err) {
      if (current === attempt.current) setCodeError(err.message);
    } finally {
      if (current === attempt.current) setChecking(false);
    }
  }
  const [kycNotes, setKycNotes] = useState("");
  const [overallCondition, setOverallCondition] = useState("good");
  const [checklistItems, setChecklistItems] = useState(DEFAULT_CHECKLIST);
  const [handoverNotes, setHandoverNotes] = useState("");
  const [submittingCheckIn, setSubmittingCheckIn] = useState(false);
  const [completedCheckIn, setCompletedCheckIn] = useState(null);

  const requestId = useRef(0);

  useEffect(() => {
    if (propFacilityId) {
      setResolvedFacilityId(Number(propFacilityId));
      return;
    }
    let active = true;
    staffCheckInApi
      .getMyFacility()
      .then((info) => {
        if (active && info?.facilityId) setResolvedFacilityId(Number(info.facilityId));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [propFacilityId]);

  const isHandedOver = (item) => {
    if (!item) return false;
    const st = String(item.status || "").toLowerCase();
    return HANDED_OVER_STATUSES.has(st) || completedIds.has(item.reservationId);
  };

  const displayedReservations = useMemo(() => {
    const source = searched ? results : reservations;
    const q = normalizeSearch(query);
    return source
      .filter((item) => {
        const st = String(item?.status || "").toLowerCase();
        if (!RELEVANT_STATUSES.has(st) && !completedIds.has(item?.reservationId)) return false;
        const done = HANDED_OVER_STATUSES.has(st) || completedIds.has(item?.reservationId);
        if (statusFilter === "pending" && done) return false;
        if (statusFilter === "completed" && !done) return false;
        if (!q) return true;
        const identity = item.customerIdentityNumberMasked || item.customerIdentityMasked || item.identityNumberMasked || "";
        return normalizeSearch([item.assignedUnitCode, item.reservationCode, item.customerName, item.customerPhone, identity].join(" ")).includes(q);
      })
      .sort((a, b) => {
        const aDone = HANDED_OVER_STATUSES.has(String(a?.status || "").toLowerCase()) || completedIds.has(a?.reservationId);
        const bDone = HANDED_OVER_STATUSES.has(String(b?.status || "").toLowerCase()) || completedIds.has(b?.reservationId);
        if (aDone !== bDone) return aDone ? 1 : -1;
        const ta = checkInSortTimestamp(a);
        const tb = checkInSortTimestamp(b);
        if (ta !== tb) return ta - tb;
        return Number(a.reservationId || 0) - Number(b.reservationId || 0);
      });
  }, [searched, results, reservations, query, statusFilter, completedIds]);

  // #97: closing the KYC dialog also clears its error, so it does not reappear on the page behind.
  const closeCheckIn = () => { resetIdentity(false); setHandoverPhotos([]); setCheckInTarget(null); setError(""); };

  // Khóa cuộn trang phía sau khi mở hộp thoại chi tiết khách hàng hoặc form KYC & Bàn giao.
  useEffect(() => {
    if (!checkInTarget && !detailTarget) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e) => {
      if (e.key !== "Escape") return;
      if (checkInTarget && !submittingCheckIn) closeCheckIn();
      else if (detailTarget && !checkInTarget) setDetailTarget(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [checkInTarget, detailTarget, submittingCheckIn]);

  function openCheckInForm(target) {
    setCheckInTarget(target);
    resetIdentity(!target.identityNumberMasked);
    setKycNotes("");
    setOverallCondition("good");
    setChecklistItems(DEFAULT_CHECKLIST.map((x) => ({ ...x })));
    setHandoverPhotos([]);
    setHandoverNotes("");
    setError("");
  }

  async function search(keyword = query.trim()) {
    const trimmed = String(keyword || "").trim();
    if (!trimmed) {
      setSearched(false);
      setResults([]);
      setError("");
      return;
    }
    if (!resolvedFacilityId) {
      setError(L("Không xác định được cơ sở được phân công.", "Could not determine your assigned facility."));
      return;
    }

    const currentRequest = ++requestId.current;
    setLoading(true);
    setError("");
    setToastMsg("");
    setQrData(null);
    setSearched(true);

    try {
      const list = await staffCheckInApi.lookupReservations({
        facilityId: Number(resolvedFacilityId),
        query: trimmed,
        status: "all",
      });
      if (currentRequest !== requestId.current) return;
      setResults(list);
      if (list.length === 0) {
        setToastMsg(L("Không tìm thấy đơn đặt chỗ khớp từ khóa.", "No reservation matches your search."));
      }
    } catch (err) {
      if (currentRequest === requestId.current) {
        setError(err?.message || L("Không thể tra cứu đơn đặt chỗ.", "Unable to look up the reservation."));
      }
    } finally {
      if (currentRequest === requestId.current) setLoading(false);
    }
  }

  async function submitCheckInConfirm(event) {
    event.preventDefault();
    if (!checkInTarget) return;
    if (!manual && !verified) return;
    if (manual && !documentNumber.trim()) {
      setError(L("Vui lòng nhập số CCCD / Hộ chiếu của khách hàng.", "Enter the customer's ID card or passport number."));
      return;
    }
    if (!fullNameMatched) {
      setError(L("Cần xác nhận họ tên giấy tờ khớp với khách hàng đặt chỗ.", "Confirm that the name on the ID matches the booking customer."));
      return;
    }
    if (handoverPhotos.length === 0) {
      setError(L("Vui lòng đính kèm ít nhất 1 ảnh hiện trạng ô kho trước khi bàn giao (BR-OPS-02).", "Attach at least 1 unit condition photo before handover (BR-OPS-02)."));
      return;
    }

    setSubmittingCheckIn(true);
    setError("");
    try {
      // Preserve every uploaded photo: attach 1:1 to checklist items, and append extra photo items for 3rd+ photos.
      const itemsWithPhotos = checklistItems.map((item, idx) => ({
        ...item,
        photoUrl: handoverPhotos[idx] || undefined,
      }));
      for (let i = checklistItems.length; i < handoverPhotos.length; i += 1) {
        itemsWithPhotos.push({
          itemName: L(`Ảnh hiện trạng bổ sung #${i + 1}`, `Additional condition photo #${i + 1}`),
          condition: overallCondition === "unsafe" ? "damaged" : overallCondition,
          notes: "",
          photoUrl: handoverPhotos[i],
        });
      }
      const res = await staffCheckInApi.confirmCheckIn({
        reservationId: Number(checkInTarget.reservationId),
        overrideUnitId: null,
        identityVerification: {
          method: kycMethod,
          verificationToken: verified?.verificationToken,
          documentNumber: manual ? documentNumber.trim() : "",
          fullNameMatched: Boolean(fullNameMatched),
          notes: kycNotes.trim() || undefined,
        },
        inspection: {
          overallCondition,
          summary: handoverNotes.trim() || "Counter check-in inspection completed.",
          items: itemsWithPhotos,
        },
        notes: handoverNotes.trim() || undefined,
      });

      setCompletedCheckIn(res);
      const handedId = checkInTarget.reservationId;
      setCompletedIds((prev) => {
        const next = new Set(prev);
        next.add(handedId);
        return next;
      });
      setResults((prev) => prev.map((r) => (r.reservationId === handedId ? { ...r, status: "checked_in" } : r)));
      setCheckInTarget(null);
      setDetailTarget(null);
      setQrData(null);
      setToastMsg(L(`Check-in hoàn tất! Ô kho ${res.unitCode} đã được bàn giao cho khách.`, `Check-in complete. Unit ${res.unitCode} has been handed over.`));
      if (onCheckInComplete) await onCheckInComplete(res);
    } catch (err) {
      setError(err?.message || L("Không thể hoàn tất bàn giao check-in.", "Unable to complete the check-in handover."));
    } finally {
      setSubmittingCheckIn(false);
    }
  }

  function submitSearch(event) {
    event.preventDefault();
    search(query.trim());
  }

  const Wrapper = bare ? "div" : "section";
  const wrapperClass = bare
    ? "space-y-3"
    : "mt-5 rounded-lg border border-[#d2cfc6] bg-[#fffefa] p-5 shadow-[0_1px_3px_rgba(40,40,40,0.06)] dark:border-zinc-800 dark:bg-zinc-900";

  return (
    <Wrapper className={wrapperClass}>
      {!bare && (
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[#282828]">person_search</span>
            <h2 className="text-[15px] font-bold text-[#282828] dark:text-zinc-100">
              {t("staff.checkin_handover", "Check-in & Bàn giao tại quầy")}
            </h2>
          </div>
        </div>
      )}

      <form onSubmit={submitSearch} className={`${bare ? "" : "mt-3"} flex flex-wrap items-center justify-between gap-2`}>
        <div className="w-full sm:w-48">
          <SelectDropdown
            value={statusFilter}
            onChange={(e) => setStatusFilter(e?.target?.value ?? e)}
            className="w-full"
          >
            <option value="">{L("Tất cả trạng thái", "All statuses")}</option>
            <option value="pending">{L("Chờ bàn giao", "Awaiting handover")}</option>
            <option value="completed">{L("Đã hoàn thành", "Completed")}</option>
          </SelectDropdown>
        </div>

        <label className="group relative flex h-9 w-full items-center rounded-full border border-[#d6d1c6] bg-[#fffefa] pl-4 pr-1.5 shadow-[0_1px_2px_rgba(28,27,25,0.06)] transition focus-within:border-[#835132] focus-within:ring-2 focus-within:ring-[#835132]/15 sm:w-80">
          <span className="sr-only">{L("Tìm đặt chỗ", "Search reservations")}</span>
          <input
            type="search"
            autoComplete="off"
            value={query}
            onChange={(e) => {
              const val = e.target.value;
              setQuery(val);
              if (!val.trim() && searched) {
                setSearched(false);
                setResults([]);
              }
            }}
            placeholder={L("Tìm mã kho, tên khách, CCCD, SĐT...", "Search unit, customer, ID, phone...")}
            className="h-full min-w-0 flex-1 bg-transparent text-[13px] text-[#1c1b19] outline-none focus:outline-none placeholder:text-[#8a8378] [&::-webkit-search-cancel-button]:hidden"
            style={{ outline: "none", boxShadow: "none" }}
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setSearched(false);
                setResults([]);
              }}
              aria-label={L("Xóa tìm kiếm", "Clear search")}
              className="mr-0.5 flex h-6 w-6 items-center justify-center rounded-full text-[#6f685e] transition hover:bg-[#f1f0ea] hover:text-[#1c1b19]"
            >
              <X size={13} />
            </button>
          )}
          <button
            type="submit"
            disabled={loading}
            aria-label={L("Tra cứu", "Search")}
            className="flex h-7 w-7 items-center justify-center rounded-full text-[#1c1b19] transition hover:bg-[#f1f0ea] disabled:opacity-50"
          >
            <Search size={16} strokeWidth={2.25} />
          </button>
        </label>
      </form>

      {toastMsg && (
        <div role="status" className="mt-3 flex items-center gap-2 rounded-xl border border-[#abefc6] bg-[#ecfdf3] p-3 text-xs font-bold text-[#027a48]">
          <span className="material-symbols-outlined text-[18px] text-[#12b76a]">verified</span>
          <span>{toastMsg}</span>
        </div>
      )}

      {error && !checkInTarget && <p role="alert" className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {/* Check-in Completion Banner (D13 / Issue #57: PIN is never exposed to Staff) */}
      {completedCheckIn && (
        <div className="mt-4 rounded-2xl border-2 border-emerald-400 bg-emerald-50 p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-emerald-700">{L("Check-in & Bàn giao thành công", "Check-in & handover complete")}</div>
              <div className="mt-1 text-sm font-bold text-slate-900">
                {L("Ô kho", "Unit")} {completedCheckIn.unitCode} ({completedCheckIn.unitStatus})
              </div>
              <div className="mt-1 text-xs text-slate-600">
                {L("Mã PIN mở kho của khách hàng (đã gửi qua email xác nhận) đã được kích hoạt và hiển thị trên cổng khách hàng.", "The customer's unit PIN (sent in the confirmation email) is now active and shown in the customer portal.")}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCompletedCheckIn(null)}
              className="rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
            >
              {L("Đóng", "Close")}
            </button>
          </div>
        </div>
      )}

      {/* Verified Check-in QR Card */}
      {qrData && (
        <div className="mt-4 rounded-2xl border border-indigo-200 bg-linear-to-br from-indigo-50/70 via-white to-blue-50/60 p-4 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-indigo-100 pb-3">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-indigo-600 text-[22px]">verified_user</span>
              <div>
                <h3 className="font-bold text-slate-900 text-sm">
                  {L("QR hợp lệ · Đơn", "Valid QR · Reservation")} {qrData.reservation?.reservationCode}
                </h3>
                <p className="text-xs text-slate-600">{L("Khách hàng", "Customer")}: {qrData.customer?.fullName} ({qrData.customer?.phoneNumber || "—"})</p>
              </div>
            </div>
            <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700 uppercase">
              {qrData.reservation?.status}
            </span>
          </div>

          <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-1">
              <div className="font-bold text-slate-800">{L("Thông tin khách hàng", "Customer details")}</div>
              <div className="font-semibold text-slate-900">{qrData.customer?.fullName}</div>
              <div className="text-slate-600">{L("SĐT", "Phone")}: {qrData.customer?.phoneNumber || "—"}</div>
              <div className="text-slate-600">{L("CCCD đăng ký", "Registered ID")}: <strong>{qrData.customer?.identityNumberMasked || "—"}</strong></div>
              <div className="text-slate-600 truncate">Email: {qrData.customer?.email || "—"}</div>
            </div>

            <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-1">
              <div className="font-bold text-slate-800">{L("Ô kho & thời hạn thuê", "Unit & rental term")}</div>
              <div>{L("Ô kho", "Unit")}: <strong>{qrData.unit?.unitCode || L("Chưa gán", "Unassigned")}</strong> ({qrData.unit?.unitTypeName || "—"})</div>
              <div>{L("Thời hạn", "Term")}: {qrData.reservation?.startDate} → {qrData.reservation?.endDate}</div>
            </div>
          </div>

          <GoodsSummary categories={qrData.reservation?.goodsCategories} description={qrData.reservation?.goodsDescription} />

          <div className="mt-3 flex flex-wrap items-center justify-end gap-2 border-t border-indigo-100 pt-3">
            <button
              type="button"
              onClick={() =>
                setIssueModalTarget({
                  facilityId: qrData.unit?.facilityId || resolvedFacilityId,
                  reservationId: qrData.reservation?.reservationId,
                  agreementId: qrData.agreement?.agreementId,
                  storageUnitId: qrData.unit?.unitId,
                  unitCode: qrData.unit?.unitCode,
                  agreementNo: qrData.agreement?.agreementNo,
                  customerName: qrData.customer?.fullName,
                })
              }
              className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100"
            >
              {L("Báo sự cố", "Report issue")}
            </button>

            <button
              type="button"
              onClick={() =>
                openCheckInForm({
                  reservationId: qrData.reservation?.reservationId,
                  reservationCode: qrData.reservation?.reservationCode,
                  customerName: qrData.customer?.fullName,
                  unitCode: qrData.unit?.unitCode,
                  unitTypeName: qrData.unit?.unitTypeName,
                  identityNumberMasked: qrData.customer?.identityNumberMasked,
                })
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#0e7b4c] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#0b633d]"
            >
              <span className="material-symbols-outlined text-[16px]">how_to_reg</span>
              <span>{L("Tiến hành KYC & Bàn giao", "Start KYC & handover")}</span>
            </button>
          </div>
        </div>
      )}

      {/* Counter KYC + Inspection Check-in Panel */}
      {checkInTarget && createPortal(
        <div
          className="fixed inset-0 z-[80] flex items-start justify-center overflow-y-auto bg-[rgba(9,30,66,0.54)] px-4 py-6 sm:items-center sm:py-10"
          onMouseDown={(e) => { if (e.target === e.currentTarget && !submittingCheckIn) closeCheckIn(); }}
          data-lenis-prevent
        >
        <form
          onSubmit={submitCheckInConfirm}
          role="dialog"
          aria-modal="true"
          aria-labelledby="kyc-dialog-title"
          className="relative flex w-full max-w-[720px] flex-col rounded-xl bg-white text-[#172b4d] shadow-[0_8px_24px_rgba(9,30,66,0.25)] dark:bg-zinc-900 dark:text-zinc-100"
        >
          {/* Đầu hộp thoại */}
          <div className="flex items-start justify-between gap-4 border-b border-[#ebecf0] px-7 pb-4 pt-6 dark:border-zinc-800">
            <div className="flex flex-col gap-1">
              <span className="text-xs font-semibold uppercase text-[#626f86]">
                {L("Bàn giao kho", "Unit handover")} · {checkInTarget.reservationCode}
              </span>
              <h2 id="kyc-dialog-title" className="m-0 text-[22px] font-semibold text-[#0b1c30] dark:text-zinc-100">
                {L("Xác minh khách và bàn giao ô kho", "Verify customer and hand over unit")}
              </h2>
              <span className="text-sm text-[#626f86]">
                {checkInTarget.customerName} · {L("Ô", "Unit")} {checkInTarget.unitCode || L("chưa gán", "unassigned")}
                {checkInTarget.unitTypeName ? ` (${checkInTarget.unitTypeName})` : ""}
              </span>
            </div>
            <button
              type="button"
              onClick={() => !submittingCheckIn && closeCheckIn()}
              aria-label={L("Đóng", "Close")}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-[#44546f] hover:bg-slate-100 dark:hover:bg-zinc-800"
            >
              <span className="material-symbols-outlined text-[22px]" aria-hidden="true">close</span>
            </button>
          </div>

          <div className="flex flex-col gap-6 px-7 py-5">
            {/* Bước 1: xác minh giấy tờ */}
            <fieldset className="m-0 flex flex-col gap-3 border-0 p-0">
              <legend className="mb-3 flex items-center gap-2.5 p-0 text-[15px] font-semibold">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#0065ff] text-[13px] text-white">1</span>
                {L("Xác minh giấy tờ", "Verify ID")}
              </legend>
              {!manual && !verified && <>
                <label htmlFor="desk-code" className="text-sm font-semibold">{L("Mã Check-in của khách", "Customer check-in code")}</label>
                <p id="desk-code-hint" className="mb-2 text-sm">
                  {L("Yêu cầu khách mở mã của đúng đơn", "Ask the customer to show the code for reservation")}{" "}
                  <strong>{checkInTarget.reservationCode}</strong>
                </p>
                <div className="flex gap-2">
                  <input id="desk-code" aria-describedby="desk-code-hint" maxLength={8} autoComplete="off" spellCheck={false}
                    value={code} disabled={checking} placeholder="A2BC3DEF"
                    onChange={e => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
                    onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); verifyCode(); } }}
                    className="h-11 min-w-0 flex-1 rounded-lg border bg-transparent px-3 font-mono tracking-widest" />
                  <button type="button" onClick={verifyCode} disabled={checking || code.length !== 8}
                    className="rounded-lg bg-blue-700 px-4 font-semibold text-white disabled:opacity-50">
                    {checking ? "…" : L("Kiểm tra mã", "Verify code")}
                  </button>
                </div>
                {codeError && <p role="alert" className="text-sm text-red-600">{codeError}</p>}
              </>}
              {verified && <div role="status" className="rounded-xl bg-emerald-50 p-4 text-emerald-950">
                <strong>{L("Mã hợp lệ", "Valid code")} · {verified.fullName}</strong>
                <div>CCCD · {verified.identityNumberMasked}</div>
                <button type="button" className="text-sm underline" onClick={() => resetIdentity(false)}>
                  {L("Nhập mã mới", "Enter new code")}
                </button>
              </div>}
              {checkInTarget.identityNumberMasked && <button type="button" disabled={checking}
                className="self-start text-sm font-semibold underline" onClick={() => resetIdentity(!manual)}>
                {manual ? L("Dùng mã Check-in", "Use check-in code") : L("Xác minh thủ công bằng giấy tờ gốc", "Verify original ID manually")}
              </button>}
              {manual && <>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-[#44546f]">
                  {L("Loại giấy tờ", "ID type")}
                  <select
                    value={kycMethod}
                    onChange={(e) => { setKycMethod(e.target.value); setFullNameMatched(false); }}
                    className="h-11 rounded-lg border border-[#c7d1db] bg-white px-3 text-sm font-normal text-[#172b4d] dark:bg-zinc-800 dark:text-zinc-100"
                  >
                    <option value="government_id">CCCD / CMND</option>
                    <option value="passport">{L("Hộ chiếu (Passport)", "Passport")}</option>
                    <option value="digital_identity">{L("VNeID / Định danh số", "VNeID / Digital ID")}</option>
                    <option value="manual">{L("Xác minh trực tiếp", "In-person verification")}</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-[#44546f]">
                  {L("Số giấy tờ", "ID number")}
                  <input
                    required
                    value={documentNumber}
                    onChange={(e) => { setDocumentNumber(e.target.value); setFullNameMatched(false); }}
                    placeholder="079200000001"
                    className="h-11 rounded-lg border border-[#c7d1db] bg-white px-3 text-sm font-normal text-[#172b4d] dark:bg-zinc-800 dark:text-zinc-100"
                  />
                </label>
              </div>
              {checkInTarget.identityNumberMasked && (
                <span className="text-[13px] text-[#626f86]">
                  {L("CCCD đã đăng ký", "Registered ID")}: {checkInTarget.identityNumberMasked}
                </span>
              )}
              </>}
              <label className="flex items-center gap-2.5 text-sm">
                <input
                  type="checkbox"
                  disabled={manual ? !documentNumber.trim() : !verified}
                  checked={fullNameMatched}
                  onChange={(e) => setFullNameMatched(e.target.checked)}
                  className="h-[18px] w-[18px] accent-[#0065ff]"
                />
                <span>{L("Tôi đã đối chiếu ảnh, họ tên và số giấy tờ trên bản gốc với người nhận và hồ sơ", "I checked the original ID photo, name and number against the customer and booking")}</span>
              </label>
              <input
                type="text"
                value={kycNotes}
                onChange={(e) => setKycNotes(e.target.value)}
                aria-label={L("Ghi chú xác minh (tùy chọn)", "Verification note (optional)")}
                placeholder={L("Ghi chú xác minh (tùy chọn)", "Verification note (optional)")}
                className="h-11 rounded-lg border border-[#c7d1db] bg-white px-3 text-sm text-[#172b4d] dark:bg-zinc-800 dark:text-zinc-100"
              />
            </fieldset>

            {/* Bước 2: tình trạng ô kho */}
            <fieldset disabled={!identityReady} className="m-0 flex flex-col gap-3 border-0 p-0">
              <legend className="mb-3 flex items-center gap-2.5 p-0 text-[15px] font-semibold">
                <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#0065ff] text-[13px] text-white">2</span>
                {L("Tình trạng ô kho khi bàn giao", "Unit condition at handover")}
              </legend>
              <div className="flex flex-col rounded-lg border border-[#dce4ee] dark:border-zinc-700">
                <label className="flex items-center justify-between gap-3 border-b border-[#ebecf0] px-3.5 py-2.5 text-sm dark:border-zinc-800">
                  {L("Tổng thể ô kho", "Overall condition")}
                  <select
                    value={overallCondition}
                    onChange={(e) => setOverallCondition(e.target.value)}
                    className="h-9 w-[180px] rounded-md border border-[#c7d1db] bg-white px-2.5 text-sm dark:bg-zinc-800 dark:text-zinc-100"
                  >
                    <option value="good">{L("Tốt", "Good")}</option>
                    <option value="acceptable">{L("Đạt yêu cầu", "Acceptable")}</option>
                    <option value="damaged">{L("Có hư hỏng nhẹ", "Minor damage")}</option>
                  </select>
                </label>
                {checklistItems.map((item, idx) => (
                  <label
                    key={item.itemName}
                    className={`flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm ${idx < checklistItems.length - 1 ? "border-b border-[#ebecf0] dark:border-zinc-800" : ""}`}
                  >
                    {checklistLabel(item.itemName)}
                    <select
                      value={item.condition}
                      onChange={(e) =>
                        setChecklistItems((prev) =>
                          prev.map((p, i) => (i === idx ? { ...p, condition: e.target.value } : p))
                        )
                      }
                      className="h-9 w-[180px] rounded-md border border-[#c7d1db] bg-white px-2.5 text-sm dark:bg-zinc-800 dark:text-zinc-100"
                    >
                      <option value="good">{L("Tốt", "Good")}</option>
                      <option value="acceptable">{L("Đạt yêu cầu", "Acceptable")}</option>
                      <option value="damaged">{L("Hư hỏng", "Damaged")}</option>
                      <option value="missing">{L("Thiếu", "Missing")}</option>
                    </select>
                  </label>
                ))}
              </div>
              <div className="flex flex-col gap-2">
                <span className="text-[13px] font-semibold text-[#44546f]">
                  {L("Ảnh hiện trạng ô kho khi bàn giao *", "Unit condition photos at handover *")}
                </span>
                <MediaUpload
                  label={L("Tải ảnh hiện trạng ô kho", "Upload unit photos")}
                  multiple
                  disabled={!identityReady || submittingCheckIn}
                  onUploadingChange={setUploadingPhoto}
                  onUploaded={(uploaded) => {
                    const url = uploaded?.url || (typeof uploaded === "string" ? uploaded : null);
                    if (url) setHandoverPhotos((prev) => (prev.includes(url) ? prev : [...prev, url]));
                  }}
                />
                {handoverPhotos.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {handoverPhotos.map((url, idx) => (
                      <div key={url} className="relative h-16 w-16 overflow-hidden rounded-lg border border-slate-200">
                        <ProtectedImage src={url} alt={`Check-in ${idx + 1}`} className="h-full w-full object-cover" />
                        <button
                          type="button"
                          onClick={() => setHandoverPhotos((prev) => prev.filter((_, i) => i !== idx))}
                          aria-label={L("Xóa ảnh", "Remove photo")}
                          className="absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-black/70 text-[10px] text-white"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-[#44546f]">
                {L("Ghi chú bàn giao (tùy chọn)", "Handover note (optional)")}
                <textarea
                  rows={2}
                  value={handoverNotes}
                  onChange={(e) => setHandoverNotes(e.target.value)}
                  placeholder={L("Ví dụ: khách đã kiểm tra ô cùng nhân viên", "e.g. customer checked the unit with staff")}
                  className="resize-y rounded-lg border border-[#c7d1db] bg-white px-3 py-2.5 text-sm font-normal text-[#172b4d] dark:bg-zinc-800 dark:text-zinc-100"
                />
              </label>
            </fieldset>

            {error && <p role="alert" className="m-0 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
          </div>

          {/* Chân hộp thoại */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-b-xl border-t border-[#ebecf0] bg-[#f7f8f9] px-7 py-4 dark:border-zinc-800 dark:bg-zinc-950">
            <span className="text-[13px] text-[#626f86]">
              {L("Hoàn tất sẽ kích hoạt hợp đồng và mã PIN của khách.", "Completing activates the agreement and the customer's PIN.")}
            </span>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={closeCheckIn}
                disabled={submittingCheckIn}
                className="h-11 rounded-lg border border-[#c7d1db] bg-white px-[18px] text-sm font-semibold text-[#172b4d] hover:bg-slate-50 disabled:opacity-50"
              >
                {L("Hủy", "Cancel")}
              </button>
              <button
                type="submit"
                disabled={submittingCheckIn || uploadingPhoto || !identityReady || handoverPhotos.length === 0}
                className="h-11 rounded-lg bg-[#0065ff] px-5 text-sm font-semibold text-white hover:bg-[#0052cc] disabled:opacity-50"
              >
                {submittingCheckIn ? L("Đang kích hoạt...", "Activating...") : L("Hoàn tất bàn giao", "Complete handover")}
              </button>
            </div>
          </div>
        </form>
        </div>,
        document.body
      )}

      {/* Check-in Table (Manager-style single-line horizontal table) */}
      {!qrData && displayedReservations.length === 0 && !loading && (
        <div className="mt-3 rounded-md border border-dashed border-[#d2cfc6] px-3 py-6 text-center text-xs text-[#655e54] dark:border-zinc-700 dark:text-zinc-400">
          {searched || query.trim() || statusFilter
            ? L("Không tìm thấy đơn nhận kho phù hợp.", "No matching check-in reservation found.")
            : L("Chưa có đơn nhận kho nào được Quản lý cơ sở giao cho bạn.", "Your facility manager has not assigned any check-ins to you yet.")}
        </div>
      )}

      {!qrData && displayedReservations.length > 0 && (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-max whitespace-nowrap text-left text-xs">
            <thead>
              <tr className="border-b border-[#deddd7] bg-[#f1f0ea] text-[11px] font-bold uppercase tracking-wider text-[#4e493f]">
                <th className="px-3 py-2.5 whitespace-nowrap">{L("Mã kho", "Unit code")}</th>
                <th className="px-3 py-2.5 whitespace-nowrap">{L("Tên khách hàng", "Customer name")}</th>
                <th className="px-3 py-2.5 whitespace-nowrap">{L("CCCD", "ID number")}</th>
                <th className="px-3 py-2.5 whitespace-nowrap">{L("SĐT", "Phone")}</th>
                <th className="px-3 py-2.5 whitespace-nowrap">{L("Giờ nhận", "Check-in time")}</th>
                <th className="px-3 py-2.5 whitespace-nowrap">{L("Ngày nhận", "Check-in date")}</th>
                <th className="px-3 py-2.5 whitespace-nowrap">{L("Trạng thái", "Status")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#deddd7]">
              {displayedReservations.map((item) => {
                const done = isHandedOver(item);
                const cccd = item.customerIdentityNumberMasked || item.customerIdentityMasked || item.identityNumberMasked || "—";
                return (
                  <tr
                    key={item.reservationId}
                    onClick={() => setDetailTarget(item)}
                    className="cursor-pointer transition-colors hover:bg-[#f7f5ef]"
                  >
                    <td className="px-3 py-2.5 whitespace-nowrap font-mono font-semibold text-[#1c1b19]">
                      {item.assignedUnitCode || L("Chưa gán", "Unassigned")}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap font-medium text-[#1c1b19]">
                      {item.customerName || "—"}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap font-mono text-[#4e493f]">
                      {cccd}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-[#4e493f]">
                      {item.customerPhone || "—"}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-[#1c1b19]">
                      {formatCheckInTime(item)}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-[#1c1b19]">
                      {formatCheckInDate(item)}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {done ? (
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#b7e1cd] bg-[#e6f4ec] px-2.5 py-0.5 text-[11px] font-bold text-[#027a48]">
                          <span className="h-2 w-2 rounded-full bg-emerald-500" />
                          {L("Đã hoàn thành", "Completed")}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-[#ecd6a3] bg-[#fffbf0] px-2.5 py-0.5 text-[11px] font-bold text-[#b54708]">
                          <span className="h-2 w-2 rounded-full bg-amber-500" />
                          {L("Chờ bàn giao", "Awaiting handover")}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Bảng nhỏ chi tiết khách hàng khi bấm vào một dòng trong bảng */}
      {detailTarget && createPortal(
        <div
          className="fixed inset-0 z-[75] flex items-start justify-center overflow-y-auto bg-[rgba(9,30,66,0.54)] px-4 py-6 sm:items-center sm:py-10"
          onMouseDown={(e) => { if (e.target === e.currentTarget) setDetailTarget(null); }}
          data-lenis-prevent
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="checkin-detail-title"
            className="relative flex w-full max-w-[600px] flex-col rounded-xl border border-[#d2cfc6] bg-[#fffefa] text-[#1c1b19] shadow-[0_8px_24px_rgba(9,30,66,0.25)]"
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#e3e0d8] px-6 pb-4 pt-5">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 id="checkin-detail-title" className="m-0 text-base font-bold text-[#1c1b19]">
                    {detailTarget.reservationCode}
                  </h2>
                  {isHandedOver(detailTarget) ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#b7e1cd] bg-[#e6f4ec] px-2 py-0.5 text-[11px] font-bold text-[#027a48]">
                      {L("Đã hoàn thành", "Completed")}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#ecd6a3] bg-[#fffbf0] px-2 py-0.5 text-[11px] font-bold text-[#b54708]">
                      {L("Chờ bàn giao", "Awaiting handover")}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-[#655e54]">
                  {detailTarget.customerName} · {L("Ô kho", "Unit")} <strong>{detailTarget.assignedUnitCode || L("Chưa gán", "Unassigned")}</strong> ({detailTarget.unitTypeName})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailTarget(null)}
                aria-label={L("Đóng", "Close")}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#655e54] hover:bg-[#f1f0ea] cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="space-y-3 px-6 py-4 text-xs">
              <div className="grid grid-cols-1 gap-2.5 rounded-lg border border-[#deddd7] bg-[#f7f5ef] p-3.5 sm:grid-cols-2">
                <div>
                  <span className="text-[11px] text-[#655e54]">{L("Mã kho", "Unit code")}:</span>
                  <div className="font-mono font-bold text-[#1c1b19]">{detailTarget.assignedUnitCode || L("Chưa gán", "Unassigned")}</div>
                </div>
                <div>
                  <span className="text-[11px] text-[#655e54]">{L("Giờ nhận", "Check-in time")}:</span>
                  <div className="font-semibold text-[#1c1b19]">{formatCheckInTime(detailTarget)}</div>
                </div>
                <div>
                  <span className="text-[11px] text-[#655e54]">{L("Ngày nhận", "Check-in date")}:</span>
                  <div className="font-semibold text-[#1c1b19]">{formatCheckInDate(detailTarget)}</div>
                </div>
                <div>
                  <span className="text-[11px] text-[#655e54]">{L("Khách hàng", "Customer")}:</span>
                  <div className="font-semibold text-[#1c1b19]">{detailTarget.customerName || "—"}</div>
                </div>
                <div>
                  <span className="text-[11px] text-[#655e54]">{L("SĐT", "Phone")}:</span>
                  <div className="font-semibold text-[#1c1b19]">{detailTarget.customerPhone || "—"}</div>
                </div>
                <div>
                  <span className="text-[11px] text-[#655e54]">{L("CCCD", "ID number")}:</span>
                  <div className="font-mono font-semibold text-[#1c1b19]">
                    {detailTarget.customerIdentityNumberMasked || detailTarget.customerIdentityMasked || detailTarget.identityNumberMasked || "—"}
                  </div>
                </div>
                <div>
                  <span className="text-[11px] text-[#655e54]">{L("Thời hạn & Tổng tiền", "Term & Total")}:</span>
                  <div className="font-semibold text-[#1c1b19]">
                    {detailTarget.startDate} → {detailTarget.endDate} · {formatMoney(detailTarget.quotedTotal)}
                  </div>
                </div>
              </div>

              <GoodsSummary categories={detailTarget.goodsCategories} description={detailTarget.goodsDescription} />
              <CoverageReceipt id={detailTarget.reservationId} />
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 rounded-b-xl border-t border-[#e3e0d8] bg-[#f7f5ef] px-6 py-3.5">
              <button
                type="button"
                onClick={() => {
                  const target = detailTarget;
                  setDetailTarget(null);
                  setIssueModalTarget({
                    facilityId: target.facilityId || resolvedFacilityId,
                    reservationId: target.reservationId,
                    storageUnitId: target.assignedUnitId,
                    unitCode: target.assignedUnitCode,
                    customerName: target.customerName,
                  });
                }}
                className="rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
              >
                {L("Báo sự cố", "Report issue")}
              </button>

              {!isHandedOver(detailTarget) ? (
                <button
                  type="button"
                  onClick={() => {
                    const target = detailTarget;
                    setDetailTarget(null);
                    openCheckInForm({
                      reservationId: target.reservationId,
                      reservationCode: target.reservationCode,
                      customerName: target.customerName,
                      unitCode: target.assignedUnitCode,
                      unitTypeName: target.unitTypeName,
                      identityNumberMasked: target.customerIdentityNumberMasked || target.customerIdentityMasked || target.identityNumberMasked,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0e7b4c] px-4 py-2 text-xs font-bold text-white hover:bg-[#0b633d] cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px]">how_to_reg</span>
                  <span>{L("KYC & Bàn giao", "KYC & Handover")}</span>
                </button>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-lg border border-[#b7e1cd] bg-[#e6f4ec] px-3 py-2 text-xs font-bold text-[#027a48]">
                  <span className="material-symbols-outlined text-[16px]">verified</span>
                  <span>{L("Đã hoàn tất bàn giao", "Handover completed")}</span>
                </span>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      <ReportCheckInIssueModal
        target={issueModalTarget}
        isOpen={Boolean(issueModalTarget)}
        onClose={() => setIssueModalTarget(null)}
        onSuccess={() => {
          setToastMsg(L("Đã tạo ticket báo sự cố check-in thành công.", "Check-in incident ticket created."));
        }}
        isStaff
      />
    </Wrapper>
  );
}
