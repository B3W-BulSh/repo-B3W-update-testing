import CoverageReceipt from "../components/CoverageReceipt";
import { GoodsSummary } from "./BookingGoods";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLanguage } from "../context/LanguageContext";
import staffCheckInApi from "../services/api/staffCheckInApi";
import ReportCheckInIssueModal from "./ReportCheckInIssueModal";

function formatMoney(value) {
  if (value == null) return "—";
  return new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(value);
}

const DEFAULT_CHECKLIST = [
  { itemName: "Cửa và khóa điện tử", condition: "good", notes: "" },
  { itemName: "Vệ sinh và độ khô bên trong", condition: "good", notes: "" },
];

export default function StaffReservationLookup({ facilityId: propFacilityId = null, reservations = [], onCheckInComplete }) {
  const { t, lang } = useLanguage();
  const L = (vi, en) => (lang === "en" ? en : vi);
  const CHECKLIST_LABEL_EN = { "Cửa và khóa điện tử": "Door and smart lock", "Vệ sinh và độ khô bên trong": "Clean and dry inside" };
  const checklistLabel = (name) => (lang === "en" ? CHECKLIST_LABEL_EN[name] || name : name);
  const [resolvedFacilityId, setResolvedFacilityId] = useState(propFacilityId);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [qrData, setQrData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const displayedReservations = searched ? results : reservations;
  const [error, setError] = useState("");
  const [toastMsg, setToastMsg] = useState("");

  const [issueModalTarget, setIssueModalTarget] = useState(null);

  // Active Counter Check-in Modal / Panel state
  const [checkInTarget, setCheckInTarget] = useState(null);
  const [kycMethod, setKycMethod] = useState("government_id");
  const [documentNumber, setDocumentNumber] = useState("");
  const [fullNameMatched, setFullNameMatched] = useState(true);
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

  // #97: closing the KYC dialog also clears its error, so it does not reappear on the page behind.
  const closeCheckIn = () => { setCheckInTarget(null); setError(""); };

  // Form KYC & Bàn giao hiện dạng hộp thoại giữa màn hình (giống hộp Đăng nhập / Đăng ký):
  // khóa cuộn trang phía sau, bấm Esc hoặc bấm ra vùng tối bên ngoài để đóng.
  useEffect(() => {
    if (!checkInTarget) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !submittingCheckIn) closeCheckIn();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [checkInTarget, submittingCheckIn]);

  function openCheckInForm(target) {
    setCheckInTarget(target);
    setDocumentNumber("");
    setFullNameMatched(true);
    setKycNotes("");
    setOverallCondition("good");
    setChecklistItems(DEFAULT_CHECKLIST.map((x) => ({ ...x })));
    setHandoverNotes("");
    setError("");
  }

  async function search(keyword = query.trim()) {
    const trimmed = String(keyword || "").trim();
    if (!trimmed) {
      setError(L("Nhập mã đặt chỗ (RSV-...), tên, hoặc số điện thoại khách hàng.", "Enter a reservation code (RSV-...), customer name or phone number."));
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
        status: "confirmed",
      });
      if (currentRequest !== requestId.current) return;
      setResults(list);
      if (list.length === 0) {
        setToastMsg(L("Không tìm thấy đơn đặt chỗ đã xác nhận (confirmed) khớp từ khóa.", "No confirmed reservation matches your search."));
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
    if (!documentNumber.trim()) {
      setError(L("Vui lòng nhập số CCCD / Hộ chiếu của khách hàng.", "Enter the customer's ID card or passport number."));
      return;
    }
    if (!fullNameMatched) {
      setError(L("Cần xác nhận họ tên giấy tờ khớp với khách hàng đặt chỗ.", "Confirm that the name on the ID matches the booking customer."));
      return;
    }

    setSubmittingCheckIn(true);
    setError("");
    try {
      const res = await staffCheckInApi.confirmCheckIn({
        reservationId: Number(checkInTarget.reservationId),
        overrideUnitId: null,
        identityVerification: {
          method: kycMethod,
          documentNumber: documentNumber.trim(),
          fullNameMatched: Boolean(fullNameMatched),
          notes: kycNotes.trim() || undefined,
        },
        inspection: {
          overallCondition,
          summary: handoverNotes.trim() || "Counter check-in inspection completed.",
          items: checklistItems,
        },
        notes: handoverNotes.trim() || undefined,
      });

      setCompletedCheckIn(res);
      setCheckInTarget(null);
      setQrData(null);
      setResults((prev) => prev.filter((r) => r.reservationId !== checkInTarget.reservationId));
      setToastMsg(L(`Check-in hoàn tất! Hợp đồng ${res.agreementNo} đang hoạt động tại kho ${res.unitCode}.`, `Check-in complete. Agreement ${res.agreementNo} is active for unit ${res.unitCode}.`));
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

  return (
    <section className="mt-5 rounded-[16px] border border-[#dfe7f5] bg-white p-4 shadow-[0_10px_26px_rgba(15,23,42,0.03)]">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-zinc-900">person_search</span>
          <h2 className="text-[14px] font-bold text-slate-900">
            {t("staff.checkin_handover", "Check-in & Bàn giao tại quầy")}
          </h2>
        </div>
      </div>

      <form onSubmit={submitSearch} className="mt-3 flex flex-wrap items-end gap-3">
        <label className="min-w-[260px] flex-1 text-xs font-semibold text-[#58657a]">
          {L("Mã đặt chỗ (RSV-...) / Tên / SĐT khách", "Reservation code (RSV-...) / Name / Phone")}
          <input
            autoComplete="off"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={L("VD: RSV-20261117-00001, SĐT hoặc tên khách", "e.g. RSV-20261117-00001, phone or customer name")}
            className="mt-1 w-full rounded-[9px] border border-[#dfe7f5] px-3 py-2 text-sm text-[#0b1c30] outline-none focus:border-zinc-900"
          />
        </label>

        <div className="flex gap-2">
          <button
            type="submit"
            disabled={loading}
            className="rounded-[9px] bg-zinc-900 px-4 py-2 text-sm font-bold text-white transition hover:bg-zinc-800 disabled:opacity-50"
          >
            {loading ? t("staff_lookup.searching", "Đang tìm...") : t("staff_lookup.search_action", "Tra cứu")}
          </button>
        </div>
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
                {L("Hợp đồng", "Agreement")} {completedCheckIn.agreementNo} · {L("Ô kho", "Unit")} {completedCheckIn.unitCode} ({completedCheckIn.unitStatus})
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
              <div className="font-bold text-slate-800">{L("Ô kho & Hợp đồng", "Unit & Agreement")}</div>
              <div>{L("Ô kho", "Unit")}: <strong>{qrData.unit?.unitCode || L("Chưa gán", "Unassigned")}</strong> ({qrData.unit?.unitTypeName || "—"})</div>
              <div>{L("Hợp đồng", "Agreement")}: <strong>{qrData.agreement?.agreementNo || "Draft"}</strong></div>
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
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <label className="flex flex-col gap-1.5 text-[13px] font-semibold text-[#44546f]">
                  {L("Loại giấy tờ", "ID type")}
                  <select
                    value={kycMethod}
                    onChange={(e) => setKycMethod(e.target.value)}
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
                    onChange={(e) => setDocumentNumber(e.target.value)}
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
              <label className="flex items-center gap-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={fullNameMatched}
                  onChange={(e) => setFullNameMatched(e.target.checked)}
                  className="h-[18px] w-[18px] accent-[#0065ff]"
                />
                <span>{L("Ảnh và họ tên trên giấy tờ khớp với tài khoản đặt chỗ", "Photo and name on the ID match the booking account")}</span>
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
            <fieldset className="m-0 flex flex-col gap-3 border-0 p-0">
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
                disabled={submittingCheckIn}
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

      {/* Lookup Reservation List */}
      {!qrData && displayedReservations.length === 0 && !loading && (
        <div className="mt-4 rounded-xl border border-dashed border-[#dfe7f5] bg-[#f8faff] p-5 text-center text-xs text-slate-500">
          {searched
            ? L("Không tìm thấy đơn nhận kho được giao cho bạn khớp từ khóa.", "No check-in assigned to you matches your search.")
            : L("Chưa có đơn nhận kho nào được Quản lý cơ sở giao cho bạn.", "Your facility manager has not assigned any check-ins to you yet.")}
        </div>
      )}

      {!qrData && displayedReservations.length > 0 && (
        <div className="mt-4 grid gap-3">
          {displayedReservations.map((item) => (
            <article key={item.reservationId} className="rounded-xl border border-[#dfe7f5] bg-[#f8faff] p-3.5 text-xs shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <strong className="text-sm font-bold text-[#0b1c30]">{item.reservationCode}</strong>
                  <span className="rounded-full bg-[#eef4ff] px-2 py-0.5 text-[11px] font-semibold text-zinc-900">
                    {item.status}
                  </span>
                </div>
                <span className="font-bold text-slate-900">{formatMoney(item.quotedTotal)}</span>
              </div>

              <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                <span className="font-semibold text-slate-800">{item.customerName}</span>
                <span className="text-right text-slate-500">{item.customerPhone || "—"}</span>
                <span className="text-slate-600">
                  {L("Ô kho", "Unit")}: <strong>{item.assignedUnitCode || L("Chưa gán", "Unassigned")}</strong> ({item.unitTypeName})
                </span>
                <span className="text-right text-slate-500">
                  {item.startDate}{item.expectedArrivalTime ? ` (${item.expectedArrivalTime})` : ""} → {item.endDate}
                </span>
              </div>

              <GoodsSummary categories={item.goodsCategories} description={item.goodsDescription} />
              <CoverageReceipt id={item.reservationId}/>
              <div className="mt-3 flex flex-wrap justify-end gap-2 border-t border-[#dfe7f5] pt-2.5">
                <button
                  type="button"
                  onClick={() =>
                    setIssueModalTarget({
                      facilityId: item.facilityId || resolvedFacilityId,
                      reservationId: item.reservationId,
                      storageUnitId: item.assignedUnitId,
                      unitCode: item.assignedUnitCode,
                      customerName: item.customerName,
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
                      reservationId: item.reservationId,
                      reservationCode: item.reservationCode,
                      customerName: item.customerName,
                      unitCode: item.assignedUnitCode,
                      unitTypeName: item.unitTypeName,
                      identityNumberMasked: item.customerIdentityMasked || item.identityNumberMasked,
                    })
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#0e7b4c] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#0b633d]"
                >
                  <span className="material-symbols-outlined text-[16px]">how_to_reg</span>
                  <span>{L("KYC & Bàn giao", "KYC & Handover")}</span>
                </button>
              </div>
            </article>
          ))}
        </div>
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
    </section>
  );
}
