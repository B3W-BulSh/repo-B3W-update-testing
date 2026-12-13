import { useCallback, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { House } from "lucide-react";
import { FooterContact } from "../components/Footer";
import BrandLogo from "../components/BrandLogo";
import FlagLanguageSwitcher from "../components/FlagLanguageSwitcher";
import AuthModal from "../components/auth/AuthModal";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import { siteUrl } from "../config/portals";
import { loginReturnPath, resolveLoginDestination } from "../domain/usecases/loginDestination";
import "../styles/public-auth.css";

// Dedicated app-host sign-in / sign-up page (/login, /register) styled with GoBox Home Core.
// Reuses AuthModal's form, validation, OTP, and Google Sign-In logic without cross-origin iframes.
export default function PortalAuthPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const { adoptSession } = useAuth();
  const { lang } = useLanguage();
  const L = (vi, en) => (lang === "vi" ? vi : en);

  const routeMode = location.pathname.startsWith("/register") ? "register" : "login";
  const [otpOpen, setOtpOpen] = useState(false);
  const mode = otpOpen ? "otp" : routeMode;

  const query = new URLSearchParams(location.search);
  const origin = location.state?.from;
  const rawFrom = typeof origin === "string"
    ? origin
    : origin?.pathname
      ? `${origin.pathname}${origin.search || ""}${origin.hash || ""}`
      : query.get("next") || "";
  const nextPath = loginReturnPath(rawFrom);
  const sessionExpired = query.get("sessionExpired") === "true";

  const handleModeChange = useCallback((nextMode) => {
    if (nextMode === "otp") {
      setOtpOpen(true);
      return;
    }
    setOtpOpen(false);
    if (nextMode === "login" && location.pathname !== "/login") {
      navigate({ pathname: "/login", search: location.search }, { replace: true, state: location.state });
    } else if (nextMode === "register" && location.pathname !== "/register") {
      navigate({ pathname: "/register", search: location.search }, { replace: true, state: location.state });
    }
  }, [location.pathname, location.search, location.state, navigate]);

  const handleAuthenticated = useCallback((res) => {
    const userData = adoptSession(res);
    if (!userData) return false;
    navigate(resolveLoginDestination(userData, nextPath), { replace: true });
    return true;
  }, [adoptSession, navigate, nextPath]);

  return (
    <div className="gobox-auth-page public-font-trial">
      <header className="gobox-auth-page-header">
        <a href={siteUrl("/home")} className="gobox-auth-page-brand" aria-label={L("GoBox — về trang chủ", "GoBox — back to home")}>
          <BrandLogo />
        </a>
        <div className="gobox-auth-page-actions">
          <a href={siteUrl("/home")} className="gobox-auth-page-back" aria-label={L("Về trang chủ", "Back to home")}>
            <House size={18} strokeWidth={1.8} aria-hidden="true" />
            <span>{L("Trang chủ", "Home")}</span>
          </a>
          <FlagLanguageSwitcher />
        </div>
      </header>

      <main className="gobox-auth-page-main">
        <AuthModal
          standalone
          mode={mode}
          onModeChange={handleModeChange}
          lang={lang}
          next={nextPath}
          sessionExpired={sessionExpired}
          onAuthenticated={handleAuthenticated}
        />
      </main>

      <footer className="gobox-auth-page-footer">
        <span>© 2026 GoBox</span>
        <a href={siteUrl("/storage")}>{L("Bảng giá", "Pricing")}</a>
        <Link to="/help">{L("Trung tâm trợ giúp", "Help center")}</Link>
        <FooterContact label={L} compact />
      </footer>
    </div>
  );
}
