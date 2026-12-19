import ManagerBell from "./ManagerBell";
import RoleNotificationBell from "./RoleNotificationBell";
import BrandLogo from "./BrandLogo";
import { useState, useRef, useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { Menu, ChevronDown } from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import FlagLanguageSwitcher from "./FlagLanguageSwitcher";
import LanguageSwitcher from "./LanguageSwitcher";
import { siteUrl, crossOriginUrl } from "../config/portals";
import ProtectedImage from "./ProtectedImage";

export default function AdminTopbar({
  children, managerView, profile, pageTitle, onToggleMobileSidebar, logout, profilePath = "/account/profile" }) {
  const { t, lang } = useLanguage();
  const operationsTitle = lang === "vi" ? "Trưởng phòng Vận hành Kinh doanh" : "Business Operations Manager";
  const { key } = useLocation();
  const [profileOpen, setProfileOpen] = useState(false);
  const dropdownRef = useRef(null);
  const triggerRef = useRef(null);

  useEffect(() => {
    if (!profileOpen) return;
    const closeOutside = (event) => {
      if (profileOpen && !dropdownRef.current?.contains(event.target)) {
        setProfileOpen(false);
      }
    };
    const closeEscape = (event) => {
      if (event.key === "Escape") {
        setProfileOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", closeOutside);
    document.addEventListener("keydown", closeEscape);
    return () => {
      document.removeEventListener("mousedown", closeOutside);
      document.removeEventListener("keydown", closeEscape);
    };
  }, [profileOpen]);

  const initial = (profile?.name || "U").charAt(0).toUpperCase();

  return (
    <header className="admin-topbar">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onToggleMobileSidebar}
          className="admin-icon-button lg:hidden"
          aria-label={lang === "vi" ? "Mở trình đơn" : "Toggle navigation menu"}
        >
          <Menu size={21} />
        </button>
        {profile?.isAdmin ? (
          <Link to="/admin/dashboard" className="reference-brand">
            <BrandLogo />
          </Link>
        ) : null}
      </div>

      {children}
      {profile?.isAdmin && <span className="admin-current-task">{pageTitle}</span>}

      <div className="flex shrink-0 items-center gap-2 sm:gap-3">


        {managerView || profile?.isOperations ? (
          <>
            {managerView ? <ManagerBell key={key} /> : <RoleNotificationBell key={key} />}
            <FlagLanguageSwitcher openOnHover={false} />
          </>
        ) : (
          <>
            <RoleNotificationBell key={key} />
            <LanguageSwitcher className="mx-1" />
          </>
        )}

        <div
          className="relative"
          ref={dropdownRef}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setProfileOpen(false);
          }}
        >
          <button
            ref={triggerRef}
            type="button"
            aria-expanded={profileOpen}
            aria-label={managerView ? profile?.name || t("nav.profile", "Hồ sơ cá nhân") : undefined}
            aria-controls="admin-profile-menu"
            onClick={() => setProfileOpen(!profileOpen)}
            className="admin-profile-trigger cursor-pointer"
          >
            <span className="admin-avatar overflow-hidden flex items-center justify-center">
              {profile?.avatarUrl ? (
                <ProtectedImage src={profile.avatarUrl} alt="Avatar" className="h-full w-full object-cover rounded-full" />
              ) : (
                initial
              )}
            </span>
            {!managerView && <span className="hidden text-left sm:block">
              <strong>{profile?.name || "Account"}</strong>
              {profile?.isOperations ? <small>{operationsTitle}</small> : profile?.isAdmin && <small>{profile?.role || "Administrator"}</small>}
            </span>}
            {(managerView || profile?.isAdmin) && <ChevronDown size={14} className="text-slate-400" />}
          </button>
          {profileOpen && (
            <div id="admin-profile-menu" className="admin-profile-menu">
              <div className="border-b border-slate-100 px-3 py-2.5">
                <strong className="block truncate text-xs font-semibold text-slate-900">{profile?.name}</strong>
                {profile?.isOperations && <span className="block text-[11px] text-slate-600">{operationsTitle}</span>}
                <span className="block truncate text-[11px] text-slate-500">{profile?.email}</span>
              </div>
              <Link
                to={profilePath}
                onClick={() => setProfileOpen(false)}
                className="flex items-center gap-2 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition border-b border-slate-100"
              >
                <span className="material-symbols-outlined text-[16px] text-slate-500">manage_accounts</span>
                {t("nav.profile", "Hồ sơ cá nhân")}
              </Link>
              <button
                type="button"
                onClick={() => {
                  logout?.();
                  // Signed out: back to the public home page.
                  window.location.assign(crossOriginUrl(siteUrl("/home")));
                }}
              >
                {t("nav.sign_out", "Sign out")}
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
