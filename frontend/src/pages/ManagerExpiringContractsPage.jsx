import { useLanguage } from "../context/LanguageContext";
import { useEffect, useLayoutEffect, useRef, useState, useMemo } from "react";
import { Link } from "react-router-dom";
import { Search, RefreshCw } from "lucide-react";
import { useManagerFacility } from "../context/ManagerFacilityContext";
import managerExpiringContractsService from "../api/managerExpiringContractsService";
import AssignInspectionModal from "../components/AssignInspectionModal";
import StaffAvatar from "../components/StaffAvatar";
import { formatVnd } from "../lib/utils";

function formatDate(dateStr) {
  if (!dateStr) return "—";
  const date = new Date(dateStr);
  return Number.isNaN(date.getTime()) ? dateStr : date.toLocaleDateString("vi-VN");
}

const MOVEOUT_TABS = [
  { key: "all", i18n: null, label: "Tất cả", color: "#282828" },
  { key: "unassigned", i18n: null, label: "Chờ phân công", color: "#2563eb" },
  { key: "waiting_bank_info", i18n: "moveout.waiting_bank", label: "Chờ khách nhập STK", color: "#d97706" },
  { key: "waiting_manager_payout", i18n: "moveout.waiting_payout", label: "Chờ chuyển khoản", color: "#9333ea" },
  { key: "waiting_penalty_payment", i18n: "moveout.waiting_penalty", label: "Chờ đóng phạt", color: "#e11d48" },
  { key: "refunded", i18n: "moveout.refunded", label: "Đã hoàn cọc", color: "#059669" },
];

export default function ManagerExpiringContractsPage() {
  const { t, translateStatus, formatCurrency } = useLanguage();
  const { facilityId, loading: facilityLoading } = useManagerFacility();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedAgreement, setSelectedAgreement] = useState(null);
  // Dòng đang được chọn (bấm vào dòng để làm nổi bật)
  const [activeRowId, setActiveRowId] = useState(null);
  // Vệt nâu đánh dấu dòng đang chọn: trượt mượt từ dòng cũ sang dòng mới
  const tableWrapRef = useRef(null);
  const [rowMark, setRowMark] = useState(null);
  useLayoutEffect(() => {
    const wrap = tableWrapRef.current;
    const measure = () => {
      if (!wrap || activeRowId == null) return setRowMark(null);
      const row = wrap.querySelector(`tr[data-row-id="${activeRowId}"]`);
      const table = wrap.querySelector("table");
      if (!row || !table) return setRowMark(null);
      const wr = wrap.getBoundingClientRect();
      const rr = row.getBoundingClientRect();
      setRowMark({ top: rr.top - wr.top, height: rr.height, width: table.offsetWidth });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [activeRowId, items, search, statusFilter]);

  const loadData = async () => {
    if (!facilityId) return;
    setLoading(true);
    setError("");

    try {
      const data = await managerExpiringContractsService.getExpiringCases({
        facilityId: Number(facilityId),
        search: search.trim() || undefined,
        status: statusFilter !== "all" ? statusFilter : undefined,
      });
      setItems(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err?.message || "Không thể tải danh sách hợp đồng hết hạn & trả kho.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // Chỉ tải lại khi đổi cơ sở; đổi tab chỉ lọc ngay trên trình duyệt (không tải lại trang)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facilityId]);

  // Đổi tab: giữ nguyên chiều cao bảng trong lúc cuộn mượt lên đầu trang để trang không bị giật
  const tableCardRef = useRef(null);
  const [holdHeight, setHoldHeight] = useState(null);
  const holdTimer = useRef(null);
  const selectTab = (key) => {
    if (key === statusFilter) return;
    const card = tableCardRef.current;
    if (card) setHoldHeight(card.offsetHeight);
    setStatusFilter(key);
    const release = () => setHoldHeight(null);
    clearTimeout(holdTimer.current);
    const lenis = window.__goboxLenis;
    if (lenis?.scrollTo) {
      lenis.scrollTo(0, { duration: 0.7, onComplete: release });
      holdTimer.current = setTimeout(release, 1200);
    } else {
      window.scrollTo({ top: 0, behavior: "smooth" });
      holdTimer.current = setTimeout(release, 700);
    }
  };
  useEffect(() => () => clearTimeout(holdTimer.current), []);

  // Client-side quick filter
  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (statusFilter !== "all") {
        if (statusFilter === "unassigned" && item.inspectionStatus !== "unassigned") return false;
        if (statusFilter === "inspecting" && item.postInspectionStatus !== "inspecting") return false;
        if (statusFilter === "waiting_bank_info" && item.postInspectionStatus !== "waiting_bank_info") return false;
        if (statusFilter === "waiting_manager_payout" && item.postInspectionStatus !== "waiting_manager_payout") return false;
        if (statusFilter === "waiting_penalty_payment" && item.postInspectionStatus !== "waiting_penalty_payment") return false;
        if (statusFilter === "refunded" && item.postInspectionStatus !== "refunded") return false;
      }
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        item.agreementNo?.toLowerCase().includes(q) ||
        item.customerName?.toLowerCase().includes(q) ||
        item.customerPhone?.toLowerCase().includes(q) ||
        item.unitCode?.toLowerCase().includes(q)
      );
    });
  }, [items, search, statusFilter]);

  // Counters
  const counts = useMemo(() => {
    return {
      all: items.length,
      unassigned: items.filter((i) => i.inspectionStatus === "unassigned").length,
      waiting_bank_info: items.filter((i) => i.postInspectionStatus === "waiting_bank_info").length,
      waiting_manager_payout: items.filter((i) => i.postInspectionStatus === "waiting_manager_payout").length,
      waiting_penalty_payment: items.filter((i) => i.postInspectionStatus === "waiting_penalty_payment").length,
      refunded: items.filter((i) => i.postInspectionStatus === "refunded").length,
    };
  }, [items]);

  // Khối màu của tab đang chọn
  const tabsRef = useRef(null);
  const [tabMark, setTabMark] = useState(null);
  useLayoutEffect(() => {
    const box = tabsRef.current;
    const measure = () => {
      const btn = box?.querySelector(`button[data-tab="${statusFilter}"]`);
      if (!btn) return setTabMark(null);
      const tab = MOVEOUT_TABS.find((x) => x.key === statusFilter);
      setTabMark({ left: btn.offsetLeft, top: btn.offsetTop, width: btn.offsetWidth, height: btn.offsetHeight, color: tab?.color || "#282828" });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [statusFilter, counts]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[28px] text-zinc-900 dark:text-zinc-100">
              assignment_returned
            </span>
            <h1 className="text-xl font-extrabold text-slate-900">
              {t("nav.expiring_moveout", "Hết hạn & Trả kho")}
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">

          </p>
        </div>

        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer shadow-xs disabled:opacity-50"
        >
          <RefreshCw size={14} className={loading ? "animate-spin text-blue-600" : ""} />
          <span>{t("common.refresh", "Làm mới")}</span>
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}

      {/* Main Table Card */}
      <div
        ref={tableCardRef}
        style={holdHeight ? { minHeight: holdHeight } : undefined}
        className="rounded-2xl border border-[#e3e0d8] bg-[#fffefa] shadow-[0_1px_2px_rgba(28,27,25,0.05),0_6px_16px_rgba(28,27,25,0.05)] overflow-hidden"
      >
        {/* Search & Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="relative w-full max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo mã hợp đồng, khách hàng, số điện thoại, kho..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/60 pl-9 pr-3 py-2 text-xs text-slate-900 outline-none focus:border-zinc-900 dark:border-zinc-100 focus:bg-white transition"
            />
          </div>

          {/* Tab trạng thái: khối màu trượt mượt sang tab được chọn và đổi màu theo tab */}
          <div ref={tabsRef} className="relative flex flex-wrap items-center gap-1.5 text-xs">
            <span
              aria-hidden="true"
              className={`pointer-events-none absolute z-[2] rounded-lg transition-[left,top,width,height,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${tabMark ? "opacity-100" : "opacity-0"}`}
              style={tabMark ? { left: tabMark.left, top: tabMark.top, width: tabMark.width, height: tabMark.height, backgroundColor: tabMark.color } : undefined}
            />
            {MOVEOUT_TABS.map((tab) => {
              const active = statusFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  data-tab={tab.key}
                  onClick={() => selectTab(tab.key)}
                  className={`rounded-lg px-3 py-1.5 font-semibold transition-colors cursor-pointer ${active ? "bg-slate-100" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
                >
                  <span className={`relative z-[3] transition-colors duration-300 ${active ? "text-white" : ""}`}>
                    {tab.i18n ? t(tab.i18n, tab.label) : tab.label} ({counts[tab.key] ?? 0})
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Table */}
        <div className="px-4 pb-4">
        <div ref={tableWrapRef} className="relative overflow-x-auto">
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute left-0 z-0 bg-[#f3e9db] shadow-[inset_4px_0_0_#835132] transition-[top,height,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              rowMark ? "opacity-100" : "opacity-0"
            }`}
            style={rowMark ? { top: rowMark.top, height: rowMark.height, width: rowMark.width } : { top: 0, height: 0, width: 0 }}
          />
          <table className="relative z-[1] w-full min-w-max whitespace-nowrap text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="px-3 py-2.5">Mã hợp đồng</th>
                <th className="px-3 py-2.5">Khách hàng</th>
                <th className="px-3 py-2.5">Số điện thoại</th>
                <th className="px-3 py-2.5">{t("manager.storage_unit", "Ô kho")}</th>
                <th className="px-3 py-2.5">{t("manager.expire_or_moveout_date", "Hạn / Yêu cầu trả")}</th>
                <th className="px-3 py-2.5 text-right">Tiền cọc</th>
                <th className="px-3 py-2.5">{t("manager.inspection_staff", "Nhân viên nghiệm thu")}</th>
                <th className="px-3 py-2.5 text-center">Tiến trình sau nghiệm thu</th>
                <th className="px-3 py-2.5 text-right">Số tiền quyết toán</th>
                <th className="px-3 py-2.5 text-right">{t("manager.actions", "Thao tác")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-700">
              {loading ? (
                <tr>
                  <td colSpan={10} className="px-4 py-12 text-center text-xs text-slate-400">
                    <span className="material-symbols-outlined animate-spin text-[28px] text-zinc-900 dark:text-zinc-100 block mb-2">
                      progress_activity
                    </span>
                    {t("manager.expiring_loading", "Đang tải danh sách hợp đồng hết hạn...")}
                  </td>
                </tr>
              ) : filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-12 text-center text-xs text-slate-400">
                    <span className="material-symbols-outlined text-[36px] text-slate-300 block mb-1">
                      inbox
                    </span>
                    {t("manager.expiring_empty", "Không tìm thấy hợp đồng nào phù hợp.")}
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => (
                  <tr
                    key={item.id}
                    data-row-id={item.id}
                    onClick={() => setActiveRowId((cur) => (cur === item.id ? null : item.id))}
                    aria-selected={activeRowId === item.id}
                    className={`cursor-pointer transition-colors ${activeRowId === item.id ? "" : "hover:bg-[#f7f5ef]/70"}`}
                  >
                    {/* Hợp đồng & Khách hàng */}
                    <td className="px-3 py-2.5 font-mono font-semibold text-slate-900">{item.agreementNo}</td>
                    <td className="px-3 py-2.5 text-[12.5px] text-[#1c1b19]">{item.customerName}</td>
                    <td className="px-3 py-2.5 text-[12.5px] text-[#4e493f]">{item.customerPhone || <span className="text-[#9a9389]">—</span>}</td>

                    {/* Ô kho */}
                    <td className="px-3 py-2.5">
                      <span className="font-mono font-semibold text-slate-900">{item.unitCode}</span>
                    </td>

                    {/* Hạn hợp đồng / Ngày trả */}
                    <td className="px-3 py-2.5">
                      <span className="text-[12px] text-[#1c1b19]">{formatDate(item.endDate)}</span>
                    </td>

                    {/* Tiền cọc */}
                    <td className="px-3 py-2.5 text-right">
                      <span className="text-xs font-bold text-[#91452f]">{formatVnd(item.depositAmount || 0)}</span>
                    </td>

                    {/* Nhân viên nghiệm thu */}
                    <td className="px-3 py-2.5">
                      {item.assignedStaffName ? (
                        <div className="flex items-center gap-2.5">
                          <StaffAvatar name={item.assignedStaffName} />
                          <span className="text-[13px] font-medium text-[#1c1b19]">{item.assignedStaffName}</span>
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                          <span className="material-symbols-outlined text-[12px]">person_off</span>
                          Chưa phân công
                        </span>
                      )}
                    </td>

                    {/* Tiến trình sau nghiệm thu: {t("moveout.refunded", "Đã hoàn cọc")} / Đang chờ khách nhập STK / Đang chờ khách đóng phạt */}
                    <td className="px-3 py-2.5 text-center">
                      {item.postInspectionStatus === "refunded" ? (
                        <div className="inline-flex flex-col items-center">
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 border border-emerald-300">
                            <span className="material-symbols-outlined text-[16px] text-emerald-600">task_alt</span>
                            {t("moveout.refunded", "Đã hoàn cọc")}
                          </span>
                        </div>
                      ) : item.postInspectionStatus === "waiting_manager_payout" ? (
                        <div className="inline-flex flex-col items-center">
                          <span className="inline-flex items-center gap-1 rounded-full bg-purple-50 px-3 py-1 text-xs font-bold text-purple-800 border border-purple-300">
                            <span className="material-symbols-outlined text-[16px] text-purple-600">payments</span>
                            Chờ quản lý chuyển khoản
                          </span>
                        </div>
                      ) : item.postInspectionStatus === "waiting_bank_info" ? (
                        <div className="inline-flex flex-col items-center">
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-800 border border-amber-300">
                            <span className="material-symbols-outlined text-[16px] text-amber-600">account_balance</span>
                            Đang chờ khách nhập STK
                          </span>
                        </div>
                      ) : item.postInspectionStatus === "waiting_penalty_payment" ? (
                        <div className="inline-flex flex-col items-center">
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-3 py-1 text-xs font-bold text-rose-700 border border-rose-300">
                            <span className="material-symbols-outlined text-[16px] text-rose-600">gavel</span>
                            Đang chờ khách đóng phạt
                          </span>
                        </div>
                      ) : item.postInspectionStatus === "inspecting" ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 border border-blue-200">
                          <span className="material-symbols-outlined text-[14px]">pending_actions</span>
                          Đang kiểm tra kho
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600">
                          <span className="material-symbols-outlined text-[14px]">hourglass_empty</span>
                          Chờ nghiệm thu
                        </span>
                      )}
                    </td>

                    {/* Số tiền quyết toán: hoàn cọc cho khách hoặc thu thêm của khách */}
                    <td className="px-3 py-2.5 text-right">
                      {item.postInspectionStatus === "waiting_penalty_payment" && item.penaltyAmount > 0 ? (
                        <span className="font-bold text-[#b42318]">{formatVnd(item.penaltyAmount)}</span>
                      ) : item.postInspectionStatus === "refunded" ? (
                        <span className="font-bold text-[#05603a]">{formatVnd(item.refundAmount || item.depositAmount)}</span>
                      ) : ["waiting_manager_payout", "waiting_bank_info"].includes(item.postInspectionStatus) ? (
                        <span className="font-bold text-[#1c1b19]">{formatVnd(item.refundAmount || item.depositAmount)}</span>
                      ) : (
                        <span className="text-[#9a9389]">—</span>
                      )}
                    </td>

                    {/* Hành động: Nút “Phân công kiểm tra kho” */}
                    <td className="px-3 py-2.5 text-right">
                      <div className="flex items-center justify-end gap-2">
                        {item.postInspectionStatus === "refunded" || item.status === "completed" ? (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 border border-emerald-200">
                            <span className="material-symbols-outlined text-[15px]">check_circle</span>
                            <span>Đã hoàn tất</span>
                          </span>
                        ) : item.postInspectionStatus === "waiting_manager_payout" ? (
                          <Link
                            to="/manager/refund-approvals"
                            className="inline-flex items-center gap-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white px-3 py-1.5 text-xs font-bold shadow-xs transition cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[15px]">send_money</span>
                            <span>Duyệt chuyển tiền</span>
                          </Link>
                        ) : item.inspectionStatus === "completed" || item.inspectionStatus === "inspected" ? (
                          <button
                            type="button"
                            disabled
                            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 text-slate-500 px-3 py-1.5 text-xs font-bold border border-slate-200 cursor-not-allowed"
                          >
                            <span className="material-symbols-outlined text-[15px]">verified</span>
                            <span>Đã nghiệm thu</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setSelectedAgreement(item)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 text-white hover:bg-blue-700 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition cursor-pointer"
                          >
                            <span className="material-symbols-outlined text-[15px]">fact_check</span>
                            <span>{item.assignedStaffId ? "Phân công lại" : "Phân công kiểm tra kho"}</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        </div>
      </div>

      {/* Modal Phân công kiểm tra kho */}
      {selectedAgreement && (
        <AssignInspectionModal
          isOpen={Boolean(selectedAgreement)}
          agreement={selectedAgreement}
          facilityId={facilityId || selectedAgreement?.facilityId}
          onClose={() => setSelectedAgreement(null)}
          onSuccess={() => {
            setSelectedAgreement(null);
            loadData();
          }}
        />
      )}
    </div>
  );
}
