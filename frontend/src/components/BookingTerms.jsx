import { useEffect, useRef, useState } from "react";
import { useModalDialog } from "../hooks/useModalDialog";
import { createPortal } from "react-dom";
import { Gavel, ChevronDown, Receipt, CalendarX, KeyRound, Package, ShieldCheck, CalendarPlus, ClipboardCheck, Clock, Wallet, Handshake, Check } from "lucide-react";
import { plans, coverageOptions } from "../domain/usecases/bookingProtection";
import "../styles/booking-terms.css";

function sections(t, money) {
  return [
    [Receipt, t("Thanh toán & tiền cọc","Payment & deposit"),
      t("Thanh toán trước khi hết thời gian giữ chỗ trên đơn. Nếu chưa thanh toán khi hết hạn, ô kho sẽ được mở lại cho khách khác.","Pay before the hold expires or the unit will be released."),
      t("Hóa đơn đầu gồm tiền thuê kỳ đầu sau giảm giá, tiền cọc, phí đặt chỗ, thuế áp dụng và phí bảo hiểm cả kỳ. Tiền thuê các tháng sau được thu theo từng kỳ.","The first invoice includes discounted first-period rent, deposit, booking fee, tax and protection for the full term. Later rent is billed monthly."),
      t("Tiền cọc theo mức của cơ sở, mặc định một tháng thuê. Mỗi hóa đơn dùng tối đa một mã ưu đãi. Khi chuyển khoản, nhập đúng số tiền và nội dung trên hóa đơn.","The facility sets the deposit, normally one month’s rent. Use one voucher per invoice and transfer the exact amount with the reference shown.")],
    [CalendarX,t("Hủy đơn trước khi nhận kho","Cancellation before check-in"),
      t("Với đơn đã thanh toán, tiền cọc được hoàn đủ. Phí đặt chỗ và thuế trên phí này không được hoàn.","For paid bookings, the deposit is refundable in full. The booking fee and its tax are non-refundable."),
      t("Mức hoàn tiền thuê và thuế tương ứng tính theo ngày trước ngày bắt đầu thuê. Theo chính sách mặc định, từ 3 ngày trở lên được hoàn 100%, trước 1–2 ngày được hoàn 50%, đến ngày bắt đầu thuê được hoàn 0%.","By default, rent and its tax are refunded at 100% with at least 3 days’ notice, 50% with 1–2 days and 0% on the start date."),
      t("Kiểm tra số tiền dự kiến trước khi xác nhận hủy, nhất là khi có phí bảo hiểm. Nếu không thể đến nhận kho, hãy liên hệ cơ sở sớm.","Check the refund estimate before cancelling, especially for paid protection. Contact the facility early if you cannot attend.")],
    [KeyRound,t("Nhận kho","Check-in"),
      t("Đến đúng cơ sở trong giờ mở cửa, mang giấy tờ tùy thân và chứng từ giá trị hàng để đối chiếu với khai báo.","Bring identification and proof of value to the selected facility during opening hours."),
      t("Cùng nhân viên kiểm tra hiện trạng ô kho và biên bản. Báo sai lệch trước khi xác nhận bàn giao. Mã PIN và mã QR ra vào chỉ được cấp sau khi bàn giao được xác nhận.","Review the unit and report with staff. Report discrepancies before confirming handover. Access credentials are issued only after confirmation.")],
    [Package,t("Trong thời gian thuê","During the rental"),
      t("Bảo mật mã ra vào, chỉ sử dụng đúng ô được giao và bảo quản hàng phù hợp với loại kho. Báo ngay cho cơ sở khi phát hiện sự cố.","Keep access codes private, use the assigned unit for suitable goods and report problems promptly."),
      t("Khi cần chuyển kho, gửi yêu cầu để kiểm tra chỗ trống và phí. Bạn vẫn chịu trách nhiệm với ô cũ đến khi hoàn tất bàn giao.","Request a transfer to check availability and charges. You remain responsible for the original unit until handover.")],
    [ShieldCheck,t("Bảo hiểm & bồi thường hàng hóa","Goods protection & compensation"),
      t("Khai đúng giá trị hàng và gửi 1–5 chứng từ. Gói phải đủ hạn mức cho toàn bộ giá trị đã khai. Phí tháng nhân với số tháng thuê được thu một lần trên hóa đơn đầu.","Declare the full value and attach 1–5 receipts. Choose a plan covering that value. All months of protection are billed on the first invoice."),
      ...plans.map(p => (t(p.vi,p.en) + " · " + money(p.fee) + t("/tháng · tối đa ","/month · up to ") + money(p.limit))),
      t("Nếu mất hoặc hỏng hàng, báo hỗ trợ kèm mã hợp đồng, ảnh và chứng từ để GoBox kiểm tra nguyên nhân, mức thiệt hại và trách nhiệm. Hạn mức không phải số tiền mặc định được nhận.","Report loss or damage with the agreement number, photos and receipts. GoBox reviews cause, loss and responsibility. The limit is not a guaranteed payout."),
      t("Bồi thường hàng hóa được duyệt không vượt giá trị thiệt hại được xác nhận, giá trị khai báo và hạn mức gói. Một thiệt hại chỉ được tính một lần.","Approved goods compensation cannot exceed verified loss, declared value or the plan limit. A loss is counted only once.")],
    [CalendarPlus,t("Gia hạn","Renewal"),
      t("Gửi yêu cầu trước khi hết hạn thuê. Kiểm tra thời gian, tình trạng ô kho và đơn giá cho kỳ mới trước khi xác nhận.","Request a renewal before expiry. Check availability, the new dates and the quoted rate."),
      t("Thanh toán hóa đơn gia hạn trong thời gian giữ chỗ. Kiểm tra ngày kết thúc mới trên hợp đồng sau khi thanh toán.","Pay within the renewal hold and verify the updated end date on your agreement.")],
    [ClipboardCheck,t("Trả kho & tất toán","Move-out & settlement"),
      t("Hẹn trả kho, dọn hết hàng và cùng nhân viên xác nhận biên bản, ảnh hiện trạng và các khoản phát sinh. Kiểm tra điều kiện hợp đồng trước khi trả sớm.","Schedule move-out, empty the unit and review the report, photos and charges with staff. Check your agreement before leaving early."),
      t("Cọc còn lại bằng tiền cọc đã nộp trừ tiền thuê chưa trả và các khoản phí đã duyệt. Nếu cọc không đủ, bạn nhận hóa đơn cho phần còn thiếu.","Unpaid rent and approved charges are deducted from the deposit. A shortfall is invoiced separately.")],
    [Clock,t("Quá hạn & xử lý tài sản","Overdue rent & remaining goods"),
      t("Chậm thanh toán có thể phát sinh phí theo ngày. Quyền ra vào bị tạm ngưng từ ngày sau hạn thanh toán cho đến khi thanh toán đủ.","Daily late fees may apply. Access is suspended from the day after the due date until payment is settled."),
      t("Khi nhận thông báo quá hạn, hãy liên hệ cơ sở để thanh toán và sắp xếp nhận lại hàng. Việc chấm dứt hợp đồng và xử lý tài sản còn lại căn cứ vào thông báo và hợp đồng đã ký.","Contact the facility after an overdue notice to settle the balance and arrange collection. Termination and handling of remaining property follow the notices and signed agreement.")],
    [Wallet,t("Hoàn tiền","Refunds"),
      t("Theo dõi yêu cầu tại Thanh toán & trả kho. Bổ sung thông tin ngân hàng chính xác khi được yêu cầu. Hoàn cọc sau khi trả kho cần quản lý phê duyệt.","Track refunds under Payments & returns. Provide accurate bank details when requested. Move-out deposit refunds require manager approval."),
      t("Nếu số tiền không khớp hoặc chưa nhận được tiền, liên hệ hỗ trợ kèm mã đơn và thông tin giao dịch để đối soát.","For a missing or incorrect refund, contact support with the booking and transaction references.")],
    [Handshake,t("Cam kết","Acknowledgements"),
      t("Tôi xác nhận thông tin và chứng từ đã cung cấp là chính xác. Tôi không gửi hàng cấm, hàng lậu, chất dễ cháy nổ hoặc hóa chất độc hại.","I confirm my details and receipts are accurate. I will not store prohibited, smuggled, flammable, explosive or toxic goods."),
      t("Tôi đã đọc và đồng ý với các điều khoản thuê kho, bảo hiểm hàng hóa và xử lý tài sản của GoBox.","I have read and accept the GoBox rental, goods protection and property handling terms.")],
  ];
}

export default function BookingTerms({en, draft, unit, quote, loading, onClose, onAccept}) {
  const t = (vi,eng) => en ? eng : vi;
  const money = value => Number(value).toLocaleString(en ? "en-US" : "vi-VN") + t(" đồng"," VND");
  const items = sections(t,money);
  const dialog = useRef(null);
  const body = useRef(null);
  const [read,setRead] = useState(false);
  const [expanded,setExpanded] = useState(() => items.map(() => true));
  const plan = draft && coverageOptions(draft.declaredValue,draft.insurancePlan).selected;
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
  const rows = quote && [
    [t("Tiền thuê kỳ đầu","First-period rent"),quote.baseMonthlyRate],
    ...(quote.monthlyDiscount ? [[t("Giảm theo kỳ thuê","Term discount"),-quote.monthlyDiscount]] : []),
    ...(quote.discount ? [[t("Ưu đãi hóa đơn","Invoice discount"),-quote.discount]] : []),
    [t("Tiền cọc","Deposit"),quote.deposit],
    [t("Phí đặt chỗ","Booking fee"),quote.bookingFee],
    [t("Thuế kỳ đầu","First-period tax"),quote.firstPeriodTax],
    [t("Bảo hiểm cả kỳ","Full-term protection"),quote.insurance],
    [t("Thanh toán lần đầu","First payment"),quote.firstPayment],
  ];
  return createPortal(<dialog ref={dialog} className="booking-terms" data-lenis-prevent aria-labelledby="bt-title" onCancel={e=>{e.preventDefault();onClose();}}>
    <header><Gavel size={24}/><h2 id="bt-title">{t("Điều khoản thuê kho & xử lý tài sản","Rental & property handling terms")}</h2></header>
    <div className="bt-body" ref={body} tabIndex={0} onScroll={checkEnd}>
      <div className="bt-index"><b>{t("Mục lục","Contents")}</b>
        <button type="button" onClick={()=>setExpanded(items.map(()=>!all))}>{all?t("Thu gọn tất cả","Collapse all"):t("Mở tất cả","Expand all")}</button>
      </div>
      <div className="bt-links">{items.map(([,title],i)=><button type="button" key={i} onClick={()=>jump(i)}>{i+1}. {title}</button>)}</div>
      {draft && <section className="bt-summary">
        <h3>{t("Tóm tắt đơn của bạn","Your booking summary")}</h3>
        <p>{unit} · {draft.durationMonths}{t(" tháng"," months")} · {plan ? t(plan.vi,plan.en) : t("Chưa có gói phù hợp","No eligible plan selected")}</p>
        {plan && draft.declaredValue > 0 && <p>{t("Trần bồi thường dự kiến","Estimated cover limit")} · {money(Math.min(plan.limit,draft.declaredValue))}</p>}
        {rows ? <dl>{rows.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{money(value)}</dd></div>)}</dl>
          : <p>{loading?t("Đang lấy báo giá…","Loading quote…"):t("Kiểm tra ngày thuê và gói bảo hiểm. Báo giá sẽ được xác nhận ở bước thanh toán.","Check your dates and plan. Pricing will be confirmed at checkout.")}</p>}
      </section>}
      {items.map(([Icon,title,...lines],i)=><section className="bt-section" key={i}>
        <button type="button" className="bt-heading" aria-expanded={expanded[i]} aria-controls={"bt-"+i}
          onClick={()=>setExpanded(old=>old.map((v,j)=>i===j?!v:v))}>
          <Icon size={18}/>{i+1}. {title}<ChevronDown size={18}/>
        </button>
        <ul id={"bt-"+i} hidden={!expanded[i]}>{lines.map(line=><li key={line}>{line}</li>)}</ul>
      </section>)}
    </div>
    <footer>
      {onAccept && <span role="status">{!read && t("Cuộn đến cuối để đồng ý","Scroll to the end to accept")}</span>}
      <button type="button" onClick={onClose}>{t("Đóng","Close")}</button>
      {onAccept && <button type="button" disabled={!read} onClick={onAccept}><Check size={17}/>{t("Tôi đồng ý","I agree")}</button>}
    </footer>
  </dialog>,document.body);
}
