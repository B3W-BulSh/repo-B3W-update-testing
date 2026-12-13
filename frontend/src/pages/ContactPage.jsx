import { useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { useHome } from "../hooks/useHome";
import { useLanguage } from "../context/LanguageContext";
import { appUrl } from "../config/portals";
import Header from "../components/Header";
import Footer from "../components/Footer";
import "../styles/contact.css";
import { HomeFacilities } from "../components/HomeSections";
import { SUPPORT_CONTACT } from "../data/helpTopics";

const inputCls = "contact-field mt-1.5 w-full font-normal";

const TOPICS = [
  ["rent", "Tư vấn thuê kho", "Storage enquiry"],
  ["price", "Giá & thanh toán", "Pricing & payment"],
  ["business", "Doanh nghiệp / hợp tác", "Business / partnership"],
  ["other", "Khác", "Other"],
];

function buildPickupPrefill(state, user, label) {
  if (state?.topic !== "pickup_consultation") {
    return {
      name: user?.fullName || user?.name || "",
      email: user?.email || "",
      phone: user?.phone || user?.phoneNumber || "",
      topic: "rent",
      message: "",
    };
  }
  const lines = [
    label("Yêu cầu tư vấn lấy hàng tận nhà", "Home pickup consultation request"),
    state.facilityName ? `${label("Cơ sở", "Facility")}: ${state.facilityName}` : "",
    state.unitTypeName ? `${label("Loại kho", "Unit size")}: ${state.unitTypeName}` : "",
    state.startDate ? `${label("Ngày dự kiến thuê", "Planned start date")}: ${state.startDate}` : "",
    state.durationMonths ? `${label("Thời hạn thuê", "Duration")}: ${state.durationMonths} ${label("tháng", "months")}` : "",
    state.pickupAddress ? `${label("Địa chỉ lấy hàng", "Pickup address")}: ${state.pickupAddress}` : "",
    state.pickupNote ? `${label("Ghi chú lấy hàng", "Pickup notes")}: ${state.pickupNote}` : "",
  ].filter(Boolean);
  return {
    name: user?.fullName || user?.name || "",
    email: user?.email || "",
    phone: user?.phone || user?.phoneNumber || "",
    topic: "rent",
    message: lines.join("\n"),
  };
}

function ContactForm({ label, initialForm }) {
  const [form, setForm] = useState(initialForm);
  const [error, setError] = useState("");
  const [composed, setComposed] = useState(false);
  const patch = (key) => (e) => { setError(""); setComposed(false); setForm((f) => ({ ...f, [key]: e.target.value })); };

  const submit = (e) => {
    e.preventDefault();
    setError("");
    if (!form.name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim()) || !/^\+?\d{8,15}$/.test(form.phone.replace(/[ ()-]/g, ""))) {
      setError(label("Vui lòng nhập họ tên, email và số điện thoại hợp lệ.", "Please enter your name, a valid email and phone number."));
      return;
    }
    const topic = TOPICS.find(([v]) => v === form.topic);
    const subject = `[GoBox] ${label(topic[1], topic[2])} – ${form.name.trim()}`;
    const body = [
      `${label("Họ tên", "Name")}: ${form.name.trim()}`,
      `Email: ${form.email.trim()}`,
      `${label("Số điện thoại", "Phone")}: ${form.phone.trim()}`,
      "",
      form.message.trim(),
    ].join("\n");
    window.location.href = `mailto:${SUPPORT_CONTACT.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    setComposed(true);
  };

  return (
    <form onSubmit={submit} noValidate className="contact-form">
      <h2 className="text-[21px] font-medium text-ds-ink">{label("Gửi email cho GoBox", "Email GoBox")}</h2>
      <p className="mt-1 text-[15px] text-ds-muted">
        {label("Điền thông tin bên dưới, sau đó mở ứng dụng email để kiểm tra và gửi thư.", "Fill in your details, then open your email app to review and send your message.")}
      </p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className="block text-[14px] font-semibold text-ds-ink sm:col-span-2">
          {label("Họ và tên", "Full name")} <span className="text-[#AE2E24]" aria-hidden="true">*</span>
          <input required autoComplete="name" value={form.name} onChange={patch("name")} className={`${inputCls} mt-1.5 font-normal`} />
        </label>
        <label className="block text-[14px] font-semibold text-ds-ink">
          Email <span className="text-[#AE2E24]" aria-hidden="true">*</span>
          <input required type="email" autoComplete="email" value={form.email} onChange={patch("email")} className={`${inputCls} mt-1.5 font-normal`} />
        </label>
        <label className="block text-[14px] font-semibold text-ds-ink">
          {label("Số điện thoại", "Phone")} <span className="text-[#AE2E24]" aria-hidden="true">*</span>
          <input required type="tel" inputMode="tel" autoComplete="tel" value={form.phone} onChange={patch("phone")} className={`${inputCls} mt-1.5 font-normal`} />
        </label>
        <fieldset className="sm:col-span-2">
          <legend className="text-[14px] font-semibold text-ds-ink">{label("Bạn cần hỗ trợ về", "Your enquiry is about")}</legend>
          <div className="mt-1.5 flex flex-wrap gap-2">
            {TOPICS.map(([value, vi, en]) => (
              <label key={value} className={`cursor-pointer rounded-[6px] border px-3 py-2 text-[14px] transition has-[:focus-visible]:shadow-[0_0_0_0.2rem_rgba(122,134,154,0.5)] ${form.topic === value
                ? "border-ds-primary bg-ds-primary-soft font-semibold text-ds-primary-active"
                : "border-ds-line text-ds-ink hover:bg-ds-sunken"}`}>
                <input type="radio" name="contact-topic" value={value} checked={form.topic === value} onChange={patch("topic")} className="sr-only" />
                {label(vi, en)}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="block text-[14px] font-semibold text-ds-ink sm:col-span-2">
          {label("Tin nhắn", "Message")}
          <textarea rows={5} value={form.message} onChange={patch("message")}
            className={`${inputCls} mt-1.5 h-auto py-3 font-normal`} placeholder={label("Ví dụ: Tôi cần thuê kho 6 m² ở Thủ Đức trong 3 tháng…", "e.g. I need a 6 m² unit in Thu Duc for 3 months…")} />
        </label>
      </div>
      {error && <p role="alert" className="mt-4 rounded-[6px] border-l-4 border-[#E34935] bg-ds-sunken px-3 py-2 text-[14px] text-[#AE2E24]">{error}</p>}
      {composed && <p role="status" className="mt-4 rounded-[6px] border-l-4 border-ds-primary bg-ds-sunken px-3 py-2 text-[14px] text-ds-primary-active">
        {label(`Nếu ứng dụng email chưa mở, bạn có thể gửi thư trực tiếp tới ${SUPPORT_CONTACT.email}.`, `If your email app did not open, write to ${SUPPORT_CONTACT.email}.`)}
      </p>}
      <button type="submit" className="contact-compose">
        {label("Mở ứng dụng email", "Open email app")}
        <span className="material-symbols-outlined" aria-hidden="true">arrow_outward</span>
      </button>
    </form>
  );
}

export default function ContactPage() {
  const { lang, formatCurrency } = useLanguage();
  const { user } = useAuth();
  const location = useLocation();
  const label = (vi, en) => (lang === "vi" ? vi : en);
  const { allFacilities, loading, error, retry } = useHome();
  const [selection, setSelection] = useState({ city: "", selectedId: null });
  const initialForm = buildPickupPrefill(location.state, user, label);

  const channels = [
    ["call", label("Điện thoại", "Phone"), SUPPORT_CONTACT.phoneDisplay, `tel:${SUPPORT_CONTACT.phone}`],
    ["mail", "Email", SUPPORT_CONTACT.email, `mailto:${SUPPORT_CONTACT.email}`],
    ["chat", "Zalo", label("Nhắn tin qua Zalo", "Chat on Zalo"), SUPPORT_CONTACT.zalo],
  ];

  return (
    <div className="public-font-trial g5-home contact-page" lang={lang}>
      <Header />
      <main>
        <section className="contact-hero">
          <div className="contact-wrap">
            <h1>{label("Liên hệ GoBox", "Contact GoBox")}</h1>
            <p>{label(
              "Bạn cần chọn kích thước kho, hỏi giá thuê hay tìm giải pháp lưu trữ cho doanh nghiệp?",
              "Need help choosing a unit, checking prices or finding storage for your business?"
            )}</p>
            <a href={appUrl("/storage")}>{label("Xem bảng giá", "View pricing")} <span className="material-symbols-outlined" aria-hidden="true">arrow_outward</span></a>
          </div>
        </section>
        <div className="contact-wrap">
          <div className="contact-layout">
            <section aria-labelledby="contact-info-title">
              <h2 id="contact-info-title">{label("Thông tin liên hệ", "Contact details")}</h2>
              <p className="contact-hours">{label("Giờ hỗ trợ", "Support hours")} · {label(SUPPORT_CONTACT.hours, "07:00 – 21:00 daily")}</p>
              <ul>
                {channels.map(([icon, title, value, href]) => (
                  <li key={icon}>
                    <a href={href} className="contact-channel" {...(icon === "chat" ? { target: "_blank", rel: "noreferrer" } : {})}>
                      <span className="material-symbols-outlined" aria-hidden="true">{icon}</span>
                      <span><small>{title}</small>{value}</span>
                      <span className="material-symbols-outlined" aria-hidden="true">arrow_outward</span>
                    </a>
                  </li>
                ))}
              </ul>
              <div className="contact-support">
                <h3>{label("Bạn đang thuê kho?", "Already renting?")}</h3>
                <a href={appUrl("/help")}>{label("Trung tâm hỗ trợ", "Help centre")}</a>
                <a href={appUrl("/customer/support")}>{label("Gửi và theo dõi yêu cầu", "Submit and track requests")}</a>
              </div>
              <p className="contact-company">Công ty TNHH Lưu trữ GoBox Việt Nam</p>
            </section>
            <ContactForm label={label} initialForm={initialForm} />
          </div>
          {loading ? <p role="status">{label("Đang tải thông tin kho…", "Loading locations…")}</p> : error ? (
            <div role="alert">
              {label("Không thể tải thông tin kho.", "Unable to load locations.")}
              <button type="button" onClick={retry} className="ml-3 underline">{label("Thử lại", "Retry")}</button>
            </div>
          ) : (
            <HomeFacilities label={label} facilities={allFacilities} formatCurrency={formatCurrency} selection={selection} onSelect={setSelection} />
          )}
        </div>
      </main>
      <Footer />
    </div>
  );
}
