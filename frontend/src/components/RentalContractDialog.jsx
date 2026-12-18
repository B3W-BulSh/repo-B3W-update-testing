import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Printer, X } from "lucide-react";
import rentalApi from "../services/api/rentalApi";
import { useLanguage } from "../context/LanguageContext";
import { buildStoredContract } from "../domain/usecases/rentalContract";
import RentalContractDocument from "./RentalContractDocument";
import "../styles/rental-contract.css";

export default function RentalContractDialog({ rental, storedDetail, approved, onClose, preview, onConfirm }) {
  const { lang } = useLanguage();
  const en = lang !== "vi";
  const [attempt, retry] = useState(0);
  const [result, setResult] = useState(null);
  const [accepted, setAccepted] = useState(false);
  const agreementId = storedDetail ? null : rental?.agreementId;
  useEffect(() => {
    if (agreementId == null) return;
    let active = true;
    rentalApi.getRentalDetail(agreementId).then(
      detail => { if (active) setResult({ agreementId, attempt, detail }); },
      () => { if (active) setResult({ agreementId, attempt, detail: null }); },
    );
    return () => { active = false; };
  }, [agreementId, attempt]);
  const loading = !storedDetail && !preview && (result?.agreementId !== agreementId || result?.attempt !== attempt);
  const detail = storedDetail ?? result?.detail;
  const stored = useMemo(() => !loading && detail
    ? buildStoredContract(detail, approved, en) : null, [loading, detail, approved, en]);
  const model = preview ?? stored;
  const titleId = useId();
  const panel = useRef(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => {
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.body.classList.add("rc-printing");
    panel.current?.querySelector("button:not(:disabled)")?.focus();
    const handleKey = (event) => {
      if (event.key === "Escape") close.current();
      if (event.key !== "Tab") return;
      const elements = [...panel.current.querySelectorAll('button:not(:disabled), input:not(:disabled), a[href], [tabindex="0"]')];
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
          <span id={titleId}>{en ? "Rental agreement" : "Hợp đồng thuê kho"} · {preview ? (en ? "Preview" : "Xem trước") : rental.agreementNo}</span>
          <div className="rc-toolbar-actions">
            <button type="button" className="rc-btn rc-btn-primary" data-testid="btn-print-contract" disabled={!model} onClick={() => window.print()}>
              <Printer size={16} aria-hidden="true" />{en ? "Print agreement" : "In hợp đồng"}
            </button>
            <button type="button" className="rc-btn" data-testid="btn-close-contract" onClick={onClose}>
              <X size={16} aria-hidden="true" />{en ? "Close" : "Đóng"}
            </button>
          </div>
        </div>
        <div className="rc-scroll" data-lenis-prevent>
          <div className="rc-paper">
            {loading ? <p role="status">{en ? "Loading agreement…" : "Đang tải hợp đồng…"}</p>
              : model ? <RentalContractDocument model={model} en={en} />
              : <div role="alert">
                <p>{en ? "Could not load the agreement." : "Không thể tải hợp đồng."}</p>
                {!storedDetail && <button type="button" className="rc-btn" onClick={() => retry(n => n + 1)}>{en ? "Retry" : "Thử lại"}</button>}
              </div>}
          </div>
        </div>
        {preview && <div className="rc-toolbar rc-confirm">
          <label>
            <input type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)} />
            {en ? "I have read and agree to this rental agreement and its terms."
              : "Tôi đã đọc và đồng ý với hợp đồng thuê kho và các điều khoản liên quan."}
          </label>
          <button type="button" className="rc-btn rc-btn-primary" data-testid="confirm-contract"
            disabled={!accepted} onClick={() => accepted && onConfirm()}>
            {en ? "Confirm and pay" : "Xác nhận và thanh toán"}
          </button>
        </div>}
      </div>
    </div>, document.body
  );
}
