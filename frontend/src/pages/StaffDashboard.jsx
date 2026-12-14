import { getUnitStatistics } from "../domain/usecases/unitStatistics";
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Activity, CalendarClock, ChevronRight, ClipboardCheck, PackageCheck, RefreshCw, Ticket } from "lucide-react";

const CARD_CLASS =
  "rounded-lg border border-[#d2cfc6] bg-[#fffefa] shadow-[0_1px_3px_rgba(40,40,40,0.06)] dark:border-zinc-800 dark:bg-zinc-900";

import AdminSidebar from "../components/AdminSidebar";

import AdminTopbar from "../components/AdminTopbar";

import "../styles/admin.css";

import "../styles/admin-reference.css";

import "../styles/admin-tasks.css";

import StaffWeeklyTimetable from "../components/StaffWeeklyTimetable";

import staffShiftService from "../api/staffShiftService";

import { SHIFT_KIND_INFO, classifyShift, dayKey, formatShiftTime, shiftStatus, utcDayKey } from "../domain/usecases/staffWeekTimetable";

import StaffReservationLookup from "../components/StaffReservationLookup";

import StaffMoveOutTab from "../components/StaffMoveOutTab";
import StaffAccessEventsPanel from "../components/StaffAccessEventsPanel";

import StaffFacilityUnits from "../components/StaffFacilityUnits";

import StaffTaskStatus from "../components/StaffTaskStatus";

import StaffAssignedTicketModal from "../components/StaffAssignedTicketModal";
import StaffProfilePanel from "../components/StaffProfilePanel";
import SelectDropdown from "../components/ui/select-dropdown";



import { hasCapability, CAPABILITIES } from "../constants/roles";

import { useAuth } from "../hooks/useAuth";

import staffFacilityService from "../api/staffFacilityService";

import staffReservationService from "../api/staffReservationService";

import staffSupportService from "../api/staffSupportService";

import staffTaskService from "../api/staffTaskService";
import staffMoveOutService from "../api/staffMoveOutService";

import facilityService from "../api/facilityService";

import { RESERVATION_STATUS } from "../constants/rentalConstants";

import { TICKET_STATUS } from "../constants/ticketConstants";

import { useSignalR } from "../context/SignalRContext";

import { useLanguage } from "../context/LanguageContext";



function getTaskTypeLabel(type, isVi) {

  switch (type?.toLowerCase()) {

    case "support":

      return isVi ? "Hỗ trợ" : "Support";

    case "inspection":

      return isVi ? "Kiểm tra" : "Inspection";

    case "maintenance":

      return isVi ? "Bảo trì" : "Maintenance";

    case "check_in":

      return isVi ? "Nhận kho" : "Check-in";

    case "check_out":

      return isVi ? "Trả kho" : "Check-out";

    case "other":

      return isVi ? "Khác" : "Other";

    default:

      return type ? type.replaceAll("_", " ") : "";

  }

}



export default function StaffDashboard({ initialTab = "overview" }) {

  const { user, logout } = useAuth();

  const { t, translateStatus, lang } = useLanguage();

  const { subscribe, joinFacility, recentEvent } = useSignalR();



  const storageKey = user?.id ? `staff_selected_facility_id_${user.id}` : "staff_selected_facility_id";



  // Cơ sở vận hành đang chọn — được xác định từ API /staff/my-facility (phân công thật của nhân viên),

  // chỉ dùng giá trị lưu ở localStorage nếu đã từng được xác định trước đó trong phiên này.

  const [selectedFacilityId, setSelectedFacilityId] = useState(

    () => localStorage.getItem(storageKey) || null

  );

  const [myFacilityInfo, setMyFacilityInfo] = useState(null);

  // Mục đang mở lấy từ URL (?tab=...) để menu trái dùng link như trang Quản lý.
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const STAFF_TABS = ["overview", "checkin", "moveout", "shifts", "units", "access", "profile"];
  const tabParam = searchParams.get("tab");
  const baseTab = initialTab === "overdue" ? "checkin" : initialTab;
  const activeTab = STAFF_TABS.includes(tabParam) ? tabParam : baseTab;
  const tabPath = (tab) => (tab === "overview" ? "/staff/dashboard" : `/staff/dashboard?tab=${tab}`);
  const setActiveTab = (tab) => navigate(tabPath(tab));
  const [overviewTab, setOverviewTab] = useState(() => (tabParam === "issues" ? "incidents" : "tasks"));
  const [incidentFilter, setIncidentFilter] = useState("all");
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try {
      return localStorage.getItem("staff_sidebar_collapsed") === "1";
    } catch {
      return false;
    }
  });
  const toggleSidebarCollapsed = () =>
    setSidebarCollapsed((prev) => {
      try {
        localStorage.setItem("staff_sidebar_collapsed", prev ? "0" : "1");
      } catch {
        // Bỏ qua nếu trình duyệt chặn localStorage.
      }
      return !prev;
    }); // 'overview' | 'checkin' | 'moveout' | 'units' | 'shifts' | 'issues' | 'access'



  // Dynamic Metrics State

  const [facilities, setFacilities] = useState([]);

  const [units, setUnits] = useState([]);

  const [reservations, setReservations] = useState([]);

  const [tasks, setTasks] = useState([]);

  const [supportTickets, setSupportTickets] = useState([]);

  const [selectedTicket, setSelectedTicket] = useState(null);

  const [loadingMetrics, setLoadingMetrics] = useState(true);



  const [moveOuts, setMoveOuts] = useState([]);



  // Single unified filter for Tasks inside Issues tab: 'all' | 'active' | 'done' | 'support' | 'inspection'

  const [taskFilter, setTaskFilter] = useState("all");



  const requestId = useRef(0);

  // Lịch làm việc của nhân viên (dùng cho trang Lịch làm việc, lời chào và menu trái)
  const [myShifts, setMyShifts] = useState([]);
  const [shiftsLoading, setShiftsLoading] = useState(true);
  const [shiftsError, setShiftsError] = useState("");

  const loadMyShifts = async () => {
    setShiftsLoading(true);
    setShiftsError("");
    try {
      const data = await staffShiftService.getMyShifts(selectedFacilityId ? { facilityId: selectedFacilityId } : {});
      setMyShifts(Array.isArray(data) ? data : []);
    } catch (err) {
      setShiftsError(err?.message || (lang === "en" ? "Unable to load the work schedule." : "Không thể tải lịch làm việc."));
    } finally {
      setShiftsLoading(false);
    }
  };

  useEffect(() => {
    loadMyShifts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFacilityId]);



  // Fetch all real-time operational data from backend

  const loadDashboardData = async (facilityId = selectedFacilityId) => {

    const currentRequest = ++requestId.current;

    setLoadingMetrics(true);



    try {

            const [unitsRes, rsvRes, tasksRes, ticketsRes, facilitiesRes, moveOutsRes] = await Promise.allSettled([
        staffFacilityService.getUnits(Number(facilityId)),
        staffReservationService.lookup("", facilityId, "all"),
        staffTaskService.getTasks(facilityId),
        staffSupportService.getTickets({ facilityId: Number(facilityId) }),
        facilityService.getFacilities(),
        staffMoveOutService.getMoveOuts({ facilityId: Number(facilityId) }),
      ]);



      if (currentRequest !== requestId.current) return;



      if (unitsRes.status === "fulfilled") setUnits(unitsRes.value || []);

      if (rsvRes.status === "fulfilled") setReservations(rsvRes.value || []);

      if (tasksRes.status === "fulfilled") setTasks(tasksRes.value || []);

      if (ticketsRes.status === "fulfilled") setSupportTickets(ticketsRes.value || []);

      if (facilitiesRes.status === "fulfilled") setFacilities(facilitiesRes.value || []);
      if (moveOutsRes?.status === "fulfilled") setMoveOuts(moveOutsRes.value || []);

    } catch (err) {

      console.error("Failed to load dashboard metrics:", err);

    } finally {

      if (currentRequest === requestId.current) {

        setLoadingMetrics(false);

      }

    }

  };



  // Xác định cơ sở nhân viên thực sự được phân công và đồng bộ cache theo user

  useEffect(() => {

    let cancelled = false;

    staffFacilityService

      .getMyFacility()

      .then((info) => {

        if (cancelled || !info?.facilityId) return;

        setMyFacilityInfo(info);

        const assignedId = String(info.facilityId);

        setSelectedFacilityId((current) => {

          if (current !== assignedId) {

            localStorage.setItem(storageKey, assignedId);

            return assignedId;

          }

          return current;

        });

      })

      .catch((err) => {

        console.error("Failed to resolve staff's assigned facility:", err);

      });

    return () => {

      cancelled = true;

    };

  }, [user?.id, storageKey]);



  useEffect(() => {
    if (!selectedFacilityId) return;
    const facId = Number(selectedFacilityId);
    if (Number.isFinite(facId) && facId > 0) {
      joinFacility(facId);
    }
    loadDashboardData(selectedFacilityId);

    return () => {
      requestId.current++;
    };
  }, [selectedFacilityId, joinFacility]);

  // Real-time synchronization via SignalR
  useEffect(() => {
    if (!recentEvent) return;
    const t = recentEvent.type;
    if (t === "ticket" || t === "task" || t === "notification" || t === "unit" || t === "reservation_confirmed") {
      loadDashboardData(selectedFacilityId);
    }
    // #100: FM assigning a shift sends TaskAssigned; refresh the work schedule as the old StaffShiftSchedule did.
    if (t === "task") loadMyShifts();
  }, [recentEvent, selectedFacilityId]);



  useEffect(() => {

    const unsubTicket = subscribe("TicketUpdated", () => {

      loadDashboardData(selectedFacilityId);

    });

    const unsubTask = subscribe("TaskAssigned", () => {

      loadDashboardData(selectedFacilityId);

    });

    return () => {

      unsubTicket();

      unsubTask();

    };

  }, [subscribe, selectedFacilityId]);



  // Derived real KPI statistics

  const { totalUnits, vacantUnits, occupiedUnits, pendingUnits, cleaningUnits, maintenanceUnits, occupancyRate } = getUnitStatistics(units);

  // Khử trùng lặp nhiệm vụ: Mỗi TicketId / TicketNo chỉ hiển thị DUY NHẤT 1 bản ghi nhiệm vụ

  const dedupedTasks = useMemo(() => {

    const map = new Map();

    for (const task of tasks) {
      // Phân loại: Nghiệm thu trả kho thuộc về quy trình Trả kho, KHÔNG đưa vào tab Sự cố
      if (
        task.taskType === "inspection" ||
        task.title?.includes("Nghiệm thu trả kho") ||
        task.title?.toLowerCase().includes("nghiệm thu")
      ) {
        continue;
      }

      let key = `task_${task.id}`;

      if (task.ticketId) {
        key = `ticket_${task.ticketId}`;
      } else if (task.title && task.title.startsWith("[Sự cố #")) {
        const match = task.title.match(/\[Sự cố #([^\]]+)\]/);
        if (match) key = `ticket_${match[1]}`;
      }



      if (!map.has(key)) {

        map.set(key, task);

      } else {

        const existing = map.get(key);

        const existingTime = new Date(existing.updatedAt || existing.createdAt || 0).getTime();

        const curTime = new Date(task.updatedAt || task.createdAt || 0).getTime();

        const existingDone = existing.status === "done" || existing.status === "completed";

        const curDone = task.status === "done" || task.status === "completed";

        if (curDone && !existingDone) {

          map.set(key, task);

        } else if (!existingDone && curTime > existingTime) {

          map.set(key, task);

        }

      }

    }

    return Array.from(map.values());

  }, [tasks]);



  const totalTasks = dedupedTasks.length;

  const completedTasks = dedupedTasks.filter(

    (t) => t.status === "completed" || t.status === "done"

  ).length;

  const pendingTasks = Math.max(0, totalTasks - completedTasks);



  const confirmedReservations = reservations.filter((r) => {
    const st = String(r.status || "").toLowerCase();
    return st === RESERVATION_STATUS.CONFIRMED || st === RESERVATION_STATUS.PENDING;
  }).length;

  const pendingMoveOutsCount = useMemo(() => {
    return moveOuts.filter(
      (m) => m.status !== "completed" && m.status !== "cancelled"
    ).length;
  }, [moveOuts]);



  // Bộ lọc: chỉ hiển thị Ticket do Manager phân công cho Staff đang đăng nhập (khử trùng lặp theo ticket.id)

  const myAssignedTickets = useMemo(() => {

    const uid = user?.id || user?.userId || user?.employeeId;

    const staffName = (user?.fullName || user?.name || "").trim().toLowerCase();

    const seen = new Set();

    const list = [];



    for (const t of supportTickets) {

      if (seen.has(t.id)) continue;

      let matched = false;

      if (t.isAssignedToMe) matched = true;

      else if (uid && (t.assignedEmployeeId === uid || t.assignedToId === uid || String(t.assignedEmployeeId) === String(uid))) matched = true;

      else if (user?.employeeId && (t.assignedEmployeeId === user.employeeId || String(t.assignedEmployeeId) === String(user.employeeId))) matched = true;

      else if (staffName && t.assignedEmployeeName && t.assignedEmployeeName.trim().toLowerCase() === staffName) matched = true;

      else if (!t.assignedEmployeeId) matched = true;



      if (matched) {

        seen.add(t.id);

        list.push(t);

      }

    }

    return list;

  }, [supportTickets, user]);



  const activeTickets = useMemo(() => {

    return myAssignedTickets.filter((t) =>

      t.status !== "resolved" && t.status !== "closed" && t.status !== "completed"

    );

  }, [myAssignedTickets]);



  const completedTickets = useMemo(() => {

    return myAssignedTickets.filter((t) =>

      t.status === "resolved" || t.status === "closed" || t.status === "completed"

    );

  }, [myAssignedTickets]);



  const openTickets = activeTickets;

  // Số đếm trên tab Sự cố hiển thị số lượng nhiệm vụ cần xử lý thực tế

  const openIssuesCount = pendingTasks;



  const staffFacility = useMemo(() => {

    if (myFacilityInfo?.facilityId) {

      return {

        id: myFacilityInfo.facilityId,

        facilityCode: myFacilityInfo.facilityCode,

        facilityName: myFacilityInfo.facilityName,

        address: myFacilityInfo.address || myFacilityInfo.city || "",

      };

    }

    const fId = dedupedTasks[0]?.facilityId || user?.facilityId || selectedFacilityId || 1;

    return (

      facilities.find((f) => String(f.id) === String(fId)) || {

        id: fId,

        facilityCode: `FAC-${fId}`,

        facilityName: `Facility #${fId}`,

        address: "Ho Chi Minh City",

      }

    );

  }, [myFacilityInfo, facilities, dedupedTasks, user, selectedFacilityId]);



  // Single unified task filters list (All, To Do, Done, Support, Inspection)

  const taskFilterItems = useMemo(() => {

    const isVi = lang === "vi";

    const items = [

      { id: "all", label: isVi ? "Tất cả" : "All Tasks", count: totalTasks },

      { id: "active", label: isVi ? "Cần làm" : "To Do", count: pendingTasks },

      { id: "done", label: isVi ? "Đã xong" : "Done", count: completedTasks },

    ];



    const distinctTypes = [...new Set(dedupedTasks.map((task) => task.taskType).filter(Boolean))];

    for (const type of distinctTypes) {

      items.push({

        id: type,

        label: getTaskTypeLabel(type, isVi),

        count: dedupedTasks.filter((task) => task.taskType === type).length,

      });

    }



    return items;

  }, [lang, totalTasks, pendingTasks, completedTasks, dedupedTasks]);



  const filteredTasks = useMemo(() => {

    if (taskFilter === "all") return dedupedTasks;

    if (taskFilter === "active") {

      return dedupedTasks.filter((task) => task.status !== "done" && task.status !== "completed");

    }

    if (taskFilter === "done") {

      return dedupedTasks.filter((task) => task.status === "done" || task.status === "completed");

    }

    return dedupedTasks.filter((task) => task.taskType === taskFilter);

  }, [dedupedTasks, taskFilter]);



  const handleUpdateTask = (updated) => {

    setTasks((current) =>

      current.map((task) => {

        if (task.id === updated.id) return updated;

        if (task.ticketId && updated.ticketId && task.ticketId === updated.ticketId) {

          return { ...task, status: updated.status, progressPercent: updated.progressPercent };
        }
        if (task.title && updated.title && task.title.includes("Nghiệm thu trả kho") && task.title === updated.title) {
          return { ...task, status: updated.status, progressPercent: updated.progressPercent };
        }

        return task;

      })

    );

    if (selectedFacilityId) {

      staffSupportService

        .getTickets({ facilityId: Number(selectedFacilityId) })

        .then((res) => {

          if (Array.isArray(res)) setSupportTickets(res);

        })

        .catch(() => {});

    }

  };



  // ---- Bố cục mới (menu trái kiểu FAP) ----
  const L = (vi, en) => (lang === "en" ? en : vi);

  const selectTab = (tab) => {
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const displayName = user?.fullName || user?.name || user?.email?.split("@")[0] || L("Nhân viên", "Staff");

  const todayKeyStr = dayKey(new Date());

  const shiftSummaryText = useMemo(() => {
    if (shiftsLoading) return L("Đang tải lịch làm việc...", "Loading your schedule...");
    const sorted = [...myShifts].sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt));
    const kindName = (s) => {
      const info = SHIFT_KIND_INFO[classifyShift(s)];
      return L(info.vi, info.en);
    };
    const range = (s) => `${formatShiftTime(s.startsAt)} – ${formatShiftTime(s.endsAt)}`;
    const dateLabel = (s) => {
      const d = new Date(s.startsAt);
      return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    };
    const today = sorted.filter((s) => utcDayKey(s.startsAt) === todayKeyStr);
    if (today.length > 0) {
      const s = today[0];
      const status = shiftStatus(s);
      if (status === "current") return L(`Bạn đang trong ${kindName(s).toLowerCase()} (${range(s)}).`, `You are on the ${kindName(s).toLowerCase()} (${range(s)}).`);
      return L(`Hôm nay bạn có ${kindName(s).toLowerCase()}, ${range(s)}.`, `Today you have the ${kindName(s).toLowerCase()}, ${range(s)}.`);
    }
    const next = sorted.find((s) => shiftStatus(s) === "upcoming");
    if (next) return L(`Hôm nay bạn không có ca trực. Ca tiếp theo: ${kindName(next)} ngày ${dateLabel(next)}, ${range(next)}.`, `No shift today. Next: ${kindName(next)} on ${dateLabel(next)}, ${range(next)}.`);
    const last = [...sorted].reverse().find((s) => shiftStatus(s) === "past");
    if (last) return L(`Hôm nay bạn không có ca trực. Ca gần nhất: ${kindName(last)} ngày ${dateLabel(last)}, ${range(last)}.`, `No shift today. Last: ${kindName(last)} on ${dateLabel(last)}, ${range(last)}.`);
    return L("Hôm nay bạn không có ca trực.", "You have no shift today.");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myShifts, shiftsLoading, lang, todayKeyStr]);


  const filteredIncidents = useMemo(() => {
    if (incidentFilter === "active") return activeTickets;
    if (incidentFilter === "done") return completedTickets;
    return myAssignedTickets;
  }, [incidentFilter, myAssignedTickets, activeTickets, completedTickets]);

  const kpiCards = [
    { id: "checkin", tab: "checkin", icon: ClipboardCheck, label: L("Chờ bàn giao", "Awaiting handover"), value: confirmedReservations, valueClass: "!text-[#835132]", sub: L("đơn được Quản lý giao", "assigned by your manager") },
    { id: "moveout", tab: "moveout", icon: PackageCheck, label: L("Nghiệm thu trả kho", "Move-out inspections"), value: pendingMoveOutsCount, valueClass: "!text-[#91452f]", sub: L("ô chờ kiểm tra", "units to inspect") },
    { id: "tasks", tab: null, overviewTab: "tasks", icon: Ticket, label: L("Nhiệm vụ trong ca", "Shift tasks"), value: pendingTasks, valueClass: "", sub: L(`cần làm / ${totalTasks} nhiệm vụ`, `to do / ${totalTasks} tasks`) },
    { id: "units", tab: "units", icon: Activity, label: L("Tỷ lệ lấp đầy", "Occupancy rate"), value: `${occupancyRate}%`, valueClass: "", showBar: true, sub: L(`${vacantUnits} / ${totalUnits} ô còn trống`, `${vacantUnits} / ${totalUnits} units available`) },
  ];

  const pageTitles = {
    checkin: L("Nhận kho & Bàn giao", "Check-in & Handover"),
    moveout: L("Trả kho & Nghiệm thu", "Move-out inspection"),
    units: L("Ô kho & Mặt bằng", "Units & Floorplan"),
    access: L("Nhật ký ra vào", "Access log"),
    profile: L("Hồ sơ cá nhân", "My Profile"),
  };

  const staffNav = [
    {
      id: "staff-main",
      label: "",
      items: [
        { id: "overview", label: L("Tổng quan", "Overview"), icon: "dashboard", to: tabPath("overview") },
        { id: "checkin", label: L("Nhận kho & Bàn giao", "Check-in & Handover"), icon: "how_to_reg", to: tabPath("checkin"), badge: confirmedReservations },
        { id: "moveout", label: L("Trả kho & Nghiệm thu", "Move-out inspection"), icon: "assignment_return", to: tabPath("moveout"), badge: pendingMoveOutsCount },
        { id: "shifts", label: L("Lịch làm việc", "Work schedule"), icon: "calendar_month", to: tabPath("shifts") },
        { id: "units", label: L("Ô kho & Mặt bằng", "Units & Floorplan"), icon: "grid_view", to: tabPath("units") },
        { id: "access", label: L("Nhật ký ra vào", "Access log"), icon: "history", to: tabPath("access") },
      ],
    },
  ];

  const staffProfile = {
    name: user?.fullName || user?.name || "",
    email: user?.email || "",
    avatarUrl: user?.avatarUrl,
    role: L("Nhân viên vận hành", "Operations Staff"),
  };

  const topbarTitle = activeTab === "overview" ? L("Tổng quan", "Overview") : activeTab === "shifts" ? L("Lịch làm việc", "Work schedule") : pageTitles[activeTab];

  const checkInModule = (
    <StaffReservationLookup
      key={selectedFacilityId}
      bare
      reservations={reservations}
      facilityId={selectedFacilityId ? Number(selectedFacilityId) : null}
      onCheckInComplete={() => selectedFacilityId && loadDashboardData(selectedFacilityId)}
    />
  );

  return (
    <div className="admin-shell relative flex min-h-screen bg-white dark:bg-zinc-950 text-[#0b1c30] dark:text-zinc-100">
      {/* Cùng khung giao diện với trang Quản lý: menu tối bên trái + thanh trên cùng */}
      <AdminSidebar
        navGroups={staffNav}
        activeId={activeTab}
        isOpen={mobileSidebarOpen}
        onClose={() => setMobileSidebarOpen(false)}
        homePath="/staff/dashboard"
        profilePath="/staff/dashboard?tab=profile"
        collapsible
        collapsed={sidebarCollapsed}
        onToggleCollapse={toggleSidebarCollapsed}
      />

      <div className="flex min-w-0 flex-1 flex-col w-full">
        <AdminTopbar
          profile={staffProfile}
          pageTitle={topbarTitle}
          logout={logout}
          profilePath="/staff/dashboard?tab=profile"
          onToggleMobileSidebar={() => setMobileSidebarOpen((prev) => !prev)}
        />

        <div className="flex flex-wrap items-center gap-2 border-b border-[#deddd7] dark:border-zinc-800 bg-[#fdfcf7] dark:bg-zinc-900 px-4 py-2.5 lg:px-8">
          <span className="text-xs font-semibold text-[#655e54] dark:text-zinc-400">{L("Cơ sở:", "Facility:")}</span>
          <div className="inline-flex items-center gap-2 rounded-md border border-[#d2cfc6] dark:border-zinc-700 bg-[#f7f5ef] dark:bg-zinc-800 px-2.5 py-1 text-xs font-semibold text-[#282828] dark:text-zinc-100">
            <span>
              {staffFacility?.facilityCode || "—"} — {staffFacility?.facilityName || L("Chưa xác định cơ sở", "Facility not set")}
            </span>
            <span className="rounded bg-[#f1f0ea] dark:bg-zinc-700 px-1.5 py-0.5 text-[10px] font-medium text-[#4e493f] dark:text-zinc-300">
              {L("Đã phân công", "Assigned")}
            </span>
          </div>
        </div>

        <main id="admin-content" className="admin-content min-w-0 flex-1 w-full px-4 py-6 lg:px-8 lg:py-8">
          {activeTab === "overview" && (
            <div className="space-y-4 gb-page-in">
              <div className="mb-4 flex flex-wrap items-end gap-3">
                <div className="min-w-0">
                  <h1 className="m-0 text-[22px] font-bold leading-tight tracking-tight text-[#1c1b19] dark:text-zinc-100">
                    {L(`Chào mừng trở lại, ${displayName}!`, `Welcome back, ${displayName}!`)}
                  </h1>
                  <p className="mt-1 text-[12.5px] text-[#4e493f] dark:text-zinc-400">
                    {L("Đây là tình hình hoạt động của cơ sở hôm nay.", "Here's what's happening at your facility today.")}
                    {shiftSummaryText ? <span className="ml-1.5 text-[#655e54] dark:text-zinc-400">· {shiftSummaryText}</span> : null}
                  </p>
                </div>
                <div className="ml-auto flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (selectedFacilityId) loadDashboardData(selectedFacilityId);
                      loadMyShifts();
                    }}
                    disabled={loadingMetrics && shiftsLoading}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#d2cfc6] bg-[#fffefa] px-3 py-2 text-xs font-semibold text-[#282828] transition hover:bg-[#f1f0ea] disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                  >
                    <RefreshCw size={14} className={loadingMetrics ? "animate-spin" : ""} aria-hidden="true" />
                    {loadingMetrics ? t("common.loading", "Đang tải...") : t("common.refresh", "Làm mới")}
                  </button>
                  <button
                    type="button"
                    onClick={() => selectTab("shifts")}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[#282828] px-3.5 py-2 text-xs font-semibold text-[#fffefa] transition hover:bg-[#4e493f]"
                  >
                    <CalendarClock size={15} aria-hidden="true" />
                    {L("Xem lịch làm việc", "View work schedule")}
                  </button>
                </div>
              </div>

              <section aria-label={L("Số liệu hôm nay", "Today's numbers")} className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {kpiCards.map((card) => {
                  const Icon = card.icon;
                  return (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() => {
                        if (card.tab) selectTab(card.tab);
                        else if (card.overviewTab) setOverviewTab(card.overviewTab);
                      }}
                      className={`${CARD_CLASS} group relative block p-4 text-left transition hover:border-[#9a9389]`}
                    >
                      <ChevronRight size={18} className="absolute right-3 top-3.5 text-[#9a9389] transition group-hover:translate-x-0.5" aria-hidden="true" />
                      <div className="flex items-center gap-1.5 pr-5 text-[11px] font-bold uppercase tracking-wide text-[#3d3a35] dark:text-zinc-400">
                        <Icon size={15} strokeWidth={1.8} aria-hidden="true" />
                        {card.label}
                      </div>
                      <div className={`mt-1.5 text-[22px] font-bold leading-tight tracking-tight text-[#1c1b19] dark:text-zinc-100 ${card.valueClass || ""}`}>
                        {loadingMetrics ? "..." : card.value}
                      </div>
                      <div className="mt-1 text-xs text-[#4e493f] dark:text-zinc-400">{card.sub}</div>
                      {card.showBar && (
                        <div className="relative mt-2.5 h-1.5 rounded-full bg-[#f1f0ea] dark:bg-zinc-800">
                          <div
                            className="h-full rounded-full bg-[#282828] dark:bg-zinc-200"
                            style={{ width: `${Math.max(0, Math.min(100, Number(occupancyRate) || 0))}%` }}
                          />
                        </div>
                      )}
                    </button>
                  );
                })}
              </section>

              <section className={`${CARD_CLASS} flex flex-col overflow-hidden`} aria-label={L("Nhiệm vụ và sự cố hôm nay", "Today's tasks and incidents")}>
                <div role="tablist" aria-label={L("Phân mục tổng quan", "Overview sections")} className="flex shrink-0 flex-wrap gap-6 border-b border-[#c8c1b6] bg-[#f7f5ef] px-5 dark:border-zinc-800 dark:bg-zinc-800/50">
                  {[
                    { key: "tasks", label: L("Nhiệm vụ", "Tasks"), count: totalTasks },
                    { key: "incidents", label: L("Sự cố", "Incidents"), count: myAssignedTickets.length },
                  ].map((item) => {
                    const on = overviewTab === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        role="tab"
                        aria-selected={on}
                        onClick={() => setOverviewTab(item.key)}
                        className={`flex items-center gap-1.5 whitespace-nowrap border-b-2 pb-3 pt-3 text-xs font-bold uppercase tracking-wide transition-colors cursor-pointer ${
                          on
                            ? "border-[#835132] text-[#835132]"
                            : "border-transparent text-[#4e493f] hover:text-[#1c1b19] dark:text-zinc-400 dark:hover:text-zinc-100"
                        }`}
                      >
                        {item.label}
                        <span
                          className={`min-w-[18px] rounded-full px-1.5 py-px text-[10.5px] tracking-normal transition-colors ${
                            on ? "bg-[#835132] text-[#fffefa]" : "bg-[#ebe8e0] text-[#3d3a35] dark:bg-zinc-700 dark:text-zinc-200"
                          }`}
                        >
                          {item.count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div role="tabpanel" className="p-5 space-y-3">
                  {overviewTab === "tasks" && (
                    <>
                      <div className="w-full sm:w-56">
                        <SelectDropdown
                          value={taskFilter}
                          onChange={(e) => setTaskFilter(e?.target?.value ?? e)}
                          className="w-full"
                        >
                          {taskFilterItems.map((item) => (
                            <option key={item.id} value={item.id}>
                              {`${item.label} (${item.count})`}
                            </option>
                          ))}
                        </SelectDropdown>
                      </div>

                      {filteredTasks.length === 0 ? (
                        <div className="rounded-md border border-dashed border-[#d2cfc6] px-3 py-6 text-center text-xs text-[#655e54]">
                          {t("common.no_data", "Không có dữ liệu")}
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {filteredTasks.map((task) => {
                            const isDone = task.status === "done" || task.status === "completed";
                            const isSevere = task.status === "blocked";
                            const isInProgress = task.status === "in_progress";
                            const tckMatch = (task.title || "").match(/#(TCK-[A-Z0-9-]+)/i);
                            const linkedTicket = supportTickets.find(
                              (tk) =>
                                (task.ticketId && tk.id === task.ticketId) ||
                                (tckMatch &&
                                  tk.ticketNo &&
                                  tk.ticketNo.toUpperCase() === tckMatch[1].toUpperCase())
                            );

                            return (
                              <div
                                key={task.id}
                                className={`p-3.5 rounded-lg border transition-all space-y-2.5 ${
                                  isDone
                                    ? "border-emerald-200 bg-emerald-50/25"
                                    : isSevere
                                    ? "border-rose-200 bg-rose-50/25"
                                    : "border-[#d2cfc6] bg-[#f7f5ef]/70"
                                }`}
                              >
                                <div className="flex justify-between items-start gap-2">
                                  <div>
                                    <div className="flex flex-wrap items-center gap-2">
                                      <strong className="text-xs font-bold text-[#1c1b19] dark:text-zinc-100">
                                        {task.title || `Task #${task.id}`}
                                      </strong>
                                      {task.taskType && (
                                        <span className="rounded bg-[#f1f0ea] px-1.5 py-0.5 text-[10.5px] font-semibold text-[#4e493f]">
                                          {getTaskTypeLabel(task.taskType, lang !== "en")}
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex items-center gap-1.5 text-[11px] text-[#655e54] mt-0.5">
                                      <span>{task.facilityCode || "HCM-TD"}</span>
                                      <span>•</span>
                                      {isDone ? (
                                        <span className="font-semibold text-emerald-700">✓ {L("Đã khắc phục xong", "Resolved")}</span>
                                      ) : isSevere ? (
                                        <span className="font-semibold text-rose-600">⚠ {L("Hư hỏng nặng - Đổi kho", "Severe damage - unit swap")}</span>
                                      ) : isInProgress ? (
                                        <span className="font-semibold text-blue-700">{L("Đang kiểm tra / Xử lý", "Checking / In progress")}</span>
                                      ) : (
                                        <span className="font-semibold text-amber-700">{L("Chưa bắt đầu", "Not started")}</span>
                                      )}
                                    </div>
                                  </div>
                                  <span
                                    className={`text-xs font-bold ${
                                      isDone
                                        ? "text-emerald-700"
                                        : isSevere
                                        ? "text-rose-600"
                                        : "text-[#1c1b19] dark:text-zinc-100"
                                    }`}
                                  >
                                    {task.progressPercent ?? 0}%
                                  </span>
                                </div>

                                <div className="space-y-2">
                                  <StaffTaskStatus task={task} onUpdated={handleUpdateTask} />
                                  {linkedTicket && (
                                    <div className="flex justify-end pt-1">
                                      <button
                                        type="button"
                                        onClick={() => setSelectedTicket(linkedTicket)}
                                        className="inline-flex items-center gap-1.5 rounded-md border border-[#d6b36a] bg-[#fef0c7] px-3 py-1.5 text-xs font-semibold text-[#93370d] hover:bg-[#fde3a7] transition cursor-pointer"
                                      >
                                        <span className="material-symbols-outlined text-[15px]">receipt_long</span>
                                        <span>{L("Xử lý Ticket & Đề xuất phụ phí", "Handle ticket & propose fee")}</span>
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </>
                  )}

                  {overviewTab === "incidents" && (
                    <>
                      <div className="w-full sm:w-56">
                        <SelectDropdown
                          value={incidentFilter}
                          onChange={(e) => setIncidentFilter(e?.target?.value ?? e)}
                          className="w-full"
                        >
                          <option value="all">{`${L("Tất cả", "All")} (${myAssignedTickets.length})`}</option>
                          <option value="active">{`${L("Đang xử lý", "In progress")} (${activeTickets.length})`}</option>
                          <option value="done">{`${L("Đã xong", "Resolved")} (${completedTickets.length})`}</option>
                        </SelectDropdown>
                      </div>

                      {filteredIncidents.length === 0 ? (
                        <div className="rounded-md border border-dashed border-[#d2cfc6] px-3 py-6 text-center text-xs text-[#655e54]">
                          {L("Không có sự cố nào phù hợp.", "No incidents found.")}
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {filteredIncidents.map((tk) => {
                            const isUrgent = tk.priority === "urgent" || tk.priority === "high";
                            const isResolved = tk.status === "resolved" || tk.status === "closed" || tk.status === "completed";
                            return (
                              <div
                                key={tk.id}
                                className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border border-l-4 px-3.5 py-2.5 text-xs ${
                                  isResolved
                                    ? "border-[#b7e1cd] border-l-[#027a48] bg-[#f4fbf7]"
                                    : isUrgent
                                    ? "border-[#f3b4ae] border-l-[#d92d20] bg-[#fff6f5]"
                                    : "border-[#ecd6a3] border-l-[#dc6803] bg-[#fffbf0]"
                                }`}
                              >
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-bold text-[#1c1b19]">#{tk.ticketNo}</span>
                                    <span className="rounded bg-[#f1f0ea] px-1.5 py-0.5 text-[10.5px] font-semibold uppercase text-[#4e493f]">
                                      {tk.category || "issue"}
                                    </span>
                                    <span className="text-[11px] font-semibold text-[#655e54]">
                                      {tk.status}
                                    </span>
                                  </div>
                                  <div className="font-semibold text-[#1c1b19]">{tk.subject}</div>
                                  <div className="text-[11px] text-[#4e493f]">
                                    {tk.unitCode ? `${L("Ô kho", "Unit")} ${tk.unitCode} • ` : ""}
                                    {tk.customerName || L("Khách hàng", "Customer")}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => setSelectedTicket(tk)}
                                  className="shrink-0 rounded-md bg-[#282828] px-3 py-1.5 text-xs font-semibold text-[#fffefa] hover:bg-[#4e493f] transition cursor-pointer"
                                >
                                  {L("Xử lý Ticket & Đề xuất phụ phí", "Handle ticket & propose fee")}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </section>
            </div>
          )}

          {activeTab !== "overview" && (
            <div className="gb-page-in">
              {activeTab !== "shifts" && (
                <h1 className="mb-4 text-[22px] font-bold leading-tight tracking-tight text-[#1c1b19] dark:text-zinc-100">
                  {pageTitles[activeTab]}
                </h1>
              )}
              <section className={`${CARD_CLASS} ${activeTab === "profile" ? "p-0 overflow-hidden" : "p-5 space-y-4"}`}>
                {activeTab === "checkin" && checkInModule}
                {activeTab === "moveout" && <StaffMoveOutTab facilityId={selectedFacilityId} />}
                {activeTab === "units" && <StaffFacilityUnits initialFacilityId={selectedFacilityId} />}
                {activeTab === "access" && <StaffAccessEventsPanel facilityId={selectedFacilityId} />}
                {activeTab === "profile" && <StaffProfilePanel />}
                {activeTab === "shifts" && (
                  <StaffWeeklyTimetable
                    shifts={myShifts}
                    tasks={tasks}
                    reservations={reservations}
                    moveOuts={moveOuts}
                    tickets={myAssignedTickets}
                    loading={shiftsLoading || loadingMetrics}
                    error={shiftsError}
                    onReload={() => {
                      loadMyShifts();
                      if (selectedFacilityId) loadDashboardData(selectedFacilityId);
                    }}
                    onNavigateTab={(tab) => setActiveTab(tab)}
                    onOpenTicket={(tk) => setSelectedTicket(tk)}
                  />
                )}
              </section>
            </div>
          )}
        </main>
      </div>

      {/* Ticket Detail & Propose Charge Modal */}
      <StaffAssignedTicketModal
        ticket={selectedTicket}
        isOpen={Boolean(selectedTicket)}
        onClose={() => setSelectedTicket(null)}
        onSuccess={() => {
          setSelectedTicket(null);
          if (selectedFacilityId) loadDashboardData(selectedFacilityId);
        }}
      />

    </div>
  );
}
