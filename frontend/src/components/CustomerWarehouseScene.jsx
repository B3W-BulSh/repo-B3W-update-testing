import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Warehouse } from "lucide-react";
import { useCustomerText } from "../hooks/useCustomerText";

export default function CustomerWarehouseScene({ occupied }) {
  const { tx, lang } = useCustomerText();
  const navigate = useNavigate();
  const [opening, setOpening] = useState(false);
  const timer = useRef(null);
  const href = occupied ? "/customer/my-units" : "/storage";
  useEffect(() => () => clearTimeout(timer.current), []);

  function enter(event) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    event.preventDefault();
    if (timer.current !== null) return;
    setOpening(true);
    timer.current = window.setTimeout(() => navigate(href), 950);
  }

  return (
    <div className={`depot-scene${opening ? " is-entering" : ""}`}>
      <div className="depot-yard">
        <div className="depot-stars" aria-hidden="true" />
        <div className="depot-light" aria-hidden="true" />
        <Link className="depot-door" to={href} onClick={enter} aria-busy={opening}>
          <span className="depot-shutter" aria-hidden="true" />
          <span className="depot-cta">
            <Warehouse size={19} aria-hidden="true" />
            {opening ? tx("Đang mở cửa kho…") : occupied ? tx("Kho của tôi") : (lang === "en" ? "Rent a unit" : "Thuê kho")}
            <ArrowRight size={18} aria-hidden="true" />
          </span>
        </Link>
      </div>
    </div>
  );
}
