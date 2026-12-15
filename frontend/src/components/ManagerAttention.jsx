import { Link, useSearchParams } from "react-router-dom";
import { ArrowUpRight, CheckCircle2 } from "lucide-react";

import ManagerPageHeader from "./ManagerPageHeader";

const groups = [
  ["all", "Tất cả", "All"],
  ["urgent", "Khẩn cấp", "Urgent"],
  ["approval", "Chờ duyệt", "For approval"],
  ["notice", "Cần lưu ý", "Follow up"],
];

export default function ManagerAttention({ alerts, en, refresh, loading, updatedAt, unavailable }) {
  const [params, setParams] = useSearchParams();
  const selected = groups.find(([id]) => id === params.get("filter"))?.[0] || "all";
  const visible = alerts.filter(item => selected === "all" || item.group === selected);
  const labels = Object.fromEntries(groups.map(([id, vi, english]) => [id, en ? english : vi]));
  const missing = Object.entries(unavailable).filter(([, failed]) => failed).map(([key]) => ({
    units: en ? "units" : "ô kho", expiring: en ? "move-outs" : "trả kho",
    debts: en ? "debt" : "công nợ", charges: en ? "charges" : "phụ phí",
    refunds: en ? "refunds" : "hoàn tiền", bookings: en ? "check-ins" : "nhận kho",
    transfers: en ? "transfers" : "chuyển kho",
  })[key]);
  return <>
    <ManagerPageHeader title={en ? "Needs attention" : "Cần xử lý"} en={en} refresh={refresh} loading={loading} updatedAt={updatedAt} />
    <section className="fm-attention" aria-busy={loading}>
      <div className="fm-filters" role="group" aria-label={en ? "Filter alerts" : "Lọc cảnh báo"}>
        {groups.map(([id]) => <button type="button" key={id} aria-pressed={selected === id}
          onClick={() => setParams(id === "all" ? {} : {filter: id}, {replace: true})}>
          {labels[id]} <span>{id === "all" ? alerts.length : alerts.filter(a => a.group === id).length}</span>
        </button>)}
      </div>
      {!!missing.length && <p role="alert">{en ? "Could not load" : "Chưa tải được dữ liệu"} · {missing.join(", ")}</p>}
      <div aria-live="polite">
        {!visible.length && !missing.length && !loading && <div className="fm-clear">
          <CheckCircle2 size={26} aria-hidden="true"/>
          {selected === "all" ? (en ? "No outstanding alerts." : "Hiện không có cảnh báo cần xử lý.")
            : (en ? "No alerts in this group." : "Không có cảnh báo trong nhóm này.")}
        </div>}
        {groups.slice(1).map(([id]) => {
          const rows = visible.filter(a => a.group === id);
          if (!rows.length) return null;
          return <section key={id} data-group={id}>
            <h2>{labels[id]}</h2>
            {rows.map(item => <Link className="fm-alert-row" key={item.id} to={item.to}>
              <item.icon size={21} aria-hidden="true"/>
              <div><strong>{item.title}</strong><p>{item.detail}</p></div>
              <span>{item.action} <ArrowUpRight size={16}/></span>
            </Link>)}
          </section>;
        })}
      </div>
    </section>
  </>;
}
