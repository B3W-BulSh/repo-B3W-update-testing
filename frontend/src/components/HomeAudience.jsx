import { useState } from "react";
import { ArrowUpRight, Plus } from "lucide-react";
import { appUrl } from "../config/portals";
import explore from "../assets/audience/explore.webp";
import dashboard from "../assets/audience/dashboard.webp";
// Unsplash photo-1759310610325-2c7cb621e5e3
import partnership from "../assets/audience/partnership.webp";
import "../styles/home-audience.css";

// Adapted from Framer AudienceExpandCards (5s6Ayn14lfsBhKQoYBmS).
export default function HomeAudience({ label }) {
  const [active, setActive] = useState(0);
  const cards = [
    {
      id: "guest", audience: label("Dành cho khách", "For Guest"), image: explore, title: label("Bảng giá", "Pricing"),
      copy: label("Khám phá những sản phẩm kho bãi của chúng tôi với những mức giá cực ưu đãi so với thị trường.",
        "Explore our storage options at competitive rates."),
      action: label("Xem bảng giá", "View pricing"), href: "/storage",
    },
    {
      id: "customer", audience: label("Dành cho khách thuê", "For Customer"), image: dashboard, title: label("Tùy chỉnh kho của bạn", "Custom Your Storage"),
      copy: label("Tận hưởng những trải nghiệm tuyệt vời trong việc quản lý kho. Bạn có thể kiểm soát kho với sự an toàn và tiện lợi ở mức cao nhất.",
        "Manage your storage securely and conveniently, wherever you are."),
      action: label("Quản lý kho ngay", "Manage my storage"), href: appUrl("/customer/dashboard"),
    },
    {
      id: "business", audience: label("Dành cho doanh nghiệp", "For Business"), image: partnership,
      title: label("Tìm kiếm các cơ hội tương lai", "Explore Future Opportunities"),
      copy: label("Nếu bạn cần những sản phẩm có quy mô lớn hơn, xin vui lòng liên lạc với chúng tôi qua mục Liên hệ.",
        "Need more space for your business? Contact us to discuss larger storage options."),
      action: label("Liên hệ", "Contact us"), href: appUrl("/help"),
    },
  ];
  return <section className="home-audience" id="audience" aria-label={label("Khám phá GoBox", "Explore GoBox")}>
    {cards.map(({ id, audience, image, title, copy, action, href }, index) => {
      const open = index === active;
      return <article key={id} className="audience-card" data-open={open}>
        <img src={image} alt="" loading="lazy" />
        <button type="button" aria-expanded={open} aria-controls={`audience-info-${index}`}
          aria-label={`${audience} — ${title}`} onClick={() => setActive(open ? -1 : index)}>
          <span>0{index + 1} / {audience}</span>
          <Plus aria-hidden="true" size={18} />
        </button>
        <div className="audience-content">
          <h2>{title}</h2>
          <div className="audience-reveal" id={`audience-info-${index}`} inert={!open}>
            <div>
              <p>{copy}</p>
              <a href={href}>{action}<ArrowUpRight aria-hidden="true" size={18} /></a>
            </div>
          </div>
        </div>
      </article>;
    })}
  </section>;
}
