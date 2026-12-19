import { useManagerAlerts, startOfToday, fixText, isColdUnit } from "../context/managerAlertData";
import ManagerAttention from "../components/ManagerAttention";
import ManagerOverview from "../components/ManagerOverview";
import { useMemo, useState } from "react";
import { Link, Navigate, useLocation, useSearchParams } from "react-router-dom";
import {
  Download,
  FileWarning,
  Search,
  RefreshCw,
} from "lucide-react";
import { useManagerFacility } from "../context/ManagerFacilityContext";
import { useLanguage } from "../context/LanguageContext";
import { formatVnd } from "../lib/utils";
import BUSINESS_CONFIG from "../config/businessConfig";
import ManagerTodayWork from "../components/ManagerTodayWork";
import {
  OccupancyDetail,
  RevenueBars,
  RevenueDetail,
  StatsModal,
  TypeFillBars,
} from "../components/ManagerDashboardCharts";
import { RowHighlight, useRowHighlight } from "../components/RowHighlight";
import { useStorageNames } from "../hooks/useStorageNames";
/**
 * Trang Tổng quan cơ sở cho Facility Manager (giao diện theo Home Core).
 * Mọi số liệu lấy từ API Manager hiện có; khối nào chưa có API thì hiện trạng thái trống.
 */

const CFG = BUSINESS_CONFIG.MANAGER_DASHBOARD;
function formatShortDate(value) {
  if (!value) return "—";
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleDateString("vi-VN");
}
const DEBT_ACTION_LABEL = {
  reminder_sent: "fm.payment_reminder",
  customer_contacted: "fm.contacted",
  late_fee_added: "fm.late_fee_added",
  credential_suspended: "fm.access_suspended",
  payment_plan: "fm.move_out_scheduled",
  waived: "fm.debt_waived",
  termination_started: "fm.termination_started",
  note: "fm.note",
};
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
  rented: ["fm.occupied", "warm"],
  free: ["fm.vacant", "ok"],
  paid: ["fm.rented_awaiting_check_in", "warn"],
  reserved: ["fm.reserved", "warn"],
  maintenance: ["fm.maintenance", "neutral"],
  overdue: ["fm.overdue_move_out", "bad"],
};

export default function ManagerDashboard() {
  const names = useStorageNames();
  const { t, lang } = useLanguage();
  const isEn = lang === "en";
  const { facilityId, activeFacility, loading: facilityLoading, transferUnavailable, refreshTransferRequests } = useManagerFacility();

  const [category, setCategory] = useState("all"); // all | normal | cold
  const { state, staffList, loading, error, updatedAt, load, now, stats, todayTasks,
    unitTypes: allUnitTypes, expiringInfo, debtInfo, alerts } = useManagerAlerts();
  const { data, units, agreements = [] } = state;
  const unitTypes = allUnitTypes.filter(g => category === "all" || (category === "cold" ? g.cold : !g.cold));
  const [params] = useSearchParams();
  const tab = params.get("tab") === "staff" ? "tasks" : params.get("tab");
  const panel = ["tasks", "units", "expiring", "revenue", "debts"].includes(tab) ? tab : "alerts";
  const [unitQuery, setUnitQuery] = useState(""); // ô tìm kiếm trong tab Ô kho
  const revAnim = panel === "revenue";
  const { pathname, hash } = useLocation();
  const attention = pathname.endsWith("/attention");
  const showDetail = !attention && panel !== "alerts";
  // Bấm vào dòng / thẻ trong khung tab để làm nổi bật; đổi tab thì bỏ chọn
  const { wrapRef, onClick: onRowClick, rect } = useRowHighlight([panel, category, unitQuery]);
  // Bảng ô kho: từng ô kho, kèm người thuê và ngày thuê – trả lấy từ hợp đồng của ô đó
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
        if (u.paidAwaitingCheckIn) status = "paid";
        else if (a && (String(a.status).toLowerCase() === "overdue" || (end != null && end < today))) status = "overdue";
        const area = Number(u.customAreaM2 ?? u.areaM2 ?? u.customAreaM ?? u.areaM) || null;
        return {
          id: u.id ?? u.unitCode,
          cold: isColdUnit(u),
          code: u.unitCode,
          name: names.unitType(fixText(u.unitTypeName || u.categoryName)) || "—",
          size: area ? `${area} m²` : "—",
          owner: a?.customerName || "",
          from: a?.startDate || null,
          to: a?.endDate || null,
          status,
        };
      })
      .sort((x, y) => String(x.code).localeCompare(String(y.code), "vi", { numeric: true }));
  }, [units, agreements, category, names]);

  // Tìm theo tên người thuê, mã/tên kho, trạng thái hoặc ngày thuê – trả (vd "12/2026", "15/01")
  const visibleUnitRows = useMemo(() => {
    const q = normalizeSearch(unitQuery);
    if (!q) return unitRows;
    const words = q.split(/\s+/);
    return unitRows.filter((r) => {
      const text = normalizeSearch(
        [r.code, r.name, r.size, r.owner, t(UNIT_STATUS[r.status][0]), r.from && formatShortDate(r.from), r.to && formatShortDate(r.to), r.cold ? "kho lanh" : "kho thuong"].join(" ")
      );
      return words.every((w) => text.includes(w));
    });
  }, [unitRows, unitQuery]);

  const titles = {
    tasks: t("work.board"),
    units: isEn ? "Units" : t("fm.unit"), expiring: t("fm.ui_expiring"),
    revenue: t("fm.ui_revenue"), debts: t("fm.ui_collections"),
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
      [t("fm.facility_overview_report"), names.facility(activeFacility?.name) || ""],
      [t("fm.time_169"), new Date().toLocaleString("vi-VN")],
      [],
      [t("fm.metric"), t("fm.value")],
      [t("fm.occupancy"), stats.occupancyRate.toFixed(1)],
      [t("fm.total_units"), stats.totalUnits],
      [t("fm.rented"), stats.occupiedUnits],
      [t("fm.available"), stats.availableUnits],
      [t("work.paid"), stats.paid],
      [t("fm.reserved"), stats.reservedUnits - stats.paid],
      [t("fm.maintenance"), stats.maintenanceUnits],
      [t("fm.monthly_revenue_vnd"), stats.revenue],
      [t("fm.overdue_balance_vnd"), stats.debt],
      [t("fm.open_incidents"), stats.openTickets],
      [],
      [t("fm.kind"), t("fm.area_m"), t("fm.total"), t("fm.occupied_or_reserved"), t("fm.available"), t("fm.occupancy_181")],
      ...unitTypes.map((g) => [g.name, g.area ?? "", g.total, g.occupied, g.available, g.rate]),
      [],
      [t("fm.customer_in_arrears"), t("fm.contract"), t("fm.unit"), t("fm.days_overdue"), t("fm.amount_owed_vnd"), t("fm.state")],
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
  if (hash === "#fm-handover") return <Navigate replace to="/manager/reservations" />;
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

      {!loading && !data ? (error ? null : <EmptyNote>{isEn ? "No facility data available." : t("fm.no_facility_data_yet")}</EmptyNote>) : loading && !data ? (
        <div className={`${card} py-16 text-center text-xs text-[#9a9389]`}>{t("common.loading", "Đang tải dữ liệu...")}</div>
      ) : (
        <div className="fm-layout">
          {!attention && !showDetail && <ManagerOverview facility={names.facility(activeFacility?.name)} stats={stats} items={todayTasks}
            en={isEn} now={now} expiringCount={expiringInfo.soon.length} days={CFG.EXPIRING_SOON_DAYS}
            unavailable={{...state.unavailable, transfers: transferUnavailable}}>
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
          <Download size={15} /> {t("fm.export_report")}
        </button>
        </div>
          </ManagerOverview>}

          {attention && <ManagerAttention alerts={alerts} en={isEn} loading={loading}
            updatedAt={updatedAt} refresh={() => { load(); refreshTransferRequests(); }}
            unavailable={{...state.unavailable, bookings: state.bookingsUnavailable, transfers: transferUnavailable}} />}
          {showDetail && panel === "tasks" && <ManagerTodayWork key={facilityId} schedule={data?.dailySchedule} now={now}
            staff={state.staffUnavailable ? null : staffList} facilityId={facilityId} refresh={load} />}
          {showDetail && panel !== "tasks" && <>
          <div className="fm-heading">
            <h1>{titles[panel]}</h1>
            <Link to="/manager/dashboard">{t("fm.ui_back_to_metrics")}</Link>
          </div>
          <section id="fm-details" className={card} aria-label={titles[panel]}>
            <div ref={wrapRef} onClick={onRowClick} className="relative p-5">
              <RowHighlight rect={rect} rounded="rounded-lg" />
              {panel === "units" && (
            <section>
              <SectionHeader title={t("fm.unit_status")} to="/manager/units" linkLabel={t("fm.floor")} />
              <div className="mb-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {[
                  ["ok", t("fm.available"), stats.availableUnits],
                  ["warm", t("fm.rented"), stats.occupiedUnits],
                  ...(stats.paid ? [["warm",t("work.paid"),stats.paid]] : []),
                  ["warn", t("fm.reserved"), stats.reservedUnits - stats.paid],
                  ["bad", t("fm.maintenance"), stats.maintenanceUnits],
                ].map(([tone, label, n]) => (
                  <div key={label} className={`${tile} p-3 text-center`}>
                    <Pill tone={tone}>{label}</Pill>
                    <div className="mt-1 text-[22px] font-bold text-[#282828] dark:text-zinc-100">{n}</div>
                  </div>
                ))}
              </div>
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-[#3d3a35]">{t("fm.kind")}</span>
                <div className="inline-flex rounded-md border border-[#deddd7] bg-[#f1f0ea] p-0.5" role="tablist">
                  {[
                    ["all", t("fm.all")],
                    ["normal", t("fm.normal")],
                    ["cold", t("fm.cold")],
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
                  <span className="sr-only">{t("fm.find")}</span>
                  <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#5b554b]" aria-hidden="true" />
                  <input
                    type="search"
                    value={unitQuery}
                    onChange={(e) => setUnitQuery(e.target.value)}
                    placeholder={t("fm.query")}
                    className="h-8 w-full rounded-md border border-[#c8c1b6] bg-[#fffefa] pl-8 pr-3 text-xs text-[#1c1b19] placeholder:text-[#6f685e] focus:border-[#835132] focus:outline-none focus:ring-2 focus:ring-[#835132]/20"
                  />
                </label>
              </div>
              {visibleUnitRows.length === 0 ? (
                <EmptyNote>{unitQuery ? t("fm.not_found") : t("fm.none")}</EmptyNote>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr>
                        <th className={th}>{t("fm.kind")}</th>
                        <th className={th}>{t("fm.code")}</th>
                        <th className={th}>{t("fm.size")}</th>
                        <th className={th}>{t("fm.tenant")}</th>
                        <th className={th}>{t("fm.state")}</th>
                        <th className={th}>{t("fm.dates")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleUnitRows.map((r) => (
                        <tr key={r.id}>
                          <td className={td}>
                            <Pill tone={r.cold ? "cold" : "warm"}>{r.cold ? t("fm.cold") : t("fm.normal")}</Pill>
                          </td>
                          <td className={`${td} font-mono font-semibold`}>{r.code}</td>
                          <td className={`${td} whitespace-nowrap`}>{r.size}</td>
                          <td className={td}>{r.owner || <span className="text-[#6f685e]">—</span>}</td>
                          <td className={td}>
                            <Pill tone={UNIT_STATUS[r.status][1]}>{r.status === "paid" ? t("work.paid") : t("fm."+r.status)}</Pill>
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
              <SectionHeader title={t("fm.expiring")} to="/manager/expiring-contracts" linkLabel={t("fm.end")} />
              {expiringInfo.list.length === 0 ? (
                <EmptyNote>{t("fm.no_end")}</EmptyNote>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr>
                        <th className={th}>{t("fm.contract")}</th>
                        <th className={th}>{t("fm.customer")}</th>
                        <th className={th}>{t("fm.unit")}</th>
                        <th className={th}>{t("fm.expiry")}</th>
                        <th className={`${th} text-right`}>{t("fm.state")}</th>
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
                            <span className="ml-1 text-[11px] text-[#9a9389]">({item.days === 0 ? t("fm.today") : `${item.days} ${t("fm.days")}`})</span>
                          </td>
                          <td className={`${td} text-right`}>
                            {item.isMoveOutRequested ? (
                              <Pill tone="warm">{t("fm.requested")}</Pill>
                            ) : item.assignedStaffId ? (
                              <Pill tone="ok">{t("fm.assigned")}</Pill>
                            ) : (
                              <Pill tone="warn">{t("fm.unassigned")}</Pill>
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
              <SectionHeader title={`${t("fm.revenue")} ${thisYear}`}>
                <span className="text-[11px] text-[#9a9389]">{t("fm.scale")}</span>
                <button type="button" onClick={() => openDetail("revenue")} className="ml-auto text-xs font-semibold text-[#835132] hover:underline">
                  {t("fm.details")}
                </button>
              </SectionHeader>
              {revenueByYear?.[thisYear] ? (
                <RevenueBars values={revenueByYear[thisYear]} animate={revAnim} highlight={new Date().getMonth()} />
              ) : (
                <EmptyNote>{t("fm.no_monthly_revenue_data_yet")}</EmptyNote>
              )}
            </section>
            <section className="lg:border-l lg:border-[#e3e0d8] lg:pl-5">
              <SectionHeader title={t("fm.occupancy")}>
                <button type="button" onClick={() => openDetail("occupancy")} className="ml-auto text-xs font-semibold text-[#835132] hover:underline">
                  {t("fm.details")}
                </button>
              </SectionHeader>
              {unitTypes.length === 0 ? (
                <EmptyNote>{t("fm.no_units")}</EmptyNote>
              ) : (
                <>
                  <div>
                    <div>
                      <TypeFillBars groups={unitTypes} animate={revAnim} alertRate={CFG.UNIT_TYPE_ALERT_RATE} onClick={() => openDetail("occupancy")} />
                    </div>
                  </div>
                  <p className="pt-3 text-[11px] text-[#9a9389]">{t("fm.alert")} {CFG.UNIT_TYPE_ALERT_RATE}%</p>
                </>
              )}
            </section>
                </div>
              )}
              {panel === "debts" && (
          <section>
            <SectionHeader icon={FileWarning} title={t("fm.debts")} to="/manager/delinquent-cases" linkLabel={t("fm.collections")}>
              {debtInfo.grace > 0 && <Pill tone="warn">{debtInfo.grace} {t("fm.grace")}</Pill>}
              {debtInfo.locked > 0 && <Pill tone="bad">{debtInfo.locked} {t("fm.locked")}</Pill>}
            </SectionHeader>
            {debtInfo.list.length === 0 ? (
              <EmptyNote>{t("fm.no_debt")}</EmptyNote>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead>
                    <tr>
                      <th className={th}>{t("fm.customer")}</th>
                      <th className={th}>{t("fm.contract")}</th>
                      <th className={th}>{t("fm.unit")}</th>
                      <th className={th}>{t("fm.late")}</th>
                      <th className={`${th} text-right`}>{t("fm.debt")}</th>
                      <th className={th}>{t("fm.state")}</th>
                      <th className={th}>{t("fm.contact")}</th>
                      <th className={th}>{t("fm.last")}</th>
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
                          <td className={td}>{c.overdueDays != null ? `${c.overdueDays} ${t("fm.days")}` : "—"}</td>
                          <td className={`${td} text-right font-bold text-[#c70036]`}>{formatVnd(debtInfo.amount(c))}</td>
                          <td className={td}>
                            {locked ? <Pill tone="bad">{t("fm.locked")}</Pill> : c.status === "grace" ? <Pill tone="warn">{t("fm.grace")}</Pill> : <Pill tone="neutral">{t("fm.late")}</Pill>}
                          </td>
                          <td className={`${td} whitespace-nowrap`}>{last ? formatShortDate(last.createdAt || last.actionAt) : "—"}</td>
                          <td className={`${td} text-[#4e493f]`}>{last ? t(DEBT_ACTION_LABEL[last.actionType]) || last.actionType : t("fm.never")}</td>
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

          <StatsModal
            open={detail === "revenue"}
            onClose={() => setDetail(null)}
            title={t("fm.revenue_stats")}
            subtitle={names.facility(activeFacility?.name) || t("fm.site")}
            years={revenueYears}
            year={detailYear}
            onYear={setDetailYear}
          >
            <RevenueDetail byYear={revenueByYear} year={detailYear} />
          </StatsModal>
          <StatsModal
            open={detail === "occupancy"}
            onClose={() => setDetail(null)}
            title={t("fm.fill_stats")}
            subtitle={names.facility(activeFacility?.name) || t("fm.site")}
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
