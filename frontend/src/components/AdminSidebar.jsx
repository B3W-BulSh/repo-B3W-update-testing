import BrandLogo from "./BrandLogo";
import { useLanguage } from "../context/LanguageContext";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, NavLink } from "react-router-dom";

/* Ô nền của mục đang chọn: nằm dưới các mục, trượt mượt tới mục mới khi đổi trang. */
function NavIndicator({ activeId, watch }) {
  const ref = useRef(null);
  const [box, setBox] = useState(null);
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    const nav = ref.current?.parentElement;
    if (!nav) return undefined;
    const update = () => {
      const a = nav.querySelector('a[aria-current="page"]');
      if (!a) { setBox(null); return; }
      const n = nav.getBoundingClientRect();
      const r = a.getBoundingClientRect();
      setBox({ top: r.top - n.top + nav.scrollTop, left: r.left - n.left, width: r.width, height: r.height });
    };
    update();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    ro?.observe(nav);
    return () => ro?.disconnect();
  }, [activeId, watch]);
  // Lần đầu hiện ở đúng chỗ, không trượt; từ lần đổi trang sau mới có chuyển động
  useEffect(() => {
    if (!box || ready) return undefined;
    const id = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(id);
  }, [box, ready]);
  return (
    <span
      ref={ref}
      aria-hidden="true"
      className={`gb-nav-indicator pointer-events-none absolute left-0 top-0 z-0 !m-0 rounded-md bg-zinc-800 ${ready ? "gb-nav-indicator--animate" : ""}`}
      style={box ? { width: box.width, height: box.height, transform: `translate(${box.left}px, ${box.top}px)` } : { opacity: 0 }}
    />
  );
}

export default function AdminSidebar({
 children, navGroups = [], activeId, isOpen = false, onClose, isAdmin = false, isOperations = false, homePath, profilePath = "/account/profile",
 // Tùy chọn (chỉ cổng nhân viên dùng): nút thu gọn cả menu và sổ ra / thu vào từng nhóm.
 collapsible = false, collapsed = false, onToggleCollapse }) {
  const { t, lang } = useLanguage();
  const [closedGroups, setClosedGroups] = useState([]);
  const toggleGroup = (id) =>
    setClosedGroups((prev) => (prev.includes(id) ? prev.filter((g) => g !== id) : [...prev, id]));
  const narrow = collapsible && collapsed && !isOpen;
  const drawerRef = useRef(null);
  useEffect(() => {
    if (!isOpen) return;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    drawerRef.current?.querySelector("a, button")?.focus();
    const onKey = (event) => {
      if (event.key === "Escape") onClose?.();
      if (event.key !== "Tab") return;
      const items = drawerRef.current?.querySelectorAll("a, button");
      if (!items?.length) return;
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = previousOverflow; document.removeEventListener("keydown", onKey); previousFocus?.focus(); };
  }, [isOpen, onClose]);

  const content = children ?? (
    <aside className="admin-task-sidebar flex h-screen w-full flex-col bg-zinc-950 text-slate-300">
      {/* Brand Header */}
      <div className={`shrink-0 border-b border-zinc-900 ${narrow ? "flex justify-center px-2 py-4" : "flex items-center justify-between gap-2 px-4 py-4"}`}>
        {!narrow && (
          <Link
            to={homePath || (isAdmin ? "/admin/dashboard" : "/manager/dashboard")}
            onClick={onClose}
            className="block text-base font-bold text-white no-underline tracking-tight"
          >
            <BrandLogo inverted={!isAdmin} />
          </Link>
        )}
        {collapsible && !isOpen && (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-expanded={!collapsed}
            aria-label={collapsed ? t("nav.expand_menu", "Mở rộng menu") : t("nav.collapse_menu", "Thu gọn menu")}
            title={collapsed ? t("nav.expand_menu", "Mở rộng menu") : t("nav.collapse_menu", "Thu gọn menu")}
            className="flex h-9 w-9 items-center justify-center rounded-md text-slate-300 hover:bg-zinc-900 hover:text-white"
          >
            <span className="material-symbols-outlined text-[22px]" aria-hidden="true">menu</span>
          </button>
        )}
      </div>

      {isAdmin && (
        <div className="shrink-0 mx-3 mt-3 px-3 py-2 rounded-md border border-zinc-900 bg-zinc-900/80 text-xs font-semibold text-slate-300">
          {isOperations ? t("ops.console", "Business Operations Management") : t("admin.console", "Admin Console")}
        </div>
      )}

      {/* Navigation list: flex-1 min-h-0 overflow-y-auto ensures it never overlaps footer */}
      <nav aria-label={lang === "vi" ? "Điều hướng quản lý" : "Management Navigation"} className="relative flex-1 min-h-0 overflow-y-auto px-3 py-3 space-y-4">
        {navGroups.map((group) => {
          const hasLabel = Boolean(group.label);
          const groupOpen = !hasLabel || !collapsible || narrow || !closedGroups.includes(group.id);
          return (
          <div key={group.id} className="space-y-1">
            {!hasLabel ? null : narrow ? (
              <hr className="mx-1 border-zinc-800" />
            ) : collapsible ? (
              <button
                type="button"
                onClick={() => toggleGroup(group.id)}
                aria-expanded={groupOpen}
                className="flex w-full items-center justify-between rounded px-2 text-[10px] font-bold uppercase tracking-wider text-zinc-500 hover:text-slate-300"
              >
                <span>{group.label}</span>
                <span className={`material-symbols-outlined text-[16px] transition-transform ${groupOpen ? "" : "-rotate-90"}`} aria-hidden="true">expand_more</span>
              </button>
            ) : (
              <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                {group.label}
              </p>
            )}
            {groupOpen && (
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const isActive = activeId === item.id;
                return (
                  <Link
                    key={item.id}
                    to={item.to || "#"}
                    onClick={onClose}
                    aria-current={isActive ? "page" : undefined}
                    aria-label={narrow ? item.label : undefined}
                    title={narrow ? item.label : undefined}
                    className={`relative z-[1] flex items-center rounded-md py-2 text-sm transition-colors ${narrow ? "justify-center px-2" : "justify-between px-3"} ${
                      isActive
                        ? "text-white font-semibold"
                        : "text-slate-300 font-medium hover:bg-zinc-900 hover:text-white"
                    }`}
                  >
                    <span className="admin-task-label flex min-w-0 items-center gap-3">{item.icon && <span className="material-symbols-outlined shrink-0 text-[20px] leading-none" style={{ fontVariationSettings: "'wght' 300" }} aria-hidden="true">{item.icon}</span>}{!narrow && <span className="truncate">{item.label}</span>}</span>
                    {narrow && item.badge != null && item.badge > 0 && (
                      <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-rose-500" aria-hidden="true" />
                    )}
                    {!narrow && item.badge != null && item.badge > 0 && (
                      <span className="ml-2 inline-flex items-center justify-center rounded-full bg-rose-500 px-2 py-0.5 text-[10px] font-extrabold text-white shadow-xs animate-pulse">
                        {item.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
            )}
          </div>
          );
        })}
        {/* Đặt cuối nav để không làm lệch khoảng cách space-y giữa các nhóm */}
        <NavIndicator activeId={activeId} watch={`${closedGroups.join(",")}|${narrow}`} />
      </nav>
      {/* User Profile link in sidebar footer */}
      <div className="shrink-0 p-3 border-t border-zinc-900">
        <NavLink
          to={profilePath}
          onClick={onClose}
          aria-current={activeId === "profile" ? "page" : undefined}
          aria-label={narrow ? t("nav.profile", "Hồ sơ cá nhân") : undefined}
          title={narrow ? t("nav.profile", "Hồ sơ cá nhân") : undefined}
          className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-semibold transition ${narrow ? "justify-center" : ""} ${
            activeId === "profile" ? "bg-zinc-800 text-white" : "text-slate-300 hover:bg-zinc-900 hover:text-white"
          }`}
        >
          <span className="material-symbols-outlined text-[18px] text-zinc-400">manage_accounts</span>
          {!narrow && <span>{t("nav.profile", "Hồ sơ cá nhân")}</span>}
        </NavLink>
      </div>
    </aside>
  );

  return (
    <>
      <a className="admin-skip-link" href="#admin-content">{lang === "vi" ? "Đến nội dung chính" : "Skip to main content"}</a>
      <div className="admin-desktop-sidebar hidden lg:block" style={narrow ? { width: 72 } : undefined}>{content}</div>
      {isOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label={lang === "vi" ? "Trình đơn" : "Navigation Menu"} ref={drawerRef}>
          <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
          <div className="relative h-full w-[280px] max-w-[90vw]">
            {content}
            <button type="button" className="absolute right-3 top-3 rounded-lg p-2 text-white hover:bg-white/10 sidebar-close" onClick={onClose} aria-label={lang === "vi" ? "Đóng trình đơn" : "Close menu"}>
              <span className="text-base font-bold leading-none">✕</span>
            </button>
          </div>
        </div>
      )}
    </>
  );
}
