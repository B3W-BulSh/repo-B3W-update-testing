import { useState, useEffect, useMemo, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { createPortal } from "react-dom";
import { useManagerFacility } from "../context/ManagerFacilityContext";
import { useLanguage } from "../context/LanguageContext";
import { useSignalR } from "../context/SignalRContext";
import ProtectedImage, { openProtectedFile } from "../components/ProtectedImage";
import managerTicketService from "../api/managerTicketService";
import AssignStaffModal from "../components/AssignStaffModal";
import EmergencyReassignModal from "../components/EmergencyReassignModal";
import StaffTicketReply from "../components/StaffTicketReply";
import ManagerTicketChargeSection from "../components/ManagerTicketChargeSection";
import ManagerCreateTicketModal from "../components/ManagerCreateTicketModal";
import { TabMark, useSmoothTabSwitch, useTabMark } from "../components/SmoothTabs";
import { RowHighlight, useRowHighlight } from "../components/RowHighlight";

// Helper: Tách mã ô kho và hậu tố trạng thái (vd: "A-901-OCCUPIED" -> "A-901" kèm badge "Đang thuê")
function formatUnitCodeDisplay(rawCode) {
  if (!rawCode) return { code: "—", badge: null };
  const str = String(rawCode).trim();
  const match = str.match(/^(.*?)(?:-(PENDING-INSPECT|OCCUPIED|AVAILABLE|MAINTENANCE|CLEANING))$/i);
  if (match) {
    const code = match[1];
    const suffix = match[2].toUpperCase();
    let badgeLabel = suffix;
    let badgeClass = "bg-slate-100 text-slate-700 border-slate-200";
    if (suffix === "PENDING-INSPECT") {
      badgeLabel = "Chờ kiểm tra";
      badgeClass = "bg-amber-100 text-amber-800 border-amber-300";
    } else if (suffix === "OCCUPIED") {
      badgeLabel = "Đang thuê";
      badgeClass = "bg-blue-100 text-blue-800 border-blue-300";
    } else if (suffix === "AVAILABLE") {
      badgeLabel = "Khả dụng";
      badgeClass = "bg-emerald-100 text-emerald-800 border-emerald-300";
    } else if (suffix === "MAINTENANCE") {
      badgeLabel = "Bảo trì";
      badgeClass = "bg-rose-100 text-rose-800 border-rose-300";
    } else if (suffix === "CLEANING") {
      badgeLabel = "Đang dọn dẹp";
      badgeClass = "bg-sky-100 text-sky-800 border-sky-300";
    }
    return { code, badge: { label: badgeLabel, className: badgeClass } };
  }
  return { code: str, badge: null };
}

// Helper: Phân tích trạng thái duy nhất của Ticket để tránh hiển thị nhiều badge mâu thuẫn
function getTicketStage(ticket) {
  const rawStatus = String(ticket.status || "").toLowerCase();
  const isClosed = rawStatus === "closed" || rawStatus === "cancelled";
  const isResolved =
    !isClosed &&
    (rawStatus === "resolved" ||
      rawStatus === "completed" ||
      ticket.reportResult === "Resolved");
  const isSevere =
    !isClosed &&
    !isResolved &&
    (ticket.reportResult === "Severe_Need_Relocation" ||
      rawStatus.includes("severe") ||
      rawStatus.includes("relocation"));
  const isAssigned =
    !isClosed &&
    !isResolved &&
    !isSevere &&
    (rawStatus === "assigned" ||
      rawStatus === "in_progress" ||
      Boolean(ticket.assignedEmployeeId || ticket.assignedEmployeeName));
  const isPendingReview = !isClosed && !isResolved && !isSevere && !isAssigned;

  return {
    isClosed,
    isResolved,
    isSevere,
    isAssigned,
    isPendingReview,
  };
}

// Helper: Trọng số sắp xếp ưu tiên hiển thị công việc (Hư hỏng nặng -> Chờ duyệt -> Đang xử lý -> Xong -> Đóng)
function getTicketPriorityScore(ticket) {
  const stage = getTicketStage(ticket);
  if (stage.isSevere) return 1;
  if (stage.isPendingReview) return 2;
  if (stage.isAssigned) return 3;
  if (stage.isResolved) return 4;
  if (stage.isClosed) return 5;
  return 6;
}

// Helper: Tìm tên nhân viên phụ trách từ thuộc tính hoặc nội dung báo cáo
function resolveAssignedStaffName(ticket) {
  if (ticket.assignedEmployeeName) return ticket.assignedEmployeeName;
  const text = `${ticket.resolution || ""} ${ticket.reportNote || ""} ${ticket.notes || ""} ${ticket.description || ""}`;
  const match = text.match(/\[(?:Staff Inspection Report -|Báo cáo Staff)\s*([^\]]+)\]/i);
  if (match) return match[1].trim();
  return null;
}

const TICKET_TAB_COLORS = {
  "": "#282828",
  pending_manager_review: "#d97706",
  in_progress: "#2563eb",
  severe_need_relocation: "#e11d48",
  resolved: "#059669",
  closed: "#57534e",
};

export default function ManagerTicketsPage() {
  const { t, translateStatus, formatDate } = useLanguage();
  const { facilityId } = useManagerFacility();
  const { subscribe, joinFacility, recentEvent } = useSignalR();
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("");
  // Nhận từ khoá từ ô tìm kiếm chung trên header (?q=...)
  const [searchParams] = useSearchParams();
  const urlQuery = searchParams.get("q") || "";
  const [searchQuery, setSearchQuery] = useState(urlQuery);
  const [debouncedSearch, setDebouncedSearch] = useState(urlQuery);
  useEffect(() => {
    if (urlQuery) setSearchQuery(urlQuery);
  }, [urlQuery]);
  const [error, setError] = useState("");
  // Không hiện thông báo thành công (thao tác đã thấy ngay trên danh sách)
  const [, setToastMsg] = useState("");
  const [closingTicketId, setClosingTicketId] = useState(null);

  // Modals state
  const [assigningTicket, setAssigningTicket] = useState(null);
  const [emergencyTicket, setEmergencyTicket] = useState(null);
  const [showCreateModal, setShowCreateModal] = useState(false);

  const requestId = useRef(0);

  const statusFilters = useMemo(
    () => [
      { key: "", label: t("tickets.tab_all", "Tất cả") },
      { key: "pending_manager_review", label: t("tickets.tab_pending", "Chờ Manager duyệt") },
      { key: "in_progress", label: "Đang xử lý" },
      { key: "severe_need_relocation", label: t("tickets.tab_severe", "Hư hỏng nặng (Đổi kho)") },
      { key: "resolved", label: t("tickets.tab_resolved", "Đã xử lý xong") },
      { key: "closed", label: t("tickets.tab_closed", "Đã đóng") },
    ],
    [t]
  );

  // Tab: khối màu trượt + đổi tab không tải lại, cuộn mượt lên đầu trang
  const [tabsRef, tabMark] = useTabMark(statusFilter || "all", [tickets]);
  const { holdRef, holdStyle, switchTab } = useSmoothTabSwitch();

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const loadTickets = async () => {
    if (!facilityId) return;
    const cur = ++requestId.current;
    setLoading(true);
    setError("");

    try {
      const data = await managerTicketService.getTickets({
        facilityId,
        search: debouncedSearch.trim() || undefined,
      });

      if (cur === requestId.current) {
        setTickets(Array.isArray(data) ? data : (Array.isArray(data?.items) ? data.items : []));
      }
    } catch (err) {
      if (cur === requestId.current) {
        setError(err.message || t("common.no_data", "Không thể tải danh sách ticket cơ sở."));
      }
    } finally {
      if (cur === requestId.current) setLoading(false);
    }
  };

  useEffect(() => {
    loadTickets();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facilityId, debouncedSearch]);

  // Join facility group and listen to SignalR updates
  useEffect(() => {
    if (facilityId) {
      joinFacility(facilityId);
    }
    const unsub = subscribe("TicketUpdated", () => {
      loadTickets();
    });
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facilityId]);

  useEffect(() => {
    if (!recentEvent) return;
    if (recentEvent.type === "ticket" || recentEvent.type === "task") {
      loadTickets();
    }
  }, [recentEvent]);

  // Client-side filtering & sorting
  const filteredTickets = useMemo(() => {
    let list = [...tickets];

    if (debouncedSearch.trim()) {
      const q = debouncedSearch.trim().toLowerCase();
      list = list.filter(
        (t) =>
          String(t.ticketNo || t.id).toLowerCase().includes(q) ||
          (t.subject || "").toLowerCase().includes(q) ||
          (t.description || "").toLowerCase().includes(q) ||
          (t.unitCode || "").toLowerCase().includes(q) ||
          (t.customerName || "").toLowerCase().includes(q) ||
          (t.agreementNo || "").toLowerCase().includes(q)
      );
    }

    if (statusFilter) {
      list = list.filter((t) => {
        const stage = getTicketStage(t);
        if (statusFilter === "pending_manager_review") return stage.isPendingReview;
        if (statusFilter === "in_progress") return stage.isAssigned;
        if (statusFilter === "severe_need_relocation") return stage.isSevere;
        if (statusFilter === "resolved") return stage.isResolved;
        if (statusFilter === "closed") return stage.isClosed;
        return true;
      });
    }

    // Sắp xếp ưu tiên: Vé cần hành động lên đầu, vé Đã xong/Đã đóng đẩy xuống cuối
    list.sort((a, b) => {
      const scoreA = getTicketPriorityScore(a);
      const scoreB = getTicketPriorityScore(b);
      if (scoreA !== scoreB) {
        return scoreA - scoreB;
      }
      const dateA = new Date(a.createdAt || 0).getTime();
      const dateB = new Date(b.createdAt || 0).getTime();
      return dateB - dateA;
    });

    return list;
  }, [tickets, debouncedSearch, statusFilter]);
  const ticketRows = useRowHighlight([filteredTickets]);

  function handleAssignSuccess(assignedStaff) {
    setAssigningTicket(null);
    setToastMsg(`Giao việc thành công cho ${assignedStaff?.fullName || "nhân viên"}.`);
    loadTickets();
  }

  function handleEmergencyReassignSuccess(reassignData) {
    setToastMsg(
      `Đã đổi kho khẩn cấp sang kho ${reassignData.newUnitCode || "mới"} thành công (Chi phí: 0 VNĐ).`
    );
    loadTickets();
  }

  async function handleCloseTicket(ticketId) {
    if (!ticketId || closingTicketId) return;
    setClosingTicketId(ticketId);
    setError("");
    try {
      await managerTicketService.closeTicket(ticketId);
      setToastMsg(`Đã đóng Ticket #${ticketId} thành công.`);
      loadTickets();
    } catch (err) {
      setError(err.message || "Không thể đóng ticket.");
    } finally {
      setClosingTicketId(null);
    }
  }


  // ---- Thẻ ticket gọn + bảng chi tiết (nhấp đúp vào thẻ) ----
  const [detailId, setDetailId] = useState(null);
  const detailTicket = detailId == null ? null : tickets.find((x) => x.id === detailId) || null;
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

  const renderStatusBadge = (stage) => (
    <>
              {stage.isClosed && (
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-bold text-slate-700 border border-slate-300">
                  <span className="material-symbols-outlined text-[12px] text-slate-500">lock</span>
                  <span>{t("status.closed", "Đã đóng")}</span>
                </span>
              )}

              {stage.isResolved && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800 border border-emerald-300">
                  <span className="material-symbols-outlined text-[12px] text-emerald-600">check_circle</span>
                  <span>{t("status.resolved", "Đã xử lý xong (Hoàn thành)")}</span>
                </span>
              )}

              {stage.isSevere && (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-[10px] font-bold text-rose-800 border border-rose-300 animate-pulse">
                  <span className="material-symbols-outlined text-[12px] text-rose-600">warning</span>
                  <span>{t("status.severe_need_relocation", "Hư hỏng nặng (Cần đổi kho)")}</span>
                </span>
              )}

              {stage.isAssigned && (
                <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2.5 py-0.5 text-[10px] font-bold text-blue-800 border border-blue-300">
                  <span className="material-symbols-outlined text-[12px] text-blue-600">pending</span>
                  <span>{t("status.in_progress", "Đang xử lý")}</span>
                </span>
              )}

              {stage.isPendingReview && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[10px] font-bold text-amber-900 border border-amber-300 animate-pulse">
                  <span className="material-symbols-outlined text-[12px] text-amber-700">schedule</span>
                  <span>{t("status.pending_manager_review", "Chờ Manager duyệt")}</span>
                </span>
              )}
    </>
  );

  const renderActions = (ticket, stage, staffName, inline = false) => (
    <div className={`flex flex-wrap items-center gap-2 ${inline ? "justify-end" : "justify-between"}`} onDoubleClick={(e) => e.stopPropagation()}>
            {stage.isClosed ? (
              <div className="text-xs text-slate-500 font-semibold italic flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[16px] text-slate-400">lock</span>
                <span>{t("tickets.closed_no_action", "Ticket đã đóng")}</span>
              </div>
            ) : stage.isResolved ? (
              <>
                <div className="text-xs text-emerald-800 font-bold flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[18px] text-emerald-600">task_alt</span>
                  <span>{t("tickets.resolved_notice", "Sự cố đã hoàn tất xử lý")}</span>
                </div>

                <button
                  type="button"
                  disabled={closingTicketId === ticket.id}
                  onClick={() => handleCloseTicket(ticket.id)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 px-3 py-1.5 text-xs font-bold transition shadow-2xs cursor-pointer disabled:opacity-50"
                  title="Đóng Ticket lưu trữ hồ sơ"
                >
                  <span className="material-symbols-outlined text-[16px] text-slate-500">check</span>
                  <span>{closingTicketId === ticket.id ? "Đang đóng..." : "Đóng Ticket (Close)"}</span>
                </button>
              </>
            ) : (
              <>
                {/* Nút Giao việc / Đổi Staff */}
                <button
                  type="button"
                  onClick={() => { setDetailId(null); setAssigningTicket(ticket); }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition shadow-xs cursor-pointer ${
                    stage.isPendingReview
                      ? "bg-zinc-900 text-white hover:bg-zinc-800 text-white"
                      : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px]">assignment_ind</span>
                  <span>
                    {ticket.assignedEmployeeId || staffName
                      ? t("common.assign_staff_change", "Đổi Staff khác")
                      : t("common.assign_staff", "Giao việc cho Staff")}
                  </span>
                </button>

                {/* NÚT LÀM NỔI BẬT: Đổi kho khẩn cấp (0đ) khi Severe_Need_Relocation */}
                {stage.isSevere && (
                  <button
                    type="button"
                    onClick={() => { setDetailId(null); setEmergencyTicket(ticket); }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-700 hover:to-red-700 px-4 py-2 text-xs font-extrabold text-white shadow-md hover:shadow-lg transition transform hover:-translate-y-0.5 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]">swap_horiz</span>
                    <span>{t("common.emergency_reassign", "Đổi kho khẩn cấp (0đ)")}</span>
                  </button>
                )}
              </>
            )}
    </div>
  );

  const renderDetailBody = (ticket, stage, staffName, formattedUnit) => (
    <>
      <p className="mt-1 text-xs text-slate-600 leading-relaxed whitespace-pre-wrap">
        {ticket.description || t("common.no_data", "Không có mô tả chi tiết.")}
      </p>
            {/* Meta info */}
            <dl className="mt-3 grid grid-cols-2 gap-2 text-xs border-t border-slate-100 pt-2.5">
              <div>
                <dt className="text-[11px] text-slate-400">{t("common.customer", "Khách hàng")}</dt>
                <dd className="font-semibold text-slate-800 truncate">{ticket.customerName || "—"}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-400">{t("common.phone", "Số điện thoại")}</dt>
                <dd className="font-semibold text-slate-800 truncate">{ticket.customerPhone || "—"}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-400">{t("tickets.current_unit", "Ô kho hiện tại")}</dt>
                <dd className="font-bold text-slate-900 truncate flex items-center gap-1.5">
                  <span>{ticket.unitCode ? `Kho ${formattedUnit.code}` : "—"}</span>
                  {formattedUnit.badge && (
                    <span className={`px-1.5 py-0.2 rounded text-[10px] font-semibold border ${formattedUnit.badge.className}`}>
                      {formattedUnit.badge.label}
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-400">{t("common.agreement", "Hợp đồng")}</dt>
                <dd className="font-mono text-slate-700 truncate">{ticket.agreementNo || `#${ticket.id}`}</dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-400">{t("tickets.assigned_staff", "Nhân viên phụ trách")}</dt>
                <dd className="font-semibold text-slate-800 truncate">
                  {staffName ? (
                    <span className="text-blue-700 font-bold">
                      {staffName}
                      {stage.isResolved || stage.isClosed ? (
                        <span className="ml-1 text-[11px] text-emerald-700 font-semibold">(Đã xử lý)</span>
                      ) : (
                        <span className="ml-1 text-[11px] text-blue-600 font-normal">(Đang phụ trách)</span>
                      )}
                    </span>
                  ) : stage.isResolved || stage.isClosed ? (
                    <span className="text-emerald-700 font-medium italic">{t("status.auto_completed", "Tự động hoàn tất")}</span>
                  ) : (
                    <span className="text-amber-700 font-bold italic">{t("tickets.not_assigned", "Chưa giao Staff")}</span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-400">{t("tickets.created_at", "Thời gian tạo")}</dt>
                <dd className="text-slate-600 truncate">{formatDate(ticket.createdAt)}</dd>
              </div>
            </dl>

            {/* BÁO CÁO TỪ STAFF (NẾU ĐÃ CÓ BÁO CÁO) */}
            {stage.isSevere && (
              <div className="mt-3 rounded-xl bg-rose-50 border-2 border-rose-400 p-3 text-xs text-rose-950 space-y-1.5 shadow-2xs">
                <div className="flex items-center gap-1.5 font-extrabold text-rose-800 text-sm">
                  <span className="material-symbols-outlined text-[18px] text-rose-600">error</span>
                  <span>BÁO CÁO TỪ STAFF: HƯ HỎNG NẶNG (Severe_Need_Relocation)</span>
                </div>
                <p className="text-slate-800">
                  {ticket.reportNote || ticket.notes || "Kho bị sự cố nghiêm trọng không thể khắc phục tại chỗ. Yêu cầu Quản lý cơ sở đổi sang ô kho tương đương cho khách."}
                </p>
                <div className="text-[11px] font-bold text-rose-700 pt-0.5">
                  → Cần xử lý: Bấm nút &ldquo;Đổi kho khẩn cấp (0đ)&rdquo; bên dưới để cấp ô kho mới và sinh mã PIN/QR cho khách.
                </div>
              </div>
            )}

            {stage.isResolved && (
              <div className="mt-3 rounded-xl bg-emerald-50 border border-emerald-200 p-2.5 text-xs text-emerald-950 space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-emerald-800">
                  <span className="material-symbols-outlined text-[16px] text-emerald-600">done_all</span>
                  <span>Báo cáo Staff: Đã sửa / dọn dẹp xong (Resolved)</span>
                </div>
                <p className="text-slate-700">{ticket.reportNote || ticket.resolution || "Sự cố đã được khắc phục hoàn tất."}</p>
              </div>
            )}

            {/* Ảnh nghiệm thu / hiện trường nếu có */}
            {Array.isArray(ticket.evidenceUrls) && ticket.evidenceUrls.length > 0 && (
              <div className="mt-2.5">
                <span className="text-[11px] font-bold text-slate-500 uppercase block mb-1">
                  Ảnh hiện trường từ Staff ({ticket.evidenceUrls.length}):
                </span>
                <div className="flex flex-wrap gap-2">
                  {ticket.evidenceUrls.map((url, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => openProtectedFile(url)}
                      className="h-12 w-12 rounded-lg border border-slate-200 overflow-hidden block hover:opacity-80 transition cursor-pointer"
                    >
                      <ProtectedImage src={url} alt={`Evidence ${i + 1}`} className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              </div>
            )}
    </>
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-slate-900">
              {t("tickets.title", "Điều phối Ticket sự cố & Đổi kho khẩn cấp")}
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadTickets}
            disabled={loading}
            className="rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 transition cursor-pointer"
          >
            {loading ? t("common.loading", "Đang tải...") : t("common.refresh", "Làm mới")}
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-bold text-rose-800">
          <span className="material-symbols-outlined text-rose-600 text-[18px]">error</span>
          <span>{error}</span>
        </div>
      )}

      {/* Filter bar — cùng kiểu với trang Chuyển ô kho: tab trạng thái bên trái, ô tìm kiếm bên phải */}
      {/* Một khung chung: thanh tab + tìm kiếm ở trên, danh sách ticket bên dưới */}
      <div
        ref={holdRef}
        style={holdStyle}
        className="overflow-hidden rounded-2xl border border-[#c8c1b6] bg-[#fffefa] shadow-[0_1px_2px_rgba(28,27,25,0.06),0_8px_24px_rgba(28,27,25,0.07)]"
      >
      <div className="flex items-center justify-between gap-3 border-b border-[#d6d1c6] bg-[#ebe8e0] px-4 py-3">
        {/* Tab luôn nằm một hàng; thiếu chỗ thì kéo ngang, ô tìm kiếm không bị rớt xuống dòng */}
        <div ref={tabsRef} className="relative flex min-w-0 flex-1 flex-nowrap items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <TabMark mark={tabMark} color={TICKET_TAB_COLORS[statusFilter] || "#282828"} />
          {statusFilters.map((pill) => {
            const isSelected = statusFilter === pill.key;
            const count = pill.key
              ? tickets.filter((tk) => {
                  const st = getTicketStage(tk);
                  if (pill.key === "pending_manager_review") return st.isPendingReview;
                  if (pill.key === "in_progress") return st.isAssigned;
                  if (pill.key === "severe_need_relocation") return st.isSevere;
                  if (pill.key === "resolved") return st.isResolved;
                  if (pill.key === "closed") return st.isClosed;
                  return false;
                }).length
              : tickets.length;
            const badge =
              pill.key === "pending_manager_review"
                ? isSelected ? "bg-white text-amber-700" : "bg-amber-100 text-amber-800"
                : pill.key === "severe_need_relocation"
                ? isSelected ? "bg-white text-rose-700" : "bg-rose-100 text-rose-700"
                : null;
            return (
              <button
                key={pill.key || "all"}
                type="button"
                data-tab={pill.key || "all"}
                onClick={() => isSelected || switchTab(() => setStatusFilter(pill.key))}
                className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-2 text-[13px] font-bold transition-colors cursor-pointer ${
                  isSelected ? "" : "text-[#4e493f] hover:bg-[#fffefa]/70 hover:text-[#1c1b19]"
                }`}
              >
                <span className={`relative z-[3] flex items-center gap-1.5 transition-colors duration-300 ${isSelected ? "text-white" : ""}`}>
                  <span>{pill.label}</span>
                  {badge ? (
                    count > 0 && <span className={`rounded-full px-1.5 py-0.2 text-[10px] font-extrabold ${badge}`}>{count}</span>
                  ) : (
                    <span>({count})</span>
                  )}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative shrink-0 w-[260px] min-w-[240px]">
          <span className="material-symbols-outlined pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[16px] text-slate-400">search</span>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm theo mã ticket, tên, kho, HĐ..."
            className="w-full rounded-lg border border-[#d6d1c6] bg-[#fffefa] py-2 pl-8 pr-3 text-xs text-slate-800 placeholder-slate-400 focus:border-[#835132] focus:outline-none"
          />
        </div>
      </div>

      {/* Tickets List */}
      <section aria-label="Manager tickets list">
        {loading ? (
          <p className="p-8 text-center text-xs text-slate-400">{t("common.loading", "Đang tải danh sách ticket...")}</p>
        ) : filteredTickets.length === 0 ? (
          <div className="p-12 text-center text-slate-500 space-y-2">
            <span className="material-symbols-outlined text-4xl text-slate-300">inbox</span>
            <p className="font-semibold text-slate-700">{t("common.no_data", "Không có ticket nào cần xử lý.")}</p>
            <p className="text-xs text-slate-400">
              {t("tickets.desc_empty", "Các sự cố do khách hàng báo lên hoặc yêu cầu đổi kho sẽ hiển thị tại đây.")}
            </p>
          </div>
        ) : (
          <div ref={ticketRows.wrapRef} onClick={ticketRows.onClick} className="relative divide-y divide-[#e3e0d8]">
            <RowHighlight rect={ticketRows.rect} />
            {filteredTickets.map((ticket) => {
              const stage = getTicketStage(ticket);
              const staffName = resolveAssignedStaffName(ticket);
              const formattedUnit = formatUnitCodeDisplay(ticket.unitCode);

              return (
                <article
                  key={ticket.id}
                  data-row-id={ticket.id}
                  onDoubleClick={() => setDetailId(ticket.id)}
                  title="Nhấp đúp để xem chi tiết"
                  className={`cursor-pointer select-none px-5 py-4 transition-colors hover:bg-[#f7f5ef] flex flex-wrap items-center gap-x-4 gap-y-3 ${
                    stage.isSevere
                      ? "shadow-[inset_4px_0_0_#e11d48]"
                      : stage.isPendingReview
                      ? "shadow-[inset_4px_0_0_#f59e0b]"
                      : stage.isClosed && !statusFilter
                      ? "opacity-60 grayscale hover:opacity-100 hover:grayscale-0"
                      : ""
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-zinc-900 dark:text-zinc-100">{ticket.ticketNo || `#${ticket.id}`}</span>
                      {renderStatusBadge(stage)}
                    </div>
                    <h2 className="mt-1.5 truncate text-sm font-bold text-slate-900">
                      {ticket.subject || t("tickets.subject_default", "Sự cố phản ánh từ khách hàng")}
                    </h2>
                    <p className="mt-0.5 truncate text-[11px] text-slate-500">
                      {[ticket.unitCode ? `Kho ${formattedUnit.code}` : "", staffName || ""].filter(Boolean).join(" · ")}
                      <span className="text-slate-400">{ticket.unitCode || staffName ? " · " : ""}Nhấp đúp để xem chi tiết</span>
                    </p>
                  </div>
                  <div className="ml-auto shrink-0">{renderActions(ticket, stage, staffName, true)}</div>
                </article>
              );
            })}
          </div>
        )}
      </section>
      </div>

      {/* BẢNG CHI TIẾT TICKET (nhấp đúp vào thẻ) */}
      {detailTicket && (() => {
        const ticket = detailTicket;
        const stage = getTicketStage(ticket);
        const staffName = resolveAssignedStaffName(ticket);
        const formattedUnit = formatUnitCodeDisplay(ticket.unitCode);
        // Gắn thẳng vào <body> để phủ cả màn hình (khung trang có hiệu ứng transform làm lệch "fixed")
        return createPortal(
          <div
            className="fixed inset-0 z-[1000] flex items-center justify-center bg-[#1c1b19]/55 p-4"
            onClick={(e) => e.target === e.currentTarget && setDetailId(null)}
            role="dialog"
            aria-modal="true"
            aria-label={`Chi tiết ${ticket.ticketNo || ticket.id}`}
          >
            <div data-lenis-prevent className="relative max-h-[88vh] w-full max-w-2xl overflow-y-auto overscroll-contain rounded-2xl border border-[#d6d1c6] bg-[#fffefa] p-5 shadow-2xl">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3 pr-8">
                <div className="flex items-center gap-2">
                  <span className="text-base font-bold text-zinc-900">{ticket.ticketNo || `#${ticket.id}`}</span>
                  {renderStatusBadge(stage)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailId(null)}
                aria-label="Đóng"
                className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full text-slate-500 transition hover:bg-[#f1f0ea] hover:text-slate-900"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
              <h2 className="mt-3 text-[15px] font-bold text-slate-900">
                {ticket.subject || t("tickets.subject_default", "Sự cố phản ánh từ khách hàng")}
              </h2>
              {renderDetailBody(ticket, stage, staffName, formattedUnit)}
              <div className="mt-4 border-t border-slate-100 pt-3">{renderActions(ticket, stage, staffName)}</div>
              <details open className="group mt-3 overflow-hidden rounded-xl border border-slate-200 bg-slate-50/50">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-3 py-2 text-[11px] font-bold text-slate-700 hover:bg-slate-100 [&::-webkit-details-marker]:hidden">
                  <span>{t("tickets.chat_fees", "Trao đổi tin nhắn nội bộ & Phụ phí")}</span>
                  <span className="text-[10px] text-slate-500 transition-transform duration-200 group-open:rotate-180">▼</span>
                </summary>
            <div className="border-t border-slate-200 bg-white p-3 space-y-4">
              {/* Lịch sử trao đổi & Gửi phản hồi / ghi chú */}
              <StaffTicketReply
                ticketId={ticket.id}
                readOnly={stage.isResolved || stage.isClosed}
              />

              {/* Khung tóm tắt Phụ phí & Nút Duyệt/Từ chối cho Manager */}
              <ManagerTicketChargeSection
                ticketId={ticket.id}
                isClosedOrResolved={stage.isResolved || stage.isClosed}
              />
            </div>
              </details>
            </div>
          </div>,
          document.body
        );
      })()}

      {/* MODAL 1: GIAO VIỆC CHO STAFF */}
      {assigningTicket && (
        <AssignStaffModal
          ticket={assigningTicket}
          facilityId={facilityId}
          isOpen={Boolean(assigningTicket)}
          onClose={() => setAssigningTicket(null)}
          onSuccess={handleAssignSuccess}
        />
      )}

      {/* MODAL 2: ĐỔI KHO KHẨN CẤP (0 VNĐ) */}
      {emergencyTicket && (
        <EmergencyReassignModal
          ticket={emergencyTicket}
          facilityId={facilityId}
          isOpen={Boolean(emergencyTicket)}
          onClose={() => setEmergencyTicket(null)}
          onSuccess={handleEmergencyReassignSuccess}
        />
      )}

      {/* MODAL 3: TẠO SỰ CỐ / TICKET MỚI */}
      {showCreateModal && (
        <ManagerCreateTicketModal
          isOpen={showCreateModal}
          facilityId={facilityId}
          onClose={() => setShowCreateModal(false)}
          onSuccess={() => {
            loadTickets();
            setToastMsg("Tạo sự cố / ticket mới thành công!");
            setTimeout(() => setToastMsg(""), 4000);
          }}
        />
      )}
    </div>
  );
}
