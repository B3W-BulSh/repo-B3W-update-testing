import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  ArrowRightLeft,
  CalendarClock,
  ChevronRight,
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
  Thermometer,
  Lock,
  Wrench,
  Clock,
  FileText,
  Camera,
} from "lucide-react";
import managerService from "../api/managerCoreService";
import managerExpiringContractsService from "../api/managerExpiringContractsService";
import { useManagerFacility } from "../context/ManagerFacilityContext";
import { useLanguage } from "../context/LanguageContext";
import { useAuth } from "../context/AuthContext";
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
import { useSmoothTabSwitch } from "../components/SmoothTabs";
import { RowHighlight, useRowHighlight } from "../components/RowHighlight";
import { GoodsSummary } from "../components/BookingGoods";
import { parseStaffSelection, staffOptionId } from "../domain/usecases/staffAssignment";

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

function KpiCard({ icon: Icon, label, value, valueClass = "", to, children }) {
  return (
    <Link to={to} className={`${card} group relative block p-4 transition hover:border-[#9a9389]`}>
      <ChevronRight size={18} className="absolute right-3 top-3.5 text-[#9a9389] transition group-hover:translate-x-0.5" aria-hidden="true" />
      <div className="flex items-center gap-1.5 pr-5 text-[11px] font-bold uppercase tracking-wide text-[#3d3a35] dark:text-zinc-400">
        <Icon size={15} strokeWidth={1.8} aria-hidden="true" />
        {label}
      </div>
      <div className={`mt-1.5 text-[22px] font-bold leading-tight tracking-tight text-[#1c1b19] dark:text-zinc-100 ${valueClass}`}>{value}</div>
      <div className="mt-1 text-xs text-[#4e493f] dark:text-zinc-400">{children}</div>
    </Link>
  );
}

function Delta({ current, previous, invert = false, suffix = "", format = (v) => v }) {
  if (previous == null || current == null || Number.isNaN(Number(previous))) return null;
  const diff = Number(current) - Number(previous);
  if (diff === 0) return <span className="font-semibold text-[#655e54]">= {suffix}</span>;
  const good = invert ? diff < 0 : diff > 0;
  return (
    <span className={`font-semibold ${good ? "text-[#027a48]" : "text-[#c70036]"}`}>
      {diff > 0 ? "▲" : "▼"} {format(Math.abs(diff))}
      {suffix}
    </span>
  );
}

function TargetBar({ value, target, color = "#282828" }) {
  const pct = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div className="relative mt-2.5 h-1.5 rounded-full bg-[#f1f0ea] dark:bg-zinc-800">
      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: color }} />
      {target != null && (
        <span className="absolute -top-1 h-3.5 w-0.5 bg-[#91452f]" style={{ left: `${Math.min(100, target)}%` }} title={`Mục tiêu ${target}%`} />
      )}
    </div>
  );
}

/* ---------- Biểu đồ đơn giản bằng SVG/CSS (không cần thư viện) ---------- */

// Đọc dữ liệu theo tháng nếu backend có trả về (nhiều tên trường có thể có)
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

/* Ô/vạch đánh dấu mục đang chọn trượt mượt sang mục mới (giống menu bên trái).
   Gắn ref vào khung chứa (position: relative); mục đang chọn mang data-active="true". */
function useSlidingMark(activeKey) {
  const ref = useRef(null);
  const [box, setBox] = useState(null);
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const update = () => {
      const a = el.querySelector('[data-active="true"]');
      setBox(a ? { left: a.offsetLeft, top: a.offsetTop, width: a.offsetWidth, height: a.offsetHeight } : null);
    };
    update();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [activeKey]);
  // Đo lại sau mỗi lần vẽ: khi nút đang chọn mới xuất hiện (ví dụ dữ liệu tải xong)
  // thì khối màu vẫn hiện đúng chỗ, không để chữ trắng trên nền trắng
  useLayoutEffect(() => {
    const el = ref.current;
    const a = el?.querySelector('[data-active="true"]');
    const next = a ? { left: a.offsetLeft, top: a.offsetTop, width: a.offsetWidth, height: a.offsetHeight } : null;
    setBox((prev) =>
      prev === next || (prev && next && prev.left === next.left && prev.top === next.top && prev.width === next.width && prev.height === next.height)
        ? prev
        : next
    );
  });
  useEffect(() => {
    if (!box || ready) return undefined;
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, [box, ready]);
  const transition = ready ? "transform 0.35s cubic-bezier(0.22,1,0.36,1), width 0.35s cubic-bezier(0.22,1,0.36,1), height 0.35s cubic-bezier(0.22,1,0.36,1)" : "none";
  return [ref, box, transition];
}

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

// Nhóm cảnh báo theo trang mà nó dẫn tới (dùng cho nút lọc trong tab "Cần xử lý ngay")
const ALERT_GROUPS = [
  ["unit", "Ô kho", ["/manager/units"]],
  ["approve", "Chờ duyệt", ["/manager/transfer-requests", "/manager/tickets", "/manager/refund-approvals"]],
  ["contract", "Hợp đồng", ["/manager/expiring-contracts", "/manager/agreements", "/manager/move-outs"]],
  ["staff", "Nhân sự", ["/manager/shifts", "/manager/users"]],
  ["debt", "Công nợ", ["/manager/delinquent-cases"]],
  ["ticket", "Sự cố", ["/manager/tickets"]],
];
const alertGroupOf = (to = "") => ALERT_GROUPS.find(([, , paths]) => paths.some((p) => to.startsWith(p)))?.[0] || "other";
const ALERT_GROUP_LABEL = Object.fromEntries([...ALERT_GROUPS.map(([k, l]) => [k, l]), ["other", "Khác"]]);

export default function ManagerDashboard() {
  const { t, lang } = useLanguage();
  const isEn = lang === "en";
  const { user } = useAuth();
  // Tên hiển thị trong lời chào (theo tài khoản đang đăng nhập)
  const displayName = user?.fullName || user?.email?.split("@")[0] || (isEn ? "Manager" : "Quản lý");
  const { facilityId, activeFacility, loading: facilityLoading, pendingTransferCount = 0 } = useManagerFacility();

  const [state, setState] = useState({ data: null, units: [], agreements: [], expiring: [], debts: [], roster: [], charges: [], refunds: [], checkInList: [] });
  const [staffList, setStaffList] = useState([]);
  const [staffDrafts, setStaffDrafts] = useState({});
  const [unitDrafts, setUnitDrafts] = useState({});
  const [swapOpenId, setSwapOpenId] = useState(null);
  const [busyReservationId, setBusyReservationId] = useState(null);
  const [checkInNotice, setCheckInNotice] = useState("");
  const [checkInError, setCheckInError] = useState("");
  const lastFacilityRef = useRef(facilityId);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState(null);
  const [category, setCategory] = useState("all"); // all | normal | cold
  const [panel, setPanel] = useState("alerts"); // tab đang mở trong khung chi tiết
  const [alertGroup, setAlertGroup] = useState("all");
  const [unitQuery, setUnitQuery] = useState(""); // ô tìm kiếm trong tab Ô kho
  const [revAnim, setRevAnim] = useState(false); // biểu đồ doanh thu chạy lại mỗi lần mở tab
  const keepScrollRef = useRef(null);
  const [tabsRef, tabMark, tabMove] = useSlidingMark(panel);
  const [chipsRef, chipMark, chipMove] = useSlidingMark(alertGroup);
  // Đổi tab/bộ lọc mà trang không bị nhảy: nhớ vị trí cuộn lúc bấm rồi đặt lại sau khi đổi nội dung.
  // Khung vẫn co giãn theo nội dung (nội dung ngắn thì khung ngắn lại, không chừa ô trống).
  const holdPanel = () => {
    keepScrollRef.current = window.scrollY;
  };
  useLayoutEffect(() => {
    const y = keepScrollRef.current;
    if (y == null) return;
    keepScrollRef.current = null;
    const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const target = Math.min(y, max);
    if (window.__goboxLenis?.scrollTo) window.__goboxLenis.scrollTo(target, { immediate: true });
    else window.scrollTo(0, target);
  }, [panel, alertGroup, category]);
  // Đổi tab: không tải lại, cuộn mượt lên đầu trang và giữ chiều cao khung trong lúc cuộn (giống các trang khác)
  const { holdRef: panelHoldRef, holdStyle: panelHoldStyle, switchTab } = useSmoothTabSwitch();
  // Bấm vào dòng / thẻ trong khung tab để làm nổi bật; đổi tab thì bỏ chọn
  const panelRows = useRowHighlight([panel, alertGroup, category, unitQuery]);
  const openPanel = (key) => {
    if (key === panel) return;
    panelRows.clear();
    switchTab(() => {
      setPanel(key);
      if (key === "revenue") {
        setRevAnim(false);
        requestAnimationFrame(() => requestAnimationFrame(() => setRevAnim(true)));
      }
    });
  };

  const load = useCallback(async () => {
    if (lastFacilityRef.current !== facilityId) {
      lastFacilityRef.current = facilityId;
      setStaffDrafts({});
      setUnitDrafts({});
      setSwapOpenId(null);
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
    setStaffDrafts((prev) => {
      const next = { ...prev };
      checkIns.forEach((item) => {
        if (next[item.reservationId] === undefined) {
          next[item.reservationId] = item.assignedStaffId ? String(item.assignedStaffId) : "";
        }
      });
      return next;
    });
    setState({
      data: settledValue(results[0], null),
      units: toList(settledValue(results[1], [])),
      expiring: toList(settledValue(results[2], [])),
      debts: toList(settledValue(results[3], [])),
      roster: toList(settledValue(results[4], [])),
      charges: toList(settledValue(results[6], [])),
      refunds: toList(settledValue(results[7], [])),
      checkInList: checkIns,
      agreements: toList(settledValue(results[9], [])),
    });
    setUpdatedAt(new Date());
    setLoading(false);
  }, [facilityId, facilityLoading, t]);

  async function handleAssignStaff(reservationId) {
    const selection = parseStaffSelection(staffDrafts[reservationId]);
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
      setStaffDrafts((prev) => ({
        ...prev,
        [reservationId]: res?.assignedStaffId ? String(res.assignedStaffId) : "",
      }));
      setCheckInNotice(
        res?.assignedStaffName
          ? `Đã giao đơn ${res.reservationCode} cho nhân viên ${res.assignedStaffName}.`
          : `Đã gỡ phân công nhân viên cho đơn ${res?.reservationCode || reservationId}.`
      );
      await load();
    } catch (err) {
      setCheckInError(err?.message || "Không thể giao việc nhận kho cho nhân viên.");
    } finally {
      setBusyReservationId(null);
    }
  }

  async function handleSwapUnit(item) {
    const draft = unitDrafts[item.reservationId] || {};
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
      setSwapOpenId(null);
      setUnitDrafts((prev) => {
        const next = { ...prev };
        delete next[item.reservationId];
        return next;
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

  const unassignedTasks = useMemo(() => todayTasks.filter((t) => !t.staff?.length), [todayTasks]);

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

  const pendingApprovals = useMemo(() => {
    const pendingCharges = charges.filter((c) => String(c.status || "").toLowerCase() === "pending").length;
    const pendingRefunds = refunds.filter((r) =>
      ["pending", "pending_manager_payout", "pending_counter_payout"].includes(String(r.status || "").toLowerCase())
    ).length;
    return { charges: pendingCharges, refunds: pendingRefunds, total: pendingCharges + pendingRefunds };
  }, [charges, refunds]);


  // Cảnh báo: chỉ những việc vượt ngưỡng / trễ hạn và luôn kèm hành động
  const alerts = useMemo(() => {
    const list = [];
    const unassigned = expiringInfo.soon.filter((i) => !i.assignedStaffId);
    if (unassigned.length)
      list.push({
        tone: "bad",
        icon: Users,
        title: `${unassigned.length} hợp đồng trả kho trong ${CFG.EXPIRING_SOON_DAYS} ngày chưa có Staff kiểm tra`,
        detail: unassigned.slice(0, 2).map((i) => `${i.agreementNo} · Ô ${i.unitCode}`).join(" · "),
        action: "Phân công",
        to: "/manager/expiring-contracts",
      });
    if (stats.urgentTickets > 0)
      list.push({
        tone: "bad",
        icon: Ticket,
        title: `${stats.urgentTickets} sự cố khẩn cấp đang mở`,
        detail: "Cần duyệt hoặc giao Staff xử lý",
        action: "Xem sự cố",
        to: "/manager/tickets",
      });
    if (debtInfo.longOverdue.length) {
      const sum = debtInfo.longOverdue.reduce((s, c) => s + debtInfo.amount(c), 0);
      list.push({
        tone: "bad",
        icon: Wallet,
        title: `${debtInfo.longOverdue.length} khách nợ quá ${CFG.LONG_OVERDUE_DAYS} ngày · ${compactVnd(sum)}`,
        detail: "Cân nhắc khoá kho hoặc gửi thông báo thanh lý",
        action: "Xử lý nợ",
        to: "/manager/delinquent-cases",
      });
    }
    unitTypes
      .filter((g) => g.total > 0 && g.rate >= CFG.UNIT_TYPE_ALERT_RATE)
      .slice(0, 2)
      .forEach((g) =>
        list.push({
          tone: "warn",
          icon: g.cold ? Snowflake : Package,
          title: `${g.name}${g.area ? ` ${g.area} m²` : ""} chỉ còn ${g.available} ô trống`,
          detail: `Lấp đầy ${g.rate}% · ngưỡng cảnh báo ${CFG.UNIT_TYPE_ALERT_RATE}%`,
          action: "Xem ô kho",
          to: "/manager/units",
        })
      );
    if (unassignedTasks.length)
      list.push({
        tone: "warn",
        icon: CalendarClock,
        title: `${unassignedTasks.length} việc hôm nay chưa có nhân viên`,
        detail: [...unassignedTasks]
          .sort((a, b) => new Date(a.start) - new Date(b.start))
          .slice(0, 3)
          .map((x) => `${new Date(x.start).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })} ${x.title}`)
          .join(" · "),
        action: "Giao việc",
        to: "/manager/shifts",
      });
    if (pendingTransferCount > 0)
      list.push({
        tone: "warn",
        icon: ArrowRightLeft,
        title: `${pendingTransferCount} yêu cầu chuyển kho chờ duyệt`,
        detail: "Khách xin đổi sang ô khác",
        action: "Duyệt",
        to: "/manager/transfer-requests",
      });
    if (pendingApprovals.total > 0)
      list.push({
        tone: "warn",
        icon: ReceiptText,
        title: `${pendingApprovals.total} khoản phí chờ duyệt`,
        detail: `${pendingApprovals.charges} phụ phí · ${pendingApprovals.refunds} hoàn cọc`,
        action: "Duyệt",
        to: pendingApprovals.charges ? "/manager/tickets" : "/manager/refund-approvals",
      });
    // Cảnh báo bổ sung từ backend
    const ICONS = { thermometer: Thermometer, lock: Lock, wrench: Wrench, clock: Clock, file: FileText, camera: Camera, ticket: Ticket, package: Package };
    (Array.isArray(data?.alerts) ? data.alerts : []).forEach((a) =>
      list.push({ ...a, tone: a.tone === "bad" ? "bad" : "warn", icon: ICONS[a.icon] || AlertTriangle, to: a.to || "/manager/dashboard" })
    );
    // Việc nghiêm trọng (đỏ) lên trước
    return list.sort((a, b) => Number(b.tone === "bad") - Number(a.tone === "bad"));
  }, [data, expiringInfo, stats.urgentTickets, debtInfo, unitTypes, unassignedTasks, pendingTransferCount, pendingApprovals]);

  const alertChips = useMemo(() => {
    const counts = alerts.reduce((m, a) => {
      const g = alertGroupOf(a.to);
      m[g] = (m[g] || 0) + 1;
      return m;
    }, {});
    return [
      { key: "all", label: "Tất cả", count: alerts.length },
      ...[...ALERT_GROUPS.map(([k]) => k), "other"].filter((k) => counts[k]).map((k) => ({ key: k, label: ALERT_GROUP_LABEL[k], count: counts[k] })),
    ];
  }, [alerts]);
  const visibleAlerts = alertGroup === "all" ? alerts : alerts.filter((a) => alertGroupOf(a.to) === alertGroup);
  // Các tab của khung chi tiết (số bên cạnh = số mục trong tab)
  const panelTabs = [
    { key: "alerts", label: isEn ? "Needs attention" : "Cần xử lý ngay", count: alerts.length },
    { key: "tasks", label: isEn ? "Today's tasks" : "Việc hôm nay", count: todayTasks.length },
    { key: "staff", label: isEn ? "Staff today" : "Nhân sự hôm nay", count: todayStaff.length },
    { key: "units", label: isEn ? "Units" : "Ô kho", count: units.length },
    { key: "expiring", label: isEn ? "Expiring" : "Sắp hết hạn", count: expiringInfo.list.length },
    { key: "revenue", label: isEn ? "Revenue" : "Doanh thu", count: null },
    { key: "debts", label: isEn ? "Collections" : "Công nợ", count: debtInfo.list.length },
  ];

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


  return (
    <div className="-mx-4 -my-6 min-h-full bg-[#f1f0ea] px-4 py-6 lg:-mx-8 lg:-my-8 lg:px-8 lg:py-8 dark:bg-zinc-950">

      {/* Tiêu đề */}
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className="min-w-0">
          <h1 className="text-[22px] font-bold leading-tight tracking-tight text-[#1c1b19] dark:text-zinc-100">
            {isEn ? `Welcome back, ${displayName}!` : `Chào mừng trở lại, ${displayName}!`}
          </h1>
          <p className="mt-1 text-[12.5px] text-[#4e493f] dark:text-zinc-400">
            {isEn ? "Here's what's happening at your facility today." : "Đây là tình hình hoạt động của cơ sở hôm nay."}
          </p>
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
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
      </div>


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

      {loading && !data ? (
        <div className={`${card} py-16 text-center text-xs text-[#9a9389]`}>{t("common.loading", "Đang tải dữ liệu...")}</div>
      ) : (
        <div className="space-y-4">
          {/* 1. KPI */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <KpiCard icon={Activity} label={t("manager.occupancy_rate", "Tỷ lệ lấp đầy")} value={`${stats.occupancyRate.toFixed(1)}%`} to="/manager/units">
              {stats.lastOccupancy != null ? (
                <>
                  <Delta current={stats.occupancyRate} previous={stats.lastOccupancy} format={(v) => v.toFixed(1)} suffix="%" /> so với tháng trước
                </>
              ) : (
                <>
                  {stats.occupiedUnits} / {stats.totalUnits} ô đang thuê
                </>
              )}
              <TargetBar value={stats.occupancyRate} target={CFG.OCCUPANCY_TARGET_RATE} />
              <div className="mt-1.5 text-[11px]">
                Mục tiêu {CFG.OCCUPANCY_TARGET_RATE}%
                {stats.occupancyRate < CFG.OCCUPANCY_TARGET_RATE ? ` · còn thiếu ${(CFG.OCCUPANCY_TARGET_RATE - stats.occupancyRate).toFixed(1)}%` : " · đã đạt"}
              </div>
            </KpiCard>

            <KpiCard
              icon={Package}
              label={t("manager.free_rented", "Ô trống / đang thuê")}
              value={
                <>
                  {stats.availableUnits} <span className="text-lg text-[#9a9389]">/ {stats.occupiedUnits}</span>
                </>
              }
              to="/manager/units"
            >
              Còn {stats.reservedUnits} ô giữ chỗ · {stats.maintenanceUnits} ô bảo trì
            </KpiCard>

            <KpiCard icon={Wallet} label={t("manager.month_revenue", "Doanh thu tháng")} value={compactVnd(stats.revenue)} valueClass="!text-[#91452f]" to="/manager/agreements">
              {stats.lastRevenue != null ? (
                <>
                  <Delta current={stats.revenue} previous={stats.lastRevenue} format={compactVnd} /> so với tháng trước
                </>
              ) : (
                <>{formatVnd(stats.revenue)}</>
              )}
              {stats.revenueTarget ? (
                <>
                  <TargetBar value={(stats.revenue / stats.revenueTarget) * 100} target={100} color="#91452f" />
                  <div className="mt-1.5 text-[11px]">
                    Đạt {Math.round((stats.revenue / stats.revenueTarget) * 100)}% mục tiêu {compactVnd(stats.revenueTarget)}
                  </div>
                </>
              ) : null}
            </KpiCard>

            <KpiCard icon={AlertTriangle} label={t("manager.overdue_debt", "Nợ quá hạn")} value={compactVnd(stats.debt)} valueClass="!text-[#c70036]" to="/manager/delinquent-cases">
              {debtInfo.active.length} hồ sơ nợ · {debtInfo.locked} đã khoá kho
            </KpiCard>

            <KpiCard icon={Ticket} label={t("manager.open_tickets", "Sự cố đang mở")} value={stats.openTickets} to="/manager/tickets">
              {stats.urgentTickets > 0 ? <span className="font-semibold text-[#c70036]">{stats.urgentTickets} khẩn cấp</span> : "Không có sự cố khẩn cấp"}
            </KpiCard>
          </div>

          {/* 2. Khung chi tiết theo tab: mỗi mục là một tab, bấm để đổi nội dung (vẫn trong trang Tổng quan) */}
          <section ref={panelHoldRef} style={panelHoldStyle} className={`${card} flex flex-col`} aria-label="Chi tiết theo mục">
            <div ref={tabsRef} role="tablist" aria-label="Các mục tổng quan" className="relative flex shrink-0 gap-6 overflow-x-auto border-b border-[#c8c1b6] bg-[#f7f5ef] px-5">
              {tabMark && (
                <span aria-hidden="true" className="pointer-events-none absolute bottom-0 left-0 h-0.5 rounded-full bg-[#835132]" style={{ width: tabMark.width, transform: `translateX(${tabMark.left}px)`, transition: tabMove }} />
              )}
              {panelTabs.map((tab) => {
                const on = panel === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={on}
                    data-active={on}
                    onClick={() => openPanel(tab.key)}
                    className={`flex items-center gap-1.5 whitespace-nowrap pb-3 pt-3 text-xs font-bold uppercase tracking-wide transition-colors ${
                      on ? "text-[#835132]" : "text-[#4e493f] hover:text-[#1c1b19]"
                    }`}
                  >
                    {tab.label}
                    {tab.count != null && (
                      <span className={`min-w-[18px] rounded-full px-1.5 py-px text-[10.5px] tracking-normal transition-colors ${on ? "bg-[#835132] text-[#fffefa]" : "bg-[#ebe8e0] text-[#3d3a35]"}`}>
                        {tab.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <div role="tabpanel" ref={panelRows.wrapRef} onClick={panelRows.onClick} className="relative p-5">
              <RowHighlight rect={panelRows.rect} rounded="rounded-lg" />
              {panel === "alerts" &&
                (alerts.length === 0 ? (
                  <EmptyNote>Không có việc nào vượt ngưỡng. Cơ sở đang vận hành ổn định.</EmptyNote>
                ) : (
                  <>
                    <div ref={chipsRef} className="relative mb-3 flex flex-wrap items-center gap-2">
                      {chipMark && (
                        <span aria-hidden="true" className="pointer-events-none absolute left-0 top-0 rounded-full bg-[#1c1b19]" style={{ width: chipMark.width, height: chipMark.height, transform: `translate(${chipMark.left}px, ${chipMark.top}px)`, transition: chipMove }} />
                      )}
                      {alertChips.map((chip) => (
                        <button
                          key={chip.key}
                          type="button"
                          aria-pressed={alertGroup === chip.key}
                          data-active={alertGroup === chip.key}
                          onClick={() => {
                            holdPanel();
                            setAlertGroup(chip.key);
                          }}
                          className={`relative rounded-full border px-2.5 py-1 text-[11.5px] font-semibold transition-colors duration-300 ${
                            alertGroup === chip.key ? "border-transparent text-[#fffefa]" : "border-[#c8c1b6] text-[#3d3a35] hover:border-[#835132]"
                          }`}
                        >
                          {chip.label} · {chip.count}
                        </button>
                      ))}
                    </div>
                    <ul className="flex flex-col gap-2">
                      {visibleAlerts.map((a) => (
                        <li
                          key={a.title}
                          data-row-id={a.title}
                          className={`flex items-center gap-3 rounded-lg border border-l-4 px-3.5 py-2.5 ${
                            a.tone === "bad" ? "border-[#f3b4ae] border-l-[#d92d20] bg-[#fff6f5]" : "border-[#ecd6a3] border-l-[#dc6803] bg-[#fffbf0]"
                          }`}
                        >
                          <a.icon size={18} className={a.tone === "bad" ? "text-[#b42318]" : "text-[#b54708]"} aria-hidden="true" />
                          <div className="min-w-0 flex-1">
                            <p className={`text-[10.5px] font-bold uppercase tracking-wide ${a.tone === "bad" ? "text-[#912018]" : "text-[#93370d]"}`}>{ALERT_GROUP_LABEL[alertGroupOf(a.to)]}</p>
                            <p className="text-[13px] font-semibold text-[#1c1b19]">{a.title}</p>
                            {a.detail && <p className="truncate text-xs text-[#4e493f]">{a.detail}</p>}
                          </div>
                          <Link to={a.to} className="shrink-0 rounded-md bg-[#1c1b19] px-3 py-1.5 text-xs font-semibold text-[#fffefa] hover:bg-[#4e493f]">
                            {a.action}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </>
                ))}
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

          {/* 3. Việc nhận kho chờ bàn giao (FR-2-06, FR-5-14): Giao nhân viên & đổi ô kho */}
          <section className={`${card} p-5`} aria-label="Việc nhận kho chờ bàn giao">
            <div className="mb-3.5 flex flex-wrap items-start justify-between gap-2 border-b border-[#e3e0d8] pb-3 dark:border-zinc-800">
              <div>
                <h2 className="text-[17px] font-bold text-[#282828] dark:text-zinc-100">
                  Việc nhận kho chờ bàn giao ({checkInList.length})
                </h2>
                <p className="mt-0.5 text-xs text-[#655e54] dark:text-zinc-400">
                  Giao nhân viên phụ trách nhận kho và đổi ô kho (nếu cần) trước khi khách đến.
                </p>
              </div>
              <Link to="/manager/reservations" className="text-xs font-semibold text-[#835132] hover:underline dark:text-amber-300">
                Đơn đặt kho →
              </Link>
            </div>

            {checkInNotice && (
              <div className="mb-3 rounded-md border border-[#b7e1cd] bg-[#e6f4ec] px-3 py-2 text-xs font-medium text-[#027a48]">
                {checkInNotice}
              </div>
            )}
            {checkInError && (
              <div role="alert" className="mb-3 rounded-md border border-[#f3b4ae] bg-[#fff6f5] px-3 py-2 text-xs font-medium text-[#b42318]">
                {checkInError}
              </div>
            )}

            {checkInList.length === 0 ? (
              <EmptyNote>Hiện không có đơn đặt chỗ nào ở trạng thái chờ nhận kho (confirmed).</EmptyNote>
            ) : (
              <div className="space-y-3">
                {checkInList.map((item) => {
                  const isBusy = busyReservationId === item.reservationId;
                  const isSwapOpen = swapOpenId === item.reservationId;
                  const backupUnits = item.availableBackupUnits || [];
                  const draftUnit = unitDrafts[item.reservationId] || {};
                  return (
                    <div key={item.reservationId} className="rounded-lg border border-[#d2cfc6] bg-[#f7f5ef]/70 p-3.5 text-xs dark:border-zinc-800 dark:bg-zinc-800/40">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-[#1c1b19] dark:text-zinc-100">{item.reservationCode}</span>
                          <Pill tone="cold">
                            Ô {item.assignedUnitCode || "Chưa gán"} · {item.unitTypeName}
                          </Pill>
                          <Pill tone={item.assignedStaffName ? "ok" : "warn"}>
                            {item.assignedStaffName ? `Staff: ${item.assignedStaffName}` : "Chưa giao Staff"}
                          </Pill>
                        </div>
                        <span className="text-[#4e493f] dark:text-zinc-400">
                          Nhận kho: <strong className="text-[#1c1b19] dark:text-zinc-200">{item.startDate}{item.expectedArrivalTime ? ` (${item.expectedArrivalTime})` : ""}</strong> → {item.endDate}
                        </span>
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[#4e493f] dark:text-zinc-300">
                        <span>
                          Khách: <strong className="text-[#1c1b19] dark:text-zinc-100">{item.customerName}</strong> ({item.customerPhone || "—"})
                        </span>
                        <span className="font-semibold text-[#1c1b19] dark:text-zinc-100">{formatVnd(item.quotedTotal)}</span>
                      </div>

                      <GoodsSummary categories={item.goodsCategories} description={item.goodsDescription} />

                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#deddd7] pt-2.5 dark:border-zinc-700">
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            aria-label={`Chọn nhân viên cho đơn ${item.reservationCode}`}
                            value={staffDrafts[item.reservationId] ?? ""}
                            onChange={(e) =>
                              setStaffDrafts((prev) => ({ ...prev, [item.reservationId]: e.target.value }))
                            }
                            className="h-8 rounded-md border border-[#c8c1b6] bg-[#fffefa] px-2 text-xs text-[#282828] focus:border-[#835132] focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                          >
                            <option value="">-- Chưa giao nhân viên --</option>
                            {staffList.map((st) => (
                              <option key={staffOptionId(st)} value={staffOptionId(st)}>
                                {st.fullName || st.name} ({st.email})
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleAssignStaff(item.reservationId)}
                            className="h-8 rounded-md bg-[#282828] px-3 text-xs font-semibold text-[#fffefa] transition hover:bg-[#4e493f] disabled:opacity-50"
                          >
                            {isBusy ? "Đang lưu..." : "Giao việc"}
                          </button>
                        </div>

                        {backupUnits.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setSwapOpenId(isSwapOpen ? null : item.reservationId)}
                            className="h-8 rounded-md border border-[#d6b36a] bg-[#fef0c7] px-3 text-xs font-semibold text-[#93370d] transition hover:bg-[#fde3a7]"
                          >
                            {isSwapOpen ? "Đóng đổi ô" : `Đổi ô kho (${backupUnits.length} ô trống)`}
                          </button>
                        )}
                      </div>

                      {isSwapOpen && backupUnits.length > 0 && (
                        <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-md border border-[#ecd6a3] bg-[#fffbf0] p-2.5">
                          <select
                            aria-label={`Chọn ô kho thay thế cho đơn ${item.reservationCode}`}
                            value={draftUnit.storageUnitId || String(backupUnits[0].unitId)}
                            onChange={(e) =>
                              setUnitDrafts((prev) => ({
                                ...prev,
                                [item.reservationId]: { ...prev[item.reservationId], storageUnitId: e.target.value },
                              }))
                            }
                            className="h-8 rounded-md border border-[#d6b36a] bg-[#fffefa] px-2 text-xs text-[#282828] focus:border-[#835132] focus:outline-none"
                          >
                            {backupUnits.map((bu) => (
                              <option key={bu.unitId} value={String(bu.unitId)}>
                                {bu.unitCode} ({bu.unitTypeName})
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            value={draftUnit.reason || ""}
                            onChange={(e) =>
                              setUnitDrafts((prev) => ({
                                ...prev,
                                [item.reservationId]: { ...prev[item.reservationId], reason: e.target.value },
                              }))
                            }
                            placeholder="Lý do đổi ô (tùy chọn)"
                            className="h-8 flex-1 min-w-[180px] rounded-md border border-[#d6b36a] bg-[#fffefa] px-2.5 text-xs text-[#282828] focus:border-[#835132] focus:outline-none"
                          />
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleSwapUnit(item)}
                            className="h-8 rounded-md bg-[#835132] px-3 text-xs font-semibold text-[#fffefa] transition hover:bg-[#6e432a] disabled:opacity-50"
                          >
                            Xác nhận đổi ô
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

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
