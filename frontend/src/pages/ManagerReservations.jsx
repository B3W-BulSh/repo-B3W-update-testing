import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight, RotateCcw, Search, X } from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import { useManagerFacility } from "../context/ManagerFacilityContext";
import { useModalDialog } from "../hooks/useModalDialog";
import ManagerPageHeader from "../components/ManagerPageHeader";
import { Calendar } from "../components/ui/Calendar";
import { models } from "../components/rentalModels";
import { rentalModelCode } from "../domain/usecases/rentalModelCode";
import managerService from "../api/managerCoreService";
import {
  RESERVATION_STATUS_OPTIONS, buildReservationQuery, holdMinutesLeft,
  reservationPaymentSummary, reservationStatusLabel, reservationStatusTone,
} from "../domain/usecases/managerReservations";
import "../styles/manager-reservations.css";

const PAGE_SIZE = 20;
const english = {
  "": "All statuses", pending: "Pending payment", awaiting_deposit: "Awaiting deposit",
  confirmed: "Confirmed", checked_in: "Checked in", converted: "Unit received",
  completed: "Completed", no_show: "No-show", cancelled: "Cancelled", expired: "Expired",
};
const date = value => value?.slice(0,10).split("-").reverse().join("/") || "—";
const localDate = value => value ? new Date(value + "T00:00:00") : undefined;
const dateKey = day => day?.toLocaleDateString("sv-SE") || "";
const stamp = value => value ? new Date(value).toLocaleString("en-GB", {
  dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh",
}) : "—";
const money = n => n == null ? "—" : Number(n).toLocaleString("vi-VN") + " ₫";

function Modal({ title, close, children }) {
  const ref = useRef(null);
  useModalDialog(ref);
  return <dialog ref={ref} className="fm-handover-dialog" aria-labelledby="reservation-title" data-lenis-prevent
    onCancel={close} onClick={e => { if (e.target === ref.current) close(); }}>
    <div>
      <div className="fm-heading">
        <h2 id="reservation-title">{title}</h2>
        <button onClick={close} aria-label={useLanguage().lang === "en" ? "Close" : "Đóng"}><X size={18}/></button>
      </div>
      {children}
    </div>
  </dialog>;
}

function ArrivalDates({ from, to, t, close, apply }) {
  const [start, setStart] = useState(from);
  const [end, setEnd] = useState(to);
  const invalid = start && end && start > end;
  return <Modal title={t("Ngày nhận kho","Move-in dates")} close={close}>
    <div className="rs-dates">
      <label>{t("Từ ngày","From")}<input type="date" value={start} onChange={e=>setStart(e.target.value)}/></label>
      <label>{t("Đến ngày","To")}<input type="date" value={end} onChange={e=>setEnd(e.target.value)}/></label>
    </div>
    {invalid && <p role="alert">{t("Ngày kết thúc phải từ ngày bắt đầu trở đi.","End date cannot precede start date.")}</p>}
    <Calendar mode="range" className="rdp-root rs-calendar" resetOnSelect defaultMonth={localDate(from || to)}
      selected={{from:localDate(start), to:localDate(end)}}
      onSelect={range=>{setStart(dateKey(range?.from)); setEnd(dateKey(range?.to));}}/>
    <div className="rs-actions">
      <button onClick={()=>apply("", "")}>{t("Xóa ngày","Clear dates")}</button>
      <button className="rs-primary" disabled={!!invalid} onClick={()=>apply(start,end)}>{t("Áp dụng","Apply")}</button>
    </div>
  </Modal>;
}

function Status({ item, en }) {
  return <span className="rs-status" data-tone={reservationStatusTone(item.status)}>
    {en ? english[item.status] || item.status : reservationStatusLabel(item.status)}
  </span>;
}

function Payment({ item, t }) {
  const { tone, label } = reservationPaymentSummary(item);
  const description = !item.invoiceId ? "No invoice" : item.invoiceStatus === "voided" ? "Voided" :
    tone === "emerald" ? "Paid " + money(item.paidAmount) : "Due " + money(item.amountDue);
  return <span data-tone={tone}>{t(label,description)}</span>;
}

function Details({ item, close, en, t }) {
  const confirmed = item.status === "confirmed";
  return <Modal title={t("Chi tiết đơn đặt kho","Reservation details")} close={close}>
    <div className="rs-code"><strong>{item.reservationCode}</strong><Status item={item} en={en}/></div>
    <p>{t("Tạo lúc","Created")} {stamp(item.createdAt)}</p>
    <div className="fm-unit-summary">
      <img src={models[rentalModelCode(item)].image} alt=""/>
      <div><h3>{item.unitCode || t("Chưa gán ô","Unassigned")} · {item.unitTypeName}</h3>
        <p>{date(item.startDate)} – {date(item.endDate)}</p></div>
    </div>
    <dl>
      {item.confirmedAt && <><dt>{t("Xác nhận lúc","Confirmed")}</dt><dd>{stamp(item.confirmedAt)}</dd></>}
      {item.holdUntil && ["pending","awaiting_deposit","expired"].includes(item.status) &&
        <><dt>{t("Hạn giữ chỗ","Hold until")}</dt><dd>{stamp(item.holdUntil)}</dd></>}
      {item.cancelledAt && <><dt>{t("Hủy lúc","Cancelled")}</dt><dd>{stamp(item.cancelledAt)}</dd></>}
      {item.cancellationReason && <><dt>{t("Lý do hủy","Reason")}</dt><dd>{item.cancellationReason}</dd></>}
      <dt>{t("Khách hàng","Customer")}</dt><dd>{item.customerName}</dd>
      <dt>{t("Điện thoại","Phone")}</dt><dd>{item.customerPhone || "—"}</dd>
      <dt>Email</dt><dd>{item.customerEmail || "—"}</dd>
    </dl>
    <h3>{t("Hóa đơn gần nhất","Latest invoice")}</h3>
    <Payment item={item} t={t}/>
    {item.invoiceId && <dl>
      <dt>{t("Mã hóa đơn","Invoice")}</dt><dd>{item.invoiceNo}</dd>
      <dt>{t("Tổng hóa đơn","Total")}</dt><dd>{money(item.invoiceTotal)}</dd>
      <dt>{t("Đã thanh toán","Paid")}</dt><dd>{money(item.paidAmount)}</dd>
      <dt>{t("Còn phải trả","Balance due")}</dt><dd>{money(item.amountDue)}</dd>
    </dl>}
    {(confirmed || item.assignedStaffName || item.agreementId) && <dl className="rs-links">
      {(confirmed || item.assignedStaffName) && <><dt>{t("Nhân viên nhận kho","Handover staff")}</dt>
        <dd>{item.assignedStaffName || t("Chưa phân công","Unassigned")}</dd></>}
      {item.agreementId && <><dt>{t("Hợp đồng","Agreement")}</dt><dd>{item.agreementNo}</dd></>}
    </dl>}
    <div className="rs-actions">
      {item.agreementId && <Link to={"/manager/agreements/"+item.agreementId}>{t("Xem hợp đồng","View agreement")} <ArrowUpRight size={16}/></Link>}
      {confirmed && <Link className="rs-primary" to={"/manager/dashboard/handovers?reservation="+item.reservationId}>
        {t("Đến bàn giao","Go to handover")} <ArrowUpRight size={16}/></Link>}
    </div>
  </Modal>;
}

export default function ManagerReservations() {
  const en = useLanguage().lang === "en";
  const t = (vi,eng) => en ? eng : vi;
  const { facilityId, loading: facilityLoading } = useManagerFacility();
  const [params, setParams] = useSearchParams();
  const q = params.get("q") || "";
  const status = params.get("status") || "";
  const startFrom = params.get("from") || "";
  const startTo = params.get("to") || "";
  const pageNumber = Math.max(1, parseInt(params.get("page"),10) || 1);
  const [search,setSearch] = useState(q);
  const [page,setPage] = useState(null);
  const [error,setError] = useState("");
  const [refresh,setRefresh] = useState(0);
  const [now,setNow] = useState(Date.now);
  const [modal,setModal] = useState(null);
  const close = () => setModal(null);
  const update = values => {
    const next = new URLSearchParams(params);
    for (const [key,value] of Object.entries({page:"", ...values})) {
      if (value) next.set(key,value);
      else next.delete(key);
    }
    setParams(next,{replace:true});
  };
  useEffect(()=>setSearch(q),[q]);
  useEffect(()=>{
    const id = setInterval(()=>setNow(Date.now()),30000);
    return ()=>clearInterval(id);
  },[]);
  useEffect(()=>{
    let active = true;
    setPage(null);
    setModal(null);
    setError("");
    if (!facilityId) return;
    const query = buildReservationQuery({status,search:q,startFrom,startTo,pageNumber,pageSize:PAGE_SIZE});
    if (query.error) { setError(query.error); return; }
    managerService.getReservations(facilityId,query.params).then(result=>{
      if (active) setPage({...result,updatedAt:new Date()});
    }).catch(err=>{if(active) setError(err.message || "API error");});
    return ()=>{active=false;};
  },[facilityId,status,q,startFrom,startTo,pageNumber,refresh]);
  const loading = facilityLoading || (!!facilityId && !page && !error);
  const reset = () => {setSearch("");setParams({}, {replace:true});};
  const columns = en ? ["Reservation","Customer","Unit","Move-in date","Status","Payment"] :
    ["Mã đơn","Khách hàng","Ô kho","Ngày nhận kho","Trạng thái","Thanh toán"];
  const offset = (pageNumber-1)*PAGE_SIZE;
  return <div className="fm-dashboard fm-reservations">
    <ManagerPageHeader title={t("Đơn đặt kho","Reservations")} en={en} loading={loading}
      updatedAt={page?.updatedAt} refresh={()=>setRefresh(n=>n+1)}/>
    <section className="rs-panel">
      <form className="rs-tools" onSubmit={e=>{e.preventDefault();update({q:search.trim()});}}>
        <div className="rs-search">
          <input type="search" aria-label={t("Tìm đơn","Search reservations")} value={search}
            onChange={e=>{setSearch(e.target.value);if(!e.target.value) update({q:""});}}
            placeholder={t("Mã đơn, tên, SĐT hoặc email khách","Code, name, phone or email")}/>
          <button aria-label={t("Tìm","Search")}><Search size={18}/></button>
        </div>
        <select aria-label={columns[4]} value={status} onChange={e=>update({status:e.target.value})}>
          {RESERVATION_STATUS_OPTIONS.map(o=><option key={o.value} value={o.value}>{en?english[o.value]:o.label}</option>)}
        </select>
        <button type="button" onClick={()=>setModal("dates")}><CalendarDays size={17}/>
          {startFrom || startTo ? date(startFrom)+" – "+date(startTo) : columns[3]}</button>
        <button type="button" title={t("Xóa bộ lọc","Reset filters")} onClick={reset}><RotateCcw size={16}/></button>
      </form>
      {loading ? <p role="status">{t("Đang tải đơn…","Loading…")}</p> :
        error || !facilityId ? <p role="alert">{error || t("Chưa chọn cơ sở","No facility selected")}</p> :
        <>
          <div className="rs-count"><strong data-testid="reservation-total">{page.totalCount} {t("đơn đặt kho","reservations")}</strong>
            <span>{t("Mới nhất trước","Newest first")}</span></div>
          {page.items.length ? <table>
            <thead><tr>{columns.map(c=><th key={c}>{c}</th>)}<th/></tr></thead>
            <tbody>{page.items.map(item=>{
              const left = holdMinutesLeft(item,now);
              return <tr key={item.reservationId} data-testid="reservation-row" onClick={()=>setModal(item)}>
                <td><button aria-haspopup="dialog">{item.reservationCode}</button><small>{stamp(item.createdAt)}</small></td>
                <td>{item.customerName}<small>{item.customerPhone || item.customerEmail}</small></td>
                <td>{item.unitCode || t("Chưa gán ô","Unassigned")}<small>{item.unitTypeName}</small></td>
                <td data-label={columns[3]}>{date(item.startDate)}</td>
                <td><Status item={item} en={en}/>{left>0 && <small>{t("Giữ chỗ còn ","Hold left ")}{left} {t("phút","min")}</small>}</td>
                <td><Payment item={item} t={t}/></td>
                <td><ChevronRight size={17}/></td>
              </tr>;
            })}</tbody>
          </table> : <p role="status">{t("Không tìm thấy đơn đặt kho.","No reservations found.")}</p>}
          {(page.items.length>0 || pageNumber>1) && <footer>
            <span>{page.items.length ? (offset+1)+"–"+(offset+page.items.length)+" / "+page.totalCount : ""}</span>
            <button disabled={pageNumber<=1} aria-label={t("Trang trước","Previous")} onClick={()=>update({page:pageNumber-1})}><ChevronLeft size={16}/></button>
            {pageNumber}
            <button disabled={pageNumber>=page.totalPages} aria-label={t("Trang sau","Next")} onClick={()=>update({page:pageNumber+1})}><ChevronRight size={16}/></button>
          </footer>}
        </>}
    </section>
    {modal==="dates" ? <ArrivalDates from={startFrom} to={startTo} t={t} close={close}
      apply={(from,to)=>{update({from,to});close();}}/> :
      modal && <Details item={modal} close={close} en={en} t={t}/>}
  </div>;
}
