import { useEffect, useRef, useState } from "react";
import { Bell } from "lucide-react";
import { Link } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext";
import { useManagerAlerts } from "../context/managerAlertData";
import { useManagerFacility } from "../context/ManagerFacilityContext";

export default function ManagerBell() {
  const { alerts, partial, load, loading, updatedAt } = useManagerAlerts();
  const { refreshTransferRequests } = useManagerFacility();
  const { lang } = useLanguage();
  const en = lang === "en";
  const label = en ? "Needs attention" : "Cần xử lý";
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const trigger = useRef(null);

  useEffect(() => {
    if (!open) return;
    function outside(event) {
      if (!root.current?.contains(event.target)) setOpen(false);
    }
    function escape(event) {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  function toggle() {
    if (!open && !loading && (partial || Date.now() - updatedAt > 60000)) {
      load();
      refreshTransferRequests();
    }
    setOpen(!open);
  }

  return <div ref={root} className="fm-bell">
    <button type="button" ref={trigger} onClick={toggle} aria-expanded={open}
      aria-label={label + (alerts.length ? " (" + alerts.length + ")" : "")} aria-controls={open ? "fm-alerts" : undefined}>
      <Bell size={18} aria-hidden="true"/>
      {alerts.length > 0 && <b>{alerts.length > 99 ? "99+" : alerts.length}</b>}
    </button>
    {open && <section id="fm-alerts" aria-label={label} data-lenis-prevent>
      <h2>{label}</h2>
      <div aria-live="polite">
        {loading ? <p>{en ? "Loading…" : "Đang tải…"}</p> : partial ?
          <p>{en ? "Some data is unavailable." : "Một số dữ liệu chưa tải được."}</p> :
          !alerts.length && <p>{en ? "No outstanding alerts." : "Hiện không có cảnh báo cần xử lý."}</p>}
        {alerts.map(a => <Link key={a.id} to={a.to} data-group={a.group} onClick={()=>setOpen(false)}>
          <a.icon size={18} aria-hidden="true"/>
          <span>{a.title}<small>{a.detail}</small></span>
        </Link>)}
      </div>
      <Link to="/manager/dashboard/attention" onClick={()=>setOpen(false)}>{en ? "View all" : "Xem tất cả"} →</Link>
    </section>}
  </div>;
}
