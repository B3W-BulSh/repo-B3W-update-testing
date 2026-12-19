import BookingTerms from "./BookingTerms";
import { useState } from "react";
import { Phone, Mail, Clock3, MapPin } from "lucide-react";
import fptLogo from "../assets/brand/fpt-university.png";
import "../styles/footer-contact.css";
import { useLanguage } from "../context/LanguageContext";
import { useAuth } from "../hooks/useAuth";
import { getDefaultRouteForUser } from "../constants/roles";
import { useLocation } from "react-router-dom";
import { appUrl, siteUrl } from "../config/portals";
import goboxWordmark from "../assets/brand/gobox-wordmark.png";
import { SUPPORT_EMAIL, SUPPORT_HOTLINE } from "../constants/brand";

const SUPPORT_PHONE = SUPPORT_HOTLINE.replace(/\s/g, "");
const FACEBOOK_URL = "https://www.facebook.com/zaris.01/";

const COMPANY_ADDRESS = "299 Liên Phường, phường Phú Hữu, Quận 9, TP. Hồ Chí Minh";
const mapQuery = encodeURIComponent(COMPANY_ADDRESS + ", Việt Nam");

function CompanyLocation({ label }) {
  return (
    <address className="footer-company-location">
      <a href={`https://www.google.com/maps/search/?api=1&query=${mapQuery}`}
        target="_blank" rel="noopener noreferrer"
        title={label("Mở trong Google Maps", "Open in Google Maps")}>
        <MapPin size={18} aria-hidden="true" />
        {label(COMPANY_ADDRESS, "299 Lien Phuong, Phu Huu Ward, District 9, Ho Chi Minh City")}
      </a>
      <iframe
        title={label("Bản đồ địa chỉ công ty GoBox", "GoBox company location")}
        src={`https://maps.google.com/maps?q=${mapQuery}&hl=${label("vi", "en")}&z=16&output=embed`}
        loading="lazy" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen
      />
    </address>
  );
}

export function FooterContact({ label, compact = false }) {
  const [showHours, setShowHours] = useState(false);
  const hours = label("07:00 – 21:00 mỗi ngày", "07:00 – 21:00 daily");
  return (
    <div className="footer-contact">
      <h2 className={compact ? "sr-only" : "text-[12px] font-semibold uppercase tracking-wide"}>{label("Liên hệ", "Contact")}</h2>
      <div className="footer-contact-bar">
        <a href={`tel:${SUPPORT_PHONE}`} aria-label={label("Gọi ", "Call ") + SUPPORT_HOTLINE} data-tip={SUPPORT_HOTLINE}>
          <Phone aria-hidden="true" />
        </a>
        <a href={`mailto:${SUPPORT_EMAIL}`} aria-label={`Email ${SUPPORT_EMAIL}`} data-tip={SUPPORT_EMAIL}>
          <Mail aria-hidden="true" />
        </a>
        <a href={FACEBOOK_URL} target="_blank" rel="noopener noreferrer" aria-label="Facebook" data-tip="Facebook">
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M14 22v-9h3.1l.5-3.6H14V7.1c0-1.1.3-1.9 1.9-1.9H18V2.1c-.4-.1-1.6-.2-2.9-.2-3 0-5 1.8-5 5.1v2.4H7V13h3.1v9Z" />
          </svg>
        </a>
        <button type="button" aria-label={label("Giờ hỗ trợ ", "Support hours ") + hours}
          data-tip={hours} aria-expanded={showHours}
          onClick={() => setShowHours(open => !open)}
          onBlur={() => setShowHours(false)}
          onKeyDown={event => { if (event.key === "Escape") setShowHours(false); }}>
          <Clock3 aria-hidden="true" />
        </button>
      </div>
      {!compact && <CompanyLocation label={label} />}
    </div>
  );
}

function Column({ title, items, children }) {
  return (
    <div>
      <h2 className="text-[12px] font-semibold uppercase tracking-wide text-[#85B8FF]">{title}</h2>
      <ul className="mt-3 flex flex-col gap-2.5">
        {items.map(([text, href]) => (
          <li key={text} className="text-[14px] leading-snug text-[#DFE1E6]">
            {href ? <a href={href} className="transition hover:text-white hover:underline">{text}</a> : text}
          </li>
        ))}
        {children}
      </ul>
    </div>
  );
}

function Footer() {
  const { lang } = useLanguage();
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [termsOpen, setTermsOpen] = useState(false);
  const sharedPage = /^\/(help|account)(\/|$)/.test(pathname);
  const isStorageRoute = pathname === "/storage" || pathname.startsWith("/storage/");
  let dashboard;
  if (pathname.startsWith("/customer/")) dashboard = "/customer/dashboard";
  else if (pathname.startsWith("/staff/")) dashboard = "/staff/dashboard";
  else if ((sharedPage || isStorageRoute) && user) dashboard = getDefaultRouteForUser(user);
  const isCustomer = dashboard === "/customer/dashboard";
  if (isCustomer) return null;
  const label = (vi, en) => (lang === "vi" ? vi : en);

  const columns = [
    {
      title: dashboard && !isCustomer ? label("Công việc", "Workspace") : label("Dịch vụ", "Services"),
      items: isCustomer ? [
        [label("Thuê ô kho", "Rent a unit"), "/storage"],
        [label("Kho của tôi", "My units"), "/customer/my-units"],
        [label("Thanh toán & trả kho", "Payments & returns"), "/customer/billing"],
      ] : dashboard === "/staff/dashboard" ? [
        [label("Tổng quan", "Dashboard"), dashboard],
        [label("Lịch trực", "Shifts"), "/staff/shifts"],
        [label("Kiểm tra kho", "Inspections"), "/staff/inspections"],
      ] : dashboard ? [[label("Tổng quan", "Dashboard"), dashboard]] : [
        [label("Địa điểm kho", "Locations"), siteUrl("/locations")],
        [label("Đặt kho ngay", "Book now"), siteUrl("/storage")],
        [label("Bảng giá", "Pricing"), siteUrl("/storage")],
      ],
    },
    {
      title: label("Hỗ trợ", "Help"),
      showTerms: pathname === "/home",
      items: [
        [label("Trung tâm trợ giúp", "Help centre"), dashboard ? "/help" : appUrl("/help")],
        ...(isCustomer ? [[label("Gửi yêu cầu hỗ trợ", "Submit a request"), "/customer/support"]] : []),
        [label("Liên hệ", "Contact"), dashboard ? `mailto:${SUPPORT_EMAIL}` : siteUrl("/contact")],
      ],
    },
  ];

  return (
    <footer className="ds-footer bg-ds-navy text-white">
      <div className="mx-auto max-w-[1280px] px-6 pb-8 pt-10 sm:px-16">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <a href={dashboard || siteUrl("/home")} className="inline-flex items-center gap-2 text-white" aria-label={dashboard ? label("Về bảng điều khiển GoBox", "GoBox dashboard") : label("Trang chủ GoBox", "GoBox home")}>
              <img src={goboxWordmark} className="gobox-footer-wordmark" alt="GoBox — Hiring • Storage" width="2172" height="724" />
            </a>
            <img src={fptLogo} className="footer-university" alt={label("Trường Đại học FPT", "FPT University")} width="330" height="93" loading="lazy" />
            <p className="mt-3 max-w-[230px] text-[14px] leading-relaxed text-[#DFE1E6]">
              {label(
                "Kho tự quản lý trực tuyến: đặt chỗ, thanh toán và mở kho trên một tài khoản.",
                "Self storage managed online: book, pay and open your unit from one account."
              )}
            </p>
          </div>
          {columns.map((col) => (
            <Column key={col.title} title={col.title} items={col.items}>
              {col.showTerms && <li>
                <button type="button" aria-haspopup="dialog" className="cursor-pointer text-left no-underline hover:no-underline hover:text-white"
                  onClick={() => setTermsOpen(true)}>
                  {label("Điều khoản hợp đồng", "Contract terms")}
                </button>
              </li>}
            </Column>
          ))}
          {termsOpen && <BookingTerms en={lang !== "vi"} onClose={() => setTermsOpen(false)} />}
          <FooterContact label={label} />
        </div>
        <p className="mt-10 text-[12px] text-[#B3D4FF]">© 2026 GoBox Self Storage · SWP391</p>
      </div>
    </footer>
  );
}

export default Footer;
