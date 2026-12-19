import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Bell,
  Building2,
  CalendarClock,
  ClipboardCheck,
  FileClock,
  Gauge,
  Lock,
  RefreshCw,
  ScrollText,
  ShieldAlert,
  Tag,
  Ticket,
  UserCheck,
  UserX,
  Wallet,
} from "lucide-react";
import { Link } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext";
import { useRoleAlerts } from "../context/RoleAlertsContext";
import "./RoleNotificationBell.css";

const ICON_MAP = {
  checkin: CalendarClock,
  ticket: Ticket,
  inspection: ClipboardCheck,
  refund: Wallet,
  overdue: Lock,
  delinquent: AlertTriangle,
  claim: ClipboardCheck,
  policy: FileClock,
  pricing: Tag,
  capacity: Gauge,
  security: ShieldAlert,
  userLock: UserX,
  unassigned: UserCheck,
  facility: Building2,
  audit: ScrollText,
};

const PORTAL_META = {
  staff: { vi: "Nhân viên", en: "Staff", home: "/staff/dashboard" },
  bom: { vi: "Vận hành KD", en: "Business Ops", home: "/ops/dashboard" },
  admin: { vi: "Quản trị HT", en: "System Admin", home: "/admin/dashboard" },
};

export default function RoleNotificationBell() {
  const ctx = useRoleAlerts();
  const { lang } = useLanguage();
  const en = lang === "en";
  const [open, setOpen] = useState(false);
  const root = useRef(null);
  const trigger = useRef(null);

  const portal = ctx?.portal || null;
  const alerts = ctx?.alerts || [];
  const partial = Boolean(ctx?.partial);
  const loading = Boolean(ctx?.loading);
  const updatedAt = ctx?.updatedAt || 0;
  const load = ctx?.load;

  useEffect(() => {
    if (!open) return undefined;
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

  if (!portal) return null;

  const label = en ? "Needs attention" : "Cần xử lý";
  const meta = PORTAL_META[portal] || PORTAL_META.staff;

  function toggle() {
    if (!open && !loading && load && (partial || !updatedAt || Date.now() - updatedAt > 60000)) {
      load();
    }
    setOpen((prev) => !prev);
  }

  return (
    <div ref={root} className="role-bell">
      <button
        type="button"
        ref={trigger}
        onClick={toggle}
        aria-expanded={open}
        aria-label={label + (alerts.length ? ` (${alerts.length})` : "")}
        aria-controls={open ? "role-alerts-panel" : undefined}
        className="role-bell-trigger"
      >
        <Bell size={18} aria-hidden="true" />
        {alerts.length > 0 && <b>{alerts.length > 99 ? "99+" : alerts.length}</b>}
      </button>

      {open && (
        <section id="role-alerts-panel" aria-label={label} data-lenis-prevent>
          <header className="role-bell-header">
            <div className="role-bell-title-wrap">
              <h2>{label}</h2>
              <span className="role-bell-scope">{en ? meta.en : meta.vi}</span>
            </div>
            <button
              type="button"
              onClick={() => load?.()}
              disabled={loading}
              className="role-bell-refresh"
              aria-label={en ? "Refresh notifications" : "Làm mới thông báo"}
              title={en ? "Refresh" : "Làm mới"}
            >
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} aria-hidden="true" />
            </button>
          </header>

          <div className="role-bell-body" aria-live="polite">
            {loading && alerts.length === 0 && (
              <p>{en ? "Loading…" : "Đang tải…"}</p>
            )}
            {partial && (
              <p className="role-bell-partial">
                {en ? "Some data is unavailable." : "Một số dữ liệu chưa tải được."}
              </p>
            )}
            {!loading && !partial && alerts.length === 0 && (
              <p>{en ? "No outstanding alerts." : "Hiện không có cảnh báo cần xử lý."}</p>
            )}
            {alerts.map((item) => {
              const Icon = ICON_MAP[item.iconKey] || Bell;
              return (
                <Link
                  key={item.id}
                  to={item.to}
                  data-group={item.group}
                  onClick={() => setOpen(false)}
                >
                  <Icon size={18} aria-hidden="true" />
                  <span>
                    {item.title}
                    <small>{item.detail}</small>
                  </span>
                </Link>
              );
            })}
          </div>

          <Link to={meta.home} className="role-bell-footer" onClick={() => setOpen(false)}>
            {en ? "Go to overview" : "Xem tổng quan"} →
          </Link>
        </section>
      )}
    </div>
  );
}
