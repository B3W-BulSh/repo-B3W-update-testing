import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Phone } from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import { TableSkeleton } from "../components/SkeletonLoader";
import EmptyState from "../components/EmptyState";
import managerService from "../api/managerCoreService";
import { useManagerFacility } from "../context/ManagerFacilityContext";
import { formatVnd } from "../lib/utils";
import { TabMark, useSmoothTabSwitch, useTabMark } from "../components/SmoothTabs";
import { RowHighlight, useRowHighlight } from "../components/RowHighlight";
import { canLiquidateCase, isOpenDelinquencyCase } from "../domain/usecases/managerDelinquency";

function formatDateTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function parseActionDetails(details) {
  if (!details) return "";
  try {
    const parsed = typeof details === "string" ? JSON.parse(details) : details;
    if (parsed && typeof parsed === "object") {
      const note = parsed.note ?? parsed.details ?? "";
      return typeof note === "string" ? note.trim() : "";
    }
    return String(details).trim();
  } catch {
    if (typeof details === "string" && details.startsWith("{") && details.endsWith("}")) {
      return "";
    }
    return String(details).trim();
  }
}

const STATUS_CONFIG = {
  delinquent: {
    label: "fm.overdue_access_suspended",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
    dotClass: "bg-rose-500",
  },
  grace: {
    label: "fm.grace_period",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    dotClass: "bg-amber-500",
  },
  cured: {
    label: "fm.settled",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
    dotClass: "bg-emerald-500",
  },
  waived: {
    label: "fm.debt_waived_190",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
    dotClass: "bg-slate-500",
  },
  termination_started: {
    label: "fm.termination_in_progress",
    badgeClass: "bg-purple-50 text-purple-800 border-purple-200",
    dotClass: "bg-purple-500",
  },
};

const ACTION_TYPE_OPTIONS = [
  { value: "credential_suspended", label: "fm.suspend_pin_and_unit_access" },
  { value: "reminder_sent", label: "fm.send_a_payment_reminder" },
  { value: "customer_contacted", label: "fm.customer_contacted" },
  { value: "payment_plan", label: "fm.agree_on_a_payment_date_or_extension" },
  { value: "late_fee_added", label: "fm.apply_late_fee" },
  { value: "waived", label: "fm.waive_customer_debt" },
  { value: "termination_started", label: "fm.start_unilateral_termination" },
  { value: "note", label: "fm.internal_follow_up_note" },
];

const CASE_STATUS_OPTIONS = [
  { value: "", label: "fm.keep_current_status" },
  { value: "delinquent", label: "fm.overdue_access_suspended_201" },
  { value: "grace", label: "fm.grace_period_202" },
  { value: "cured", label: "fm.paid_access_restored" },
  { value: "waived", label: "fm.debt_waived_204" },
  { value: "termination_started", label: "fm.begin_termination" },
];

const DEBT_TABS = [
  { key: "all", label: "fm.all", color: "#282828", idle: "bg-slate-100 text-slate-600 hover:bg-slate-200" },
  { key: "delinquent", label: "fm.access_suspended_207", countKey: "delinquentCount", color: "#e11d48", idle: "bg-rose-50 text-rose-700 hover:bg-rose-100" },
  { key: "grace", label: "fm.grace_period_208", countKey: "graceCount", color: "#d97706", idle: "bg-amber-50 text-amber-800 hover:bg-amber-100" },
  { key: "cured", label: "fm.resolved", countKey: "curedCount", color: "#059669", idle: "bg-emerald-50 text-emerald-800 hover:bg-emerald-100" },
];

function ManagerDelinquentCases() {
  const { t } = useLanguage();
  const { facilityId, loading: facilityLoading } = useManagerFacility();
  const [cases, setCases] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [expandedId, setExpandedId] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [submittingId, setSubmittingId] = useState(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [copiedAgreement, setCopiedAgreement] = useState("");
  const [liquidatingItem, setLiquidatingItem] = useState(null);
  const [liquidateReason, setLiquidateReason] = useState("");
  const [auctionProceeds, setAuctionProceeds] = useState("");
  const [deductDeposit, setDeductDeposit] = useState(true);
  const [liquidating, setLiquidating] = useState(false);

  async function load() {
    if (!facilityId) {
      if (!facilityLoading) setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const data = await managerService.getDelinquentCases(facilityId);
      setCases(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err?.message || t("fm.could_not_load_overdue_cases"));
    } finally {
      setLoading(false);
    }
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!facilityLoading && !facilityId) {
      setLoading(false);
    } else if (facilityId) {
      load();
    }
  }, [facilityId, facilityLoading]);

  function updateDraft(id, field, value) {
    setDrafts((prev) => ({
      ...prev,
      [id]: { ...prev[id], [field]: value },
    }));
  }

  async function submitAction(id) {
    const draft = drafts[id] || {};
    if (!draft.actionType) {
      setError(t("fm.choose_an_action_before_saving"));
      return;
    }
    setSubmittingId(id);
    setError("");
    setNotice("");
    try {
      await managerService.createDelinquentCaseAction(id, {
        actionType: draft.actionType,
        note: draft.note || undefined,
        lateFeeAmount: draft.lateFeeAmount ? Number(draft.lateFeeAmount) : undefined,
        updateCaseStatus: draft.updateCaseStatus || undefined,
      });
      setNotice(t("fm.action_recorded_and_case_updated"));
      setDrafts((prev) => ({ ...prev, [id]: {} }));
      await load();
    } catch (err) {
      setError(err?.message || t("fm.could_not_record_the_action_please_try_again"));
    } finally {
      setSubmittingId(null);
    }
  }

  async function submitLiquidation(e) {
    e.preventDefault();
    if (!liquidatingItem || !liquidateReason.trim()) return;
    setLiquidating(true);
    setError("");
    setNotice("");
    try {
      const res = await managerService.liquidateAgreement(liquidatingItem.agreementId, {
        reason: liquidateReason.trim(),
        auctionProceedsAmount: auctionProceeds !== "" ? Number(auctionProceeds) : undefined,
        deductDeposit,
      });
      setNotice(
        `${t("fm.terminated")} #${res?.agreementNo || liquidatingItem.agreementNo} (${t("fm.deducted")}: ${formatVnd(res?.deductedDepositAmount || 0)}).`
      );
      setLiquidatingItem(null);
      setLiquidateReason("");
      setAuctionProceeds("");
      setDeductDeposit(true);
      await load();
    } catch (err) {
      if (err?.status === 409) {
        setLiquidatingItem(null);
        await load();
        setError(t("fm.liquidation_changed"));
      } else {
        setError(err?.message || t("fm.could_not_terminate_the_agreement_check_its_overdue"));
      }
    } finally {
      setLiquidating(false);
    }
  }

  const handleCopy = (text) => {
    if (!text) return;
    navigator.clipboard?.writeText(text);
    setCopiedAgreement(text);
    setTimeout(() => setCopiedAgreement(""), 2000);
  };

  // KPI Calculations
  const stats = useMemo(() => {
    const totalCount = cases.length;
    const totalDebt = cases
      .filter((c) => c.status !== "cured" && c.status !== "waived")
      .reduce((acc, c) => acc + (Number(c.currentDebt) || 0), 0);
    const delinquentCount = cases.filter((c) => c.status === "delinquent").length;
    const graceCount = cases.filter((c) => c.status === "grace").length;
    const curedCount = cases.filter((c) => c.status === "cured").length;
    return { totalCount, totalDebt, delinquentCount, graceCount, curedCount };
  }, [cases]);

  // Tab: khối màu trượt + đổi tab không tải lại, cuộn mượt lên đầu trang
  const [tabsRef, tabMark] = useTabMark(statusFilter, [stats]);
  const { holdRef, holdStyle, switchTab } = useSmoothTabSwitch();

  // Filtered List
  const filteredCases = useMemo(() => {
    return cases.filter((item) => {
      if (statusFilter !== "all" && item.status !== statusFilter) {
        return false;
      }
      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase().trim();
        const nameMatch = (item.customerName || "").toLowerCase().includes(query);
        const agrMatch = (item.agreementNo || "").toLowerCase().includes(query);
        const unitMatch = (item.unitCode || "").toLowerCase().includes(query);
        const phoneMatch = (item.customerPhone || "").toLowerCase().includes(query);
        return nameMatch || agrMatch || unitMatch || phoneMatch;
      }
      return true;
    });
  }, [cases, statusFilter, searchTerm]);

  const caseRows = useRowHighlight([filteredCases]);
  // Khóa cuộn trang phía sau khi khung đang mở
  useEffect(() => {
    if (!liquidatingItem) return undefined;
    const lenis = window.__goboxLenis;
    lenis?.stop?.();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      lenis?.start?.();
      document.body.style.overflow = prevOverflow;
    };
  }, [liquidatingItem]);

  // ---- Bảng chi tiết hồ sơ nợ (bấm vào một dòng) ----
  const [detailId, setDetailId] = useState(null);
  const detailCase = detailId == null ? null : cases.find((c) => c.id === detailId) || null;
  useEffect(() => {
    if (detailId == null) return undefined;
    const onKey = (e) => e.key === "Escape" && setDetailId(null);
    window.addEventListener("keydown", onKey);
    // Khóa cuộn trang phía sau khi đang mở bảng chi tiết
    const lenis = window.__goboxLenis;
    lenis?.stop?.();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      lenis?.start?.();
      document.body.style.overflow = prevOverflow;
    };
  }, [detailId]);

  const statusMetaOf = (status) =>
    STATUS_CONFIG[status] || {
      label: status,
      badgeClass: "bg-slate-50 text-slate-700 border-slate-200",
      dotClass: "bg-slate-400",
    };

  // Nội dung đầy đủ của một hồ sơ nợ (hiện trong bảng chi tiết)
  function renderCaseDetail(item) {
    const draft = drafts[item.id] || {};
    const expanded = expandedId === item.id;
    const statusMeta = statusMetaOf(item.status);
    return (
      <>
            {/* Header row: Customer name, Unit, Agreement & Status */}
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 font-bold text-sm">
                  {item.customerName ? item.customerName.charAt(0).toUpperCase() : "U"}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-bold text-slate-900">{item.customerName}</span>
                    {item.customerPhone && (
                      <a
                        href={`tel:${item.customerPhone}`}
                        className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 hover:bg-slate-200 transition"
                      >
                        <Phone size={12} className="opacity-60" />
                        {item.customerPhone}
                      </a>
                    )}
                  </div>

                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    {/* Unit Badge */}
                    <span className="inline-flex items-center gap-1 rounded-md bg-indigo-50 px-2.5 py-0.5 font-bold text-indigo-700">
                      <span className="material-symbols-outlined text-[14px]">warehouse</span>
                      Kho {item.unitCode || "—"}
                    </span>

                    <span>•</span>

                    {/* Agreement No */}
                    <span className="font-mono text-slate-700 font-semibold">
                      #{item.agreementNo}
                    </span>

                    <button
                      type="button"
                      onClick={() => handleCopy(item.agreementNo)}
                      className="text-slate-400 hover:text-slate-600 transition"
                      title={t("fm.copy_agreement_id")}
                    >
                      <span className="material-symbols-outlined text-[14px]">
                        {copiedAgreement === item.agreementNo ? "check" : "content_copy"}
                      </span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Status Badge */}
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${statusMeta.badgeClass}`}
              >
                <span className={`h-2 w-2 rounded-full ${statusMeta.dotClass}`} />
                <span>{t(statusMeta.label, statusMeta.label)}</span>
              </span>
            </div>

            {/* Metrics 3-Col Box */}
            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {/* Metric 1: Overdue Days */}
              <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                <span className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                  <span className="material-symbols-outlined text-[15px] text-slate-400">schedule</span>
                  {t("fm.time_overdue")}
                </span>
                <div className="mt-1">
                  {item.overdueDays > 0 ? (
                    <span className="text-sm font-bold text-rose-600">
                      {t("fm.overdue")} {item.overdueDays} {t("fm.days")}
                    </span>
                  ) : (
                    <span className="text-sm font-semibold text-slate-700">
                      {t("fm.0_days_within_grace_period")}
                    </span>
                  )}
                </div>
              </div>

              {/* Metric 2: Current Debt */}
              <div className="rounded-xl border border-rose-100 bg-rose-50/40 p-3">
                <span className="text-[11px] font-semibold text-rose-600 flex items-center gap-1">
                  <span className="material-symbols-outlined text-[15px] text-rose-500">payments</span>
                  {t("fm.total_outstanding")}
                </span>
                <div className="mt-1 text-base font-extrabold text-rose-700">
                  {formatVnd(item.currentDebt || item.outstandingSnapshot)}
                </div>
              </div>

              {/* Metric 3: Grace Period Ends */}
              <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                <span className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                  <span className="material-symbols-outlined text-[15px] text-slate-400">event_available</span>
                  {t("fm.grace_period_ends")}
                </span>
                <div className="mt-1 text-xs font-bold text-slate-800">
                  {formatDateTime(item.graceEndsAt)}
                </div>
              </div>
            </div>

            {/* Collapsible Action History Toggle & Liquidation Button */}
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setExpandedId(expanded ? null : item.id)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700 transition"
              >
                <span>
                  {expanded ? t("fm.collapse_activity_log") : `Xem lịch sử xử lý (${item.actions?.length ?? 0})`}
                </span>
                <span className={`material-symbols-outlined text-[16px] transition-transform ${expanded ? "rotate-180" : ""}`}>
                  expand_more
                </span>
              </button>

              {canLiquidateCase(item) ? (
                <button
                  type="button"
                  onClick={() => {
                    setDetailId(null);
                    setLiquidatingItem(item);
                    setLiquidateReason(t("fm.long_overdue_without_renewal_proceed_with_sealing_an"));
                    setAuctionProceeds("");
                    setDeductDeposit(true);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 transition"
                >
                  <span className="material-symbols-outlined text-[15px]">gavel</span>
                  <span>{t("fm.terminate_agreement")}</span>
                </button>
              ) : isOpenDelinquencyCase(item) ? (
                <span className="text-[11px] text-slate-500">{t(`fm.liquidation_${item.liquidationBlockReason || "NOT_DEFAULTED"}`)}</span>
              ) : null}
            </div>

            {/* Action History Timeline */}
            {expanded && (
              <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                {(item.actions ?? []).length === 0 ? (
                  <p className="rounded-lg bg-slate-50 p-3 text-center text-xs text-slate-400">
                    {t("fm.no_actions_have_been_recorded_for_this_case")}
                  </p>
                ) : (
                  item.actions.map((action) => {
                    const noteContent = parseActionDetails(action.details);
                    const actionMeta = ACTION_TYPE_OPTIONS.find((opt) => opt.value === action.actionType);

                    return (
                      <div
                        key={action.id}
                        className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-slate-900">
                            {actionMeta ? t(actionMeta.label, actionMeta.label) : action.actionType}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {t("fm.by")} <strong className="text-slate-600">{action.performedByName || t("fm.system")}</strong> • {formatDateTime(action.occurredAt)}
                          </span>
                        </div>
                        {noteContent ? (
                          <div className="mt-2 text-xs text-slate-700 leading-relaxed bg-white p-2.5 rounded-lg border border-slate-200/70">
                            {noteContent}
                          </div>
                        ) : null}
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* Form Ghi nhận hành động mới */}
            {item.status !== "cured" && item.status !== "waived" && (
              <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                <div className="flex items-center gap-1.5 mb-3 text-xs font-bold uppercase tracking-wider text-slate-700">
                  {t("fm.record_action_and_update_unit_status")}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {/* Action Type */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {t("fm.action")} <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <select
                        value={draft.actionType || ""}
                        onChange={(e) => updateDraft(item.id, "actionType", e.target.value)}
                        className="w-full appearance-none rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 shadow-2xs focus:border-blue-500 focus:ring-1 focus:ring-blue-500 pr-8"
                      >
                        <option value="" disabled>{t("fm.select_an_action")}</option>
                        {ACTION_TYPE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {t(opt.label, opt.label)}
                          </option>
                        ))}
                      </select>
                      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 material-symbols-outlined text-[18px] text-slate-400">
                        expand_more
                      </span>
                    </div>
                  </div>

                  {/* Update Case Status */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {t("fm.update_case_status_optional")}
                    </label>
                    <div className="relative">
                      <select
                        value={draft.updateCaseStatus || ""}
                        onChange={(e) => updateDraft(item.id, "updateCaseStatus", e.target.value)}
                        className="w-full appearance-none rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 shadow-2xs focus:border-blue-500 focus:ring-1 focus:ring-blue-500 pr-8"
                      >
                        {CASE_STATUS_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {t(opt.label, opt.label)}
                          </option>
                        ))}
                      </select>
                      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 material-symbols-outlined text-[18px] text-slate-400">
                        expand_more
                      </span>
                    </div>
                  </div>
                </div>

                {/* Late Fee Amount when adding manual penalty */}
                {draft.actionType === "late_fee_added" && (
                  <div className="mt-3">
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {t("fm.additional_penalty_vnd")}
                    </label>
                    <input
                      type="number"
                      min="1000"
                      step="1000"
                      value={draft.lateFeeAmount || ""}
                      onChange={(e) => updateDraft(item.id, "lateFeeAmount", e.target.value)}
                      placeholder="VD: 50000"
                      className="w-full max-w-xs rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800"
                    />
                  </div>
                )}

                {/* Notes */}
                <div className="mt-3">
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    {t("fm.notes_or_conversation_summary")}
                  </label>
                  <textarea
                    rows={2}
                    placeholder={t("fm.enter_call_notes_access_suspension_details_or_an_agr")}
                    value={draft.note || ""}
                    onChange={(e) => updateDraft(item.id, "note", e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 shadow-2xs placeholder:text-slate-400 focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                {/* Shortcuts & Submit Action */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-200/80">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-medium text-slate-500">{t("fm.shortcuts")}</span>
                    <button
                      type="button"
                      onClick={() => {
                        updateDraft(item.id, "actionType", "credential_suspended");
                        updateDraft(item.id, "updateCaseStatus", "delinquent");
                        updateDraft(item.id, "note", t("fm.pin_and_unit_access_suspended_due_to_overdue_payment"));
                      }}
                      className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 transition shadow-2xs"
                    >
                      {t("fm.suspend_pin")}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        updateDraft(item.id, "actionType", "reminder_sent");
                        updateDraft(item.id, "note", t("fm.payment_reminder_sent"));
                      }}
                      className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-blue-50 border border-blue-200 text-blue-700 hover:bg-blue-100 transition shadow-2xs"
                    >
                      {t("fm.send_reminder")}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        updateDraft(item.id, "actionType", "customer_contacted");
                        updateDraft(item.id, "updateCaseStatus", "cured");
                        updateDraft(item.id, "note", t("fm.the_customer_has_paid_the_outstanding_balance_in_ful"));
                      }}
                      className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 transition shadow-2xs"
                    >
                      {t("fm.debt_settled")}
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={submittingId === item.id}
                    onClick={() => submitAction(item.id)}
                    className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-blue-700 disabled:opacity-50 transition"
                  >
                    {submittingId === item.id ? t("fm.saving") : t("fm.save_action")}
                  </button>
                </div>
              </div>
            )}
      </>
    );
  }

  return (
    <div className="space-y-5">
      {/* Page Title */}
      <h1 className="text-xl font-bold tracking-tight text-slate-900">
        {t("manager.delinquent", "Xử lý nợ quá hạn & Khóa kho")}
      </h1>

      {/* Notifications / Alerts */}
      {notice && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 shadow-2xs">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-emerald-600">check_circle</span>
            <span>{notice}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice("")}
            className="text-emerald-600 hover:text-emerald-800"
          >
            <span className="material-symbols-outlined text-[16px]">close</span>
          </button>
        </div>
      )}

      {error && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800 shadow-2xs">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px] text-rose-600">error</span>
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError("")}
            className="text-rose-600 hover:text-rose-800"
          >
            <span className="material-symbols-outlined text-[16px]">close</span>
          </button>
        </div>
      )}


      {/* Một khung chung: tìm kiếm + tab ở trên, danh sách gọn bên dưới (giống trang Hoàn tiền cọc) */}
      <div
        ref={holdRef}
        style={holdStyle}
        className="overflow-hidden rounded-2xl border border-[#c8c1b6] bg-[#fffefa] shadow-[0_1px_2px_rgba(28,27,25,0.06),0_8px_24px_rgba(28,27,25,0.07)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#d6d1c6] bg-[#ebe8e0] px-4 py-3">
        {/* Search Input */}
        <div className="relative w-full max-w-sm min-w-[240px]">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 material-symbols-outlined text-[18px] text-slate-400">
            search
          </span>
          <input
            type="text"
            placeholder={t("fm.search_by_customer_agreement_id_or_unit")}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full rounded-lg border border-[#d6d1c6] bg-[#fffefa] py-2 pl-9 pr-3 text-xs text-slate-800 placeholder:text-slate-400 focus:border-[#835132] focus:outline-none"
          />
        </div>

        {/* Filter Tabs */}
        <div ref={tabsRef} className="relative flex flex-wrap items-center gap-1.5 text-xs">
          <TabMark mark={tabMark} color={DEBT_TABS.find((x) => x.key === statusFilter)?.color} />
          {DEBT_TABS.map((tab) => {
            const active = statusFilter === tab.key;
            const count = tab.key === "all" ? cases.length : stats[tab.countKey];
            return (
              <button
                key={tab.key}
                type="button"
                data-tab={tab.key}
                onClick={() => active || switchTab(() => setStatusFilter(tab.key))}
                className={`rounded-lg px-3 py-1.5 font-medium transition-colors ${active ? "" : tab.idle}`}
              >
                <span className={`relative z-[3] transition-colors duration-300 ${active ? "text-white" : ""}`}>
                  {t(tab.label, tab.label)} ({count})
                </span>
              </button>
            );
          })}
        </div>
        </div>

        {loading ? (
          <div className="p-4">
            <TableSkeleton rows={4} columns={5} />
          </div>
        ) : filteredCases.length === 0 ? (
          <EmptyState
            icon="rule_folder"
            title={t("fm.no_overdue_cases_found")}
            description={t("fm.all_matching_customers_have_paid_on_time_or_have_no")}
          />
        ) : (
          <div ref={caseRows.wrapRef} onClick={caseRows.onClick} className="relative divide-y divide-[#e3e0d8]">
            <RowHighlight rect={caseRows.rect} />
            {filteredCases.map((item) => {
              const statusMeta = statusMetaOf(item.status);
              const closed = item.status === "cured" || item.status === "waived";
              return (
                <div
                  key={item.id}
                  data-row-id={item.id}
                  onClick={() => setDetailId(item.id)}
                  title={t("fm.view_details")}
                  className={`flex cursor-pointer select-none items-center gap-x-6 gap-y-2 px-5 py-4 transition-colors hover:bg-[#f7f5ef] ${
                    item.status === "delinquent"
                      ? "shadow-[inset_4px_0_0_#e11d48]"
                      : item.status === "grace"
                      ? "shadow-[inset_4px_0_0_#f59e0b]"
                      : closed && statusFilter === "all"
                      ? "opacity-60 grayscale hover:opacity-100 hover:grayscale-0"
                      : ""
                  }`}
                >
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-6 gap-y-1 text-[13px]">
                    <span className="min-w-[92px] shrink-0 whitespace-nowrap font-mono font-bold text-slate-900">{item.agreementNo || `#${item.id}`}</span>
                    <span className="min-w-[150px] truncate font-semibold text-[#1c1b19]">{item.customerName || "—"}</span>
                    <span className="flex w-[130px] shrink-0 items-center gap-1 whitespace-nowrap text-slate-600">
                      {item.customerPhone ? (
                        <>
                          <Phone size={12} className="opacity-60" />
                          {item.customerPhone}
                        </>
                      ) : (
                        <span className="italic text-slate-400">{t("fm.no_phone_number")}</span>
                      )}
                    </span>
                    <span className="w-[150px] shrink-0 whitespace-nowrap text-slate-600">
                      {t("fm.created_249")} {(() => {
                        // Ngày mở hồ sơ nợ: lấy từ backend, nếu không có thì lấy mốc xử lý sớm nhất
                        const opened = item.createdAt || item.openedAt || (item.actions || []).map((a) => a.occurredAt).filter(Boolean).sort()[0];
                        return opened ? new Date(opened).toLocaleDateString("vi-VN") : "—";
                      })()}
                    </span>
                  </div>
                  <div className="ml-auto flex shrink-0 items-center gap-2">
                    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${statusMeta.badgeClass}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} />
                      {t(statusMeta.label, statusMeta.label)}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDetailId(item.id);
                      }}
                      className="rounded-lg border border-[#d6d1c6] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-[#f1f0ea]"
                    >
                      {t("fm.view_details_250")}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* BẢNG CHI TIẾT HỒ SƠ NỢ — gắn vào <body> để phủ cả màn hình */}
      {detailCase &&
        createPortal(
          <div
            className="fixed inset-0 z-[1000] flex items-center justify-center bg-[#1c1b19]/55 p-4"
            onClick={(e) => e.target === e.currentTarget && setDetailId(null)}
            role="dialog"
            aria-modal="true"
            aria-label={`${t("fm.debtDetails")} ${detailCase.agreementNo || detailCase.id}`}
          >
            <div data-lenis-prevent className="relative max-h-[88vh] w-full max-w-3xl overflow-y-auto overscroll-contain rounded-2xl border border-[#d6d1c6] bg-[#fffefa] p-5 pt-12 shadow-2xl">
              <button
                type="button"
                onClick={() => setDetailId(null)}
                aria-label={t("fm.close")}
                className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full text-slate-500 transition hover:bg-[#f1f0ea] hover:text-slate-900"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
              {renderCaseDetail(detailCase)}
            </div>
          </div>,
          document.body
        )}

      {liquidatingItem && createPortal(
        <div data-lenis-prevent className="fixed inset-0 z-[1000] flex items-center justify-center overflow-y-auto bg-black/50 p-4 backdrop-blur-xs">
          <form
            onSubmit={submitLiquidation}
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4 text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                {t("fm.terminate_and_seal_agreement")}{liquidatingItem.agreementNo}
              </h3>
              <button
                type="button"
                onClick={() => setLiquidatingItem(null)}
                className="rounded-lg border px-2.5 py-1 text-slate-600 hover:bg-slate-50"
              >
                {t("fm.close")}
              </button>
            </div>

            <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-rose-800">
              <p className="font-semibold">Kho {liquidatingItem.unitCode} {t("fm.balance_due_253")} {formatVnd(liquidatingItem.currentDebt ?? liquidatingItem.outstandingSnapshot)}</p>
              <p className="mt-1 text-[11px]">{t("fm.this_permanently_revokes_all_pins_and_access_rights")}</p>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t("fm.reason_for_termination")}</label>
              <textarea
                required
                rows={3}
                value={liquidateReason}
                onChange={(e) => setLiquidateReason(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2.5 text-xs"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">{t("fm.auction_or_disposal_proceeds_vnd_optional")}</label>
              <input
                type="number"
                min="0"
                step="1000"
                value={auctionProceeds}
                onChange={(e) => setAuctionProceeds(e.target.value)}
                placeholder="0"
                className="w-full rounded-lg border border-slate-300 p-2.5 text-xs"
              />
            </div>

            <label className="flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={deductDeposit}
                onChange={(e) => setDeductDeposit(e.target.checked)}
                className="rounded border-slate-300"
              />
              {t("fm.apply_the_remaining_deposit_to_the_outstanding_balan")}
            </label>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={liquidating}
                onClick={() => setLiquidatingItem(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 font-semibold text-slate-600"
              >
                {t("fm.cancel")}
              </button>
              <button
                type="submit"
                disabled={liquidating || !liquidateReason.trim()}
                className="rounded-lg bg-rose-600 px-4 py-2 font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {liquidating ? t("fm.processing") : t("fm.confirm_termination")}
              </button>
            </div>
          </form>
        </div>,
        document.body
      )}
    </div>
  );
}

export default ManagerDelinquentCases;
