import goboxWordmark from "../assets/brand/gobox-wordmark.png";
import "../styles/public-about.css";
import aboutWarehouse from "../assets/about/warehouse-warm.webp";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import personalStorage from "../assets/home-banners/personal-warehouse-v2.webp";
import businessStorage from "../assets/home-banners/business-warehouse-v2.webp";
import movingStorage from "../assets/home-banners/moving-warehouse-v2.webp";
import { useStorageNames } from "../hooks/useStorageNames";

// Presentational sections of the home page. `label(vi, en)` picks the language.

function SectionHeading({ eyebrow, title, text }) {
  return (
    <div className="g5-section-heading">
      {eyebrow && <p className="g5-eyebrow">{eyebrow}</p>}
      <h2 className="g5-section-title">{title}</h2>
      {text && <p>{text}</p>}
    </div>
  );
}

export function HomeHero({ label }) {
  const [slide, setSlide] = useState(0);
  const [progressRun, setProgressRun] = useState(0);
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const slides = [
    [personalStorage, label("Nhà rộng hơn. Đồ vẫn còn", "More room at home. Keep what matters"), "/storage", label("Xem bảng giá", "View pricing")],
    [businessStorage, label("Thêm chỗ cho hàng kinh doanh", "More room for your business"), "/storage", label("Chọn kho", "Find your storage")],
    [movingStorage, label("Chuyển nhà, có chỗ gửi đồ", "Moving home? Store in between"), "/locations", label("Tìm địa điểm kho", "Find a location")],
  ];
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return (
    <section className="gobox-editorial" aria-label={label("GoBox — lưu trữ cho bạn", "GoBox — storage for you")}
      onFocus={(event) => setFocused(event.target.matches(":focus-visible"))} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
      {slides.map(([photo, title, destination, action], index) => (
        <div key={photo} className={`gobox-banner-slide ${slide === index ? "is-active" : ""}`} aria-hidden={slide !== index} inert={slide !== index ? true : undefined}>
          <img src={photo} alt="" fetchPriority={index === 0 ? "high" : "auto"} />
          <div className="gobox-banner-copy">
            {index === 0 ? <h1>{title}</h1> : <h2>{title}</h2>}
            <Link to={destination} className="gobox-banner-cta"
              onPointerEnter={event => { if (event.pointerType !== "touch") setHovered(true); }}
              onPointerLeave={() => setHovered(false)}>
              <span className="banner-label-window">
                <span className="banner-label-stack">{action}<span aria-hidden="true">{action}</span></span>
              </span>
            </Link>
          </div>
        </div>
      ))}
      <div className="gobox-banner-controls" role="group" aria-label={label("Chọn ảnh banner", "Choose banner slide")}>
        {slides.map(([, title], index) => (
          <button key={index} type="button" aria-label={title} aria-pressed={slide === index}
            onClick={() => { setSlide(index); setProgressRun((run) => run + 1); }}>
            <span className="gobox-banner-progress" aria-hidden="true">
              {slide === index && <span key={`${slide}-${progressRun}`} className="gobox-banner-progress-fill"
                style={{ animationPlayState: focused || hovered || reducedMotion ? "paused" : "running" }}
                onAnimationEnd={() => {
                  if (!focused && !reducedMotion) setSlide((current) => (current + 1) % slides.length);
                }} />}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

export function HomeAbout({ label }) {
  const sectionRef = useRef(null);
  useEffect(() => {
    const header = document.querySelector(".gobox-public-header");
    if (!header) return;
    const measure = () => sectionRef.current?.style.setProperty("--about-header-height", `${header.getBoundingClientRect().height}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);
  return (
    <section ref={sectionRef} id="about" className="gobox-about-story" aria-labelledby="g5-about-title">
      <h2 id="g5-about-title" className="sr-only">GoBox</h2>
      <figure className="gobox-about-panorama">
        <img className="gobox-about-photo" src={aboutWarehouse} alt={label("Minh hoạ dãy ô kho và khu lưu trữ hàng hoá", "Illustration of storage units and a warehouse bay")} loading="lazy" width="1672" height="941" />
        <div className="gobox-about-signature" aria-hidden="true"><img src={goboxWordmark} alt="" width="2160" height="720" /></div>
        <figcaption className="gobox-about-overlay">
          <div className="gobox-about-keywords" aria-label={label("Đồ cá nhân. Đồ gia đình. Hàng kinh doanh.", "Personal belongings. Household goods. Business stock.")}>
            {[label("Đồ cá nhân", "Personal belongings"), label("Đồ gia đình", "Household goods"), label("Hàng kinh doanh", "Business stock")].map((word, index) => (
              <span key={index} aria-hidden="true" style={{ animationDelay: `${index * 4}s` }}>{word}</span>
            ))}
          </div>
          <p>{label("Chọn chỗ phù hợp, đặt kho và quản lý hợp đồng ngay trên GoBox.", "Find your space, book and manage your rental with GoBox.")}</p>
          <Link className="gobox-about-action" to="/locations">{label("Ghé xem địa điểm kho", "Explore our locations")} <span aria-hidden="true">↗</span></Link>
        </figcaption>
      </figure>
    </section>
  );
}

export function UnitsHeading({ label }) {
  return (
    <div id="units">
      <SectionHeading
        eyebrow={label("Đặt kho", "Book")}
        title={label("Kho còn trống", "Available units")}
      />
    </div>
  );
}

// Demo amenity copy keyed by seeded facility id; replace with facility amenities from the API when available.
const facilityAmenities = {
  2: [ // HN-CG
    ["Thuận tiện gửi nhận đồ tại khu vực Cầu Giấy", "Convenient storage access in Cau Giay"],
    ["Không gian linh hoạt cho đồ cá nhân và hồ sơ", "Flexible space for personal items and documents"],
    ["Truy cập ô kho bằng mã PIN cá nhân", "Access your unit with a personal PIN"],
    ["Quản lý thời hạn thuê và hỗ trợ trực tuyến", "Manage rentals and request support online"],
  ],
  1: [ // HCM-TD
    ["Dễ dàng kết nối từ trục đường Võ Văn Ngân", "Convenient access from Vo Van Ngan Street"],
    ["Đa dạng ô kho cho đồ gia dụng và hàng kinh doanh", "Storage options for household and business goods"],
    ["Mã PIN riêng giúp chủ động ra vào kho", "Personal PIN access for independent visits"],
    ["Theo dõi kho và hợp đồng ngay trên hệ thống", "Track your units and contracts online"],
  ],
};

export function HomeFacilities({ label, facilities, formatCurrency, selection, onSelect, locationPage = false }) {
  const names = useStorageNames();
  const { city, selectedId } = selection;
  const [satellite, setSatellite] = useState(true);
  const [zoom, setZoom] = useState(15);
  const cities = [...new Set(facilities.map((f) => f.city).filter(Boolean))];
  const visible = facilities.filter((f) => !city || f.city === city);
  const selected = visible.find((f) => f.id === selectedId) || visible[0];
  const amenities = facilityAmenities[selected?.id] || [];
  const address = selected ? [selected.address, selected.city, "Vietnam"].filter(Boolean).join(", ") : "";
  const mapsKey = import.meta.env.VITE_GOOGLE_MAPS_EMBED_API_KEY?.trim();
  const directions = `https://www.google.com/maps/dir/?${new URLSearchParams({ api: "1", destination: address })}`;
  // Keep the public map embed available for local demos without an API key.
  const mapParams = { q: address, language: label("vi", "en") };
  const mapSrc = !address ? null : mapsKey
    ? `https://www.google.com/maps/embed/v1/place?${new URLSearchParams({ ...mapParams, key: mapsKey, maptype: satellite ? "satellite" : "roadmap", zoom: String(zoom) })}`
    : `https://maps.google.com/maps?${new URLSearchParams({ q: address, hl: label("vi", "en"), t: satellite ? "k" : "m", z: String(zoom), output: "embed" })}`;
  // Keep the #locations anchor alive even when the facility list is empty or the API fails,
  // otherwise the "Hệ thống kho" menu item points at nothing.
  if (!facilities.length) {
    return (
      <section id="locations" className="g5-network">
        <SectionHeading
          title={label("Hệ thống kho GoBox", "GoBox facilities")}
          text={label(
            "Danh sách cơ sở đang được cập nhật. Vui lòng quay lại sau hoặc liên hệ GoBox để được tư vấn.",
            "Our facility list is being updated. Please check back later or contact GoBox for help."
          )}
        />
      </section>
    );
  }
  return (
    <section id="locations" className="g5-network">
      <SectionHeading title={label("Hệ thống kho GoBox", "GoBox facilities")} />
      <div className="g5-network-layout">
        <div>
          <div className="g5-network-tabs" role="group" aria-label={label("Lọc theo thành phố", "Filter by city")}>
            {["", ...cities].map((item) => (
              <button key={item} type="button" aria-pressed={city === item} onClick={() => onSelect({ city: item, selectedId: null })}>
                {item || label("Tất cả", "All locations")}
              </button>
            ))}
          </div>
          <div className="g5-network-list">
            {visible.map((f) => {
              const card = (              <button type="button" className="g5-network-location" aria-pressed={selected?.id === f.id} onClick={() => onSelect({ city, selectedId: f.id })}>
                <span className="material-symbols-outlined" aria-hidden="true">location_on</span>
                <span>
                  <span className="g5-network-name">{names.facility(f.name)}</span>
                  <span className="g5-network-address">{names.address(f.address, f.city)}</span>
                  <span className="g5-network-meta">
                    <span>{f.availableCount > 0 ? label(`Còn ${f.availableCount} ô trống`, `${f.availableCount} units available`) : label("Hiện đã hết chỗ", "Currently full")}</span>
                    {f.fromValue != null && <span>{label("Từ", "From")} {formatCurrency(f.fromValue)}/{label("tháng", "month")}</span>}
                  </span>
                </span>
              </button>);
              return locationPage ? <article key={f.id} className={`locations-card ${selected?.id === f.id ? "is-selected" : ""}`}>
                {card}
                <div className="locations-card-actions">
                  <Link className="locations-book" to={`/storage?facilityId=${f.id}`}>{label("Chọn kho tại đây", "Find a unit here")} <span aria-hidden="true">↗</span></Link>
                </div>
              </article> : <div key={f.id}>{card}</div>;
            })}
          </div>
          {!locationPage && amenities.length > 0 && <div className="g5-network-amenities" aria-live="polite">
            <h3>{label("Tiện ích tại cơ sở", "On-site amenities")}</h3>
            <p>{names.facility(selected.name)}</p>
            <ul>
              {amenities.map(([vi, en]) => <li key={vi}>
                <span className="g5-network-check" aria-hidden="true">✓</span>
                <span>{label(vi, en)}</span>
              </li>)}
            </ul>
          </div>}
        </div>
        {selected && <div id={locationPage ? "locations-selected-map" : undefined} className="g5-network-map">
          <div className="g5-network-toolbar">
            <h3>{names.facility(selected.name)}</h3>
            {mapSrc && <div className="g5-network-controls">
              <button type="button" aria-pressed={satellite} onClick={() => setSatellite(!satellite)}>{label("Vệ tinh", "Satellite")}</button>
              <button type="button" aria-label={label("Thu nhỏ", "Zoom out")} disabled={zoom <= 1} onClick={() => setZoom(zoom - 1)}>−</button>
              <span>{zoom}</span>
              <button type="button" aria-label={label("Phóng to", "Zoom in")} disabled={zoom >= 20} onClick={() => setZoom(zoom + 1)}>+</button>
            </div>}
          </div>
          {mapSrc ? <iframe title={`${label("Bản đồ", "Map")}: ${names.facility(selected.name)}`} src={mapSrc} loading="lazy" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" /> :
            <div className="g5-network-map-empty">
              <span className="material-symbols-outlined" aria-hidden="true">travel_explore</span>
              <h4>{names.facility(selected.name)}</h4>
              <p>{names.address(selected.address, selected.city)}</p>
              <p>{label("Xem vị trí và đường đi trên Google Maps.", "View this location and get directions on Google Maps.")}</p>
            </div>}
          <Link className="g5-network-directions" to={`/storage?facilityId=${selected.id}`}>
            {label("Xem bảng giá tại cơ sở này", "View prices at this location")} →
          </Link>
          <a className="g5-network-directions" href={directions} target="_blank" rel="noopener noreferrer">
            <span className="material-symbols-outlined" aria-hidden="true">directions</span>
            {label("Chỉ đường trên Google Maps", "Directions on Google Maps")} ↗
          </a>
        </div>}
      </div>
    </section>
  );
}

export function HomeFaq({ label, facilities, onSelectFacility }) {
  const names = useStorageNames();
  const items = [
    [label("GoBox cung cấp những dịch vụ lưu trữ nào?", "What storage services does GoBox offer?"),
      <p>{label("GoBox cung cấp dịch vụ thuê ô kho tự quản với nhiều diện tích và loại kho phù hợp cho đồ dùng cá nhân, nội thất, hồ sơ và hàng hóa kinh doanh. Bạn có thể xem kho còn trống, chọn cơ sở và thời gian thuê, đặt kho, thanh toán và theo dõi hợp đồng trực tuyến. Các lựa chọn bảo quản được hiển thị theo loại kho đang có tại từng cơ sở.", "GoBox offers self-storage units in different sizes and types for personal belongings, furniture, documents and business inventory. Browse availability, choose a location and rental period, book, pay and manage your contract online. Preservation options depend on the unit types available at each facility.")}</p>],
    [label("Cơ sở GoBox ở đâu và tôi ra vào kho như thế nào?", "Where are GoBox facilities and how do I access my unit?"),
      <>
        <p>{label("Bạn có thể xem địa chỉ và bản đồ của từng cơ sở bên dưới. Nhấn vào tên kho để chuyển đến vị trí tương ứng trong mục Hệ thống kho GoBox.", "Find each facility's address and map below. Select a location to view it in our storage network section.")}</p>
        <div className="g5-faq-locations">
          {facilities.map((facility) => <a key={facility.id} href="#locations" onClick={() => onSelectFacility(facility.id)}>
            <span className="material-symbols-outlined" aria-hidden="true">location_on</span>
            <span>{names.facility(facility.name)}<small>{names.address(facility.address, facility.city)}</small></span>
          </a>)}
        </div>
        <p>{label("Sau khi hoàn tất thanh toán và thủ tục nhận kho tại cơ sở, bạn sử dụng mã PIN cá nhân trong mục Mã PIN mở kho để truy cập ô kho theo quyền truy cập và thời hạn hợp đồng của mình.", "After payment and check-in at the facility, use your personal PIN from the PIN Code page to access your unit according to your access permissions and contract period.")}</p>
      </>],
    [label("Đồ đạc của tôi được bảo vệ ra sao?", "How are my belongings protected?"),
      <p>{label("Mỗi hợp đồng sử dụng mã PIN cá nhân để kiểm soát quyền truy cập ô kho. Bạn có thể quản lý và đổi mã PIN trên hệ thống; mã PIN được bảo vệ khi lưu trữ. Chức năng đổi PIN kiểm tra mã hiện tại, từ chối mã quá đơn giản và tạm khóa thao tác khi nhập sai quá nhiều lần. Hãy giữ kín mã PIN và liên hệ hỗ trợ ngay khi nghi ngờ mã bị lộ.", "Personal PINs control unit access for each contract. You can manage and change your PIN online, and PIN data is protected in storage. PIN changes verify your current code, reject overly simple codes and temporarily lock the operation after too many failed attempts. Keep your PIN private and contact support if you suspect it has been exposed.")}</p>],
    [label("GoBox hỗ trợ hình thức thanh toán nào? Có cần đặt cọc không?", "Which payment methods are accepted? Is a deposit required?"),
      <p>{label("Hiện tại, GoBox hỗ trợ chuyển khoản ngân hàng qua mã QR trên trang thanh toán, được đối soát qua SePay. Vui lòng chuyển đúng số tiền và nội dung hiển thị để hệ thống ghi nhận. Tiền cọc được tính theo bảng giá của cơ sở và loại kho bạn chọn, hiển thị trước khi xác nhận đặt kho. Khoản thanh toán đầu tiên gồm tiền thuê tháng đầu, tiền cọc, phí đặt kho và thuế áp dụng, sau khi trừ ưu đãi nếu có.", "GoBox currently supports bank transfers using the QR code on the payment page, reconciled through SePay. Use the exact amount and payment reference shown. The deposit is determined by the selected facility and unit type and is displayed before you confirm your booking. The initial payment includes the first month's rent, deposit, booking fee and applicable tax, less any eligible discount.")}</p>],
    [label("Tôi cần hỗ trợ thêm thì liên hệ ở đâu?", "Where can I get more help?"),
      <p>{label("Bạn có thể gửi yêu cầu tại mục Hỗ trợ trên website hoặc liên hệ đội ngũ GoBox qua email ", "Submit a request on the Support page or contact GoBox at ")}
        <a href="mailto:hotrogobox@gmail.com">hotrogobox@gmail.com</a>
        {label(" hoặc số điện thoại ", " or call ")}<a href="tel:0945419867">0945419867</a>.
      </p>],
  ];
  return (
    <section id="faq" className="g5-faq-section">
      <SectionHeading title={label("Hỏi đáp", "FAQ")} />
      <div className="g5-faq">
        {items.map(([q, a]) => (
          <details key={q}><summary><span>{q}</span><span className="g5-faq-toggle" aria-hidden="true" /></summary><div className="g5-faq-answer">{a}</div></details>
        ))}
      </div>
    </section>
  );
}
