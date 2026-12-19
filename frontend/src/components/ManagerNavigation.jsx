import { Link, NavLink, useLocation } from "react-router-dom";
import { ArrowRightLeft, CalendarCheck, ChartNoAxesCombined, CircleDollarSign, ClipboardCheck, FileSignature, Headset, LayoutGrid, PackageOpen, ReceiptText, UserRoundCog, Users, Warehouse } from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import { useManagerFacility } from "../context/ManagerFacilityContext";
import BrandLogo from "./BrandLogo";
import { useStorageNames } from "../hooks/useStorageNames";

const sections = [
  ["Tổng quan", "Overview", ["dashboard"]],
  ["Vận hành", "Operations", ["units", "reservations", "transfer-requests", "expiring-contracts", "tickets"]],
  ["Nhân sự", "People", ["users"]],
  ["Tài chính", "Finance", ["refund-approvals", "charge-proposals", "agreements", "delinquent-cases"]],
];
const icons = {
  dashboard: ChartNoAxesCombined, reservations: CalendarCheck, units: LayoutGrid,
  "transfer-requests": ArrowRightLeft, tickets: Headset, "expiring-contracts": PackageOpen,
  users: Users, "refund-approvals": CircleDollarSign, "charge-proposals": ClipboardCheck,
  agreements: FileSignature, "delinquent-cases": ReceiptText,
};

function useSections(groups, active) {
  const { lang } = useLanguage();
  const items = new Map(groups.flatMap(g => g.items).map(item => [item.id, item]));
  return sections.map(([vi, en, ids]) => {
    const links = ids.map(id => items.get("manager-" + id)).filter(Boolean);
    return { label: lang === "en" ? en : vi, links, current: links.some(item => item.id === active) };
  }).filter(section => section.links.length);
}

export function ManagerSections({ groups, active }) {
  const navigation = useSections(groups, active);
  return <>
    <Link className="fm-wordmark" to="/manager/dashboard"><BrandLogo /></Link>
    <nav className="fm-sections" aria-label="Manager">
    {navigation.map(({ label, links, current }) =>
      <Link key={label} to={links[0].to} aria-current={current ? "location" : undefined}>{label}</Link>)}
  </nav></>;
}

export function ManagerRail({ groups, active, close }) {
  const names = useStorageNames();
  const { lang, t } = useLanguage();
  const { activeFacility } = useManagerFacility();
  const navigation = useSections(groups, active);
  const { pathname, search } = useLocation();
  const currentPath = pathname === "/manager/dashboard" && new URLSearchParams(search).get("tab") === "tasks" ? pathname+"?tab=tasks" : pathname;
  const overview = active === "manager-dashboard";
  const shortcuts = [
    ["/manager/dashboard", ChartNoAxesCombined, lang === "en" ? "Metrics" : "Số liệu"],
    ["/manager/dashboard?tab=tasks", PackageOpen, t("work.board")],
  ];
  const current = navigation.find(section => section.current);
  return <aside className="fm-rail">
    <Link to="/manager/dashboard" onClick={close} className="fm-logo"><BrandLogo /></Link>
    <div className="fm-location">
      <Warehouse size={19} />
      <div><small>{lang === "en" ? "Facility" : "Cơ sở quản lý"}</small><strong>{names.facility(activeFacility?.name) || "—"}</strong></div>
    </div>
    <nav aria-label="Management Navigation">
      {overview ? <>
        <h2>{current?.label}</h2>
        {shortcuts.map(([id, Icon, label]) => (
          <Link key={id} to={id} onClick={close} aria-current={currentPath === id ? "location" : undefined}>
            <Icon size={17}/>{label}
          </Link>
        ))}
      </> : (current ? [current] : navigation).map(({ label, links }) => <div key={label}>
        <h2>{label}</h2>
        {links.map(item => {
          const Icon = icons[item.id.slice(8)] ?? LayoutGrid;
          return <Link to={item.to} key={item.id} onClick={close} aria-current={active === item.id ? "page" : undefined}>
            <Icon size={17} />{item.label}{item.badge > 0 && <b>{item.badge}</b>}
          </Link>;
        })}
      </div>)}
    </nav>
    <NavLink to="/account/profile" onClick={close}><UserRoundCog size={18}/>{t("nav.profile", "Hồ sơ cá nhân")}</NavLink>
  </aside>;
}
