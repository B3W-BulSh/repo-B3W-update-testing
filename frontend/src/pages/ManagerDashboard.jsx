import ManagerAttention from "../components/ManagerAttention";
import ManagerOverview from "../components/ManagerOverview";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useLocation, useSearchParams } from "react-router-dom";
import {
  ArrowRightLeft,
  CalendarClock,
  Download,
  FileWarning,
  Package,
  Search,
  ReceiptText,
  RefreshCw,
  Snowflake,
  Ticket,
  Users,
  Wallet,
} from "lucide-react";
import managerService from "../api/managerCoreService";
import managerExpiringContractsService from "../api/managerExpiringContractsService";
import { useManagerFacility } from "../context/ManagerFacilityContext";
import { useLanguage } from "../context/LanguageContext";
import { formatVnd } from "../lib/utils";
import PAGINATION from "../constants/pagination";
import BUSINESS_CONFIG from "../config/businessConfig";
import { StaffTodayCard, TodayTasksCard } from "../components/ManagerTodayWork";
import {
  OccupancyDetail,
  RevenueBars,
  RevenueDetail,
  StatsModal,
  TypeFillBars,
} from "../components/ManagerDashboardCharts";
import { RowHighlight, useRowHighlight } from "../components/RowHighlight";
import ManagerHandovers from "../components/ManagerHandovers";
import { parseStaffSelection } from "../domain/usecases/staffAssignment";

/**
 * Trang Tổng quan cơ sở cho Facility Manager (giao diện theo Home Core).
 * Mọi số liệu lấy từ API Manager hiện có; khối nào chưa có API thì hiện trạng thái trống.
 */

const CFG = BUSINESS_CONFIG.MANAGER_DASHBOARD;
const DAY_MS = 24 * 60 * 60 * 1000;

const toList = (value) => (Array.isArray(value) ? value : Array.isArray(value?.items) ? value.items : []);
const settledValue = (result, fallback) => (result?.status === "fulfilled" ? result.value : fallback);

function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}
function daysUntil(value) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  d.setHours(0, 0, 0, 0);
  return Math.round((d.getTime() - startOfToday().getTime()) / DAY_MS);
}
function formatShortDate(value) {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("vi-VN");
}
// Giờ ca trực: backend lưu giờ ca theo UTC giống trang Lịch trực
// Sửa chữ tiếng Việt bị lỗi mã hoá từ backend (UTF-8 bị đọc thành Windows-1252), vd "Kho thÆ°á»ng" → "Kho thường"
const CP1252 = { "€": 0x80, "‚": 0x82, "ƒ": 0x83, "„": 0x84, "…": 0x85, "†": 0x86, "‡": 0x87, "ˆ": 0x88, "‰": 0x89, "Š": 0x8a, "‹": 0x8b, "Œ": 0x8c, "Ž": 0x8e, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97, "˜": 0x98, "™": 0x99, "š": 0x9a, "›": 0x9b, "œ": 0x9c, "ž": 0x9e, "Ÿ": 0x9f };
function fixText(value) {
  if (typeof value !== "string" || !/[ÃÄÆÅá»áº]/.test(value)) return value;
  try {
    const bytes = [];
    for (const ch of value) {
      const code = ch.codePointAt(0);
      if (code < 256) bytes.push(code);
      else if (CP1252[ch] != null) bytes.push(CP1252[ch]);
      else return value; // không phải lỗi mã hoá kiểu này
    }
    const out = new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(bytes));
    return out;
  } catch {
    return value;
  }
}

function isColdUnit(unit) {
  const text = fixText(`${unit.storageCategory || ""} ${unit.categoryName || ""} ${unit.unitTypeName || ""}`).toLowerCase();
  return /cold|frozen|chill|lạnh|lanh/.test(text);
}
const DEBT_ACTION_LABEL = {
  reminder_sent: "Nhắc thanh toán",
  customer_contacted: "Đã liên hệ",
  late_fee_added: "Cộng phí trễ hạn",
  credential_suspended: "Khoá quyền ra vào",
  payment_plan: "Hẹn lịch trả",
  waived: "Miễn nợ",
  termination_started: "Bắt đầu thanh lý",
  note: "Ghi chú",
};
function compactVnd(amount) {
  const n = Number(amount) || 0;
  if (Math.abs(n) >= 1e9) return `${(n / 1e9).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} tỷ ₫`;
  if (Math.abs(n) >= 1e6) return `${(n / 1e6).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} tr ₫`;
  return formatVnd(n);
}

/* ---------- Thành phần giao diện dùng chung ---------- */

const card =
  "rounded-lg border border-[#d2cfc6] bg-[#fffefa] shadow-[0_1px_3px_rgba(40,40,40,0.06)] dark:border-zinc-800 dark:bg-zinc-900";
const tile = "rounded-md border border-[#d2cfc6] bg-[#f7f5ef] dark:border-zinc-800 dark:bg-zinc-800/60";
const th = "sticky top-0 z-[1] whitespace-nowrap bg-[#f1f0ea] px-2.5 py-2 text-left text-xs font-bold uppercase tracking-wide text-[#4e493f] dark:bg-zinc-800 dark:text-zinc-400";
const td = "border-b border-[#deddd7] px-2.5 py-2.5 text-xs text-[#282828] dark:border-zinc-800 dark:text-zinc-200";

const PILL = {
  ok: "bg-[#e6f4ec] text-[#027a48]",
  warn: "bg-[#fef0c7] text-[#b54708]",
  bad: "bg-[#ffe4e8] text-[#c70036]",
  warm: "bg-[#f3e9db] text-[#835132]",
  cold: "bg-[#e7f4fc] text-[#12629f]",
  neutral: "bg-[#f1f0ea] text-[#655e54]",
};
function Pill({ tone = "neutral", children }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded px-2 py-0.5 text-[11px] font-bold ${PILL[tone]}`}>{children}</span>;
}

function SectionHeader({ icon: Icon, title, to, linkLabel, children }) {
  return (
    <div className="mb-3.5 flex flex-wrap items-center gap-2">
      {Icon && <Icon size={19} strokeWidth={1.8} className="text-[#282828] dark:text-zinc-200" aria-hidden="true" />}
      <h2 className="text-[17px] font-bold text-[#282828] dark:text-zinc-100">{title}</h2>
      {children}
      {to && (
        <Link to={to} className="ml-auto text-xs font-semibold text-[#835132] hover:underline dark:text-amber-300">
          {linkLabel} →
        </Link>
      )}
    </div>
  );
}

function EmptyNote({ children }) {
  return <p className="rounded-md border border-dashed border-[#d2cfc6] px-3 py-6 text-center text-xs text-[#655e54] dark:border-zinc-700 dark:text-zinc-400">{children}</p>;
}

function readTrend(data, keys, valueKeys) {
  for (const key of keys) {
    const list = data?.[key];
    if (Array.isArray(list) && list.length) {
      return list
        .map((item) => ({
          label: item.label || item.month || item.period || "",
          value: Number(valueKeys.map((k) => item[k]).find((v) => v != null) ?? 0),
        }))
        .slice(-12);
    }
  }
  return null;
}

/* ---------- Trang ---------- */

// Bỏ dấu tiếng Việt + chữ thường để tìm kiếm không phân biệt dấu ("hoang" tìm ra "Hoàng")
const normalizeSearch = (value) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();

// Trạng thái ô kho trong bảng "Ô kho": [nhãn, màu]
const UNIT_STATUS = {
  rented: ["Đang thuê", "warm"],
  free: ["Trống", "ok"],
  reserved: ["Giữ chỗ", "warn"],
  maintenance: ["Bảo trì", "neutral"],
  overdue: ["Quá hạn trả", "bad"],
};

export default function ManagerDashboard() {
  const { t, lang } = useLanguage();
  const isEn = lang === "en";
  const { facilityId, activeFacility, loading: facilityLoading, pendingTransfers = [], transferUnavailable, refreshTransferRequests } = useManagerFacility();

  const [state, setState] = useState({ data: null, units: [], agreements: [], expiring: [], debts: [], roster: [], charges: [], refunds: [], checkInList: [] });
  const [staffList, setStaffList] = useState([]);
  const [busyReservationId, setBusyReservationId] = useState(null);
  const [checkInNotice, setCheckInNotice] = useState("");
  const [checkInError, setCheckInError] = useState("");
  const lastFacilityRef = useRef(facilityId);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState(null);
  const [category, setCategory] = useState("all"); // all | normal | cold
  const [params] = useSearchParams();
  const tab = params.get("tab");
  const panel = ["tasks", "staff", "units", "expiring", "revenue", "debts"].includes(tab) ? tab : "alerts";
  const [unitQuery, setUnitQuery] = useState(""); // ô tìm kiếm trong tab Ô kho
  const revAnim = panel === "revenue";
  const { pathname, hash } = useLocation();
  const attention = pathname.endsWith("/attention");
  const handovers = pathname.endsWith("/handovers");
  const showDetail = !handovers && !attention && panel !== "alerts";
  // Bấm vào dòng / thẻ trong khung tab để làm nổi bật; đổi tab thì bỏ chọn
  const { wrapRef, onClick: onRowClick, rect } = useRowHighlight([panel, category, unitQuery]);
  const load = useCallback(async () => {
    if (lastFacilityRef.current !== facilityId) {
      lastFacilityRef.current = facilityId;
      setCheckInNotice("");
      setCheckInError("");
    }
    if (!facilityId) {
      if (!facilityLoading) setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    const from = startOfToday();
    const to = new Date(from.getTime() + DAY_MS - 1);
    const results = await Promise.allSettled([
      managerService.getDashboard(facilityId),
      managerService.getUnits(facilityId, { pageSize: PAGINATION.MAX_PAGE_SIZE }),
      managerExpiringContractsService.getExpiringCases({ facilityId }),
      managerService.getDelinquentCases(facilityId),
      managerService.getShiftRoster(facilityId, { fromDate: from.toISOString(), toDate: to.toISOString() }),
      Promise.resolve([]), // nhóm đã bỏ phân ca
      managerService.getChargeProposals(facilityId),
      managerService.getRefundApprovals(facilityId),
      managerService.getFacilityCheckIns
        ? managerService.getFacilityCheckIns(facilityId, { status: "confirmed" })
        : Promise.resolve([]),
      managerService.getAgreements(facilityId, { pageSize: PAGINATION.MAX_PAGE_SIZE }),
      managerService.getFacilityStaff
        ? managerService.getFacilityStaff(facilityId, { pageSize: 100 })
        : Promise.resolve({ items: [] }),
    ]);
    if (results[0].status === "rejected") {
      setError(results[0].reason?.message || t("manager.dashboard_error", "Không tải được số liệu tổng quan."));
    }
    const checkIns = toList(settledValue(results[8], []));
    const rawStaff = toList(settledValue(results[10], []));
    setStaffList(rawStaff.filter((s) => String(s.status || "active").toLowerCase() === "active"));
    setState({
      data: settledValue(results[0], null),
      units: toList(settledValue(results[1], [])),
      expiring: toList(settledValue(results[2], [])),
      debts: toList(settledValue(results[3], [])),
      roster: toList(settledValue(results[4], [])),
      charges: toList(settledValue(results[6], [])),
      refunds: toList(settledValue(results[7], [])),
      checkInList: checkIns,
      staffUnavailable: results[10].status === "rejected",
      bookingsUnavailable: results[8].status === "rejected",
      unavailable: { units: results[1].status === "rejected", charges: results[6].status === "rejected", refunds: results[7].status === "rejected",
        debts: results[3].status === "rejected", expiring: results[2].status === "rejected" },
      agreements: toList(settledValue(results[9], [])),
    });
    setUpdatedAt(new Date());
    setLoading(false);
  }, [facilityId, facilityLoading, t]);

  async function handleAssignStaff(reservationId, value) {
    const selection = parseStaffSelection(value);
    setCheckInError("");
    setCheckInNotice("");
    if (!selection.ok) {
      setCheckInError("Không xác định được nhân viên đã chọn. Vui lòng tải lại trang và chọn lại.");
      return;
    }
    setBusyReservationId(reservationId);
    try {
      const res = await managerService.assignCheckInStaff(reservationId, {
        staffUserId: selection.staffUserId,
      });
      setCheckInNotice(
        res?.assignedStaffName
          ? <>Đã giao đơn <strong>{res.reservationCode}</strong> cho nhân viên <strong>{res.assignedStaffName}</strong>.</>
          : <>Đã gỡ phân công nhân viên cho đơn <strong>{res?.reservationCode || reservationId}</strong>.</>
      );
      await load();
    } catch (err) {
      setCheckInError(err?.message || "Không thể giao việc nhận kho cho nhân viên.");
    } finally {
      setBusyReservationId(null);
    }
  }

  async function handleSwapUnit(item, draft) {
    const targetUnitId = draft.storageUnitId || item.availableBackupUnits?.[0]?.unitId;
    if (!targetUnitId) return;

    setBusyReservationId(item.reservationId);
    setCheckInError("");
    setCheckInNotice("");
    try {
      const res = await managerService.assignReservationUnit(item.reservationId, {
        storageUnitId: Number(targetUnitId),
        reason: draft.reason?.trim() || "Quản lý cơ sở điều phối đổi ô kho trước khi bàn giao",
      });
      setCheckInNotice(
        `Đã đổi ô kho đơn ${res.reservationCode}: ${res.oldUnitCode || "—"} → ${res.newUnitCode}${
          res.customerNotifiedByEmail ? " (đã gửi email cho khách)." : "."
        }`
      );
      await load();
    } catch (err) {
      setCheckInError(err?.message || "Không thể đổi ô kho cho đơn đặt chỗ.");
    } finally {
      setBusyReservationId(null);
    }
  }

  useEffect(() => {
    if (!facilityLoading && !facilityId) setLoading(false);
    else if (facilityId) load();
  }, [facilityId, facilityLoading, load]);

  const { data, units, agreements = [], expiring, debts, roster, charges, refunds, checkInList } = state;

  // Đồng hồ để cập nhật trạng thái "đang làm / xong" mỗi phút
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60 * 1000);
    return () => clearInterval(id);
  }, []);

  /* ----- Số liệu tính toán ----- */
  const stats = useMemo(() => {
    const total = data?.totalUnits ?? units.length;
    const occupied = data?.occupiedUnits ?? units.filter((u) => u.physicalStatus === "occupied").length;
    return {
      totalUnits: total,
      occupiedUnits: occupied,
      availableUnits: data?.availableUnits ?? units.filter((u) => u.physicalStatus === "available").length,
      reservedUnits: data?.reservedUnits ?? units.filter((u) => u.physicalStatus === "reserved").length,
      maintenanceUnits: data?.maintenanceUnits ?? units.filter((u) => ["maintenance", "out_of_service"].includes(u.physicalStatus)).length,
      occupancyRate: Number(data?.occupancyRate ?? (total ? (occupied / total) * 100 : 0)),
      revenue: data?.thisMonthRevenue ?? 0,
      lastRevenue: data?.lastMonthRevenue ?? null,
      lastOccupancy: data?.lastMonthOccupancyRate ?? data?.previousOccupancyRate ?? null,
      revenueTarget: data?.monthlyRevenueTarget ?? data?.revenueTarget ?? null,
      debt: data?.totalOutstandingDebt ?? 0,
      openTickets: data?.openTicketsCount ?? 0,
      urgentTickets: data?.urgentTicketsCount ?? 0,
      checkIns: data?.dailySchedule?.todayCheckInsCount ?? 0,
      checkOuts: data?.dailySchedule?.todayCheckOutsCount ?? 0,
      inspections: data?.dailySchedule?.todayInspectionsCount ?? 0,
    };
  }, [data, units]);

  // Lấp đầy theo loại kho (tính từ danh sách ô kho)
  /* Việc hôm nay theo khung giờ (không chia ca): tạm ghép từ lịch nhận kho + khách trả kho hôm nay. */
  const todayTasks = useMemo(() => {
    const isToday = (v) => {
      if (!v) return false;
      const d = new Date(v);
      const t0 = startOfToday().getTime();
      return d.getTime() >= t0 && d.getTime() < t0 + DAY_MS;
    };
    const plus30 = (v) => new Date(new Date(v).getTime() + 30 * 60 * 1000).toISOString();
    const items = [];
    checkInList.forEach((c, i) => {
      const at = c.appointmentStartsAt || c.scheduledAt || c.checkInAt || c.appointmentAt || c.expectedCheckInAt || c.startDate || c.startsAt;
      if (!at || !isToday(at)) return;
      const staffName = c.assignedStaffName || c.staffName || c.assignedEmployeeName;
      items.push({
        id: `in-${c.reservationId ?? c.id ?? i}`,
        start: at,
        end: c.endsAt || plus30(at),
        type: "checkin",
        title: c.customerName || c.customerFullName || "Khách hàng",
        unit: c.assignedUnitCode || c.unitCode || "",
        staff: staffName ? [{ id: c.assignedStaffId ?? staffName, name: staffName }] : [],
      });
    });
    expiring.forEach((e) => {
      const at = e.requestedMoveOutDate || (e.isMoveOutRequested ? e.endDate : null);
      if (!isToday(at)) return;
      items.push({
        id: `out-${e.agreementId ?? e.id}`,
        start: at,
        end: plus30(at),
        type: "checkout",
        title: e.customerName || "Khách hàng",
        unit: e.unitCode || "",
        staff: e.assignedStaffName ? [{ id: e.assignedStaffId, name: e.assignedStaffName }] : [],
      });
    });
    return items;
  }, [checkInList, expiring]);

  const todayStaff = useMemo(() => {
    const map = new Map();
    roster
      .filter((r) => !["manager", "facility_manager"].includes(String(r.dutyRole || "").toLowerCase()))
      .forEach((r) => map.set(r.employeeId ?? r.employeeName, { id: r.employeeId, name: r.employeeName || r.employeeCode, code: r.employeeCode, workStart: r.startsAt, workEnd: r.endsAt, isOnline: r.isOnline }));
    todayTasks.forEach((t) => t.staff?.forEach((x) => !map.has(x.id ?? x.name) && map.set(x.id ?? x.name, x)));
    return [...map.values()];
  }, [roster, todayTasks]);

  const unitTypes = useMemo(() => {
    const groups = new Map();
    units
      .filter((u) => category === "all" || (category === "cold" ? isColdUnit(u) : !isColdUnit(u)))
      .forEach((u) => {
        const area = u.customAreaM || u.areaM;
        const name = fixText(u.unitTypeName || u.categoryName) || t("manager.unit_type_other", "Khác");
        const key = `${name}|${area || ""}`;
        if (!groups.has(key)) groups.set(key, { key, name, area, cold: isColdUnit(u), total: 0, occupied: 0, available: 0, price: null });
        const g = groups.get(key);
        g.total += 1;
        const price = Number(u.monthlyPrice ?? u.monthlyRate ?? u.pricePerMonth ?? u.basePrice);
        if (price > 0 && g.price == null) g.price = price;
        if (u.physicalStatus === "occupied" || u.physicalStatus === "reserved") g.occupied += 1;
        if (u.physicalStatus === "available") g.available += 1;
      });
    return [...groups.values()]
      .map((g) => ({ ...g, rate: g.total ? Math.round((g.occupied / g.total) * 100) : 0 }))
      .sort((a, b) => Number(a.cold) - Number(b.cold) || (a.area || 0) - (b.area || 0));
  }, [units, category, t]);

  // Bảng "Ô kho": từng ô kho, kèm người thuê và ngày thuê – trả lấy từ hợp đồng của ô đó
  const unitRows = useMemo(() => {
    const today = startOfToday().getTime();
    const byUnit = new Map();
    agreements.forEach((a) => {
      if (["terminated", "cancelled", "completed", "closed"].includes(String(a.status || "").toLowerCase())) return;
      const key = a.storageUnitId ?? a.unitCode;
      const prev = byUnit.get(key);
      if (!prev || new Date(a.startDate) > new Date(prev.startDate)) byUnit.set(key, a);
    });
    return units
      .filter((u) => category === "all" || (category === "cold" ? isColdUnit(u) : !isColdUnit(u)))
      .map((u) => {
        const a = byUnit.get(u.id) || byUnit.get(u.unitCode);
        const ps = String(u.physicalStatus || "").toLowerCase();
        const end = a?.endDate ? new Date(a.endDate).getTime() : null;
        let status = ["available"].includes(ps) ? "free" : ps === "reserved" ? "reserved" : ["maintenance", "out_of_service"].includes(ps) ? "maintenance" : "rented";
        if (a && (String(a.status).toLowerCase() === "overdue" || (end != null && end < today))) status = "overdue";
        const area = Number(u.customAreaM2 ?? u.areaM2 ?? u.customAreaM ?? u.areaM) || null;
        return {
          id: u.id ?? u.unitCode,
          cold: isColdUnit(u),
          code: u.unitCode,
          name: fixText(u.unitTypeName || u.categoryName) || "—",
          size: area ? `${area} m²` : "—",
          owner: a?.customerName || "",
          from: a?.startDate || null,
          to: a?.endDate || null,
          status,
        };
      })
      .sort((x, y) => String(x.code).localeCompare(String(y.code), "vi", { numeric: true }));
  }, [units, agreements, category]);

  // Tìm theo tên người thuê, mã/tên kho, trạng thái hoặc ngày thuê – trả (vd "12/2026", "15/01")
  const visibleUnitRows = useMemo(() => {
    const q = normalizeSearch(unitQuery);
    if (!q) return unitRows;
    const words = q.split(/\s+/);
    return unitRows.filter((r) => {
      const text = normalizeSearch(
        [r.code, r.name, r.size, r.owner, UNIT_STATUS[r.status][0], r.from && formatShortDate(r.from), r.to && formatShortDate(r.to), r.cold ? "kho lanh" : "kho thuong"].join(" ")
      );
      return words.every((w) => text.includes(w));
    });
  }, [unitRows, unitQuery]);

  const expiringInfo = useMemo(() => {
    const withDays = expiring
      .map((item) => ({ ...item, days: daysUntil(item.requestedMoveOutDate || item.endDate) }))
      .filter((item) => item.days != null && item.days >= 0);
    return {
      soon: withDays.filter((i) => i.days <= CFG.EXPIRING_SOON_DAYS),
      window: withDays.filter((i) => i.days <= CFG.EXPIRING_WINDOW_DAYS),
      moveOut: withDays.filter((i) => i.isMoveOutRequested),
      top: [...withDays].sort((a, b) => a.days - b.days).slice(0, CFG.TOP_LIST_SIZE),
      list: [...withDays].filter((i) => i.days <= CFG.EXPIRING_WINDOW_DAYS).sort((a, b) => a.days - b.days),
    };
  }, [expiring]);

  const debtInfo = useMemo(() => {
    const active = debts.filter((c) => !["cured", "waived"].includes(String(c.status || "").toLowerCase()));
    const amount = (c) => Number(c.currentDebt ?? c.outstandingSnapshot ?? 0);
    const locked = active.filter((c) => (c.actions || []).some((a) => a.actionType === "credential_suspended"));
    return {
      active,
      grace: active.filter((c) => c.status === "grace").length,
      locked: locked.length,
      longOverdue: active.filter((c) => Number(c.overdueDays) > CFG.LONG_OVERDUE_DAYS),
      top: [...active].sort((a, b) => amount(b) - amount(a)).slice(0, CFG.TOP_LIST_SIZE),
      list: [...active].sort((a, b) => amount(b) - amount(a)),
      amount,
    };
  }, [debts]);

  const alerts = [];
  const add = (id, group, icon, title, detail, action, path) =>
    alerts.push({ id, group, icon, title, detail, action, to: "/manager/" + path });
  const tr = (vi, en) => isEn ? en : vi;
  const countStatus = (items, ...statuses) => items.filter(item => statuses.includes(item.status?.toLowerCase())).length;
  const urgent = stats.urgentTickets;
  if (urgent) add("tickets", "urgent", Ticket, tr(`${urgent} sự cố khẩn cấp đang mở`, `${urgent} urgent tickets`),
    tr("Kiểm tra tiến độ và người phụ trách", "Check progress and assignment"), tr("Xem sự cố", "View tickets"), "tickets");

  const arrivals = checkInList.filter(item => {
    const days = daysUntil(item.startDate);
    return days != null && days <= 0 && (!item.assignedStaffId || !item.assignedUnitId);
  });
  if (arrivals.length) {
    const staff = arrivals.filter(item => !item.assignedStaffId).length;
    const missingUnit = arrivals.filter(item => !item.assignedUnitId).length;
    add("arrivals", "urgent", Users,
      tr(`${arrivals.length} đơn đến hạn nhận kho cần phân công`, `${arrivals.length} check-ins due for assignment`),
      [staff && tr(`${staff} chưa có nhân viên`, `${staff} without staff`),
        missingUnit && tr(`${missingUnit} chưa có ô kho`, `${missingUnit} without a unit`)].filter(Boolean).join(" · "),
      tr("Phân công", "Assign"), "dashboard/handovers");
  }

  const fees = countStatus(charges, "pending");
  if (fees) add("charges", "approval", ReceiptText, tr(`${fees} đề xuất phí chờ duyệt`, `${fees} pending charges`),
    tr("Phí phát sinh từ yêu cầu hỗ trợ", "Charges from support tickets"), tr("Xem đề xuất", "Review"), "charge-proposals");
  const transfers = countStatus(pendingTransfers, "pending");
  if (transfers) add("transfers", "approval", ArrowRightLeft, tr(`${transfers} yêu cầu chuyển kho chờ duyệt`, `${transfers} pending transfers`),
    tr("Kiểm tra ô đích và ngày chuyển", "Review the destination and move date"), tr("Xem yêu cầu", "Review"), "transfer-requests");
  const pending = countStatus(refunds, "pending", "requested");
  if (pending) add("refunds", "approval", Wallet, tr(`${pending} yêu cầu hoàn tiền cần xem xét`, `${pending} refund requests to review`),
    tr("Đối chiếu số tiền và các khoản khấu trừ", "Review amounts and deductions"), tr("Xem yêu cầu", "Review"), "refund-approvals");

  const paid = countStatus(pendingTransfers, "paid");
  if (paid) add("paid", "notice", ArrowRightLeft, tr(`${paid} yêu cầu chuyển kho đã thanh toán`, `${paid} paid transfers`),
    tr("Kiểm tra tiến độ chuyển kho", "Check transfer progress"), tr("Xem yêu cầu", "View transfers"), "transfer-requests");
  const payouts = countStatus(refunds, "pending_manager_payout", "pending_counter_payout");
  if (payouts) add("payouts", "notice", Wallet, tr(`${payouts} khoản hoàn tiền chờ chi`, `${payouts} refunds awaiting payout`),
    tr("Chờ chi qua quản lý hoặc tại quầy", "Manager or counter payout"), tr("Xem hoàn tiền", "View refunds"), "refund-approvals");
  const returns = expiringInfo.soon.filter(item => item.isMoveOutRequested && !item.assignedStaffId &&
    item.inspectionStatus === "unassigned" && !["completed","terminated"].includes(item.status));
  if (returns.length) add("returns", "notice", CalendarClock,
    tr(`${returns.length} yêu cầu trả kho chưa giao người kiểm tra`, `${returns.length} unassigned move-out inspections`),
    tr(`Trong ${CFG.EXPIRING_SOON_DAYS} ngày tới`, `Within ${CFG.EXPIRING_SOON_DAYS} days`), tr("Phân công", "Assign"), "expiring-contracts");
  const late = debtInfo.longOverdue;
  if (late.length) add("debt", "notice", Wallet,
    tr(`${late.length} hồ sơ nợ quá ${CFG.LONG_OVERDUE_DAYS} ngày`, `${late.length} cases over ${CFG.LONG_OVERDUE_DAYS} days overdue`),
    compactVnd(late.reduce((total, item) => total + debtInfo.amount(item), 0)), tr("Xem công nợ", "View debt"), "delinquent-cases");
  for (const g of unitTypes.filter(item => item.rate >= CFG.UNIT_TYPE_ALERT_RATE)) {
    add(g.key, "notice", g.cold ? Snowflake : Package,
      tr(`${g.name} · ${g.available ? "Còn " + g.available + " ô trống" : "Hết ô trống"}`, `${g.name} · ${g.available} available`),
      tr(`${g.occupied}/${g.total} ô đang thuê hoặc giữ chỗ`, `${g.occupied}/${g.total} rented or reserved`),
      tr("Xem bản đồ", "View map"), "units");
  }

  const titles = {
    tasks: tr("Việc hôm nay", "Today's tasks"), staff: tr("Nhân sự hôm nay", "Today's staff"),
    units: tr("Ô kho", "Units"), expiring: tr("Sắp hết hạn", "Expiring"),
    revenue: tr("Doanh thu", "Revenue"), debts: tr("Công nợ", "Collections"),
  };

  const revenueTrend = readTrend(data, ["revenueByMonth", "monthlyRevenue", "revenueTrend"], ["revenue", "amount", "value"]);
  // Doanh thu đủ 12 tháng năm nay (T1 → T12)
  const thisYear = new Date().getFullYear();
  const revenueByYear = useMemo(() => {
    if (data?.revenueByYear && typeof data.revenueByYear === "object") return data.revenueByYear;
    if (!revenueTrend) return null;
    const vals = revenueTrend.map((p) => p.value);
    return { [thisYear]: [...Array(Math.max(0, 12 - vals.length)).fill(null), ...vals].slice(-12) };
  }, [data, revenueTrend, thisYear]);
  const revenueYears = useMemo(
    () => (revenueByYear ? Object.keys(revenueByYear).map(Number).sort((a, b) => b - a) : [thisYear]),
    [revenueByYear, thisYear]
  );
  const occupancyByYear = useMemo(() => {
    if (data?.occupancyByTypeByYear && typeof data.occupancyByTypeByYear === "object") return data.occupancyByTypeByYear;
    return null;
  }, [data]);
  const occupancyYears = useMemo(
    () => (occupancyByYear ? Object.keys(occupancyByYear).map(Number).sort((a, b) => b - a) : [thisYear]),
    [occupancyByYear, thisYear]
  );

  // Chuyển động biểu đồ: chạy 1 lần khi cuộn tới lần đầu
  // Popup "Xem chi tiết"
  const [detail, setDetail] = useState(null); // null | "revenue" | "occupancy"
  const [detailYear, setDetailYear] = useState(thisYear);
  const openDetail = (kind) => {
    setDetailYear(thisYear);
    setDetail(kind);
  };

  /* ----- Xuất báo cáo CSV (từ dữ liệu đang hiển thị) ----- */
  const exportCsv = () => {
    const rows = [
      ["Báo cáo tổng quan cơ sở", activeFacility?.name || ""],
      ["Thời điểm", new Date().toLocaleString("vi-VN")],
      [],
      ["Chỉ số", "Giá trị"],
      ["Tỷ lệ lấp đầy (%)", stats.occupancyRate.toFixed(1)],
      ["Tổng ô kho", stats.totalUnits],
      ["Đang thuê", stats.occupiedUnits],
      ["Còn trống", stats.availableUnits],
      ["Giữ chỗ", stats.reservedUnits],
      ["Bảo trì", stats.maintenanceUnits],
      ["Doanh thu tháng (VND)", stats.revenue],
      ["Nợ quá hạn (VND)", stats.debt],
      ["Sự cố đang mở", stats.openTickets],
      [],
      ["Loại kho", "Diện tích (m²)", "Tổng", "Đang thuê/giữ chỗ", "Còn trống", "Lấp đầy (%)"],
      ...unitTypes.map((g) => [g.name, g.area ?? "", g.total, g.occupied, g.available, g.rate]),
      [],
      ["Khách nợ", "Hợp đồng", "Ô kho", "Số ngày quá hạn", "Số tiền nợ (VND)", "Trạng thái"],
      ...debtInfo.top.map((c) => [c.customerName, c.agreementNo, c.unitCode, c.overdueDays, debtInfo.amount(c), c.status]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `bao-cao-co-so-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };


  if (attention && panel !== "alerts") return <Navigate replace to={"/manager/dashboard?tab=" + panel} />;
  if (hash === "#fm-details") return <Navigate replace to="/manager/dashboard/attention" />;
  if (hash === "#fm-handover") return <Navigate replace to="/manager/dashboard/handovers" />;
  return (
    <div className="fm-dashboard">
      {error && (
        <div role="alert" className="mb-4 rounded-lg border border-[#ffccd3] bg-[#fff1f3] p-3 text-xs text-[#c70036]">
          <p className="font-semibold">{error}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-3">
            <button type="button" onClick={load} className="font-bold underline hover:no-underline">
              {t("common.retry", "Thử lại")}
            </button>
          </div>
        </div>
      )}

      {!loading && !data ? (error ? null : <EmptyNote>{isEn ? "No facility data available." : "Chưa có dữ liệu cơ sở."}</EmptyNote>) : loading && !data ? (
        <div className={`${card} py-16 text-center text-xs text-[#9a9389]`}>{t("common.loading", "Đang tải dữ liệu...")}</div>
      ) : (
        <div className="fm-layout">
          {!attention && !handovers && !showDetail && <ManagerOverview facility={activeFacility?.name} stats={stats} bookings={state.bookingsUnavailable ? null : checkInList}
            en={isEn} now={now} expiringCount={expiringInfo.soon.length} days={CFG.EXPIRING_SOON_DAYS}
            alerts={alerts} unavailable={{...state.unavailable, transfers: transferUnavailable}}>
          <div className="fm-actions">
          <button
            type="button"
            onClick={load}
            title={updatedAt ? `${t("common.updated_at", "Cập nhật lúc")} ${updatedAt.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}` : undefined}
            disabled={loading || facilityLoading || !facilityId}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#d2cfc6] bg-[#fffefa] px-3 py-2 text-xs font-semibold text-[#282828] transition hover:bg-[#f1f0ea] disabled:opacity-50"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
            {loading ? t("common.loading", "Đang tải...") : t("common.refresh", "Làm mới")}
          </button>
        <button
          type="button"
          onClick={exportCsv}
          disabled={loading || !data}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#282828] px-3.5 py-2 text-xs font-semibold text-[#fffefa] transition hover:bg-[#4e493f] disabled:opacity-50"
        >
          <Download size={15} /> {t("manager.export_report", "Xuất báo cáo")}
        </button>
        </div>
          </ManagerOverview>}

          {attention && <ManagerAttention alerts={alerts} en={isEn} loading={loading}
            updatedAt={updatedAt} refresh={() => { load(); refreshTransferRequests(); }}
            unavailable={{...state.unavailable, bookings: state.bookingsUnavailable, transfers: transferUnavailable}} />}
          {showDetail && <>
          <div className="fm-heading">
            <h1>{titles[panel]}</h1>
            <Link to="/manager/dashboard">{tr("Về Số liệu", "Back to metrics")}</Link>
          </div>
          <section id="fm-details" className={card} aria-label={titles[panel]}>
            <div ref={wrapRef} onClick={onRowClick} className="relative p-5">
              <RowHighlight rect={rect} rounded="rounded-lg" />
              {panel === "tasks" && <TodayTasksCard tasks={todayTasks} staff={todayStaff} now={now} bare />}
              {panel === "staff" && <StaffTodayCard staff={todayStaff} now={now} bare />}
              {panel === "units" && (
            <section>
              <SectionHeader title={t("manager.unit_status", "Tình trạng ô kho")} to="/manager/units" linkLabel="Mặt bằng & Ô kho" />
              <div className="mb-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {[
                  ["ok", "Sẵn sàng", stats.availableUnits],
                  ["warm", "Đang thuê", stats.occupiedUnits],
                  ["warn", "Giữ chỗ", stats.reservedUnits],
                  ["bad", "Bảo trì", stats.maintenanceUnits],
                ].map(([tone, label, n]) => (
                  <div key={label} className={`${tile} p-3 text-center`}>
                    <Pill tone={tone}>{label}</Pill>
                    <div className="mt-1 text-[22px] font-bold text-[#282828] dark:text-zinc-100">{n}</div>
                  </div>
                ))}
              </div>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-[#3d3a35]">Loại kho:</span>
                <div className="inline-flex rounded-md border border-[#deddd7] bg-[#f1f0ea] p-0.5" role="tablist">
                  {[
                    ["all", "Tất cả"],
                    ["normal", "Kho thường"],
                    ["cold", "Kho lạnh"],
                  ].map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      role="tab"
                      aria-selected={category === value}
                      onClick={() => setCategory(value)}
                      className={`rounded px-2.5 py-1 text-xs font-semibold ${category === value ? "bg-[#fffefa] text-[#282828] shadow-sm" : "text-[#655e54]"}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <label className="relative ml-auto w-full sm:w-80">
                  <span className="sr-only">Tìm ô kho</span>
                  <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#5b554b]" aria-hidden="true" />
                  <input
                    type="search"
                    value={unitQuery}
                    onChange={(e) => setUnitQuery(e.target.value)}
                    placeholder="Tìm theo tên người thuê, mã kho, ngày (vd 12/2026)"
                    className="h-8 w-full rounded-md border border-[#c8c1b6] bg-[#fffefa] pl-8 pr-3 text-xs text-[#1c1b19] placeholder:text-[#6f685e] focus:border-[#835132] focus:outline-none focus:ring-2 focus:ring-[#835132]/20"
                  />
                </label>
              </div>
              {visibleUnitRows.length === 0 ? (
                <EmptyNote>{unitQuery ? "Không tìm thấy ô kho nào khớp với từ khoá." : "Chưa có ô kho nào phù hợp."}</EmptyNote>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr>
                        <th className={th}>Loại kho</th>
                        <th className={th}>Mã kho</th>
                        <th className={th}>Kích cỡ</th>
                        <th className={th}>Người thuê</th>
                        <th className={th}>Trạng thái</th>
                        <th className={th}>Ngày thuê – trả kho</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleUnitRows.map((r) => (
                        <tr key={r.id}>
                          <td className={td}>
                            <Pill tone={r.cold ? "cold" : "warm"}>{r.cold ? "Kho lạnh" : "Kho thường"}</Pill>
                          </td>
                          <td className={`${td} font-mono font-semibold`}>{r.code}</td>
                          <td className={`${td} whitespace-nowrap`}>{r.size}</td>
                          <td className={td}>{r.owner || <span className="text-[#6f685e]">—</span>}</td>
                          <td className={td}>
                            <Pill tone={UNIT_STATUS[r.status][1]}>{UNIT_STATUS[r.status][0]}</Pill>
                          </td>
                          <td className={`${td} whitespace-nowrap`}>
                            {r.from || r.to ? `${formatShortDate(r.from)} → ${formatShortDate(r.to)}` : <span className="text-[#6f685e]">—</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

              )}
              {panel === "expiring" && (
            <section>
              <SectionHeader title={t("manager.expiring", "Hợp đồng sắp hết hạn")} to="/manager/expiring-contracts" linkLabel="Hết hạn & Trả kho" />
              {expiringInfo.list.length === 0 ? (
                <EmptyNote>Không có hợp đồng nào sắp hết hạn.</EmptyNote>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr>
                        <th className={th}>Hợp đồng</th>
                        <th className={th}>Khách hàng</th>
                        <th className={th}>Ô kho</th>
                        <th className={th}>Hết hạn</th>
                        <th className={`${th} text-right`}>Trạng thái</th>
                      </tr>
                    </thead>
                    <tbody>
                      {expiringInfo.list.map((item) => (
                        <tr key={item.id} data-scroll-item>
                          <td className={td}>{item.agreementNo}</td>
                          <td className={td}>{item.customerName}</td>
                          <td className={td}>{item.unitCode}</td>
                          <td className={td}>
                            {formatShortDate(item.requestedMoveOutDate || item.endDate)}
                            <span className="ml-1 text-[11px] text-[#9a9389]">({item.days === 0 ? "hôm nay" : `${item.days} ngày`})</span>
                          </td>
                          <td className={`${td} text-right`}>
                            {item.isMoveOutRequested ? (
                              <Pill tone="warm">Xin trả kho</Pill>
                            ) : item.assignedStaffId ? (
                              <Pill tone="ok">Đã phân công</Pill>
                            ) : (
                              <Pill tone="warn">Chưa phân công</Pill>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
              )}
              {panel === "revenue" && (
                <div className="grid gap-5 lg:grid-cols-3">
            <section className="lg:col-span-2">
              <SectionHeader title={`Doanh thu năm ${thisYear}`}>
                <span className="text-[11px] text-[#9a9389]">Đơn vị: triệu ₫</span>
                <button type="button" onClick={() => openDetail("revenue")} className="ml-auto text-xs font-semibold text-[#835132] hover:underline">
                  Xem chi tiết →
                </button>
              </SectionHeader>
              {revenueByYear?.[thisYear] ? (
                <RevenueBars values={revenueByYear[thisYear]} animate={revAnim} highlight={new Date().getMonth()} />
              ) : (
                <EmptyNote>Chưa có dữ liệu doanh thu theo tháng.</EmptyNote>
              )}
            </section>
            <section className="lg:border-l lg:border-[#e3e0d8] lg:pl-5">
              <SectionHeader title="Lấp đầy theo loại kho">
                <button type="button" onClick={() => openDetail("occupancy")} className="ml-auto text-xs font-semibold text-[#835132] hover:underline">
                  Xem chi tiết →
                </button>
              </SectionHeader>
              {unitTypes.length === 0 ? (
                <EmptyNote>Chưa có ô kho.</EmptyNote>
              ) : (
                <>
                  <div>
                    <div>
                      <TypeFillBars groups={unitTypes} animate={revAnim} alertRate={CFG.UNIT_TYPE_ALERT_RATE} onClick={() => openDetail("occupancy")} />
                    </div>
                  </div>
                  <p className="pt-3 text-[11px] text-[#9a9389]">Vạch đỏ mờ: ngưỡng cảnh báo {CFG.UNIT_TYPE_ALERT_RATE}%</p>
                </>
              )}
            </section>
                </div>
              )}
              {panel === "debts" && (
          <section>
            <SectionHeader icon={FileWarning} title={t("manager.debts", "Quá hạn & công nợ")} to="/manager/delinquent-cases" linkLabel="Công nợ quá hạn">
              {debtInfo.grace > 0 && <Pill tone="warn">{debtInfo.grace} đang ân hạn</Pill>}
              {debtInfo.locked > 0 && <Pill tone="bad">{debtInfo.locked} đã khoá kho</Pill>}
            </SectionHeader>
            {debtInfo.list.length === 0 ? (
              <EmptyNote>Không có khách nợ quá hạn.</EmptyNote>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead>
                    <tr>
                      <th className={th}>Khách hàng</th>
                      <th className={th}>Hợp đồng</th>
                      <th className={th}>Ô kho</th>
                      <th className={th}>Quá hạn</th>
                      <th className={`${th} text-right`}>Số tiền nợ</th>
                      <th className={th}>Trạng thái</th>
                      <th className={th}>Ngày liên hệ</th>
                      <th className={th}>Hành động gần nhất</th>
                    </tr>
                  </thead>
                  <tbody>
                    {debtInfo.list.map((c) => {
                      const last = (c.actions || [])[c.actions?.length - 1];
                      const locked = (c.actions || []).some((a) => a.actionType === "credential_suspended");
                      return (
                        <tr key={c.id} data-scroll-item>
                          <td className={`${td} font-bold`}>{c.customerName}</td>
                          <td className={td}>{c.agreementNo}</td>
                          <td className={td}>{c.unitCode}</td>
                          <td className={td}>{c.overdueDays != null ? `${c.overdueDays} ngày` : "—"}</td>
                          <td className={`${td} text-right font-bold text-[#c70036]`}>{formatVnd(debtInfo.amount(c))}</td>
                          <td className={td}>
                            {locked ? <Pill tone="bad">Đã khoá kho</Pill> : c.status === "grace" ? <Pill tone="warn">Ân hạn</Pill> : <Pill tone="neutral">Quá hạn</Pill>}
                          </td>
                          <td className={`${td} whitespace-nowrap`}>{last ? formatShortDate(last.createdAt || last.actionAt) : "—"}</td>
                          <td className={`${td} text-[#4e493f]`}>{last ? DEBT_ACTION_LABEL[last.actionType] || last.actionType : "Chưa liên hệ"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
              )}
            </div>
          </section>

          </>}
          {handovers && <ManagerHandovers key={facilityId} bookings={checkInList} staff={staffList}
            en={isEn} now={now} refresh={load} updatedAt={updatedAt} loading={loading}
            unavailable={state.bookingsUnavailable} staffUnavailable={state.staffUnavailable}
            busy={busyReservationId != null} notice={checkInNotice} error={checkInError}
            onAssign={handleAssignStaff} onSwap={handleSwapUnit} />}
          <StatsModal
            open={detail === "revenue"}
            onClose={() => setDetail(null)}
            title="Thống kê doanh thu"
            subtitle={activeFacility?.name || "Cơ sở hiện tại"}
            years={revenueYears}
            year={detailYear}
            onYear={setDetailYear}
          >
            <RevenueDetail byYear={revenueByYear} year={detailYear} />
          </StatsModal>
          <StatsModal
            open={detail === "occupancy"}
            onClose={() => setDetail(null)}
            title="Thống kê lấp đầy theo loại kho"
            subtitle={activeFacility?.name || "Cơ sở hiện tại"}
            years={occupancyYears}
            year={detailYear}
            onYear={setDetailYear}
          >
            <OccupancyDetail byYear={occupancyByYear} year={detailYear} alertRate={CFG.UNIT_TYPE_ALERT_RATE} />
          </StatsModal>

        </div>
      )}
    </div>
  );
}
