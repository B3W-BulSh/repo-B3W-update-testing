import { cityLabel, facilityStatuses, operationsLabel } from "../locales/operations";
import { useLanguage } from "../context/LanguageContext";
import { useCallback, useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  Users,
  RefreshCw,
  Boxes,
  Search,
  Download,
  Upload,
  TriangleAlert,
  ChartNoAxesCombined,
} from "lucide-react";
import adminDashboardService from "../api/adminDashboardService";
import { useStorageNames } from "../hooks/useStorageNames";
import { facilityName } from "../domain/usecases/storageNames";

const number = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const money = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 });
const compactMoney = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const format = (value, type) =>
  value == null ? "—" : type === "money" ? money.format(value) : number.format(value) + (type === "rate" ? "%" : "");
const clamp = (value) => Math.max(0, Math.min(100, Number(value) || 0));


function RevenueBreakdown({ revenue, label }) {
  const [periodIndex, setPeriodIndex] = useState(1);
  const periodNames = [label("Tháng trước", "Last month"), label("Tháng này", "This month"), label("Toàn kỳ", "All time")];
  const periods = [revenue.lastMonth, revenue.thisMonth, revenue.lifetime];
  const rows = [
    ["grossReceipts", "Tổng tiền thực thu", "Gross receipts"],
    ["depositCollected", "Tiền cọc đã thu", "Deposits collected"],
    ["taxCollected", "Thuế đã thu", "Tax collected"],
    ["unallocatedReceipts", "Tiền thu chưa phân bổ", "Unallocated receipts"],
    ["rentalRevenue", "Tiền thuê và bảo hiểm", "Rent and insurance"],
    ["insurancePremium", "Trong đó, phí bảo hiểm", "Of which insurance premiums"],
    ["feeIncome", "Phí dịch vụ và phụ phí", "Fees and surcharges"],
    ["depositApplied", "Tổng khấu trừ từ cọc", "Income from applied deposits"],
    ["unclassifiedReceipts", "Thu chưa phân loại", "Unclassified income"],
    ["refunded", "Tổng tiền đã hoàn", "Completed refunds"],
    ["depositReturned", "Trong đó, hoàn cọc", "Of which deposits returned"],
    ["taxReturned", "Thuế đã hoàn", "Tax returned"],
    ["unallocatedReturned", "Hoàn tiền chưa phân bổ", "Unallocated funds returned"],
    ["compensationPaid", "Bồi thường đã chi", "Compensation paid"],
    ["netRevenue", "Doanh thu ròng", "Net revenue"],
  ];
  const optional = ["unallocatedReceipts", "unclassifiedReceipts", "taxReturned", "unallocatedReturned"];
  const included = ["insurancePremium", "depositApplied", "depositReturned", "taxReturned", "unallocatedReturned"];
  return (
    <section className="reference-card revenue-breakdown" aria-labelledby="revenue-title">
      <div className="reference-card-heading">
        <h2 id="revenue-title">{label("Chi tiết doanh thu", "Revenue breakdown")}</h2>
        <span>{label("Cọc đang giữ", "Deposits held")} <strong>{format(revenue.depositHeld, "money")}</strong></span>
      </div>
      <select className="revenue-period" value={periodIndex} aria-label={label("Kỳ báo cáo", "Reporting period")}
        onChange={event => setPeriodIndex(Number(event.target.value))}>
        {periodNames.map((name, index) => <option key={name} value={index}>{name}</option>)}
      </select>
      <div className="revenue-scroll" role="region" aria-labelledby="revenue-title" tabIndex={0}>
        <table aria-labelledby="revenue-title">
          <thead><tr>
            <th scope="col">{label("Khoản mục", "Item")}</th>
            {periodNames.map((name, index) => <th key={name} scope="col" data-selected={index === periodIndex}>{name}</th>)}
          </tr></thead>
          <tbody>
            {rows.filter(([key]) => !optional.includes(key) || periods.some(period => period?.[key])).map(([key, vi, en]) => (
              <tr key={key} className={included.includes(key) ? "revenue-included" : undefined}>
                <th scope="row">{label(vi, en)}</th>
                {periods.map((period, index) => <td key={index} data-selected={index === periodIndex}>{format(period?.[key], "money")}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>{label(
        "Tính theo giờ Việt Nam. Cọc đang giữ và thuế không tính vào doanh thu. Phần cọc dùng để trả nợ hoặc phí chỉ tính một lần.",
        "Vietnam time. Held deposits and tax are excluded. Deposits applied to debt or fees count once."
      )}</p>
      {revenue.lifetime?.compensationPaid == null && <p>{label(
        "— Chưa có dữ liệu chi bồi thường. Doanh thu ròng chưa trừ khoản này.",
        "— Compensation payout data is unavailable and has not been deducted."
      )}</p>}
    </section>
  );
}

function exportFacilities(facilities, lang, statuses) {
  const cell = (value) => `"${String(value ?? "").replace(/^[=+@\-\t\r]/, "'$&").replaceAll('"', '""')}"`;
  const rows = [
    lang === "vi" ? ["Mã cơ sở", "Tên cơ sở", "Thành phố", "Trạng thái", "Tổng ô kho", "Đang thuê", "Đã giữ chỗ", "Còn trống", "Tỷ lệ lấp đầy (%)"] : ["Facility Code", "Facility Name", "City", "Status", "Total Units", "Occupied", "Reserved", "Available", "Occupancy Rate (%)"],
    ...facilities.map((item) => [
      item.facilityCode,
      facilityName(item.facilityName, lang),
      cityLabel(item.city, lang),
      statuses[String(item.status).toLowerCase()] || item.status,
      item.totalUnits,
      item.occupiedUnits,
      item.reservedUnits,
      item.availableUnits,
      item.occupancyRate,
    ]),
  ];
  const url = URL.createObjectURL(
    new Blob(["\uFEFF", rows.map((row) => row.map(cell).join(",")).join("\r\n")], {
      type: "text/csv;charset=utf-8;",
    })
  );
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = "facility-operations-report.csv";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function SummaryCard({ label, value, detail, icon: Icon, to, linkLabel, badge, type }) {
  return (
    <article className="reference-card reference-summary">
      <p className="reference-card-label">{label}</p>
      <div className="reference-summary-value">
        <strong>{format(value, type)}</strong>
        {badge && <span className="reference-lime">{badge}</span>}
      </div>
      <span className="reference-summary-icon">
        <Icon size={22} strokeWidth={1.8} />
      </span>
      {detail && <p className="reference-muted">{detail}</p>}
      <Link className="reference-card-link" to={to}>
        <span>{linkLabel}</span>
        <ArrowRight size={15} strokeWidth={2} />
      </Link>
    </article>
  );
}

function OccupancyChart({ occupancy }) {
  const { t, lang } = useLanguage();
  const label = (vi, en) => lang === "vi" ? vi : en;
  const segments = [
    [label("Đang thuê", "Occupied"), occupancy.occupiedUnits, "#2563eb"],     // Royal Blue
    [label("Còn trống", "Available"), occupancy.availableUnits, "#94a3b8"],    // Slate Gray
    [label("Đã giữ chỗ", "Reserved"), occupancy.reservedUnits, "#f59e0b"],     // Amber
    [label("Bảo trì", "Maintenance"), occupancy.maintenanceUnits, "#f43f5e"], // Rose
  ];
  const total = segments.reduce((sum, [, value]) => sum + Math.max(0, Number(value) || 0), 0);
  let offset = 0;
  return (
    <section className="reference-card reference-occupancy">
      <div className="reference-card-heading">
        <h2>{t("admin.distribution", "Unit Distribution")}</h2>
        <span className="reference-pill">{t("common.all", "Toàn hệ thống")}</span>
      </div>
      <div className="reference-ring-wrap">
        <svg
          className="reference-ring"
          viewBox="0 0 240 240"
          role="img"
          aria-label={label(`Phân bổ ô kho. Tỷ lệ lấp đầy: ${format(occupancy.systemOccupancyRate, "rate")}`, `Unit distribution. Occupancy rate: ${format(occupancy.systemOccupancyRate, "rate")}`)}
        >
          <circle cx="120" cy="120" r="91" fill="none" stroke="#f1f5f9" strokeWidth="26" />
          {segments.map(([label, value, color]) => {
            const share = total ? (Math.max(0, Number(value) || 0) / total) * 100 : 0;
            const start = offset;
            offset += share;
            return (
              share > 0 && (
                <circle
                  key={label}
                  cx="120"
                  cy="120"
                  r="91"
                  fill="none"
                  stroke={color}
                  strokeWidth="26"
                  pathLength="100"
                  strokeDasharray={`${Math.max(0, share - 0.8)} ${100 - Math.max(0, share - 0.8)}`}
                  strokeDashoffset={-start}
                  transform="rotate(-90 120 120)"
                />
              )
            );
          })}
        </svg>
        <div className="reference-ring-center">
          <strong>{format(occupancy.totalStorageUnits)}</strong>
          <span className="reference-lime">{format(occupancy.systemOccupancyRate, "rate")} {label("đã sử dụng", "occupied")}</span>
        </div>
      </div>
      <div className="reference-ring-legend">
        {segments.map(([label, value, color]) => (
          <div key={label}>
            <span style={{ background: color }} />
            <span>{label}</span>
            <strong>{format(value)}</strong>
          </div>
        ))}
      </div>
      <div className="reference-ring-total">
        <span>{t("admin.total_facilities", "Total Facilities")}</span>
        <strong>{format(occupancy.totalFacilities)}</strong>
      </div>
    </section>
  );
}

export default function AdminDashboard({ section = "overview" }) {
  const names = useStorageNames();
  const isOperations = useLocation().pathname.startsWith("/ops/");
  const portal = isOperations ? "/ops" : "/admin";
  const { t, lang } = useLanguage();
  const label = operationsLabel(lang);
  const statuses = facilityStatuses(label);
  const titles = {
    overview: ["Tổng quan hệ thống", "System overview"],
    revenue: ["Báo cáo doanh thu", "Revenue report"],
    capacity: ["Công suất kho", "Storage capacity"],
    facilities: ["Báo cáo cơ sở", "Facility report"],
  };
  const descriptions = {
    overview: ["Các chỉ số chính. Chọn tác vụ bên trái để xem chi tiết hoặc quản lý.", "Key metrics at a glance. Choose a task on the left for details or management."],
    revenue: ["Theo dõi doanh thu tháng này, tháng trước và tổng doanh thu.", "Compare this month with last month and review total revenue."],
    capacity: ["Theo dõi ô kho đang thuê, còn trống, đã giữ chỗ và bảo trì.", "Review occupied, available, reserved and maintenance units."],
    facilities: ["Tìm kiếm, so sánh công suất các cơ sở và xuất dữ liệu đang lọc.", "Search facilities, compare capacity and export the filtered records."],
  };
  const [overview, setOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [query, setQuery] = useState("");
  const [facilityId, setFacilityId] = useState("");
  const [unitTypeId, setUnitTypeId] = useState("");
  const [periodPreset, setPeriodPreset] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [filterOptions, setFilterOptions] = useState({ facilities: [], unitTypes: [] });

  useEffect(() => {
    adminDashboardService.getFilterOptions().then(setFilterOptions).catch(() => {});
  }, []);

  const handlePresetChange = (preset) => {
    setPeriodPreset(preset);
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();
    const fmt = (d) => d.toLocaleDateString("en-CA");
    if (preset === "month") {
      setFromDate(fmt(new Date(y, m, 1)));
      setToDate(fmt(now));
    } else if (preset === "quarter") {
      const qStart = Math.floor(m / 3) * 3;
      setFromDate(fmt(new Date(y, qStart, 1)));
      setToDate(fmt(now));
    } else if (preset === "year") {
      setFromDate(fmt(new Date(y, 0, 1)));
      setToDate(fmt(now));
    } else {
      setFromDate("");
      setToDate("");
    }
  };

  const reload = useCallback(() => {
    setLoading(true);
    setError("");
    setReloadKey((key) => key + 1);
  }, []);

  useEffect(() => {
    let active = true;
    adminDashboardService
      .getOverview({ facilityId, unitTypeId, from: fromDate, to: toDate })
      .then((data) => {
        if (active) setOverview(data);
      })
      .catch((err) => {
        if (active) setError(label("Không thể tải số liệu tổng quan.", err.message || "Failed to load dashboard metrics."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reloadKey, facilityId, unitTypeId, fromDate, toDate, label]);

  useEffect(() => {
    window.addEventListener("admin-data-changed", reload);
    return () => window.removeEventListener("admin-data-changed", reload);
  }, [reload]);

  const revenue = overview?.revenueKpi || {};
  const occupancy = overview?.occupancyKpi || {};
  const users = overview?.userKpi || {};
  const facilities = (overview?.facilityBreakdown || []).filter((item) =>
    [item.facilityName, facilityName(item.facilityName, lang), item.facilityCode, item.city, cityLabel(item.city, lang)].some((value) =>
      String(value || "").toLowerCase().includes(query.trim().toLowerCase())
    )
  );

  const revenueMin = Math.min(revenue.lastMonthRevenue ?? 0, revenue.thisMonthRevenue ?? 0, 0);
  const revenueMax = Math.max(revenue.lastMonthRevenue ?? 0, revenue.thisMonthRevenue ?? 0, 0);
  const revenueRange = revenueMax - revenueMin || 1;
  const growth =
    revenue.lastMonthRevenue > 0 && revenue.thisMonthRevenue != null
      ? ((revenue.thisMonthRevenue - revenue.lastMonthRevenue) / revenue.lastMonthRevenue) * 100
      : null;
  const ready = !loading && !error && Boolean(overview);

  return (
    <div className={`reference-dashboard admin-task-page admin-task-${section} max-w-7xl mx-auto`}>
      {/* Top Toolbar */}
      <div className="reference-toolbar">
        <div>
          <h1>{label(...titles[section])}</h1>
          <p className="reference-muted mt-0.5">
            {label(...descriptions[section])}
          </p>
        </div>
        <div className="reference-toolbar-actions flex-wrap">
          <select
            aria-label={label("Lọc cơ sở", "Filter facility")}
            value={facilityId}
            onChange={(e) => setFacilityId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="">{label("Tất cả cơ sở", "All facilities")}</option>
            {filterOptions.facilities.map((f) => (
              <option key={f.id} value={f.id}>{f.code} — {names.facility(f.name)}</option>
            ))}
          </select>
          <select
            aria-label={label("Lọc loại kho", "Filter unit type")}
            value={unitTypeId}
            onChange={(e) => setUnitTypeId(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="">{label("Tất cả loại kho", "All unit types")}</option>
            {filterOptions.unitTypes.map((ut) => (
              <option key={ut.id} value={ut.id}>{ut.code} — {names.unitType(ut.name)}</option>
            ))}
          </select>
          <select
            aria-label={label("Kỳ lọc", "Period")}
            value={periodPreset}
            onChange={(e) => handlePresetChange(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900"
          >
            <option value="all">{label("Toàn kỳ", "All time")}</option>
            <option value="month">{label("Tháng này", "This month")}</option>
            <option value="quarter">{label("Quý này", "This quarter")}</option>
            <option value="year">{label("Năm nay", "This year")}</option>
          </select>
          {section === "facilities" && <><label className="reference-search">
            <Search size={16} strokeWidth={1.8} className="text-slate-400" />
            <input
              type="search"
              aria-label={label("Tìm cơ sở", "Search facility")}
              placeholder={label("Tìm tên, mã hoặc thành phố…", "Search name, code or city…")}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <button
            className="reference-outline-button"
            type="button"
            disabled={!ready || !facilities.length}
            onClick={() => exportFacilities(facilities, lang, statuses)}
          >
            <Upload size={14} />
            <span>{t("common.export_csv", "Xuất CSV")}</span>
          </button></>}
          <button
            className="reference-outline-button"
            type="button"
            disabled={!ready}
            onClick={() => window.print()}
          >
            <Download size={14} />
            <span>{t("common.print", "In")}</span>
          </button>
          <button
            className="reference-refresh"
            type="button"
            disabled={loading}
            onClick={reload}
            aria-label={error ? label("Thử tải lại", "Retry loading data") : label("Làm mới dữ liệu", "Refresh data")}
            title={label("Làm mới dữ liệu", "Refresh data")}
          >
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {loading && (
        <div role="status" aria-live="polite">
          <p className="reference-muted mb-4">{t("common.loading", "Đang tải dữ liệu...")}</p>
          <div className="reference-overview-grid">
            {[1, 2, 3].map((id) => (
              <div className="admin-skeleton h-80 rounded-xl" key={id} />
            ))}
          </div>
        </div>
      )}

      {!loading && error && (
        <div role="alert" className="reference-error">
          <TriangleAlert size={20} />
          <div>
            <strong>{label("Không thể tải bảng tổng quan", "Unable to load dashboard")}</strong>
            <p>{error}</p>
            <button type="button" onClick={reload}>{label("Thử lại", "Retry")}</button>
          </div>
        </div>
      )}

      {ready && (
        <>
          {/* Top 3 KPI Cards */}
          <div className="reference-overview-grid">
            {section === "overview" && <div className="reference-summary-stack">
              <SummaryCard
                label={label("Tổng khách hàng", "Total Customers")}
                value={users.totalCustomers}
                detail={isOperations ? null : `${format(users.totalUsers)} ${label("tài khoản", "accounts")} · ${format(users.totalStaff)} ${label("nhân viên", "staff")}`}
                icon={Users}
                to={isOperations ? "/ops/facility-report" : "/admin/users"}
                linkLabel={isOperations ? label("Báo cáo cơ sở", "Facility report") : label("Quản lý tài khoản", "Manage Accounts")}
              />
              <SummaryCard
                label={label("Tổng ô kho", "Total Storage Units")}
                value={occupancy.totalStorageUnits}
                detail={`${format(occupancy.totalFacilities)} ${label("cơ sở toàn hệ thống", "facilities network-wide")}`}
                icon={Building2}
                to={`${portal}/facilities`}
                linkLabel={label("Xem các cơ sở", "View All Facilities")}
                badge={`${format(occupancy.availableUnits)} ${label("còn trống", "available")}`}
              />
              <SummaryCard label={label("Doanh thu tháng này", "Revenue this month")} value={revenue.thisMonthRevenue} type="money"
                detail={label("So sánh theo tháng và tổng doanh thu", "Monthly comparison and total revenue")}
                icon={ChartNoAxesCombined} to={`${portal}/revenue`} linkLabel={label("Xem doanh thu", "View revenue")} />
              <SummaryCard label={label("Tỷ lệ lấp đầy", "Occupancy rate")} value={occupancy.systemOccupancyRate} type="rate"
                detail={label("Công suất trên các ô đang vận hành (trừ bảo trì)", "Occupied over operational units (excl. maintenance)")}
                icon={Boxes} to={`${portal}/capacity`} linkLabel={label("Xem công suất", "View capacity")} />
              <SummaryCard label={label("Tỷ lệ gia hạn", "Renewal rate")} value={overview?.renewalRate ?? 0} type="rate"
                detail={`${overview?.renewedAgreements ?? 0} ${label("gia hạn", "renewed")} / ${(overview?.renewedAgreements ?? 0) + (overview?.endedAgreements ?? 0)} ${label("đến hạn", "total")}`}
                icon={RefreshCw} to={`${portal}/revenue`} linkLabel={label("Xem xu hướng 12 tháng", "View 12m trend")} />
            </div>}

            {/* Revenue Card (Royal Blue accent) */}
            {section === "revenue" && <section className="reference-card reference-revenue">
              <div className="reference-card-heading">
                <h2>{label("Doanh thu tháng này", "Revenue This Month")}</h2>
                <span className="reference-chart-icon">
                  <ChartNoAxesCombined size={20} strokeWidth={1.8} />
                </span>
              </div>
              <strong className="reference-revenue-value" title={format(revenue.thisMonthRevenue, "money")}>
                {format(revenue.thisMonthRevenue, "money")}
              </strong>
              <div className="reference-growth">
                {growth !== null ? (
                  <span className={growth >= 0 ? "reference-lime" : "reference-negative"}>
                    {growth > 0 ? "+" : ""}
                    {format(growth, "rate")} <ArrowUpRight size={12} />
                  </span>
                ) : (
                  <span className="reference-muted">{label("Chưa có dữ liệu so sánh", "No baseline")}</span>
                )}
                {growth !== null && <span className="reference-muted">{label("so với tháng trước", "vs last month")}</span>}
              </div>
              <div className="reference-chart-legend">
                <span><i className="reference-solid-key" />{label("Tháng này", "This month")}</span>
                <span><i className="reference-stripe-key" />{label("Tháng trước", "Last month")}</span>
              </div>
              <div
                className="reference-revenue-chart"
                role="img"
                aria-label={label(`Doanh thu tháng trước: ${format(revenue.lastMonthRevenue, "money")}. Tháng này: ${format(revenue.thisMonthRevenue, "money")}.`, `Previous month revenue: ${format(revenue.lastMonthRevenue, "money")}. This month revenue: ${format(revenue.thisMonthRevenue, "money")}.`)}
              >
                <div className="reference-chart-axis">
                  {[1, 0.75, 0.5, 0.25, 0].map((fraction) => (
                    <span key={fraction}>{compactMoney.format(revenueMin + (revenueMax - revenueMin) * fraction)}</span>
                  ))}
                </div>
                <div className="reference-chart-columns">
                  {[
                    [label("Tháng trước", "Last month"), revenue.lastMonthRevenue, "striped"],
                    [label("Tháng này", "This month"), revenue.thisMonthRevenue, "solid"],
                  ].map(([label, value, kind]) => (
                    <div key={kind} className="reference-chart-column">
                      <div className="reference-bar-space">
                        <div
                          className={`reference-vertical-bar ${kind}`}
                          style={{
                            height: `${clamp(Math.abs(value || 0) / revenueRange * 100)}%`,
                            bottom: `${clamp((Math.min(0, value || 0) - revenueMin) / revenueRange * 100)}%`,
                            backgroundColor: value < 0 ? "#b53b38" : undefined,
                          }}
                        >
                          <span>{value == null ? "—" : compactMoney.format(value)}</span>
                        </div>
                      </div>
                      <span className="reference-month-label">{label}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="reference-revenue-foot">
                <span>{label("Tổng doanh thu hệ thống", "Total Corporate Revenue")}</span>
                <strong>{format(revenue.totalRevenue, "money")}</strong>
              </div>
            </section>}

            {section === "revenue" && revenue.lifetime && <RevenueBreakdown revenue={revenue} label={label} />}

            {section === "revenue" && Array.isArray(overview?.monthlyTrend) && overview.monthlyTrend.length > 0 && (
              <section className="reference-card lg:col-span-2" aria-labelledby="trend-title">
                <div className="reference-card-heading">
                  <div>
                    <h2 id="trend-title">{label("Xu hướng doanh thu 12 tháng", "12-Month Revenue Trend")}</h2>
                    <p className="reference-muted">
                      {label("Tỷ lệ gia hạn", "Renewal rate")}: <strong>{format(overview?.renewalRate ?? 0, "rate")}</strong>{" "}
                      ({overview?.renewedAgreements ?? 0} / {(overview?.renewedAgreements ?? 0) + (overview?.endedAgreements ?? 0)})
                    </p>
                  </div>
                </div>
                <div className="reference-table-scroll">
                  <table className="reference-table">
                    <thead>
                      <tr>
                        <th scope="col">{label("Tháng", "Month")}</th>
                        <th scope="col">{label("Thực thu", "Gross Receipts")}</th>
                        <th scope="col">{label("Tiền thuê", "Rental Revenue")}</th>
                        <th scope="col">{label("Bảo hiểm", "Insurance")}</th>
                        <th scope="col">{label("Phụ phí", "Fees")}</th>
                        <th scope="col">{label("Hoàn tiền", "Refunded")}</th>
                        <th scope="col">{label("Doanh thu ròng", "Net Revenue")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {overview.monthlyTrend.map((m) => (
                        <tr key={m.month}>
                          <td><strong>{m.month}</strong></td>
                          <td>{format(m.grossReceipts, "money")}</td>
                          <td>{format(m.rentalRevenue, "money")}</td>
                          <td>{format(m.insurancePremium, "money")}</td>
                          <td>{format(m.feeIncome, "money")}</td>
                          <td>{format(m.refunded, "money")}</td>
                          <td><strong>{format(m.netRevenue, "money")}</strong></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* Occupancy Donut Chart */}
            {section === "capacity" && <OccupancyChart occupancy={occupancy} />}
          </div>

          {/* Consolidated 100% Full-Width Facility Overview Table with Inline Progress Bars */}
          {section === "facilities" && <div className="reference-details-grid">
            <section className="reference-card reference-table-card">
              <div className="reference-card-heading">
                <div>
                  <h2>{label("Tình trạng cơ sở", "Facility Overview")}</h2>
                  <p className="reference-muted">{label("Theo dõi sức chứa, tỷ lệ lấp đầy và trạng thái hoạt động của từng cơ sở.", "Monitor facility capacity, occupancy and operational status.")}</p>
                </div>
                <Link className="reference-pill reference-view-all hover:bg-slate-100 transition" to={`${portal}/facilities`}>
                  {label("Quản lý cơ sở", "Manage Facilities")} <ArrowRight size={14} />
                </Link>
              </div>

              <div className="reference-table-scroll">
                <table className="reference-table">
                  <thead>
                    <tr>
                      <th scope="col">{label("Cơ sở", "Facility")}</th>
                      <th scope="col">{label("Thành phố", "City")}</th>
                      <th scope="col">{label("Tổng ô kho", "Total Units")}</th>
                      <th scope="col">{label("Đang thuê", "Occupied")}</th>
                      <th scope="col">{label("Còn trống", "Available")}</th>
                      <th scope="col">{label("Trạng thái", "Status")}</th>
                      <th scope="col" className="min-w-[180px]">{label("Tỷ lệ lấp đầy", "Occupancy Rate")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {facilities.map((facility) => {
                      const rate = Number(facility.occupancyRate) || 0;
                      const occupied = Number(facility.occupiedUnits) || 0;
                      const total = Number(facility.totalUnits) || 0;
                      return (
                        <tr key={facility.facilityId}>
                          <td>
                            <div className="reference-facility-name">
                              <span className="reference-facility-thumb">
                                <Building2 size={16} strokeWidth={1.8} />
                              </span>
                              <div>
                                <strong>{names.facility(facility.facilityName) || "—"}</strong>
                                <small>{facility.facilityCode || "—"}</small>
                              </div>
                            </div>
                          </td>
                          <td>{cityLabel(facility.city, lang) || "—"}</td>
                          <td><span className="font-semibold text-slate-900">{format(facility.totalUnits)}</span></td>
                          <td><span className="text-blue-600 font-semibold">{format(facility.occupiedUnits)}</span></td>
                          <td><span className="text-emerald-600 font-semibold">{format(facility.availableUnits)}</span></td>
                          <td>
                            <span className={`reference-status ${String(facility.status).toLowerCase()}`}>
                              {statuses[String(facility.status).toLowerCase()] || facility.status || "—"}
                            </span>
                          </td>
                          <td>
                            {/* Modern Inline Occupancy Progress Bar */}
                            <div className="flex items-center gap-3">
                              <div className="h-2 w-28 sm:w-36 rounded-full bg-slate-100 overflow-hidden border border-slate-200/60">
                                <div
                                  className={`h-full rounded-full transition-all duration-500 ${
                                    rate >= 80 ? "bg-amber-500" : rate > 0 ? "bg-blue-600" : "bg-slate-300"
                                  }`}
                                  style={{ width: `${clamp(rate)}%` }}
                                />
                              </div>
                              <div className="text-xs font-bold text-slate-800">
                                {format(rate, "rate")}
                                <span className="ml-1 text-[10px] font-normal text-slate-400">
                                  ({occupied}/{total})
                                </span>
                              </div>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {!facilities.length && (
                <div className="admin-empty py-8 text-center">
                  <Boxes size={28} className="mx-auto text-slate-400 mb-2" />
                  <strong className="block text-slate-800">{query ? label("Không tìm thấy cơ sở phù hợp", "No matching facilities found") : label("Chưa có cơ sở", "No facilities registered")}</strong>
                  <p className="text-xs text-slate-500 mt-1">{query ? label("Thử tên, mã hoặc thành phố khác.", "Try another name, code or city.") : label("Cơ sở sẽ xuất hiện sau khi được cấu hình.", "Facilities will appear once configured.")}</p>
                  {query && (
                    <button type="button" onClick={() => setQuery("")} className="mt-2 text-xs font-semibold text-blue-600 underline">
                      Clear search
                    </button>
                  )}
                </div>
              )}

              <div className="reference-table-footer">
                <span>{label("Hiển thị", "Showing")} {facilities.length} / {(overview.facilityBreakdown || []).length} {label("cơ sở", "facilities")}</span>
                <span className="font-semibold text-slate-700">{format(users.activeRentals)} {label("hợp đồng đang thuê", "active rental agreements")}</span>
              </div>
            </section>
          </div>}
        </>
      )}
    </div>
  );
}
