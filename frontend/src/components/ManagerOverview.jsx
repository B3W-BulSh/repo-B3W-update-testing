import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { formatVnd } from "../lib/utils";

const attention = "/manager/dashboard/attention";
const handovers = "/manager/dashboard/handovers";

export default function ManagerOverview({ stats, bookings, en, now, expiringCount, days, facility, children, alerts, unavailable }) {
  const { user } = useAuth();
  const name = user?.fullName || user?.email?.split("@")[0] || (en ? "Manager" : "Quản lý");
  const breakdown = [
    [en ? "Available" : "Khả dụng", stats.availableUnits],
    [en ? "Rented" : "Đang thuê", stats.occupiedUnits],
    [en ? "Reserved" : "Giữ chỗ", stats.reservedUnits],
    [en ? "Maintenance" : "Bảo trì", stats.maintenanceUnits],
  ];
  const partial = !bookings || Object.values(unavailable || {}).some(Boolean);
  return <>
    <div className="fm-welcome">
      <div>
        <p>{new Date(now).toLocaleDateString(en ? "en-GB" : "vi-VN", {weekday:"long", day:"numeric",month:"long",year:"numeric"})}</p>
        <h1>{en ? "Hello" : "Xin chào"}, {name}</h1>
      </div>
      {children}
    </div>
    <div className="fm-primary">
      <section className="fm-priority">
        <div className="fm-heading">
          <h2>{en ? "Needs attention" : "Cần xử lý"}</h2>
          <Link to={attention}>{en ? "Details" : "Xem chi tiết"} <ArrowUpRight size={15}/></Link>
        </div>
        {partial && <p role="status">{en ? "Some data is unavailable." : "Một số dữ liệu chưa tải được."}</p>}
        {!alerts.length && !partial && <p>{en ? "No priority items." : "Chưa có việc cần ưu tiên."}</p>}
        {alerts.slice(0,3).map(a => <Link key={a.id} to={a.to} className="fm-issue">
          <strong><a.icon size={18}/></strong>
          <span>{a.title}{a.detail && <small>{a.detail}</small>}</span>
          <ArrowUpRight size={17}/>
        </Link>)}
      </section>
      <Link className="fm-revenue" to={"/manager/dashboard?tab=revenue"}>
        <div className="fm-heading"><h2>{en ? "Monthly revenue" : "Doanh thu tháng"}</h2><ArrowUpRight size={21}/></div>
        <strong>{formatVnd(stats.revenue)}</strong>
        <span>{facility} · {new Date(now).toLocaleDateString(en ? "en-GB" : "vi-VN", {month:"long",year:"numeric"})}</span>
      </Link>
    </div>
    <div className="fm-activity">
      <section>
        <div className="fm-heading"><h2>{en ? "Today" : "Hôm nay"}</h2><Link to={"/manager/dashboard?tab=tasks"}>{en ? "Tasks" : "Lịch việc"} <ArrowUpRight size={14}/></Link></div>
        <Link to={handovers}>{en ? "Check-ins" : "Nhận kho"}<b>{stats.checkIns}</b></Link>
        <Link to="/manager/expiring-contracts">{en ? "Move-outs" : "Trả kho"}<b>{stats.checkOuts}</b></Link>
        <Link to="/manager/expiring-contracts">{en ? "Inspections" : "Kiểm tra kho"}<b>{stats.inspections}</b></Link>
      </section>
      <section>
        <div className="fm-heading"><h2 className="fm-total">{en ? "Units" : "Ô kho"} · {stats.totalUnits}</h2><Link to="/manager/units">{en ? "Map" : "Bản đồ"} <ArrowUpRight size={14}/></Link></div>
        <Link to="/manager/units" className="fm-rate">{en ? "Occupancy" : "Tỷ lệ lấp đầy"}<strong>{stats.occupancyRate.toFixed(1)}%</strong></Link>
        <dl>{breakdown.map(([label,count]) => <div key={label}><dt>{label}</dt><dd>{count}</dd></div>)}</dl>
      </section>
      <section>
        <h2>{en ? "Follow-up" : "Theo dõi"}</h2>
        <Link to="/manager/delinquent-cases">{en ? "Outstanding" : "Tổng công nợ"}<b>{formatVnd(stats.debt)}</b></Link>
        <Link to="/manager/expiring-contracts">{en ? "Ends / move-outs" : "Hết hạn / trả kho"} · {days} {en ? "days" : "ngày"}<b>{unavailable?.expiring ? "—" : expiringCount}</b></Link>
        <Link to="/manager/tickets">{en ? "Open tickets" : "Sự cố đang mở"}<b>{stats.openTickets}</b></Link>
      </section>
    </div>
  </>;
}
