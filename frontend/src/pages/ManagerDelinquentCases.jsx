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
    label: "Nợ quá hạn (Khóa kho)",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
    dotClass: "bg-rose-500",
  },
  grace: {
    label: "Trong thời gian ân hạn",
    badgeClass: "bg-amber-50 text-amber-800 border-amber-200",
    dotClass: "bg-amber-500",
  },
  cured: {
    label: "Đã tất toán / Khắc phục",
    badgeClass: "bg-emerald-50 text-emerald-800 border-emerald-200",
    dotClass: "bg-emerald-500",
  },
  waived: {
    label: "Đã miễn giảm nợ",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
    dotClass: "bg-slate-500",
  },
  termination_started: {
    label: "Đang thanh lý hợp đồng",
    badgeClass: "bg-purple-50 text-purple-800 border-purple-200",
    dotClass: "bg-purple-500",
  },
};

const ACTION_TYPE_OPTIONS = [
  { value: "credential_suspended", label: "Tạm khóa mã PIN & quyền ra vào kho" },
  { value: "reminder_sent", label: "Gửi thông báo nhắc nợ thanh toán" },
  { value: "customer_contacted", label: "Đã gọi điện / trao đổi với khách" },
  { value: "payment_plan", label: "Thống nhất lịch hẹn thanh toán / gia hạn" },
  { value: "late_fee_added", label: "Áp dụng phí phạt chậm thanh toán" },
  { value: "waived", label: "Miễn giảm công nợ cho khách" },
  { value: "termination_started", label: "Bắt đầu thủ tục đơn phương thanh lý HĐ" },
  { value: "note", label: "Ghi chú theo dõi nội bộ" },
];

const CASE_STATUS_OPTIONS = [
  { value: "", label: "-- Giữ nguyên trạng thái hiện tại --" },
  { value: "delinquent", label: "Nợ quá hạn / Tạm khóa kho (Delinquent)" },
  { value: "grace", label: "Trong thời gian ân hạn (Grace Period)" },
  { value: "cured", label: "Đã tất toán nợ / Khôi phục quyền (Cured)" },
  { value: "waived", label: "Đã miễn giảm công nợ (Waived)" },
  { value: "termination_started", label: "Bắt đầu thanh lý hợp đồng (Termination)" },
];

const DEBT_TABS = [
  { key: "all", label: "Tất cả", color: "#282828", idle: "bg-slate-100 text-slate-600 hover:bg-slate-200" },
  { key: "delinquent", label: "Khóa kho", countKey: "delinquentCount", color: "#e11d48", idle: "bg-rose-50 text-rose-700 hover:bg-rose-100" },
  { key: "grace", label: "Đang ân hạn", countKey: "graceCount", color: "#d97706", idle: "bg-amber-50 text-amber-800 hover:bg-amber-100" },
  { key: "cured", label: "Đã giải quyết", countKey: "curedCount", color: "#059669", idle: "bg-emerald-50 text-emerald-800 hover:bg-emerald-100" },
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
      setError(err?.message || "Không thể tải danh sách hồ sơ nợ quá hạn.");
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
      setError("Vui lòng chọn Hành động xử lý trước khi lưu.");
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
      setNotice("Đã ghi nhận biện pháp xử lý và cập nhật trạng thái hồ sơ thành công.");
      setDrafts((prev) => ({ ...prev, [id]: {} }));
      await load();
    } catch (err) {
      setError(err?.message || "Không thể ghi nhận biện pháp xử lý. Vui lòng thử lại.");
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
        `Đã thanh lý hợp đồng #${res?.agreementNo || liquidatingItem.agreementNo} (Khấu trừ cọc: ${formatVnd(res?.deductedDepositAmount || 0)}).`
      );
      setLiquidatingItem(null);
      setLiquidateReason("");
      setAuctionProceeds("");
      setDeductDeposit(true);
      await load();
    } catch (err) {
      setError(err?.message || "Không thể thanh lý hợp đồng. Vui lòng kiểm tra trạng thái quá hạn.");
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
                      title="Sao chép mã hợp đồng"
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
                <span>{statusMeta.label}</span>
              </span>
            </div>

            {/* Metrics 3-Col Box */}
            <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {/* Metric 1: Overdue Days */}
              <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                <span className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                  <span className="material-symbols-outlined text-[15px] text-slate-400">schedule</span>
                  Thời gian quá hạn:
                </span>
                <div className="mt-1">
                  {item.overdueDays > 0 ? (
                    <span className="text-sm font-bold text-rose-600">
                      Quá hạn {item.overdueDays} ngày
                    </span>
                  ) : (
                    <span className="text-sm font-semibold text-slate-700">
                      0 ngày (Trong hạn ân hạn)
                    </span>
                  )}
                </div>
              </div>

              {/* Metric 2: Current Debt */}
              <div className="rounded-xl border border-rose-100 bg-rose-50/40 p-3">
                <span className="text-[11px] font-semibold text-rose-600 flex items-center gap-1">
                  <span className="material-symbols-outlined text-[15px] text-rose-500">payments</span>
                  Tổng công nợ tồn đọng:
                </span>
                <div className="mt-1 text-base font-extrabold text-rose-700">
                  {formatVnd(item.currentDebt || item.outstandingSnapshot)}
                </div>
              </div>

              {/* Metric 3: Grace Period Ends */}
              <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                <span className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
                  <span className="material-symbols-outlined text-[15px] text-slate-400">event_available</span>
                  Hạn chót ân hạn (Grace Ends):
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
                  {expanded ? "Thu gọn nhật ký xử lý" : `Xem lịch sử xử lý (${item.actions?.length ?? 0})`}
                </span>
                <span className={`material-symbols-outlined text-[16px] transition-transform ${expanded ? "rotate-180" : ""}`}>
                  expand_more
                </span>
              </button>

              {item.status !== "cured" && item.status !== "waived" && (
                <button
                  type="button"
                  onClick={() => {
                    setDetailId(null);
                    setLiquidatingItem(item);
                    setLiquidateReason("Khách hàng quá hạn kéo dài không gia hạn, tiến hành niêm phong & thanh lý kho.");
                    setAuctionProceeds("");
                    setDeductDeposit(true);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-700 hover:bg-rose-100 transition"
                >
                  <span className="material-symbols-outlined text-[15px]">gavel</span>
                  <span>Thanh lý hợp đồng</span>
                </button>
              )}
            </div>

            {/* Action History Timeline */}
            {expanded && (
              <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                {(item.actions ?? []).length === 0 ? (
                  <p className="rounded-lg bg-slate-50 p-3 text-center text-xs text-slate-400">
                    Chưa có lịch sử xử lý nợ nào được ghi nhận cho hồ sơ này.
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
                            {actionMeta ? actionMeta.label : action.actionType}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            bởi <strong className="text-slate-600">{action.performedByName || "Hệ thống"}</strong> • {formatDateTime(action.occurredAt)}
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
                  Ghi nhận biện pháp xử lý & Cập nhật trạng thái kho
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {/* Action Type */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Hành động xử lý <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <select
                        value={draft.actionType || ""}
                        onChange={(e) => updateDraft(item.id, "actionType", e.target.value)}
                        className="w-full appearance-none rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 shadow-2xs focus:border-blue-500 focus:ring-1 focus:ring-blue-500 pr-8"
                      >
                        <option value="" disabled>-- Chọn biện pháp xử lý --</option>
                        {ACTION_TYPE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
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
                      Cập nhật trạng thái hồ sơ (tùy chọn)
                    </label>
                    <div className="relative">
                      <select
                        value={draft.updateCaseStatus || ""}
                        onChange={(e) => updateDraft(item.id, "updateCaseStatus", e.target.value)}
                        className="w-full appearance-none rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 shadow-2xs focus:border-blue-500 focus:ring-1 focus:ring-blue-500 pr-8"
                      >
                        {CASE_STATUS_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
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
                      Số tiền phí phạt bổ sung (VND)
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
                    Ghi chú chi tiết / Tóm tắt trao đổi
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Nhập nội dung cuộc gọi trao đổi với khách hàng, biên bản tạm khóa kho hoặc thỏa thuận hẹn ngày thanh toán..."
                    value={draft.note || ""}
                    onChange={(e) => updateDraft(item.id, "note", e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-800 shadow-2xs placeholder:text-slate-400 focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                {/* Shortcuts & Submit Action */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-slate-200/80">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-medium text-slate-500">Phím tắt nhanh:</span>
                    <button
                      type="button"
                      onClick={() => {
                        updateDraft(item.id, "actionType", "credential_suspended");
                        updateDraft(item.id, "updateCaseStatus", "delinquent");
                        updateDraft(item.id, "note", "Tạm khóa mã PIN và quyền ra vào kho do quá hạn thanh toán.");
                      }}
                      className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 transition shadow-2xs"
                    >
                      Khóa mã PIN
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        updateDraft(item.id, "actionType", "reminder_sent");
                        updateDraft(item.id, "note", "Đã gửi thông báo nhắc nợ thanh toán cước thuê kho.");
                      }}
                      className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-blue-50 border border-blue-200 text-blue-700 hover:bg-blue-100 transition shadow-2xs"
                    >
                      Gửi nhắc nợ
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        updateDraft(item.id, "actionType", "customer_contacted");
                        updateDraft(item.id, "updateCaseStatus", "cured");
                        updateDraft(item.id, "note", "Khách hàng đã thanh toán đầy đủ công nợ tồn đọng.");
                      }}
                      className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 transition shadow-2xs"
                    >
                      Đã tất toán nợ
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={submittingId === item.id}
                    onClick={() => submitAction(item.id)}
                    className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white shadow-xs hover:bg-blue-700 disabled:opacity-50 transition"
                  >
                    {submittingId === item.id ? "Đang lưu..." : "Lưu biện pháp xử lý"}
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
            placeholder="Tìm theo tên khách, mã hợp đồng (#AGR...), mã kho..."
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
                  {tab.label} ({count})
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
            title="Không tìm thấy hồ sơ nợ quá hạn nào"
            description="Tất cả khách hàng phù hợp với bộ lọc hiện đang thanh toán đúng hạn hoặc không có công nợ tồn đọng."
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
                  title="Bấm để xem chi tiết"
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
                        <span className="italic text-slate-400">Chưa có SĐT</span>
                      )}
                    </span>
                    <span className="w-[150px] shrink-0 whitespace-nowrap text-slate-600">
                      Ngày tạo: {(() => {
                        // Ngày mở hồ sơ nợ: lấy từ backend, nếu không có thì lấy mốc xử lý sớm nhất
                        const opened = item.createdAt || item.openedAt || (item.actions || []).map((a) => a.occurredAt).filter(Boolean).sort()[0];
                        return opened ? new Date(opened).toLocaleDateString("vi-VN") : "—";
                      })()}
                    </span>
                  </div>
                  <div className="ml-auto flex shrink-0 items-center gap-2">
                    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${statusMeta.badgeClass}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} />
                      {statusMeta.label}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDetailId(item.id);
                      }}
                      className="rounded-lg border border-[#d6d1c6] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-[#f1f0ea]"
                    >
                      Xem chi tiết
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
            aria-label={`Chi tiết hồ sơ nợ ${detailCase.agreementNo || detailCase.id}`}
          >
            <div data-lenis-prevent className="relative max-h-[88vh] w-full max-w-3xl overflow-y-auto overscroll-contain rounded-2xl border border-[#d6d1c6] bg-[#fffefa] p-5 pt-12 shadow-2xl">
              <button
                type="button"
                onClick={() => setDetailId(null)}
                aria-label="Đóng"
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
                Thanh lý & Niêm phong HĐ #{liquidatingItem.agreementNo}
              </h3>
              <button
                type="button"
                onClick={() => setLiquidatingItem(null)}
                className="rounded-lg border px-2.5 py-1 text-slate-600 hover:bg-slate-50"
              >
                Đóng
              </button>
            </div>

            <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-rose-800">
              <p className="font-semibold">Kho {liquidatingItem.unitCode} • Công nợ: {formatVnd(liquidatingItem.currentDebt || liquidatingItem.outstandingSnapshot)}</p>
              <p className="mt-1 text-[11px]">Thao tác này sẽ thu hồi vĩnh viễn mọi PIN/quyền truy cập, chấm dứt hợp đồng (terminated) và chuyển kho sang chờ kiểm tra (pending_inspection).</p>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Lý do thanh lý *</label>
              <textarea
                required
                rows={3}
                value={liquidateReason}
                onChange={(e) => setLiquidateReason(e.target.value)}
                className="w-full rounded-lg border border-slate-300 p-2.5 text-xs"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Số tiền thu hồi đấu giá / thanh lý (VND, tùy chọn)</label>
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
              Khấu trừ toàn bộ tiền cọc còn lại để bù đắp công nợ
            </label>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={liquidating}
                onClick={() => setLiquidatingItem(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 font-semibold text-slate-600"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={liquidating || !liquidateReason.trim()}
                className="rounded-lg bg-rose-600 px-4 py-2 font-bold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {liquidating ? "Đang xử lý..." : "Xác nhận thanh lý"}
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
