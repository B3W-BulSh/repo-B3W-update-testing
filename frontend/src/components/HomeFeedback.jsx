import StartBookingLink from "./StartBookingLink";

import containerStorage from "../assets/reviews/container-storage.webp";


function CustomerFeedbackQuote({ label }) {
  return <figure className="gobox-feedback-testimonial">
    <blockquote className="gobox-feedback-message">
      {label("Công ty chúng tôi đã từng gặp khó trong việc lưu trữ. Nhờ ơn Gobox, chúng tôi đã có cho mình giải pháp ", "Our company used to struggle with storage. Thanks to GoBox, we found a solution that is ")}
      <strong className="gobox-feedback-highlight">{label('“Rẻ, tiện, chất lượng”', '“affordable, convenient, and high-quality”')}</strong>
      {label(" xứng đáng tới từng xu.", " — worth every penny.")}
    </blockquote>
    <figcaption className="gobox-feedback-attribution">
      <strong>Nguyễn Ngọc Hân</strong>
      <span>{label("Giám đốc Công ty TNHH Cây Thị", "Director of Cây Thị Co., Ltd.")}</span>
    </figcaption>
  </figure>;
}

export default function HomeFeedback({ label }) {
  return <section className="gobox-feedback" aria-labelledby="gobox-feedback-title">
    <div className="gobox-feedback-card">
      <div className="gobox-feedback-copy">
        <h2 id="gobox-feedback-title">{label(
          "Khách hàng nghĩ gì khi đã sử dụng sản phẩm?",
          "What do customers think after using GoBox?"
        )}</h2>
        <CustomerFeedbackQuote label={label} />
      </div>
      <figure className="gobox-feedback-image">
        <img src={containerStorage} alt={label("Minh hoạ hàng hoá xếp trên kệ bên trong container kho", "Illustration of goods on shelves inside a storage container")} loading="lazy" width="1254" height="1254" />
      </figure>
    </div>
        <div className="gobox-brand-statement">
          <p>{label("“Giữ điều trân quý. Thêm chỗ cho điều mới.”", "“Keep what matters. Make room for what’s next.”")}</p>
          <StartBookingLink>{label("Bắt đầu đặt kho ngay", "Start booking now")}</StartBookingLink>
        </div>
  </section>;
}
