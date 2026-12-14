import { useLayoutEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { ADMIN_ROLES, BUSINESS_OPERATIONS_ROLES, CUSTOMER_ROLES, MANAGER_ROLES, STAFF_ROLES, hasAnyRole } from "../constants/roles";
import "../styles/home-core-portals.css";
import { PUBLIC_SITE_PATHS } from "../config/portalOrigins";

import { CustomerThemeContext } from "../context/CustomerThemeContext";
import "../styles/customer-theme.css";

// Preserve the original dashboard preference when moving between customer pages.
const THEME_KEY = "gobox.dashboard.theme";
const publicPages = [...PUBLIC_SITE_PATHS, "/case-study", "/login", "/register", "/help"];

// Root scope also reaches dialogs rendered through createPortal(document.body).
export default function PortalVisualTheme({ children }) {
  const [light, setLight] = useState(() => {
    try { return localStorage.getItem(THEME_KEY) === "light"; }
    catch { return false; }
  });
  useLayoutEffect(() => {
    function syncTheme(event) {
      if (event.key === THEME_KEY) setLight(event.newValue === "light");
    }
    window.addEventListener("storage", syncTheme);
    return () => window.removeEventListener("storage", syncTheme);
  }, []);

  function toggleTheme() {
    const nextLight = !light;
    setLight(nextLight);
    try { localStorage.setItem(THEME_KEY, nextLight ? "light" : "dark"); }
    catch { /* The current session still works without storage. */ }
  }
  const { pathname } = useLocation();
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
    : pathname.startsWith("/manager/") ? "manager" : null;
  // Public pages share customer typography without inheriting portal colors.
  const customerType = publicPages.includes(pathname) || pathname.startsWith("/help/") ||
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
  const mode = theme === "customer" ? (light ? "light" : "dark") : null;
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (mode) root.dataset.customerTheme = mode;
    return () => { delete root.dataset.customerTheme; };
  }, [mode]);
  return (
    <CustomerThemeContext.Provider value={mode ? { light, toggleTheme } : null}>
      {children}
    </CustomerThemeContext.Provider>
  );
}
