import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowDownLeft, ArrowUpRight, Clock3, ReceiptText, RefreshCw, X, ChevronLeft, ChevronRight } from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import { useCustomerActivity } from "../context/CustomerActivityContext";
import { useBilling } from "../hooks/useBilling";
import { filterBilling, localDay } from "../domain/usecases/billingOverview";
import { invoiceLineText } from "../domain/usecases/invoiceLineText";
import { customerEnglish } from "../locales/customerEnglish";
import { unitTypeName as storageUnitTypeName } from "../domain/usecases/storageNames";
import reservationService from "../api/customerReservationService";
import CustomerReturns from "./CustomerReturns";
import Footer from "../components/Footer";
import "../styles/customer-billing.css";

const defaults = { group:"", type:"", query:"", from:"", to:"", failed:false, asc:false };
const size = 8;
const icons = [ReceiptText, ArrowUpRight, Clock3, ArrowDownLeft];

const unitTypeName = (value, lang) => storageUnitTypeName(value, lang, customerEnglish);

function Receipt({ row, data, lang, text, money, close, cancel, busy }) {
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  const lines = data.lines.filter(l => l.invoiceId === row.invoiceId);
  const receipt = ["paid","refunded"].includes(row.group);
  return <dialog ref={ref} onClose={close} className="bill-slip" aria-labelledby="bill-slip-title">
    <div className="bill-row"><strong>GoBox</strong><button onClick={close} aria-label={text("Đóng","Close")}><X size={19}/></button></div>
    <h2 id="bill-slip-title">{receipt ? text("Biên lai giao dịch","Transaction receipt") : text("Chi tiết giao dịch","Transaction details")}</h2>
    <p>{row.title} · {row.label}</p>
    <dl>
      {[[text("Mã tham chiếu","Reference"),row.reference], [text("Hóa đơn","Invoice"),row.invoiceNo !== row.reference && row.invoiceNo],
        [text("Đơn đặt","Booking"),row.reservationCode], [text("Hợp đồng","Agreement"),row.agreementNo],
        [text("Thời gian","Time"),row.time], [text("Phương thức","Method"),row.methodLabel],
        [text("Mã giao dịch","Transaction ID"),row.providerTransactionId],
        [text("Hạn thanh toán","Due date"),row.dueDate]].map(([k,v]) => v && <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
    </dl>
    {!!lines.length && <><h3>{text("Các khoản trên hóa đơn","Invoice items")}</h3>
      {lines.map((l,i) => <div className="bill-row" key={i}><span>{invoiceLineText(l.description, lang, unitTypeName)}</span><b>{money(l.amount)}</b></div>)}</>}
    {row.group === "offset" && <><div className="bill-row">{text("Cọc bù tiền thuê","Deposit applied to rent")}<b>{money(row.overdue)}</b></div>
      <div className="bill-row">{text("Thiệt hại ghi nhận","Assessed damage")}<b>{money(row.damage)}</b></div></>}
    <div className="bill-row bill-total"><b>{row.label}</b><strong>{money(row.amount)}</strong></div>
    <div className="bill-row">
      {row.reservationId && <Link to={"/customer/reservations/"+row.reservationId}>{text("Xem đơn đặt","View booking")} →</Link>}
      {row.group === "paid" && row.reservationId && row.canCancelReservation &&
        <button disabled={busy} onClick={() => cancel(row)}>{text("Hủy đặt chỗ","Cancel booking")}</button>}
      {row.type === "rent" && <Link to={receipt ? "/customer/my-units" : "/customer/support"}>{receipt ? text("Kho của tôi","My units") : text("Hỗ trợ","Support")}</Link>}
    </div>
  </dialog>;
}

export default function CustomerBilling() {
  const { lang, formatCurrency:money } = useLanguage();
  const text = (vi,en) => lang === "vi" ? vi : en;
  const { data, rows, due, loading, error, reloadInvoices, now } = useBilling();
  const { caseCount, refunds, refresh } = useCustomerActivity();
  const navigate = useNavigate();
  const [params,setParams] = useSearchParams();
  const returns = params.get("tab") === "returns";
  const [filters,setFilters] = useState(defaults);
  const [index,setIndex] = useState(1);
  const [selected,setSelected] = useState(null);
  const [busy,setBusy] = useState(false);
  const reload = () => { refresh(); reloadInvoices(); };
  const change = values => { setFilters(f => ({...f,...values})); setIndex(1); };
  const pick = group => { if (returns) setParams({}); change({...defaults,group:!returns && filters.group === group ? "" : group}); };
  const types = {
    booking:text("Đặt cọc & thuê kho","Booking & rent"), rent:text("Tiền thuê & gia hạn","Rent & renewal"),
    late:text("Phí quá hạn","Late fees"), damage:text("Phụ phí & bồi thường","Charges & damage"),
    transfer:text("Đổi ô kho","Unit transfer"), service:text("Dịch vụ","Service"),
    refund:text("Hoàn tiền","Refund"), settlement:text("Đối soát cọc","Deposit settlement")
  };
  const labels = {
    due:text("Cần thanh toán","Amount due"), paid:text("Đã thanh toán","Paid"),
    pending:text("Chờ hoàn","Refund pending"), refunded:text("Đã hoàn","Refunded"),
    failed:text("Thất bại","Failed"), cancelled:text("Đã hủy","Cancelled"), expired:text("Hết hạn","Expired"),
    processing:text("Đang xử lý","Processing"), review:text("Chờ đối chiếu","Under review"),
    approved:text("Đã duyệt","Approved"), offset:text("Phí khi trả kho","Move-out charges")
  };
  const amounts = { due, paid:data?.totalPaid, pending:data?.pendingRefund, refunded:data?.totalRefunded };
  const today = localDay(new Date().toISOString());
  const list = rows.map(r => ({
    ...r, title:types[r.type], label:r.status === "overdue" && r.group === "due" ? text("Quá hạn","Overdue") : labels[r.group],
    reference:r.type === "refund" ? "RF-"+r.id : r.group === "offset" ? "MO-"+r.id : r.invoiceNo || "PAY-"+r.paymentId,
    methodLabel:r.group === "offset" ? text("Đối soát","Settlement") : r.provider === "cash" || r.method === "cash" ? text("Tiền mặt","Cash") :
      r.type === "refund" ? (r.provider === "bank_transfer" ? text("Chuyển khoản","Bank transfer") : "—") :
      r.provider?.toLowerCase() === "sepay" || r.group === "due" ? "VietQR (SePay)" : r.method || "—",
    time:new Date(r.date).toLocaleString(lang === "vi" ? "vi-VN" : "en-GB",{timeZone:"Asia/Ho_Chi_Minh",dateStyle:"short",timeStyle:"short"})
  }));
  const filtered = filterBilling(list,filters);
  const pages = Math.max(1,Math.ceil(filtered.length/size));
  const page = Math.min(index,pages);
  const current = list.find(r => r.key === selected);
  const needBank = refunds?.filter(r => r.status === "pending").length || 0;
  const bills = list.filter(r => r.group === "due").sort((a,b) => (a.holdUntil || a.dueDate || "z").localeCompare(b.holdUntil || b.dueDate || "z"));
  const pay = r => navigate("/customer/checkout",{state:{invoiceId:r.invoiceId || null, renewalId:r.renewalId, reservationId:r.reservationId, reservationCode:r.reservationCode, agreementNo:r.agreementNo, amount:r.amount}});
  const cancel = async r => {
    if (busy || !window.confirm(text("Hủy đơn đã thanh toán và yêu cầu hoàn tiền theo chính sách?","Cancel the paid booking and request a refund under the policy?"))) return;
    setBusy(true);
    try {
      await reservationService.cancelReservation(r.reservationId,"Khách hàng hủy đơn đã thanh toán");
      setSelected(null);
    } catch (e) { window.alert(e.message); }
    finally { setBusy(false); reload(); }
  };
  const details = text("Chi tiết","Details");
  return <><main className="billing-hub">
    <div className="bill-row bill-heading"><h1>{text("Thanh toán & trả kho","Payments & returns")}</h1>
      <button aria-label={text("Làm mới","Refresh")} disabled={loading} onClick={reload}><RefreshCw size={16}/>{text("Làm mới","Refresh")}</button></div>
    {error && <p role="alert">{text("Chưa tải được dữ liệu mới. Vui lòng làm mới trước khi thanh toán.","Unable to update. Refresh before paying.")}</p>}
    <div className="bill-stats">{Object.entries(amounts).map(([key,value],i) => {
      const Icon = icons[i];
      return <button key={key} data-group={key} aria-pressed={!returns && filters.group === key} onClick={() => pick(key)}>
        <Icon size={21}/><span>{labels[key]}</span><strong>{data && !error ? money(value) : "—"}</strong></button>;
    })}</div>
    <div className="bill-tabs">
      <button aria-pressed={!returns} onClick={() => setParams({})}>{text("Hóa đơn & giao dịch","Invoices & transactions")}</button>
      <button aria-pressed={returns} onClick={() => setParams({tab:"returns"})}>{text("Hoàn cọc & trả kho","Refunds & returns")}{caseCount > 0 && " ("+caseCount+")"}</button>
    </div>
    {returns ? <CustomerReturns onChange={reload}/> : <>
      {!error && bills.length > 0 && <section className="bill-callout">
        {bills.slice(0,2).map(r => <div className="bill-row" key={r.key}><div><b>{r.title} · {money(r.amount)}</b>
          <p>{r.reference} · {r.holdUntil ? text("Còn ","Remaining ")+new Date(Math.max(0,Date.parse(r.holdUntil)-now)).toISOString().slice(11,19)
            : r.dueDate ? text("Hạn ","Due ")+r.dueDate.split("-").reverse().join("/") : r.label}</p></div>
          <button className="bill-pay" disabled={loading} onClick={() => pay(r)}>{text("Thanh toán VietQR","Pay by VietQR")} →</button></div>)}
        {bills.length > 2 && <button onClick={() => change({...defaults,group:"due"})}>{text("Xem tất cả","View all")} ({bills.length})</button>}
      </section>}
      {caseCount > 0 && <section className="bill-callout bill-row"><b>{needBank ? text("Cần bổ sung thông tin ngân hàng","Bank details needed")+" ("+needBank+")" : text("Hồ sơ trả kho và hoàn tiền","Return and refund cases")+" ("+caseCount+")"}</b>
        <button onClick={() => setParams({tab:"returns"})}>{needBank ? text("Bổ sung thông tin","Add bank details") : text("Theo dõi","Track")} →</button></section>}
      <section className="bill-history">
        <div className="bill-row"><h2>{filters.group ? labels[filters.group] : text("Lịch sử giao dịch","Transaction history")} <small>({filtered.length})</small></h2>
          <input type="search" aria-label={text("Tìm kiếm","Search")} placeholder={text("Tìm hóa đơn, đơn đặt, hợp đồng…","Search invoice, booking, agreement…")} value={filters.query} onChange={e => change({query:e.target.value})}/></div>
        <div className="bill-controls">
          <select aria-label={text("Loại giao dịch","Type")} value={filters.type} onChange={e => change({type:e.target.value})}>
            <option value="">{text("Tất cả loại","All types")}</option>
            {Object.entries(types).map(([k,v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select aria-label={text("Thứ tự","Order")} value={filters.asc ? 1 : 0} onChange={e => change({asc:e.target.value === "1"})}>
            <option value="0">{text("Mới nhất trước","Newest first")}</option><option value="1">{text("Cũ nhất trước","Oldest first")}</option>
          </select>
          <label>{text("Từ","From")}<input type="date" max={filters.to || today} value={filters.from} onChange={e => change({from:e.target.value})}/></label>
          <label>{text("Đến","To")}<input type="date" min={filters.from} max={today} value={filters.to} onChange={e => change({to:e.target.value})}/></label>
          <button onClick={() => change({from:today,to:today})}>{text("Hôm nay","Today")}</button>
          <label><input type="checkbox" checked={filters.failed} onChange={e => change({failed:e.target.checked})}/>{text("Hiện GD thất bại","Show failed")}</label>
          <button onClick={() => change(defaults)}>{text("Đặt lại","Reset")}</button>
        </div>
        <table><thead><tr>{[text("Thời gian","Time"),text("Nội dung","Description"),text("Phương thức","Method"),text("Số tiền","Amount"),text("Trạng thái","Status"),text("Thao tác","Actions")].map(h => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{filtered.slice((page-1)*size,page*size).map(r => <tr key={r.key}>
            <td>{r.time}</td><td><b>{r.title}</b><small>{[r.reference,r.agreementNo || r.reservationCode].filter(Boolean).join(" · ")}</small></td>
            <td>{r.methodLabel}</td><td><b>{money(r.amount)}</b></td><td><span className="bill-badge" data-group={r.group}>{r.label}</span></td>
            <td>{r.group === "due" && <button className="bill-pay" disabled={loading || !!error} onClick={() => pay(r)}>{text("Trả ngay","Pay")}</button>}
              <button onClick={() => setSelected(r.key)}>{["paid","refunded"].includes(r.group) ? text("Biên lai","Receipt") : details}</button></td>
          </tr>)}</tbody>
        </table>
        {!filtered.length && <p role="status">{loading ? text("Đang tải…","Loading…") : error ? "—" : filters.from > filters.to && filters.to ? text("Khoảng ngày không hợp lệ.","Invalid date range.") : text("Không có giao dịch phù hợp.","No matching transactions.")}</p>}
        {pages > 1 && <div className="bill-pages"><button aria-label={text("Trang trước","Previous")} disabled={page===1} onClick={() => setIndex(page-1)}><ChevronLeft size={17}/></button>{page} / {pages}<button aria-label={text("Trang sau","Next")} disabled={page===pages} onClick={() => setIndex(page+1)}><ChevronRight size={17}/></button></div>}
      </section>
    </>}
    {current && <Receipt row={current} data={data} lang={lang} money={money} text={text} busy={busy} cancel={cancel} close={() => setSelected(null)}/>}
  </main><Footer/></>;
}
