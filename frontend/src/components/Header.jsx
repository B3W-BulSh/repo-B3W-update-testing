import { createContext, useContext, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { useCustomerActivity } from "../context/CustomerActivityContext";
import { Receipt, House, Coins, MapPin, Headset, Package, CalendarPlus, CircleUserRound, ChevronDown, ArrowUpRight } from "lucide-react";
import { useCustomerAvatar } from "../hooks/useCustomerAvatar";
import { useAuth } from "../hooks/useAuth";
import { useLanguage } from "../context/LanguageContext";
import { notificationText } from "../domain/usecases/notificationText";
import { useSignalR } from "../context/SignalRContext";
import { appUrl, siteUrl, crossOriginUrl } from "../config/portals";
import CustomerNavUnderline from "./CustomerNavUnderline";
import BrandLogo from "./BrandLogo";
import goboxWordmark from "../assets/brand/gobox-wordmark.png";
import LanguageSwitcher from "./LanguageSwitcher";
import FlagLanguageSwitcher from "./FlagLanguageSwitcher";
import AuthMenu from "./auth/AuthMenu";
import "../styles/start-booking.css";
import { ADMIN_ROLES, BUSINESS_OPERATIONS_ROLES, CUSTOMER_ROLES, MANAGER_ROLES, STAFF_ROLES, getDefaultRouteForUser, hasAnyRole } from "../constants/roles";
import { activeCustomerNavKey } from "../domain/usecases/storageEntryAccess";
import ProtectedImage from "./ProtectedImage";

const NAV_DEFINITIONS = [
  { key: "dashboard", labelKey: "nav.customer_home", fallback: "Home", vi: "Trang chủ", to: "/customer/dashboard", icon: House },
  { key: "rent", labelKey: "nav.rent", fallback: "Rent a Unit", to: "/storage", icon: CalendarPlus },
  { key: "my-units", labelKey: "nav.my_units", fallback: "My Units", to: "/customer/my-units", icon: Package },
  { key: "billing", labelKey: "nav.billingReturns", vi: "Thanh toán & trả kho", fallback: "Payments & returns", to: "/customer/billing", icon: Receipt },
];

const MARKETING_NAV = [
  { to: "/home", vi: "Trang chủ", en: "Home", icon: House, page: true },
  { to: "/storage", vi: "Bảng giá", en: "Pricing", icon: Coins, page: true },
  { to: "/locations", vi: "Địa điểm kho", en: "Locations", icon: MapPin, page: true },
];

// Shared top navigation bar used by customer and staff portals.
function Header({ active, showUserBadge = true, hideCustomerNav = false }) {
  const { user, logout, refreshUser } = useAuth();
  const { t, lang } = useLanguage();
  const isEnglish = lang === "en";
  const vnd = (amount) => new Intl.NumberFormat(isEnglish ? "en-US" : "vi-VN", { style: "currency", currency: "VND" }).format(amount || 0);
  const { subscribe } = useSignalR();
  const navigate = useNavigate();
  const location = useLocation();
  const { unitCount } = useCustomerActivity();
  function navLabel(item) {
    const label = lang === "vi" && item.vi ? item.vi : t(item.labelKey, item.fallback);
    const count = item.key === "my-units" ? unitCount : 0;
    return count > 0 ? `${label} (${count})` : label;
  }
  const isStaffRole = hasAnyRole(user?.roles || [], [...ADMIN_ROLES, ...BUSINESS_OPERATIONS_ROLES, ...MANAGER_ROLES, ...STAFF_ROLES]);
  const isCustomerOnly = Boolean(user) &&
    hasAnyRole(user?.roles || [], CUSTOMER_ROLES) &&
    !isStaffRole;
  const isStorageRoute = location.pathname === "/storage" || location.pathname.startsWith("/storage/");
  // Unified Pricing (/storage) shows the Customer shell for signed-in Customers and the public header for Guests.
  const isCustomerProfile = isCustomerOnly && location.pathname === "/account/profile";
  const isCustomerPortal = location.pathname.startsWith("/customer/") || (isCustomerOnly && isStorageRoute) || isCustomerProfile;
  const customerAvatar = useCustomerAvatar(user?.avatarUrl);
  const avatar = isCustomerPortal || isCustomerOnly ? customerAvatar : { url: user?.avatarUrl };
  const displayUserBadge = showUserBadge && !isCustomerPortal;
  const isHome = location.pathname === "/home";
  const isMarketing = isHome || ["/contact", "/locations"].includes(location.pathname) || (!isCustomerOnly && isStorageRoute);
  const isCorePortal = isCustomerPortal || location.pathname.startsWith("/staff/") || (location.pathname === "/account/profile" && !hasAnyRole(user?.roles || [], [...ADMIN_ROLES, ...MANAGER_ROLES, ...BUSINESS_OPERATIONS_ROLES]));
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(() => window.scrollY > 24);
  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 24);
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);
  const [liveNotice, setLiveNotice] = useState(null);
  const currentBooking = location.pathname === "/customer/qr-payment" && location.state?.order?.code;
  const isBookingConfirmation = currentBooking &&
    liveNotice?.message === `Đơn đặt kho ${currentBooking} đã được xác nhận.`;
  const headerRef = useRef(null);
  const [activeSection, setActiveSection] = useState("");
  const navLockRef = useRef(0); // while a menu-triggered scroll runs, keep the clicked item highlighted

  // Measure live sticky header height into a shared CSS variable (--gobox-header-height)
  // so sticky sub-bars (like BookingStepper) and anchor/validation scrolling stay aligned on every viewport and zoom level.
  useEffect(() => {
    if ((!isMarketing && !isCustomerPortal) || !headerRef.current) return undefined;
    const root = document.documentElement;
    const apply = () => {
      const h = headerRef.current?.offsetHeight || 0;
      root.style.setProperty("--gobox-header-height", `${h}px`);
      if (isMarketing) {
        root.style.scrollPaddingTop = `${h}px`;
      }
    };
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(headerRef.current);
    return () => {
      ro.disconnect();
      root.style.removeProperty("--gobox-header-height");
      if (isMarketing) root.style.scrollPaddingTop = "";
    };
  }, [isMarketing, isCustomerPortal]);

  // Marketing page: highlight the menu item of the section currently on screen.
  useEffect(() => {
    if (!isHome) return undefined;
    const pick = () => {
      // +40px tolerance: anchor jumps land exactly at the header edge (plus section scroll-margin and sub-pixel rounding).
      const offset = (headerRef.current?.offsetHeight || 0) + 40;
      let current = "";
      for (const item of MARKETING_NAV) {
        if (item.page) continue;
        const el = document.getElementById(item.to.slice(1));
        if (el && el.getBoundingClientRect().top - offset <= 0) current = item.to;
      }
      // At the very bottom, the last section wins even if it is short.
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) {
        const last = [...MARKETING_NAV].reverse().find((i) => !i.page && document.getElementById(i.to.slice(1)));
        if (last) current = last.to;
      }
      setActiveSection(current);
    };
    pick();
    window.addEventListener("scroll", pick, { passive: true });
    window.addEventListener("resize", pick);
    return () => { window.removeEventListener("scroll", pick); window.removeEventListener("resize", pick); };
  }, [isHome]);

  // Arriving on /home with a section hash (e.g. from the contact page): scroll once the page has rendered.
  useEffect(() => {
    if (!isHome || !location.hash) return undefined;
    const id = location.hash.slice(1);
    // Content above the section (images, API data) keeps loading and shifts it down,
    // so re-align a few times until the layout settles; stop as soon as the visitor scrolls.
    let stopped = false;
    const stop = () => { stopped = true; };
    const align = () => {
      if (stopped) return;
      const el = document.getElementById(id);
      if (!el) return;
      const lenis = window.__goboxLenis;
      if (lenis) lenis.scrollTo(el, { immediate: true, force: true, offset: -16 });
      else el.scrollIntoView();
      setActiveSection(`#${id}`);
    };
    const timers = [300, 900, 1800, 3000].map((ms) => setTimeout(align, ms));
    const events = ["wheel", "touchstart", "keydown", "mousedown"];
    events.forEach((ev) => window.addEventListener(ev, stop, { passive: true }));
    return () => { timers.forEach(clearTimeout); events.forEach((ev) => window.removeEventListener(ev, stop)); };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isHome]);

  // Scroll to a home section below the sticky header. Goes through Lenis when it is running,
  // because a native hash jump and Lenis' smooth scroll fight each other.
  // Lenis already honours html scroll-padding-top (set above), so no extra offset is passed to it.
  const scrollToSection = (e, hash) => {
    const el = document.getElementById(hash.slice(1));
    if (!el) return; // let the browser handle it
    e.preventDefault();
    const offset = headerRef.current?.offsetHeight || 0;
    const lenis = window.__goboxLenis;
    navLockRef.current = Date.now() + 1500;
    if (lenis) lenis.scrollTo(el, { offset: -16, onComplete: () => { navLockRef.current = 0; } });
    else window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - offset - 16, behavior: "smooth" });
    window.history.replaceState(null, "", hash);
    setActiveSection(hash);
  };

  const marketingLinkProps = (item, base) => {
    const isActive = item.page ? location.pathname === item.to : isHome && activeSection === item.to;
    return {
      // Section links scroll in place on /home; elsewhere they go back to /home#section.
      href: item.page || isHome ? item.to : `/home${item.to}`,
      onClick: (e) => {
        if (item.page) { e.preventDefault(); navigate(item.to); return; }
        if (isHome) scrollToSection(e, item.to);
      },
      "aria-current": isActive ? (item.page ? "page" : "location") : undefined,
      className: `${base} rounded-md transition-colors ${isActive ? "font-semibold text-ds-primary" : "hover:text-ds-primary"}`,
    };
  };

  useEffect(() => {
    if (!user) return undefined;
    const unsub = subscribe("NotificationReceived", (payload) => {
      refreshUser?.();
      if (payload?.title || payload?.message) {
        setLiveNotice({
          title: payload.title || (document.documentElement.lang === "en" ? "New notification" : "Thông báo mới"),
          message: payload.message || "",
        });
      }
    });
    return () => unsub();
  }, [user, subscribe, refreshUser]);

  const handleLogout = () => {
    logout();
    // Signed out: back to the public home page (the "sảnh chính").
    window.location.assign(crossOriginUrl(siteUrl("/home")));
  };

  // Highlight active customer menu item from the route when rendered by the shared shell.
  const activeKey = isCustomerProfile ? "dashboard" : active || activeKeyForPath(location.pathname);
  // The shared header is not told by the page, so read the same rules from the path:
  // staff screens and an employee's own profile hide the customer menu.
  const hideForPath = location.pathname.startsWith("/staff/") ||
    (location.pathname === "/account/profile" && isStaffRole && !hasAnyRole(user?.roles || [], CUSTOMER_ROLES));
  const shouldHideCustomerNav = isMarketing || hideCustomerNav || hideForPath || (isStaffRole && (active === "ops" || active === "staff"));

  return (
    <header ref={headerRef} className={`g5-header ${isCustomerPortal ? "gobox-customer-header" : ""} ${isMarketing ? "gobox-public-header sticky top-0" : isCustomerPortal ? "sticky top-0" : "relative"} ${isHome ? "gobox-overlay-header" : ""} ${scrolled ? "is-scrolled" : ""} z-50 border-b border-zinc-200/80 dark:border-zinc-800 bg-white/85 dark:bg-zinc-900/85 backdrop-blur-md`}>
      <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between px-4 lg:px-6">
        <div className="flex items-center gap-6">
          <Link
            to={
              isMarketing
                ? siteUrl()
                : isStaffRole
                  ? getDefaultRouteForUser(user)
                  : isCustomerOnly
                    ? "/customer/dashboard"
                    : "/storage"
            }
            className="flex items-center gap-2.5 transition hover:opacity-90"
          >
            {isMarketing ? <img className="gobox-wordmark" src={goboxWordmark} alt="GoBox — Hiring • Storage" width="2172" height="724" /> : <BrandLogo />}
          </Link>

        </div>

        {isMarketing && (
          <nav aria-label="GoBox" className="hidden items-center gap-1 md:flex">
            {MARKETING_NAV.map((item) => <a key={item.to} {...marketingLinkProps(item, "gobox-nav-link px-2 py-2")}><item.icon size={18} strokeWidth={1.7} aria-hidden="true" /><span>{lang === "vi" ? item.vi : item.en}</span></a>)}
          </nav>
        )}

        {!shouldHideCustomerNav && (
          <nav className="relative hidden items-center gap-1 lg:flex">
            {isCustomerPortal && <CustomerNavUnderline activeKey={activeKey} />}
            {NAV_DEFINITIONS.map((item) => {
              const isProtected = item.key !== "rent" && item.key !== "home";
              const label = navLabel(item);
              const handleItemClick = (e) => {
                if (isProtected && !user) {
                  e.preventDefault();
                  navigate("/login", { state: { from: { pathname: item.to } } });
                }
              };

              const isActive = item.key === activeKey;
              return (
                <Link
                  key={item.key}
                  to={item.to}
                  onClick={handleItemClick}
                  aria-current={isActive ? "page" : undefined}
                  className={`inline-flex items-center gap-2 rounded-md px-2 py-2 text-[14px] transition-colors ${isActive ? "font-semibold text-ds-primary" : "font-medium text-ds-ink hover:text-ds-primary dark:text-zinc-100"}`}
                >
                  <item.icon size={18} strokeWidth={1.7} aria-hidden="true" />{label}
                </Link>
              );
            })}
          </nav>
        )}

        <div className="flex shrink-0 items-center gap-2 sm:gap-3 text-[12px] font-semibold text-[#3a475a]">
          {(!isMarketing && !shouldHideCustomerNav && !isCustomerPortal) && (
            <a href={appUrl("/help")} aria-current={active === "support" ? "page" : undefined} aria-label={lang === "vi" ? "Hỗ trợ" : "Help"}
              className="flex shrink-0 items-center gap-1.5 rounded-[6px] px-2 py-2 text-[14px] font-semibold text-ds-ink transition hover:bg-ds-sunken hover:text-ds-primary dark:text-zinc-100 dark:hover:bg-zinc-800">
              <Headset size={20} strokeWidth={1.7} aria-hidden="true" />
              <span className="hidden sm:inline">{lang === "vi" ? "Hỗ trợ" : "Help"}</span>
            </a>
          )}

          {isMarketing || isCorePortal ? <FlagLanguageSwitcher /> : <LanguageSwitcher className="mx-1" />}

          {isMarketing ? (
            <>
              <a href={appUrl("/login")} className="gobox-start-booking">
                {lang === "vi" ? "Đăng nhập" : "Login"}
                <ArrowUpRight size={20} aria-hidden="true" />
              </a>
              <AuthMenu lang={lang} hideTrigger />
            </>
          ) : !user ? (
            <AuthMenu lang={lang} />
          ) : (
            <div className="relative">
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                aria-label={lang === "vi" ? "Tài khoản" : "Account"}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                className="flex items-center gap-2 rounded-[6px] px-2 py-1.5 text-left text-ds-ink transition hover:bg-ds-sunken dark:text-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-ds-navy text-[13px] font-bold text-white overflow-hidden">
                  {avatar.url ? (
                    <ProtectedImage src={avatar.url} onError={avatar.onError} alt="Avatar" className="h-full w-full object-cover" />
                  ) : (
                    isCorePortal ? <CircleUserRound size={26} strokeWidth={1.7} aria-hidden="true" /> : (user.fullName || user.email || "U").charAt(0).toUpperCase()
                  )}
                </div>
                {displayUserBadge && !isMarketing && (
                  <div className="hidden leading-tight sm:block">
                    <div className="max-w-[150px] truncate text-[13px] font-semibold">
                      {user.fullName || user.email?.split("@")[0]}
                    </div>
                    <div className="flex items-center gap-0.5 text-[12px] text-ds-muted dark:text-zinc-400">
                      {lang === "vi" ? "Tài khoản" : "Account"}
                      <ChevronDown size={16} aria-hidden="true" className={menuOpen ? "rotate-180" : ""} />
                    </div>
                  </div>
                )}
                <span className={`text-ds-muted ${displayUserBadge && !isMarketing ? "flex sm:hidden" : "flex"}`} aria-hidden="true"><ChevronDown size={16} /></span>
              </button>

              {menuOpen && (
                <div role="menu" className="absolute right-0 top-full mt-2 w-60 rounded-[6px] border border-ds-hairline bg-white p-1.5 shadow-[0_8px_16px_rgba(9,30,66,0.15)] z-50 dark:border-zinc-700 dark:bg-zinc-900">
                  <div className="border-b border-[#f0f3f8] px-3 py-2">
                    <div className="truncate text-[14px] font-semibold text-ds-ink dark:text-zinc-100">{user.fullName || "Account"}</div>
                    <div className="truncate text-[12px] text-ds-muted dark:text-zinc-400">{user.email}</div>
                  </div>

                  <div className="py-1 border-b border-[#f0f3f8]">
                    <Link
                      to="/account/profile"
                      onClick={() => setMenuOpen(false)}
                      role="menuitem" className="flex w-full items-center gap-2.5 rounded-[6px] px-3 py-2 text-left text-[14px] font-medium text-ds-ink hover:bg-ds-sunken hover:text-ds-primary dark:text-zinc-100 dark:hover:bg-zinc-800"
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">badge</span>
                      {t("nav.profile", "Hồ sơ cá nhân")}
                    </Link>
                    {isCustomerOnly && (
                      <>
                        <Link
                          to="/customer/my-units"
                          onClick={() => setMenuOpen(false)}
                          role="menuitem" className="flex w-full items-center gap-2.5 rounded-[6px] px-3 py-2 text-left text-[14px] font-medium text-ds-ink hover:bg-ds-sunken hover:text-ds-primary dark:text-zinc-100 dark:hover:bg-zinc-800"
                        >
                          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">warehouse</span>
                          {t("nav.my_units", "My Units")}
                        </Link>
                        <Link to="/customer/vouchers" onClick={() => setMenuOpen(false)} role="menuitem"
                          className="flex w-full items-center gap-2.5 rounded-[6px] px-3 py-2 text-left text-[14px] font-medium text-ds-ink hover:bg-ds-sunken dark:text-zinc-100 dark:hover:bg-zinc-800">
                          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">confirmation_number</span>
                          {lang === "vi" ? "Voucher của tôi" : "My vouchers"}
                        </Link>
                      </>
                    )}
                    {hasAnyRole(user?.roles || [], ADMIN_ROLES) && (
                      <Link
                        to="/admin/dashboard"
                        onClick={() => setMenuOpen(false)}
                        role="menuitem" className="flex w-full items-center gap-2.5 rounded-[6px] px-3 py-2 text-left text-[14px] font-medium text-ds-ink hover:bg-ds-sunken hover:text-ds-primary dark:text-zinc-100 dark:hover:bg-zinc-800"
                      >
                        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">dashboard</span>
                        {t("nav.admin_dashboard", "Admin Dashboard")}
                      </Link>
                    )}
                    {hasAnyRole(user?.roles || [], BUSINESS_OPERATIONS_ROLES) && (
                      <Link to="/ops/dashboard" onClick={() => setMenuOpen(false)} role="menuitem" className="flex w-full items-center gap-2.5 rounded-[6px] px-3 py-2 text-left text-[14px] font-medium text-ds-ink hover:bg-ds-sunken hover:text-ds-primary dark:text-zinc-100 dark:hover:bg-zinc-800">
                        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">dashboard</span>
                        {t("nav.business_ops_group", "Business Operations Manager")}
                      </Link>
                    )}
                    {!hasAnyRole(user?.roles || [], ADMIN_ROLES) && hasAnyRole(user?.roles || [], MANAGER_ROLES) && (
                      <Link
                        to="/manager/units"
                        onClick={() => setMenuOpen(false)}
                        role="menuitem" className="flex w-full items-center gap-2.5 rounded-[6px] px-3 py-2 text-left text-[14px] font-medium text-ds-ink hover:bg-ds-sunken hover:text-ds-primary dark:text-zinc-100 dark:hover:bg-zinc-800"
                      >
                        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">space_dashboard</span>
                        {t("nav.manager_ops", "Facility Operations")}
                      </Link>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handleLogout}
                    role="menuitem" className="flex w-full items-center gap-2.5 rounded-[6px] px-3 py-2 text-left text-[14px] font-medium text-[#AE2E24] hover:bg-[#FFECEB] cursor-pointer dark:text-[#FD9891] dark:hover:bg-zinc-800"
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">logout</span>
                    {t("nav.sign_out", "Sign out")}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {isMarketing && (
        <nav aria-label="GoBox mobile" className="flex gap-1 overflow-x-auto border-t border-zinc-200 px-2 py-2 md:hidden">
          {MARKETING_NAV.map((item) => <a key={item.to} {...marketingLinkProps(item, "gobox-nav-link shrink-0 whitespace-nowrap px-3 py-2 text-sm")}><item.icon size={18} strokeWidth={1.7} aria-hidden="true" /><span>{lang === "vi" ? item.vi : item.en}</span></a>)}
        </nav>
      )}

      {!shouldHideCustomerNav && (
        <nav aria-label={t("nav.customer_portal", "Ứng dụng kho")} className="customer-mobile-nav relative flex justify-start gap-1 overflow-x-auto border-t border-zinc-200 px-2 py-2 lg:hidden">
          {isCustomerPortal && <CustomerNavUnderline activeKey={activeKey} />}
          {NAV_DEFINITIONS.map((item) => (
            <Link key={item.key} to={item.to} aria-label={navLabel(item)} aria-current={item.key === activeKey ? "page" : undefined}
              className={`inline-flex items-center gap-2 whitespace-nowrap px-3 py-2 text-sm ${item.key === activeKey ? "font-bold underline" : "font-medium"}`}>
              <item.icon size={18} strokeWidth={1.7} aria-hidden="true" />{item.key === "billing" ? <><span className="sm:hidden">{lang === "vi" ? "Thanh toán" : "Payments"}</span><span className="hidden sm:inline">{navLabel(item)}</span></> : navLabel(item)}
            </Link>
          ))}
        </nav>
      )}

      {isCustomerOnly && !isMarketing && (!user?.phoneNumber || !user?.identityNumber) && (
        <div
          role="alert"
          className="border-t border-amber-300 bg-amber-50 px-4 py-2 text-amber-950"
        >
          <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-2 text-xs font-semibold">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] text-amber-600">badge</span>
              <span>
                Tài khoản Google của bạn chưa có đầy đủ <strong>Số điện thoại</strong> và <strong>Số CCCD</strong>. Vui lòng cập nhật để đặt kho và check-in.
              </span>
            </div>
            <Link
              to="/account/profile"
              className="rounded-md bg-amber-600 px-3 py-1 text-[11px] font-bold text-white transition hover:bg-amber-700"
            >
              Cập nhật ngay
            </Link>
          </div>
        </div>
      )}

      {isCustomerOnly && user?.hasOverdueRentDebt && (
        <div
          role="alert"
          className="border-t border-rose-700 bg-rose-600 px-4 py-2 text-white shadow-sm"
        >
          <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-2 text-xs font-semibold">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px]">lock_clock</span>
              <span>
                {isEnglish
                  ? `OVERDUE: ${user.overdueAgreementCount || 1} rental agreement(s) have unpaid rent (`
                  : `CẢNH BÁO QUÁ HẠN: Bạn có ${user.overdueAgreementCount || 1} hợp đồng đang quá hạn thanh toán (`}
                <strong>{vnd(user.totalOverdueRentAmount)}</strong>
                {isEnglish
                  ? "). Your unit PIN is locked. Pay or renew now to unlock your unit."
                  : "). Mã PIN mở kho đang bị tạm khóa — vui lòng thanh toán hoặc gia hạn ngay để mở lại kho."}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Link
                to="/customer/my-units"
                className="rounded-md bg-white px-3 py-1 text-[11px] font-bold text-rose-700 transition hover:bg-rose-50"
              >
                {isEnglish ? "Renew / Pay now" : "Gia hạn / Thanh toán ngay"}
              </Link>
              <Link
                to="/customer/billing"
                className="rounded-md border border-white/40 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-rose-700"
              >
                {isEnglish ? "View invoices" : "Xem hóa đơn"}
              </Link>
            </div>
          </div>
        </div>
      )}

      {isCustomerOnly && user?.hasNegativeDepositDebt && (
        <div
          role="alert"
          className="border-t border-red-700 bg-red-600 px-4 py-2 text-white shadow-sm"
        >
          <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-2 text-xs font-semibold">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px]">warning</span>
              <span>
                {isEnglish
                  ? "OUTSTANDING BALANCE: after the move-out inspection your deposit is negative by "
                  : "CẢNH BÁO CÔNG NỢ: Tiền cọc sau nghiệm thu trả kho đang bị âm "}
                <strong>{vnd(user.totalNegativeDebtAmount)}</strong>
                {isEnglish
                  ? ". Please pay now to settle your agreement."
                  : ". Vui lòng thanh toán ngay để tất toán hợp đồng."}
              </span>
            </div>
            <Link
              to="/customer/billing"
              className="rounded-md bg-white px-3 py-1 text-[11px] font-bold text-red-700 transition hover:bg-red-50"
            >
              {isEnglish ? "Pay with VietQR now" : "Thanh toán VietQR ngay"}
            </Link>
          </div>
        </div>
      )}

      {liveNotice && !isBookingConfirmation && (
        <div
          role="status"
          className="border-t border-amber-300 bg-amber-50 px-4 py-2 text-amber-950 shadow-sm"
        >
          <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-2 text-xs font-medium">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px] text-amber-600">notifications_active</span>
              <span>
                <strong className="font-bold">{notificationText(liveNotice.title, lang)}</strong>
                {liveNotice.message ? ` — ${notificationText(liveNotice.message, lang)}` : ""}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Link
                to="/customer/billing"
                onClick={() => setLiveNotice(null)}
                className="rounded-md bg-amber-600 px-3 py-1 text-[11px] font-bold text-white transition hover:bg-amber-700"
              >
                {isEnglish ? "View invoices" : "Xem hóa đơn"}
              </Link>
              <button
                type="button"
                onClick={() => setLiveNotice(null)}
                className="rounded-md px-2 py-1 text-[11px] font-bold text-amber-800 hover:bg-amber-200/60"
              >
                {isEnglish ? "Dismiss" : "Đóng"}
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}

// Highlighted menu item for the shared header, which is not told by the page.
function activeKeyForPath(pathname) {
  return activeCustomerNavKey(pathname);
}

// Customer pages share one header drawn by AppRoutes outside the page transition, so the menu
// stays put while only the page below changes. Inside that shell a page's own <Header /> renders nothing.
export const HeaderShellContext = createContext(false);

export default function HeaderSlot({ shell = false, ...props }) {
  const inShell = useContext(HeaderShellContext);
  if (inShell && !shell) return null;
  return <Header {...props} />;
}
