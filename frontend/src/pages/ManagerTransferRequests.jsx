import { useLanguage } from "../context/LanguageContext";
import { useEffect, useState, useMemo, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { Bell, RefreshCw, CheckCircle2, Clock, AlertTriangle, ArrowRight, User, Phone, FileText, Search } from "lucide-react";
import managerService from "../api/managerCoreService";
import { useManagerFacility } from "../context/ManagerFacilityContext";
import { DECISION_STATUS } from "../constants/managerConstants";
import { TabMark, useSmoothTabSwitch, useTabMark } from "../components/SmoothTabs";
import { RowHighlight, useRowHighlight } from "../components/RowHighlight";
import { formatStatusToEnglish } from "../lib/utils";

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("vi-VN");
}

function playNotificationChime() {
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.12); // A5
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.4);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.45);
  } catch {
    // Ignore audio permission limitations
  }
}

const STATUS_BADGE = {
  [DECISION_STATUS.PENDING]: "bg-[#f3e9db] text-[#6b3f24] border border-[#dcc3a3]",
  pending_payment: "bg-[#f3e9db] text-[#6b3f24] border border-[#dcc3a3]",
  paid: "bg-[#e7f0f8] text-[#0b4a7a] border border-[#b3cfe6]",
  [DECISION_STATUS.APPROVED]: "bg-emerald-50 text-emerald-700 border border-emerald-200",
  [DECISION_STATUS.REJECTED]: "bg-rose-50 text-rose-700 border border-rose-200",
};

const TRANSFER_TABS = [
  { key: "all", label: "Tất cả", color: "#282828" },
  { key: "pending", label: "Chờ duyệt", color: "#282828" },
  { key: "approved", label: "Đã duyệt", color: "#059669" },
  { key: "rejected", label: "Đã từ chối", color: "#e11d48" },
];

export default function ManagerTransferRequests() {
  const { t, translateStatus } = useLanguage();
  const { facilityId, facilities = [], loading: facilityLoading, refreshTransferRequests: refreshContextTransfers } = useManagerFacility();
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [decidingId, setDecidingId] = useState(null);
  const [decisionDrafts, setDecisionDrafts] = useState({});
  const [filterTab, setFilterTab] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [, setLastUpdated] = useState(new Date());

  // Toast notification for incoming new requests
  const [incomingAlert, setIncomingAlert] = useState(null);
  const previousPendingIdsRef = useRef(new Set());
  const isInitialLoadRef = useRef(true);

  // Danh sách ô kho đang trống để quản lý chọn ô chuyển đến
  // freeByFacility[id] = danh sách ô trống của cơ sở đó (null = không xem được); ownCodes = mã ô của cơ sở mình
  const [freeByFacility, setFreeByFacility] = useState({});
  const [ownCodes, setOwnCodes] = useState(() => new Set());
  const toFree = (page) =>
    (Array.isArray(page) ? page : page?.items ?? [])
      .filter((u) => String(u.physicalStatus || "").toLowerCase() === "available")
      .sort((a, b) => String(a.unitCode).localeCompare(String(b.unitCode), "vi", { numeric: true }));
  useEffect(() => {
    if (!facilityId) return;
    managerService
      .getUnits(facilityId, { pageSize: 500 })
      .then((page) => {
        const list = Array.isArray(page) ? page : page?.items ?? [];
        setOwnCodes(new Set(list.map((u) => u.unitCode)));
        setFreeByFacility((m) => ({ ...m, [String(facilityId)]: toFree(page) }));
      })
      .catch(() => setFreeByFacility((m) => ({ ...m, [String(facilityId)]: [] })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facilityId]);

  const loadRequests = useCallback(async (silent = false) => {
    if (!facilityId) {
      if (!facilityLoading) setLoading(false);
      return;
    }
    if (!silent) setRefreshing(true);
    setError("");
    try {
      const data = await managerService.getTransferRequests(facilityId);
      const list = Array.isArray(data) ? data : [];
      setRequests(list);
      setLastUpdated(new Date());

      // Identify pending requests
      const currentPending = list.filter((r) => {
        const s = (r.status || "").toLowerCase();
        return s === "pending" || s === "pending_payment" || s === "paid";
      });

      // Detect newly arrived requests after initial mount
      if (!isInitialLoadRef.current) {
        const prevSet = previousPendingIdsRef.current;
        const brandNew = currentPending.find((r) => !prevSet.has(r.id));
        if (brandNew) {
          setIncomingAlert(brandNew);
          playNotificationChime();
          setTimeout(() => setIncomingAlert(null), 8000);
        }
      }

      previousPendingIdsRef.current = new Set(currentPending.map((r) => r.id));
      isInitialLoadRef.current = false;
    } catch (err) {
      if (!silent) setError(err?.message || "Không thể tải danh sách yêu cầu chuyển kho.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [facilityId, facilityLoading]);

  // Initial load
  useEffect(() => {
    if (!facilityLoading && !facilityId) {
      setLoading(false);
    } else if (facilityId) {
      loadRequests(false);
    }
  }, [facilityId, facilityLoading, loadRequests]);

  // Live Auto-Polling every 10 seconds for real-time manager alerts
  useEffect(() => {
    if (!facilityId) return undefined;
    const interval = setInterval(() => {
      loadRequests(true);
    }, 10000);
    return () => clearInterval(interval);
  }, [facilityId, loadRequests]);

  function updateDraft(id, field, value) {
    setDecisionDrafts((prev) => ({ ...prev, [id]: { ...prev[id], [field]: value } }));
  }

  async function decide(id, decision) {
    const draft = decisionDrafts[id] || {};
    setDecidingId(id);
    setError("");
    try {
      await managerService.decideTransferRequest(id, {
        decision,
        targetUnitId: draft.targetUnitId ? Number(draft.targetUnitId) : undefined,
        reviewNotes: draft.reviewNotes || undefined,
      });
      setNotice(
        decision === DECISION_STATUS.APPROVED
          ? "Đã phê duyệt yêu cầu chuyển kho thành công."
          : "Đã từ chối yêu cầu chuyển kho."
      );
      setTimeout(() => setNotice(""), 4500);
      await loadRequests(false);
      if (refreshContextTransfers) refreshContextTransfers();
    } catch (err) {
      setError(err?.message || "Không thể xử lý yêu cầu chuyển kho.");
    } finally {
      setDecidingId(null);
    }
  }

  // Yêu cầu chuyển sang cơ sở khác: thử tải ô trống của cơ sở đích (không có quyền xem thì để hệ thống tự chọn)
  useEffect(() => {
    const others = [...new Set(requests.map((r) => r.requestedFacilityId).filter((id) => id && String(id) !== String(facilityId)))];
    others
      .filter((id) => !(String(id) in freeByFacility))
      .forEach((id) => {
        managerService
          .getUnits(id, { pageSize: 500 })
          .then((page) => setFreeByFacility((m) => ({ ...m, [String(id)]: toFree(page) })))
          .catch(() => setFreeByFacility((m) => ({ ...m, [String(id)]: null })));
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requests, facilityId]);
  const facilityLabel = (id, fallbackName) =>
    fallbackName || facilities.find((f) => String(f.id) === String(id))?.name || `Cơ sở #${id}`;

  // Phân loại yêu cầu + danh sách ô trống đúng loại khách muốn
  const sameType = (u, typeName) =>
    String(u.unitTypeName || "").trim().toLowerCase() === String(typeName || "").trim().toLowerCase();
  const transferInfo = (request) => {
    const st = String(request.status || "").toLowerCase();
    const isPending = st === "pending" || st === "pending_payment" || st === "paid";
    const crossOut = Boolean(request.requestedFacilityId) && String(request.requestedFacilityId) !== String(facilityId);
    const crossIn = !crossOut && ownCodes.size > 0 && Boolean(request.fromUnitCode) && !ownCodes.has(request.fromUnitCode);
    const free = freeByFacility[String(crossOut ? request.requestedFacilityId : facilityId)];
    const options = (free || []).filter((u) => u.unitCode !== request.fromUnitCode && sameType(u, request.requestedUnitTypeName));
    return { isPending, crossOut, crossIn, options, autoPick: crossOut && free === null };
  };

  // Bảng chi tiết
  const [detailId, setDetailId] = useState(null);
  const detailRequest = detailId == null ? null : requests.find((r) => r.id === detailId) || null;
  useEffect(() => {
    if (detailId == null) return undefined;
    const onKey = (e) => e.key === "Escape" && setDetailId(null);
    window.addEventListener("keydown", onKey);
    const lenis = window.__goboxLenis;
    lenis?.stop?.();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      lenis?.start?.();
      document.body.style.overflow = prev;
    };
  }, [detailId]);

  // Count requests by status
  const counts = useMemo(() => {
    let pending = 0;
    let approved = 0;
    let rejected = 0;
    requests.forEach((r) => {
      const s = (r.status || "").toLowerCase();
      if (s === "pending" || s === "pending_payment" || s === "paid") pending++;
      else if (s === "approved" || s === "scheduled" || s === "completed") approved++;
      else if (s === "rejected" || s === "cancelled") rejected++;
    });
    return { all: requests.length, pending, approved, rejected };
  }, [requests]);

  // Tab: khối màu trượt + đổi tab không tải lại, cuộn mượt lên đầu trang
  const [tabsRef, tabMark] = useTabMark(filterTab, [counts]);
  const { holdRef, holdStyle, switchTab } = useSmoothTabSwitch();
  const transferRows = useRowHighlight([filterTab, searchQuery, requests]);

  // Filtered requests list
  const filteredRequests = useMemo(() => {
    return requests.filter((r) => {
      const s = (r.status || "").toLowerCase();
      const isPending = s === "pending" || s === "pending_payment" || s === "paid";
      const isApproved = s === "approved" || s === "scheduled" || s === "completed";
      const isRejected = s === "rejected" || s === "cancelled";

      if (filterTab === "pending" && !isPending) return false;
      if (filterTab === "approved" && !isApproved) return false;
      if (filterTab === "rejected" && !isRejected) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matches =
          (r.customerName || "").toLowerCase().includes(q) ||
          (r.customerPhone || "").toLowerCase().includes(q) ||
          (r.agreementNo || "").toLowerCase().includes(q) ||
          (r.fromUnitCode || "").toLowerCase().includes(q) ||
          (r.toUnitCode || "").toLowerCase().includes(q) ||
          (r.requestedUnitTypeName || "").toLowerCase().includes(q);
        if (!matches) return false;
      }

      return true;
    })
      // Chưa xử lý lên trước, đã xử lý xuống cuối; trong mỗi nhóm, đơn tạo trước lên trước
      .map((r) => {
        const s = (r.status || "").toLowerCase();
        const time = new Date(r.createdAt || r.requestedAt || r.requestedEffectiveDate || 0).getTime();
        return { r, done: !(s === "pending" || s === "pending_payment" || s === "paid"), time: Number.isNaN(time) ? 0 : time };
      })
      .sort((a, b) => Number(a.done) - Number(b.done) || a.time - b.time || Number(a.r.id) - Number(b.r.id))
      .map((x) => x.r);
  }, [requests, filterTab, searchQuery]);

  return (
    <div className="space-y-4">
      {/* Floating Real-time Notification Toast */}
      {incomingAlert && (
        <div className="fixed bottom-6 right-6 z-50 max-w-sm rounded-2xl border-2 border-[#835132] bg-[#fffefa] p-4 shadow-2xl animate-bounce">
          <div className="flex items-start gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#835132] text-white shadow-xs">
              <Bell size={18} />
            </span>
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <span className="font-extrabold text-[#3d2414] text-xs">🔔 YÊU CẦU CHUYỂN KHO MỚI!</span>
                <span className="text-[10px] text-[#835132] font-semibold">{t("common.just_now", "Vừa xong")}</span>
              </div>
              <p className="mt-1 text-xs font-bold text-slate-800">
                {incomingAlert.customerName || `Khách hàng #${incomingAlert.customerId}`}
              </p>
              <p className="text-[11px] text-slate-600 mt-0.5">
                HĐ <span className="font-mono font-semibold">{incomingAlert.agreementNo}</span>: Kho{" "}
                <span className="font-mono font-bold text-blue-700">{incomingAlert.fromUnitCode}</span> ➔{" "}
                {incomingAlert.requestedUnitTypeName}
              </p>
            </div>
            <button
              onClick={() => setIncomingAlert(null)}
              className="text-slate-400 hover:text-slate-700 text-xs font-bold p-1"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">{t("manager.transfer_requests", "Yêu cầu chuyển kho")}</h1>
          <p className="text-xs text-slate-500">

          </p>
        </div>

      </div>

      {/* Action feedback notices */}
      {notice && (
        <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-800 shadow-xs">
          <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
          <span>{notice}</span>
        </div>
      )}
      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800 shadow-xs">
          <AlertTriangle size={16} className="text-rose-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Một khung chung: thanh tab + tìm kiếm ở trên, danh sách yêu cầu bên dưới */}
      <div
        ref={holdRef}
        style={holdStyle}
        className="overflow-hidden rounded-2xl border border-[#c8c1b6] bg-[#fffefa] shadow-[0_1px_2px_rgba(28,27,25,0.06),0_8px_24px_rgba(28,27,25,0.07)]"
      >
      {/* Filter Tabs & Search Bar */}
      <div className="flex items-center justify-between gap-3 border-b border-[#d6d1c6] bg-[#ebe8e0] px-4 py-3">
        {/* Tab luôn nằm một hàng; thiếu chỗ thì kéo ngang, ô tìm kiếm không bị rớt xuống dòng */}
        <div ref={tabsRef} className="relative flex min-w-0 flex-1 flex-nowrap items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <TabMark mark={tabMark} color={TRANSFER_TABS.find((x) => x.key === filterTab)?.color} />
          {TRANSFER_TABS.map((tab) => {
            const active = filterTab === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                data-tab={tab.key}
                onClick={() => active || switchTab(() => setFilterTab(tab.key))}
                className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-[13px] font-bold transition-colors cursor-pointer ${
                  active ? "" : "text-[#4e493f] hover:bg-[#fffefa]/70 hover:text-[#1c1b19]"
                }`}
              >
                <span className={`relative z-[3] flex items-center gap-1.5 transition-colors duration-300 ${active ? "text-white" : ""}`}>
                  {tab.key === "pending" ? (
                    <>
                      <span>{t("status.pending", "Chờ duyệt")}</span>
                      {counts.pending > 0 && (
                        <span className="rounded-full border border-[#fedf89] bg-[#fef0c7] px-1.5 py-0.2 text-[10px] font-extrabold text-[#93370d]">
                          {counts.pending}
                        </span>
                      )}
                    </>
                  ) : (
                    `${tab.label} (${counts[tab.key]})`
                  )}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative shrink-0 w-[260px] min-w-[220px]">
          <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm theo tên, HĐ, mã kho..."
            className="w-full rounded-lg border border-[#d6d1c6] bg-[#fffefa] pl-8 pr-3 py-2 text-xs text-slate-800 placeholder-slate-400 focus:border-[#835132] focus:outline-none"
          />
        </div>
      </div>

      {/* Requests List */}
      <div ref={transferRows.wrapRef} onClick={transferRows.onClick} className="relative divide-y divide-[#e3e0d8]">
        <RowHighlight rect={transferRows.rect} />
        {loading ? (
          <div className="p-12 text-center text-xs text-slate-400">
            <RefreshCw size={24} className="mx-auto mb-2 animate-spin text-blue-600 opacity-60" />
            <span>{t("manager.transfer_loading", "Đang tải yêu cầu chuyển kho...")}</span>
          </div>
        ) : filteredRequests.length === 0 ? (
          <div className="p-12 text-center text-xs">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400 mb-3">
              <FileText size={24} />
            </div>
            <p className="font-bold text-slate-700 text-sm">
              {t("manager.transfer_no_data", "Không có yêu cầu chuyển kho nào.")}
            </p>
          </div>
        ) : (
          filteredRequests.map((request) => {
            const info = transferInfo(request);
            const done = !info.isPending;
            return (
              <div
                key={request.id}
                data-row-id={request.id}
                onDoubleClick={() => setDetailId(request.id)}
                className={`flex flex-wrap items-center gap-x-6 gap-y-3 px-5 py-3.5 transition-colors hover:bg-[#f7f5ef] ${
                  done && filterTab === "all" ? "opacity-60 grayscale hover:opacity-100 hover:grayscale-0" : ""
                }`}
              >
                {/* Bên trái: tên, SĐT, mã kho, ngày tạo đơn */}
                <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-6 gap-y-1.5 text-xs">
                  <div className="flex min-w-[180px] items-center gap-2">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#f1f0ea] text-[#835132]">
                      <User size={15} />
                    </span>
                    <span className="truncate text-[13px] font-bold text-slate-900">{request.customerName || `Khách hàng #${request.customerId}`}</span>
                  </div>
                  <span className="inline-flex min-w-[110px] items-center gap-1 text-slate-600">
                    <Phone size={12} className="opacity-60" />
                    {request.customerPhone || "—"}
                  </span>
                  <span className="min-w-[170px] font-semibold text-slate-900">{request.fromUnitCode || `#${request.fromUnitId}`}</span>
                  <span className="text-slate-500">{formatDate(request.createdAt)}</span>
                  {info.crossOut && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#b3cfe6] bg-[#e7f0f8] px-2 py-0.5 text-[10px] font-bold text-[#0b4a7a]">
                      <ArrowRight size={11} /> Chuyển cơ sở
                    </span>
                  )}
                  {info.crossIn && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#d6d1c6] bg-[#f1f0ea] px-2 py-0.5 text-[10px] font-bold text-[#4e493f]">
                      Chuyển đến từ cơ sở khác
                    </span>
                  )}
                </div>

                {/* Bên phải: trạng thái + Xem chi tiết */}
                <div className="ml-auto flex shrink-0 items-center gap-2">
                  {info.isPending && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#fedf89] bg-[#fef0c7] px-2 py-0.5 text-[10px] font-extrabold text-[#93370d]">
                      <Clock size={11} />
                      {t("manager.needs_approval", "Cần duyệt")}
                    </span>
                  )}
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold capitalize ${
                      STATUS_BADGE[request.status] || "bg-slate-50 text-slate-600 border border-slate-200"
                    }`}
                  >
                    {formatStatusToEnglish(request.status)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setDetailId(request.id)}
                    className="rounded-lg border border-[#d6d1c6] bg-white px-3 py-1.5 text-xs font-bold text-[#282828] transition hover:bg-[#f1f0ea]"
                  >
                    Xem chi tiết
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
      </div>

      {/* Bảng chi tiết yêu cầu (mở bằng "Xem chi tiết"): trang phía sau tối đi */}
      {detailRequest &&
        (() => {
          const request = detailRequest;
          const info = transferInfo(request);
          const draft = decisionDrafts[request.id] || {};
          const options = info.options;
          const needPick = info.isPending && !info.crossIn && !request.toUnitCode && !draft.targetUnitId && !info.autoPick;
          const busy = decidingId === request.id;
          const Field = ({ label, children }) => (
            <div className="rounded-xl border border-[#e3e0d8] bg-[#f4f2ec] p-3">
              <div className="mb-0.5 text-[10px] font-bold uppercase tracking-wider text-[#6f685e]">{label}</div>
              <div className="text-[13px] font-semibold text-[#1c1b19]">{children}</div>
            </div>
          );
          return createPortal(
            <div
              className="fixed inset-0 z-[1000] flex items-center justify-center bg-[#1c1b19]/55 p-4"
              onClick={(e) => e.target === e.currentTarget && setDetailId(null)}
              role="dialog"
              aria-modal="true"
              aria-label="Chi tiết yêu cầu chuyển kho"
            >
              <div data-lenis-prevent className="relative max-h-[90vh] w-full max-w-2xl overflow-y-auto overscroll-contain rounded-2xl border border-[#d6d1c6] bg-[#fffefa] p-6 shadow-2xl">
                <button
                  type="button"
                  onClick={() => setDetailId(null)}
                  aria-label="Đóng"
                  className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full text-slate-500 transition hover:bg-[#f1f0ea] hover:text-slate-900"
                >
                  ✕
                </button>
                <div className="flex flex-wrap items-center gap-2 pr-8">
                  <h2 className="text-base font-bold text-[#1c1b19]">Yêu cầu chuyển kho</h2>
                  {info.isPending && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#fedf89] bg-[#fef0c7] px-2 py-0.5 text-[10px] font-extrabold text-[#93370d]">
                      <Clock size={11} /> Cần duyệt
                    </span>
                  )}
                  <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold capitalize ${STATUS_BADGE[request.status] || "bg-slate-50 text-slate-600 border border-slate-200"}`}>
                    {formatStatusToEnglish(request.status)}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-[#6f685e]">
                  Hợp đồng {request.agreementNo} · tạo ngày {formatDate(request.createdAt)}
                </p>

                <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <Field label="Khách hàng">{request.customerName || `Khách hàng #${request.customerId}`}</Field>
                  <Field label="Số điện thoại">{request.customerPhone || "—"}</Field>
                  <Field label="Mã kho hiện tại">{request.fromUnitCode || `#${request.fromUnitId}`}</Field>
                  <Field label="Kho muốn chuyển">
                    {request.requestedUnitTypeName || "—"}
                    {info.crossOut && (
                      <span className="block text-[11px] font-medium text-[#0b4a7a]">
                        tại {facilityLabel(request.requestedFacilityId, request.requestedFacilityName)}
                      </span>
                    )}
                  </Field>
                  <Field label="Ngày chuyển dự kiến">{formatDate(request.requestedEffectiveDate || request.moveOutDate)}</Field>
                  <Field label="Ô kho chuyển đến">
                    {(() => {
                      const picked = draft.targetUnitId ? options.find((u) => String(u.id) === String(draft.targetUnitId)) : null;
                      if (picked) return picked.unitCode;
                      if (request.toUnitCode) return request.toUnitCode;
                      if (info.crossIn) return "Cơ sở gửi sẽ chỉ định";
                      if (info.autoPick) return "Hệ thống tự chọn ô trống";
                      return info.isPending ? "Chưa chọn" : "—";
                    })()}
                  </Field>
                </div>
                <div className="mt-2.5 rounded-xl border border-[#e3e0d8] bg-[#f4f2ec] p-3 text-xs text-[#3d3a35]">
                  <span className="font-bold text-[#1c1b19]">Lý do chuyển kho: </span>
                  {request.reason || "Không ghi rõ"}
                </div>
                {!info.isPending && request.reviewNotes && (
                  <div className="mt-2.5 rounded-xl border border-[#e3e0d8] bg-white p-3 text-xs text-[#3d3a35]">
                    <span className="font-bold text-[#1c1b19]">Phản hồi cho khách: </span>
                    {request.reviewNotes}
                  </div>
                )}

                {info.isPending && info.crossIn && (
                  <p className="mt-4 border-t border-[#e3e0d8] pt-4 text-xs text-slate-600">
                    Yêu cầu này do quản lý cơ sở đang cho thuê ô {request.fromUnitCode} duyệt. Bạn chỉ cần chuẩn bị ô {request.toUnitCode || "trống"} để nhận khách.
                  </p>
                )}

                {info.isPending && !info.crossIn && (
                  <div className="mt-4 space-y-3 border-t border-[#e3e0d8] pt-4">
                    <label className="flex flex-col gap-1 text-[11px] font-bold text-slate-700">
                      Ô kho chuyển đến — chỉ hiện ô trống loại “{request.requestedUnitTypeName || "—"}”
                      {info.crossOut ? ` tại ${facilityLabel(request.requestedFacilityId, request.requestedFacilityName)}` : ""}
                      <select
                        value={draft.targetUnitId || ""}
                        onChange={(e) => updateDraft(request.id, "targetUnitId", e.target.value)}
                        className="w-full cursor-pointer rounded-lg border border-[#d6d1c6] bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#835132] focus:outline-none"
                      >
                        <option value="">
                          {request.toUnitCode
                            ? `Giữ ô gợi ý (${request.toUnitCode})`
                            : info.autoPick
                            ? "Để hệ thống tự chọn ô trống phù hợp"
                            : options.length
                            ? "— Chọn ô kho —"
                            : "Không còn ô trống đúng loại khách yêu cầu"}
                        </option>
                        {options.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.unitCode} · {Number(u.areaM2 ?? u.areaM ?? 0) || "?"} m²
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-[11px] font-bold text-slate-700">
                      Ghi chú duyệt / phản hồi cho khách
                      <textarea
                        rows={2}
                        placeholder="VD: Đã chỉ định ô tầng 1, mời anh/chị chuyển hàng vào ngày…"
                        value={draft.reviewNotes || ""}
                        onChange={(e) => updateDraft(request.id, "reviewNotes", e.target.value)}
                        className="resize-none rounded-lg border border-[#d6d1c6] bg-white px-3 py-2 text-xs text-slate-800 focus:border-[#835132] focus:outline-none"
                      />
                    </label>
                    <div className="flex flex-wrap justify-end gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          if (!window.confirm("Từ chối yêu cầu chuyển kho này?")) return;
                          await decide(request.id, DECISION_STATUS.REJECTED);
                          setDetailId(null);
                        }}
                        className="rounded-lg border border-[#f3b4ae] bg-[#fff6f5] px-4 py-2 text-xs font-bold text-[#b42318] transition hover:bg-[#fde8e6] disabled:opacity-50"
                      >
                        Từ chối yêu cầu
                      </button>
                      <button
                        type="button"
                        disabled={busy || needPick}
                        title={needPick ? "Chọn ô kho chuyển đến trước khi duyệt" : undefined}
                        onClick={async () => {
                          await decide(request.id, DECISION_STATUS.APPROVED);
                          setDetailId(null);
                        }}
                        className="flex items-center gap-1.5 rounded-lg bg-[#059669] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#047857] disabled:opacity-50"
                      >
                        <CheckCircle2 size={14} />
                        {busy ? "Đang xử lý..." : "Duyệt yêu cầu"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>,
            document.body
          );
        })()}
    </div>
  );
}
