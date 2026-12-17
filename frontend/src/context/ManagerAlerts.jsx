import { managerUnitType } from "../locales/manager";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { ArrowRightLeft, CalendarClock, Package, ReceiptText, Snowflake, Ticket, Users, Wallet } from "lucide-react";
import { useManagerFacility } from "./ManagerFacilityContext";
import { useLanguage } from "./LanguageContext";
import { ManagerAlerts, daysUntil, compactVnd, fixText, isColdUnit } from "./managerAlertData";
import BUSINESS_CONFIG from "../config/businessConfig";
import managerService from "../api/managerCoreService";
import managerExpiringContractsService from "../api/managerExpiringContractsService";
import PAGINATION from "../constants/pagination";
import { workForDay } from "../domain/usecases/managerWork";

const CFG = BUSINESS_CONFIG.MANAGER_DASHBOARD;

const toList = (value) => (Array.isArray(value) ? value : Array.isArray(value?.items) ? value.items : []);
const settledValue = (result, fallback) => (result?.status === "fulfilled" ? result.value : fallback);

export function ManagerAlertsProvider({ children }) {
  const { facilityId } = useManagerFacility();
  return <FacilityAlerts key={facilityId}>{children}</FacilityAlerts>;
}

function FacilityAlerts({ children }) {
  const { facilityId, loading: facilityLoading, pendingTransfers = [], transferUnavailable } = useManagerFacility();
  const { lang, t } = useLanguage();
  const isEn = lang === "en";
  const { pathname } = useLocation();
  const dashboard = pathname.startsWith("/manager/dashboard");
  const reviewingCharges = pathname === "/manager/charge-proposals";
  const sequence = useRef(0);
  const [state, setState] = useState({ data: null, units: [], agreements: [], expiring: [], debts: [], charges: [], refunds: [] });
  const [staffList, setStaffList] = useState([]);
  const [loadingData, setLoading] = useState(true);
  const loading = facilityLoading || (!!facilityId && loadingData);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState(null);
  const load = useCallback(async () => {
    if (!facilityId || facilityLoading) return;
    const request = ++sequence.current;
    setLoading(true);
    setError("");
    const results = await Promise.allSettled([
      managerService.getDashboard(facilityId),
      managerService.getUnits(facilityId, { pageSize: PAGINATION.MAX_PAGE_SIZE }),
      managerExpiringContractsService.getExpiringCases({ facilityId }),
      managerService.getDelinquentCases(facilityId),
      managerService.getChargeProposals(facilityId),
      managerService.getRefundApprovals(facilityId),
      dashboard ? managerService.getAgreements(facilityId, { pageSize: PAGINATION.MAX_PAGE_SIZE }) : [],
      dashboard && managerService.getFacilityStaff
        ? managerService.getFacilityStaff(facilityId, { pageSize: 100 })
        : Promise.resolve({ items: [] }),
    ]);
    if (request !== sequence.current) return;
    if (results[0].status === "rejected") {
      setError(results[0].reason?.message || t("fm.dashboard_error"));
    }
    const rawStaff = toList(settledValue(results[7], []));
    setStaffList(rawStaff.filter((s) => (!s.assignmentRole || s.assignmentRole === "facility_staff") && String(s.employmentStatus || s.status || "active").toLowerCase() === "active"));
    setState({
      data: settledValue(results[0], null),
      units: toList(settledValue(results[1], [])),
      expiring: toList(settledValue(results[2], [])),
      debts: toList(settledValue(results[3], [])),
      charges: toList(settledValue(results[4], [])),
      refunds: toList(settledValue(results[5], [])),
      staffUnavailable: results[7].status === "rejected",
      unavailable: { units: results[1].status === "rejected", charges: results[4].status === "rejected", refunds: results[5].status === "rejected",
        debts: results[3].status === "rejected", expiring: results[2].status === "rejected" },
      agreements: toList(settledValue(results[6], [])),
    });
    setUpdatedAt(new Date());
    setLoading(false);
  }, [facilityId, facilityLoading, dashboard, t]);

  useEffect(() => {
    // Defer until the facility is resolved and discard superseded requests.
    const timer = setTimeout(load, 0);
    return () => clearTimeout(timer);
  }, [load, reviewingCharges]);

  const { data, units, expiring, debts, charges, refunds } = state;

  // Cập nhật hạn công việc mỗi phút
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
      paid: data?.paidAwaitingCheckInCount ?? 0,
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
    };
  }, [data, units]);

  // Lấp đầy theo loại kho (tính từ danh sách ô kho)
  const todayTasks = workForDay(data?.dailySchedule, now);

  const unitTypes = useMemo(() => {
    const groups = new Map();
    units
      .forEach((u) => {
        const area = u.customAreaM || u.areaM;
        const name = managerUnitType(fixText(u.unitTypeName || u.categoryName), lang) || t("manager.unit_type_other", "Khác");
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
  }, [units, t, lang]);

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
    t("fm.ui_check_progress_and_assignment"), t("fm.ui_view_tickets"), "tickets");

  const arrivals = todayTasks?.filter(item => item.source === "reservation") ?? [];
  if (arrivals.length) {
    add("arrivals", "urgent", Users,
      tr(`${arrivals.length} đơn đến hạn nhận kho cần phân công`, `${arrivals.length} check-ins due for assignment`),
      t("work.check_in"), t("work.board"), "dashboard?tab=tasks&type=check_in");
  }

  const fees = countStatus(charges, "pending");
  if (fees) add("charges", "approval", ReceiptText, tr(`${fees} đề xuất phí chờ duyệt`, `${fees} pending charges`),
    t("fm.ui_charges_from_support_tickets"), t("fm.ui_review"), "charge-proposals");
  const transfers = countStatus(pendingTransfers, "pending");
  if (transfers) add("transfers", "approval", ArrowRightLeft, tr(`${transfers} yêu cầu chuyển kho chờ duyệt`, `${transfers} pending transfers`),
    t("fm.ui_review_the_destination_and_move_date"), t("fm.ui_review"), "transfer-requests");
  const pending = countStatus(refunds, "pending", "requested");
  if (pending) add("refunds", "approval", Wallet, tr(`${pending} yêu cầu hoàn tiền cần xem xét`, `${pending} refund requests to review`),
    t("fm.ui_review_amounts_and_deductions"), t("fm.ui_review"), "refund-approvals");

  const paid = countStatus(pendingTransfers, "paid");
  if (paid) add("paid", "notice", ArrowRightLeft, tr(`${paid} yêu cầu chuyển kho đã thanh toán`, `${paid} paid transfers`),
    t("fm.ui_check_transfer_progress"), t("fm.ui_view_transfers"), "transfer-requests");
  const payouts = countStatus(refunds, "pending_manager_payout", "pending_counter_payout");
  if (payouts) add("payouts", "notice", Wallet, tr(`${payouts} khoản hoàn tiền chờ chi`, `${payouts} refunds awaiting payout`),
    t("fm.ui_manager_or_counter_payout"), t("fm.ui_view_refunds"), "refund-approvals");
  const returns = expiringInfo.soon.filter(item => item.isMoveOutRequested && !item.assignedStaffId &&
    item.inspectionStatus === "unassigned" && !["completed","terminated"].includes(item.status));
  if (returns.length) add("returns", "notice", CalendarClock,
    tr(`${returns.length} yêu cầu trả kho chưa giao người kiểm tra`, `${returns.length} unassigned move-out inspections`),
    tr(`Trong ${CFG.EXPIRING_SOON_DAYS} ngày tới`, `Within ${CFG.EXPIRING_SOON_DAYS} days`), t("fm.ui_assign"), "expiring-contracts");
  const late = debtInfo.longOverdue;
  if (late.length) add("debt", "notice", Wallet,
    tr(`${late.length} hồ sơ nợ quá ${CFG.LONG_OVERDUE_DAYS} ${t("fm.days")}`, `${late.length} cases over ${CFG.LONG_OVERDUE_DAYS} days overdue`),
    compactVnd(late.reduce((total, item) => total + debtInfo.amount(item), 0)), t("fm.ui_view_debt"), "delinquent-cases");
  for (const g of unitTypes.filter(item => item.rate >= CFG.UNIT_TYPE_ALERT_RATE)) {
    add(g.key, "notice", g.cold ? Snowflake : Package,
      tr(`${g.name} · ${g.available ? "Còn " + g.available + " ô trống" : "Hết ô trống"}`, `${g.name} · ${g.available} available`),
      tr(`${g.occupied}/${g.total} ô đang thuê hoặc giữ chỗ`, `${g.occupied}/${g.total} rented or reserved`),
      t("fm.ui_view_map"), "units");
  }

  const partial = !!error || transferUnavailable || !todayTasks || Object.values(state.unavailable || {}).some(Boolean);
  return <ManagerAlerts.Provider value={{ state, staffList, loading, error, updatedAt, load, now, stats,
    todayTasks, unitTypes, expiringInfo, debtInfo, alerts, partial }}>{children}</ManagerAlerts.Provider>;
}
