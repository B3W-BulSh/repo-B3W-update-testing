import { useLayoutEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { ADMIN_ROLES, BUSINESS_OPERATIONS_ROLES, CUSTOMER_ROLES, MANAGER_ROLES, STAFF_ROLES, hasAnyRole } from "../constants/roles";
import "../styles/home-core-portals.css";
import { PUBLIC_SITE_PATHS } from "../config/portalOrigins";

import { CustomerThemeContext } from "../context/CustomerThemeContext";
import "../styles/customer-theme.css";
import "../styles/manager-profile.css";

// Preserve the original dashboard preference when moving between customer pages.
const THEME_KEY = "gobox.dashboard.theme";
const publicPages = [...PUBLIC_SITE_PATHS, "/case-study", "/login", "/register", "/help"];

// Root scope also reaches dialogs rendered through createPortal(document.body).
function useThemePreference(key, defaultLight) {
  const [light, setLight] = useState(() => {
    try { return (localStorage.getItem(key) ?? (defaultLight ? "light" : "dark")) === "light"; }
    catch { return defaultLight; }
  });
  useLayoutEffect(() => {
    function syncTheme(event) {
      if (event.key === key) setLight(event.newValue == null ? defaultLight : event.newValue === "light");
    }
    window.addEventListener("storage", syncTheme);
    return () => window.removeEventListener("storage", syncTheme);
  }, [key, defaultLight]);

  function toggleTheme() {
    setLight(!light);
    try { localStorage.setItem(key, light ? "dark" : "light"); }
    catch { /* The current session still works without storage. */ }
  }
  return { light, toggleTheme };
}

export default function PortalVisualTheme({ children, managerProfile }) {
  const { pathname } = useLocation();
  const manager = managerProfile || pathname.startsWith("/manager/");
  const customerPreference = useThemePreference(THEME_KEY, true);
  const managerPreference = useThemePreference("gobox.manager.theme", true);
  const preference = manager ? managerPreference : customerPreference;
  const { user } = useAuth();
  const roles = user?.roles || [];
  const deferredRole = hasAnyRole(roles, [...ADMIN_ROLES, ...MANAGER_ROLES, ...BUSINESS_OPERATIONS_ROLES]);
  const isCustomerOnly = Boolean(user) && hasAnyRole(roles, CUSTOMER_ROLES) && !hasAnyRole(roles, [...ADMIN_ROLES, ...MANAGER_ROLES, ...BUSINESS_OPERATIONS_ROLES, ...STAFF_ROLES]);
  const isStorageRoute = pathname === "/storage" || pathname.startsWith("/storage/");
  const profile = pathname === "/account/profile" && !deferredRole;
  const help = pathname === "/help" || pathname.startsWith("/help/");
  const customerPage = pathname.startsWith("/customer/") || ((isStorageRoute || help || profile) && isCustomerOnly);
  const theme = customerPage ? "customer"
    : pathname.startsWith("/staff/") || (profile && hasAnyRole(roles, STAFF_ROLES)) ? "staff"
    // Manager console: Home Core theo bản Figma (màu ấm, sidebar #282828)
    : manager ? "manager" : null;
  // Public pages share customer typography without inheriting portal colors.
  const customerType = manager || publicPages.includes(pathname) || pathname.startsWith("/help/") ||
    isStorageRoute || pathname.startsWith("/customer/") || (profile && isCustomerOnly);
  useLayoutEffect(() => {
    document.documentElement.toggleAttribute("data-customer-type", customerType);
    return () => document.documentElement.removeAttribute("data-customer-type");
  }, [customerType]);
  useLayoutEffect(() => {
    if (theme) document.documentElement.dataset.goboxPortal = theme;
    else delete document.documentElement.dataset.goboxPortal;
    return () => { delete document.documentElement.dataset.goboxPortal; };
  }, [theme]);
  const mode = (theme === "customer" || manager) ? (preference.light ? "light" : "dark") : null;
  useLayoutEffect(() => {
    const root = document.documentElement;
    const key = manager ? "managerTheme" : "customerTheme";
    if (mode) root.dataset[key] = mode;
    return () => { delete root.dataset[key]; };
  }, [mode, manager]);
  return (
    <CustomerThemeContext.Provider value={mode ? preference : null}>
      {children}
    </CustomerThemeContext.Provider>
  );
}
