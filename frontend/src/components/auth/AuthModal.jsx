import { apiErrorPair } from "../../domain/usecases/apiErrorText";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import authApi from "../../services/api/authApi";
import STORAGE_KEYS from "../../constants/storageKeys";
import GoogleSignInButton from "./GoogleSignInButton";
import { handOffToApp } from "./authHandoff";
import "../../styles/public-auth.css";

// Login / register / OTP popup for the public home page.
// Warm storefront styling; authentication behavior remains shared across modes.
const inputCls = "gobox-auth-input";
const primaryBtn = "gobox-auth-submit";
const linkBtn = "gobox-auth-link";

function Field({ id, label, children, hint }) {
  return (
    <div>
      <label htmlFor={id} className="sr-only">{label}</label>
      {children}
      {hint && <p className="mt-1 text-[12px] text-ds-muted dark:text-zinc-400">{hint}</p>}
    </div>
  );
}

function PasswordInput({ id, value, onChange, placeholder, show, onToggle, autoComplete, L }) {
  return (
    <div className="relative">
      <input id={id} type={show ? "text" : "password"} value={value} onChange={onChange} placeholder={placeholder}
        autoComplete={autoComplete} required className={`${inputCls} pr-12`} />
      <button type="button" onClick={onToggle}
        className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-[6px] text-ds-muted hover:text-ds-ink dark:text-zinc-400"
        aria-label={show ? L("Ẩn mật khẩu", "Hide password") : L("Hiện mật khẩu", "Show password")} aria-pressed={show}>
        <span className="material-symbols-outlined text-[20px]" aria-hidden="true">{show ? "visibility" : "visibility_off"}</span>
      </button>
    </div>
  );
}

function Notice({ tone, children }) {
  if (!children) return null;
  const cls = tone === "error"
    ? "border-[#E34935] text-[#AE2E24] dark:text-[#FD9891]"
    : "border-ds-primary text-ds-primary-active dark:text-[#579DFF]";
  return <div role={tone === "error" ? "alert" : "status"} className={`rounded-[6px] border-l-4 bg-ds-sunken px-3 py-2 text-[13px] dark:bg-zinc-800 ${cls}`}>{children}</div>;
}

function Divider({ children }) {
  return (
    <div className="flex items-center gap-3 text-[13px] text-ds-muted dark:text-zinc-400">
      <span className="h-px flex-1 bg-ds-hairline dark:bg-zinc-700" />
      {children}
      <span className="h-px flex-1 bg-ds-hairline dark:bg-zinc-700" />
    </div>
  );
}

// Backend errors carry an English message plus a stable errorCode; known codes are translated (#53).
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function AuthModal({
  mode,
  onModeChange,
  onClose,
  lang = "vi",
  next,
  sessionExpired = false,
  standalone = false,
  onAuthenticated,
}) {
  const L = (vi, en) => (lang === "vi" ? vi : en);
  // Messages are kept as [vi, en] pairs and translated when drawn, so switching VIE/ENG re-translates
  // an error that is already on screen. Server text that has no translation stays a plain string.
  const T = (vi, en) => [vi, en];
  const show = (msg) => (Array.isArray(msg) ? L(msg[0], msg[1]) : msg);
  const dialogRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState(() =>
    sessionExpired
      ? T(
          "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để tiếp tục với lựa chọn kho của bạn.",
          "Your session has expired. Please sign in again to continue with your booking selection."
        )
      : ""
  );

  // login
  const [email, setEmail] = useState(() => localStorage.getItem(STORAGE_KEYS.REMEMBERED_EMAIL) || "");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [remember, setRemember] = useState(true);
  const [unverified, setUnverified] = useState(false);
  // register
  const [reg, setReg] = useState({ fullName: "", email: "", phoneNumber: "", identityNumber: "", password: "", confirm: "" });
  const [agree, setAgree] = useState(false);
  const [showRegPw, setShowRegPw] = useState(false);
  // otp
  const [otpEmail, setOtpEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [cooldown, setCooldown] = useState(0);

  // Server/network failures get a plain message; validation errors keep the server's wording.
  const errText = (err, fallback) => {
    if (!err?.status || err.status >= 500) {
      return T("Máy chủ GoBox đang không phản hồi. Vui lòng thử lại sau ít phút.", "GoBox is not responding right now. Please try again in a few minutes.");
    }
    const known = apiErrorPair(err);
    if (known) return T(known[0], known[1]);
    // ASP.NET model validation answers 400 with an English ProblemDetails title and no errorCode.
    if (err.status === 400 && err?.raw?.errors && !err?.raw?.errorCode) {
      return T("Thông tin nhập chưa hợp lệ. Vui lòng kiểm tra lại.", "Some details are not valid. Please check and try again.");
    }
    return err?.message || fallback;
  };

  const switchMode = (next) => { setError(""); setInfo(""); onModeChange(next); };

  // Esc to close, focus first field, keep Tab inside the dialog, lock background scroll.
  // Standalone page mode (/login, /register) lives in normal document flow and skips modal locks.
  useEffect(() => {
    if (standalone) return undefined;
    const previous = document.activeElement;
    const lenis = window.__goboxLenis;
    lenis?.stop();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => {
      if (e.key === "Escape") { e.preventDefault(); onClose?.(); return; }
      if (e.key !== "Tab" || !dialogRef.current) return;
      const items = dialogRef.current.querySelectorAll('button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])');
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      lenis?.start();
      previous?.focus?.();
    };
  }, [onClose, standalone]);

  useEffect(() => {
    const t = setTimeout(() => dialogRef.current?.querySelector("input")?.focus(), 30);
    return () => clearTimeout(t);
  }, [mode]);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const finish = (res) => {
    const token = res?.data?.accessToken;
    if (!token) { setError(T("Máy chủ không trả về phiên đăng nhập.", "The server did not return a session.")); return; }
    setInfo(T("Đăng nhập thành công! Đang chuyển tới tài khoản…", "Signed in! Taking you to your account…"));
    if (onAuthenticated?.(res) === true) return;
    handOffToApp(token, next);
  };

  const onGoogle = useCallback(async (idToken) => {
    setError(""); setBusy(true);
    try { finish(await authApi.googleLogin(idToken)); }
    catch (err) { setError(errText(err, T("Đăng nhập Google thất bại.", "Google sign-in failed."))); }
    finally { setBusy(false); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang, next]);

  const submitLogin = async (e) => {
    e.preventDefault();
    setError(""); setInfo(""); setUnverified(false);
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) { setError(T("Vui lòng nhập email và mật khẩu.", "Please enter your email and password.")); return; }
    // Email format only. Password length is not checked at sign-in: older accounts (and the local test
    // accounts, password "1") may have short passwords; the server decides, with one message for both cases.
    if (!EMAIL_PATTERN.test(cleanEmail)) { setError(T("Email không hợp lệ. Vui lòng kiểm tra lại.", "Please enter a valid email address.")); return; }
    setBusy(true);
    try {
      const res = await authApi.login({ email: cleanEmail, password });
      if (remember) localStorage.setItem(STORAGE_KEYS.REMEMBERED_EMAIL, cleanEmail);
      else localStorage.removeItem(STORAGE_KEYS.REMEMBERED_EMAIL);
      finish(res);
    } catch (err) {
      const msg = errText(err, T("Đăng nhập thất bại.", "Sign-in failed."));
      setError(msg);
      if (err?.raw?.errorCode === "Auth.AccountNotActivated" || /chưa (được )?kích hoạt|not activated|otp/i.test(show(msg))) setUnverified(true);
    } finally { setBusy(false); }
  };

  const submitRegister = async (e) => {
    e.preventDefault();
    setError(""); setInfo("");
    const data = {
      fullName: reg.fullName.trim(), email: reg.email.trim(), phoneNumber: reg.phoneNumber.trim(),
      identityNumber: reg.identityNumber.trim(), password: reg.password,
    };
    if (!data.fullName || !data.email || !data.phoneNumber || !data.identityNumber || !data.password) {
      setError(T("Vui lòng điền đầy đủ các ô bắt buộc.", "Please fill in every required field.")); return;
    }
    if (!EMAIL_PATTERN.test(data.email)) { setError(T("Email không hợp lệ. Vui lòng kiểm tra lại.", "Please enter a valid email address.")); return; }
    if (!/^\d{9,12}$/.test(data.identityNumber)) { setError(T("Số CCCD phải gồm 9–12 chữ số.", "ID number must be 9–12 digits.")); return; }
    if (data.password.length < 6) { setError(T("Mật khẩu cần ít nhất 6 ký tự.", "Password needs at least 6 characters.")); return; }
    if (data.password !== reg.confirm) { setError(T("Mật khẩu nhập lại không khớp.", "Passwords do not match.")); return; }
    if (!agree) { setError(T("Bạn cần đồng ý với điều khoản để tiếp tục.", "Please accept the terms to continue.")); return; }
    setBusy(true);
    try {
      const res = await authApi.register(data);
      const devOtp = res?.data?.devOtpCode;
      setOtpEmail(data.email);
      setOtp("");
      setCooldown(Number(res?.data?.cooldownSeconds ?? res?.cooldownSeconds ?? 60) || 60);
      onModeChange("otp");
      setInfo(
        devOtp
          ? T(`Chế độ Dev (chưa cấu hình SMTP): Mã OTP là ${devOtp}`, `Dev mode (SMTP not configured): OTP is ${devOtp}`)
          : (res?.message || T(`Đã gửi mã OTP 6 số tới ${data.email}.`, `A 6-digit code was sent to ${data.email}.`))
      );
    } catch (err) {
      setError(errText(err, T("Đăng ký thất bại.", "Sign-up failed.")));
    } finally { setBusy(false); }
  };

  const openOtpForLoginEmail = () => {
    setOtpEmail(email.trim()); setOtp(""); setError("");
    onModeChange("otp");
    setInfo(T(`Nhập mã OTP đã gửi tới ${email.trim()}.`, `Enter the code sent to ${email.trim()}.`));
  };

  const submitOtp = async (e) => {
    e.preventDefault();
    setError("");
    if (!/^\d{6}$/.test(otp.trim())) { setError(T("Mã OTP gồm đúng 6 chữ số.", "The code has exactly 6 digits.")); return; }
    setBusy(true);
    try { finish(await authApi.verifyOtp({ email: otpEmail, otpCode: otp.trim() })); }
    catch (err) { setError(errText(err, T("Mã OTP không đúng hoặc đã hết hạn.", "Invalid or expired code."))); }
    finally { setBusy(false); }
  };

  const resend = async () => {
    if (cooldown > 0 || busy) return;
    setError(""); setBusy(true);
    try {
      const res = await authApi.resendOtp(otpEmail);
      const devOtp = res?.data?.devOtpCode;
      setInfo(
        devOtp
          ? T(`Chế độ Dev: Mã OTP mới là ${devOtp}`, `Dev mode: new OTP is ${devOtp}`)
          : (res?.message || T("Đã gửi lại mã OTP.", "A new code has been sent."))
      );
      setCooldown(Number(res?.data?.cooldownSeconds ?? res?.cooldownSeconds ?? 60) || 60);
    } catch (err) { setError(errText(err, T("Không gửi lại được mã.", "Could not resend the code."))); }
    finally { setBusy(false); }
  };

  const title = mode === "register" ? L("Đăng ký tài khoản", "Create your account")
    : mode === "otp" ? L("Xác thực email", "Verify your email")
      : L("Đăng nhập", "Sign in");
  const patchReg = (key) => (e) => setReg((r) => ({ ...r, [key]: e.target.value }));

  const card = (
      <div
        ref={dialogRef}
        role={standalone ? undefined : "dialog"}
        aria-modal={standalone ? undefined : "true"}
        aria-labelledby="auth-modal-title"
        data-auth-mode={mode}
        className={`public-font-trial gobox-auth-dialog${standalone ? " gobox-auth-dialog--standalone" : ""}`}
      >
        {!standalone && (
          <button type="button" onClick={onClose} aria-label={L("Đóng", "Close")}
            className="absolute right-3 top-3 flex h-10 w-10 items-center justify-center rounded-[6px] text-ds-muted transition hover:bg-ds-sunken hover:text-ds-ink focus-visible:outline-none focus-visible:shadow-[0_0_0_0.2rem_rgba(122,134,154,0.5)] dark:text-zinc-400 dark:hover:bg-zinc-800">
            <span className="material-symbols-outlined text-[22px]" aria-hidden="true">close</span>
          </button>
        )}

        <h2 id="auth-modal-title" className={`${standalone ? "" : "pr-10 "}text-[24px] font-semibold leading-tight`}>{title}</h2>

        {mode === "login" && (
          <div className="mt-5 space-y-4">
            <GoogleSignInButton onCredential={onGoogle} lang={lang} />
            <Divider>{L("Hoặc đăng nhập với GoBox", "Or sign in with GoBox")}</Divider>
            <form onSubmit={submitLogin} className="space-y-3" noValidate>
              <Notice tone="error">{show(error)}</Notice>
              <Notice>{show(info)}</Notice>
              {unverified && (
                <button type="button" onClick={openOtpForLoginEmail} className={`${linkBtn} text-[13px]`}>
                  {L("Tài khoản chưa kích hoạt — nhập mã OTP", "Account not activated — enter your code")}
                </button>
              )}
              <Field id="auth-login-email" label="Email">
                <input id="auth-login-email" type="email" autoComplete="email" required value={email}
                  onChange={(e) => setEmail(e.target.value)} placeholder={L("Nhập email", "Email address")} className={inputCls} />
              </Field>
              <Field id="auth-login-password" label={L("Mật khẩu", "Password")}>
                <PasswordInput id="auth-login-password" value={password} onChange={(e) => setPassword(e.target.value)}
                  placeholder={L("Nhập mật khẩu", "Password")} show={showPw} onToggle={() => setShowPw((s) => !s)} autoComplete="current-password" L={L} />
              </Field>
              <label className="flex w-fit cursor-pointer items-center gap-2 text-[14px]">
                <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-4 w-4 accent-ds-primary" />
                {L("Nhớ email đăng nhập", "Remember my email")}
              </label>
              <button type="submit" disabled={busy} className={primaryBtn}>
                {busy && <span className="material-symbols-outlined animate-spin text-[18px]" aria-hidden="true">progress_activity</span>}
                {L("Đăng nhập", "Sign in")}
              </button>
            </form>
            <p className="text-[14px]">
              {L("Bạn chưa có tài khoản?", "New to GoBox?")}{" "}
              <button type="button" onClick={() => switchMode("register")} className={`${linkBtn} uppercase`}>{L("Đăng ký ngay", "Sign up now")}</button>
            </p>
          </div>
        )}

        {mode === "register" && (
          <form onSubmit={submitRegister} className="mt-5 space-y-3" noValidate>
            <Notice tone="error">{show(error)}</Notice>
            <Field id="auth-reg-name" label={L("Họ tên", "Full name")}>
              <input id="auth-reg-name" autoComplete="name" required value={reg.fullName} onChange={patchReg("fullName")} placeholder={L("Họ và tên", "Full name")} className={inputCls} />
            </Field>
            <Field id="auth-reg-email" label="Email">
              <input id="auth-reg-email" type="email" autoComplete="email" required value={reg.email} onChange={patchReg("email")} placeholder={L("Email (nhận mã OTP)", "Email (for your code)")} className={inputCls} />
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="auth-reg-phone" label={L("Số điện thoại", "Phone number")}>
                <input id="auth-reg-phone" type="tel" inputMode="tel" autoComplete="tel" required value={reg.phoneNumber} onChange={patchReg("phoneNumber")} placeholder={L("Số điện thoại", "Phone number")} className={inputCls} />
              </Field>
              <Field id="auth-reg-cccd" label={L("Số CCCD", "ID number")}>
                <input id="auth-reg-cccd" inputMode="numeric" required value={reg.identityNumber} onChange={patchReg("identityNumber")} placeholder={L("Số CCCD", "ID number")} className={inputCls} />
              </Field>
            </div>
            <Field id="auth-reg-password" label={L("Mật khẩu", "Password")} hint={L("Ít nhất 6 ký tự.", "At least 6 characters.")}>
              <PasswordInput id="auth-reg-password" value={reg.password} onChange={patchReg("password")} placeholder={L("Mật khẩu", "Password")}
                show={showRegPw} onToggle={() => setShowRegPw((s) => !s)} autoComplete="new-password" L={L} />
            </Field>
            <Field id="auth-reg-confirm" label={L("Nhập lại mật khẩu", "Confirm password")}>
              <input id="auth-reg-confirm" type={showRegPw ? "text" : "password"} autoComplete="new-password" required value={reg.confirm} onChange={patchReg("confirm")}
                aria-invalid={reg.confirm.length > 0 && reg.confirm !== reg.password} placeholder={L("Nhập lại mật khẩu", "Confirm password")} className={inputCls} />
            </Field>
            <label className="flex cursor-pointer items-start gap-2 text-[14px] leading-snug">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-ds-primary" />
              <span>{L("Tôi đã đọc và đồng ý với Điều khoản dịch vụ và Chính sách bảo mật của GoBox.", "I have read and agree to GoBox's Terms of Service and Privacy Policy.")}</span>
            </label>
            <button type="submit" disabled={busy} className={primaryBtn}>
              {busy && <span className="material-symbols-outlined animate-spin text-[18px]" aria-hidden="true">progress_activity</span>}
              {L("Đăng ký", "Sign up")}
            </button>
            <div className="space-y-3 border-t border-ds-hairline pt-4 dark:border-zinc-700">
              <p className="text-[14px]">
                {L("Bạn đã có tài khoản?", "Already have an account?")}{" "}
                <button type="button" onClick={() => switchMode("login")} className={`${linkBtn} uppercase`}>{L("Đăng nhập", "Sign in")}</button>
              </p>
              <p className="text-[14px] text-ds-muted dark:text-zinc-400">{L("Hoặc đăng ký nhanh với:", "Or sign up with:")}</p>
              <GoogleSignInButton onCredential={onGoogle} text="signup_with" lang={lang} />
            </div>
          </form>
        )}

        {mode === "otp" && (
          <form onSubmit={submitOtp} className="mt-5 space-y-4" noValidate>
            <p className="text-[14px] text-ds-muted dark:text-zinc-400">
              {L("Nhập mã 6 số đã gửi tới", "Enter the 6-digit code sent to")} <strong className="text-ds-ink dark:text-zinc-100">{otpEmail}</strong>
            </p>
            <Notice tone="error">{show(error)}</Notice>
            <Notice>{show(info)}</Notice>
            <Field id="auth-otp" label={L("Mã OTP", "Verification code")}>
              <input id="auth-otp" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required value={otp}
                onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="••••••"
                className={`${inputCls} text-center text-[22px] tracking-[0.5em]`} />
            </Field>
            <button type="submit" disabled={busy} className={primaryBtn}>
              {busy && <span className="material-symbols-outlined animate-spin text-[18px]" aria-hidden="true">progress_activity</span>}
              {L("Xác nhận", "Verify")}
            </button>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[14px]">
              <button type="button" onClick={resend} disabled={cooldown > 0 || busy} className={`${linkBtn} disabled:cursor-not-allowed disabled:text-ds-muted disabled:no-underline`}>
                {cooldown > 0 ? L(`Gửi lại mã sau ${cooldown}s`, `Resend in ${cooldown}s`) : L("Gửi lại mã", "Resend code")}
              </button>
              <button type="button" onClick={() => switchMode("login")} className={linkBtn}>{L("Quay lại đăng nhập", "Back to sign in")}</button>
            </div>
          </form>
        )}
      </div>
  );

  if (standalone) return card;

  return createPortal(
    <div className="gobox-auth-overlay"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} data-lenis-prevent>
      {card}
    </div>,
    document.body
  );
}
