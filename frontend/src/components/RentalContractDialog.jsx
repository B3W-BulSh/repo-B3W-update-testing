import { useEffect, useId, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { Printer, X } from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { useLanguage } from "../context/LanguageContext";
import { buildRentalContract } from "../domain/usecases/rentalContract";
import RentalContractDocument from "./RentalContractDocument";
import "../styles/rental-contract.css";

export default function RentalContractDialog({ rental, approved, onClose }) {
  const { user } = useAuth();
  const { lang } = useLanguage();
  const en = lang !== "vi";
  const model = useMemo(() => buildRentalContract({ rental, customer: user, approved, en }), [rental, user, approved, en]);
  const titleId = useId();
  const panel = useRef(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => {
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.body.classList.add("rc-printing");
    panel.current?.querySelector("button")?.focus();
    const handleKey = (event) => {
      if (event.key === "Escape") close.current();
      if (event.key !== "Tab") return;
      const elements = [...panel.current.querySelectorAll('button:not(:disabled), a[href], [tabindex="0"]')];
      const first = elements[0], last = elements[elements.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener("keydown", handleKey);
    return () => {
      document.body.style.overflow = overflow;
      document.body.classList.remove("rc-printing");
      document.removeEventListener("keydown", handleKey);
      previous?.focus?.();
    };
  }, []);

  return createPortal(
    <div className="rc-overlay">
      <div ref={panel} className="rc-panel" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="rc-toolbar">
          <span id={titleId}>{en ? "Rental agreement" : "Hợp đồng thuê kho"} · {rental.agreementNo}</span>
          <div className="rc-toolbar-actions">
            <button type="button" className="rc-btn rc-btn-primary" data-testid="btn-print-contract" onClick={() => window.print()}>
              <Printer size={16} aria-hidden="true" />{en ? "Print agreement" : "In hợp đồng"}
            </button>
            <button type="button" className="rc-btn" data-testid="btn-close-contract" onClick={onClose}>
              <X size={16} aria-hidden="true" />{en ? "Close" : "Đóng"}
            </button>
          </div>
        </div>
        <div className="rc-scroll" data-lenis-prevent>
          <div className="rc-paper"><RentalContractDocument model={model} en={en} /></div>
        </div>
      </div>
    </div>, document.body
  );
}
