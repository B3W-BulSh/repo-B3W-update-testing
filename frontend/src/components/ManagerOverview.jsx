import { TodaySummary } from "./ManagerTodayWork";
import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import { useAuth } from "../context/AuthContext";
import { formatVnd } from "../lib/utils";

export default function ManagerOverview({ stats, items, en, now, expiringCount, days, facility, children, unavailable }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const name = user?.fullName || user?.email?.split("@")[0] || (en ? "Manager" : "Quản lý");
  const breakdown = [
    [en ? "Available" : "Khả dụng", stats.availableUnits],
    [en ? "Rented" : "Đang thuê", stats.occupiedUnits],
    ...(stats.paid ? [[t("work.paid"),stats.paid]] : []),
    ...(!stats.paid || stats.reservedUnits > stats.paid ? [[en ? "Reserved" : "Giữ chỗ", stats.reservedUnits - stats.paid]] : []),
    [en ? "Maintenance" : "Bảo trì", stats.maintenanceUnits],
  ];
  return <>
    <div className="fm-welcome">
      <div>
        <p>{new Date(now).toLocaleDateString(en ? "en-GB" : "vi-VN", {timeZone:"Asia/Ho_Chi_Minh",weekday:"long", day:"numeric",month:"long",year:"numeric"})}</p>
        <h1>{en ? "Hello" : "Xin chào"}, {name}</h1>
      </div>
      {children}
    </div>
    <div className="fm-primary">
      <section className="fm-units-summary">
        <div className="fm-heading"><h2 className="fm-total">{en ? "Units" : "Ô kho"} · {stats.totalUnits}</h2><Link to="/manager/units">{en ? "Map" : "Bản đồ"} <ArrowUpRight size={14}/></Link></div>
        <Link to="/manager/units" className="fm-rate">{en ? "Occupancy" : "Tỷ lệ lấp đầy"}<strong>{stats.occupancyRate.toFixed(1)}%</strong></Link>
        <dl>{breakdown.map(([label,count]) => <div key={label}><dt>{label}</dt><dd>{count}</dd></div>)}</dl>
      </section>
      <Link className="fm-revenue" to={"/manager/dashboard?tab=revenue"}>
        <div className="fm-heading"><h2>{en ? "Monthly revenue" : "Doanh thu tháng"}</h2><ArrowUpRight size={21}/></div>
        <strong>{formatVnd(stats.revenue)}</strong>
        <span>{facility} · {new Date(now).toLocaleDateString(en ? "en-GB" : "vi-VN", {month:"long",year:"numeric"})}</span>
      </Link>
    </div>
    <div className="fm-activity">
      <TodaySummary items={items}/>
      <section>
        <h2>{en ? "Follow-up" : "Theo dõi"}</h2>
        <Link to="/manager/delinquent-cases">{en ? "Outstanding" : "Tổng công nợ"}<b>{formatVnd(stats.debt)}</b></Link>
        <Link to="/manager/expiring-contracts">{en ? "Ends / move-outs" : "Hết hạn / trả kho"} · {days} {en ? "days" : "ngày"}<b>{unavailable?.expiring ? "—" : expiringCount}</b></Link>
        <Link to="/manager/tickets">{en ? "Open tickets" : "Sự cố đang mở"}<b>{stats.openTickets}</b></Link>
      </section>
    </div>
  </>;
}
