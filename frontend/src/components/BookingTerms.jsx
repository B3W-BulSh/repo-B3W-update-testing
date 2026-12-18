import { useInsurancePlans } from "../hooks/useInsurancePlans";
import { useEffect, useRef, useState } from "react";
import { useModalDialog } from "../hooks/useModalDialog";
import { createPortal } from "react-dom";
import { Gavel, ChevronDown, Receipt, CalendarX, KeyRound, Package, ShieldCheck, CalendarPlus, ClipboardCheck, Clock, Wallet, Handshake, Check } from "lucide-react";
import { rentalTermSections } from "../domain/usecases/rentalTerms";
import "../styles/booking-terms.css";

const ICONS = { payment: Receipt, cancellation: CalendarX, checkin: KeyRound, during: Package, protection: ShieldCheck, renewal: CalendarPlus, moveout: ClipboardCheck, overdue: Clock, refunds: Wallet, commitment: Handshake };

// Keep emphasis local to the popup. Printed and archived terms stay plain text.
const keyFigures = /(hoàn \d+%|\d+% refund|\d+(?:–\d+)? (?:ngày|chứng từ|days?|receipts)|\d[\d.,]* (?:đồng|VND)|một tháng thuê|một mã ưu đãi|one month’s rent|one voucher)/gu;

function highlightFigures(line) {
  return line.split(keyFigures).map((part, index) =>
    index % 2 ? <strong key={index}>{part}</strong> : part
  );
}

export default function BookingTerms({plans: provided, en, onClose, onAccept}) {
  const { plans, planError, retry } = useInsurancePlans(provided);
  const t = (vi,eng) => en ? eng : vi;
  const money = value => Number(value).toLocaleString(en ? "en-US" : "vi-VN") + t(" đồng"," VND");
  const items = rentalTermSections(t,money,plans);
  const dialog = useRef(null);
  const body = useRef(null);
  const [read,setRead] = useState(false);
  const [expanded,setExpanded] = useState(() => items.map(() => true));
  const all = expanded.every(Boolean);
  function checkEnd() {
    const el = body.current;
    if (el && el.scrollHeight - el.scrollTop - el.clientHeight <= 12) setRead(true);
  }
  useModalDialog(dialog);
  useEffect(() => {
    const observer = new ResizeObserver(checkEnd);
    observer.observe(body.current);
    return () => observer.disconnect();
  }, []);
  function jump(i) {
    setExpanded(old => old.map((v,j) => i===j || v));
    requestAnimationFrame(() => {
      const button = body.current?.querySelectorAll(".bt-heading")[i];
      button?.focus({preventScroll:true});
      button?.scrollIntoView({block:"start"});
    });
  }
  return createPortal(<dialog ref={dialog} className="booking-terms" data-lenis-prevent aria-labelledby="bt-title" onCancel={e=>{e.preventDefault();onClose();}}>
    <header><Gavel size={24}/><h2 id="bt-title">{t("Điều khoản thuê kho & xử lý tài sản","Rental & property handling terms")}</h2></header>
    <div className="bt-body" ref={body} tabIndex={0} onScroll={checkEnd}>
      {planError && <p role="alert">{t("Không tải được các gói bảo hiểm.", "Could not load protection plans.")} <button type="button" onClick={retry}>{t("Thử lại", "Retry")}</button></p>}
      <div className="bt-index"><b>{t("Mục lục","Contents")}</b>
        <button type="button" onClick={()=>setExpanded(items.map(()=>!all))}>{all?t("Thu gọn tất cả","Collapse all"):t("Mở tất cả","Expand all")}</button>
      </div>
      <div className="bt-links">{items.map(({title},i)=><button type="button" key={i} onClick={()=>jump(i)}>{i+1}. {title}</button>)}</div>
      {items.map(({key,title,paragraphs:lines},i)=>{ const Icon = ICONS[key]; return <section className="bt-section" key={i}>
        <button type="button" className="bt-heading" aria-expanded={expanded[i]} aria-controls={"bt-"+i}
          onClick={()=>setExpanded(old=>old.map((v,j)=>i===j?!v:v))}>
          <Icon size={18}/>{i+1}. {title}<ChevronDown size={18}/>
        </button>
        <ul id={"bt-"+i} hidden={!expanded[i]}>{lines.map(line=><li key={line}>{highlightFigures(line)}</li>)}</ul>
      </section>;})}
    </div>
    <footer>
      {onAccept && <span role="status">{!read && t("Cuộn đến cuối để đồng ý","Scroll to the end to accept")}</span>}
      <button type="button" onClick={onClose}>{t("Đóng","Close")}</button>
      {onAccept && <button type="button" disabled={!read || !plans.length} onClick={onAccept}><Check size={17}/>{t("Tôi đồng ý","I agree")}</button>}
    </footer>
  </dialog>,document.body);
}
