import { managerUnitType } from "../locales/manager";
import ManagerHandoverDialog from "../components/ManagerHandovers";
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight, RotateCcw, Search, X } from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import { useManagerFacility } from "../context/ManagerFacilityContext";
import { useSignalR } from "../context/SignalRContext";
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
const stamp = (value, lang = "vi") => value ? new Date(value).toLocaleString(lang === "en" ? "en-GB" : "vi-VN", {
  dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh",
}) : "—";
const money = (n, lang = "vi") => n == null ? "—" : Number(n).toLocaleString(lang === "en" ? "en-GB" : "vi-VN") + " ₫";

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
  return <Modal title={t("fm.ui_move_in_dates")} close={close}>
    <div className="rs-dates">
      <label>{t("fm.ui_from")}<input type="date" value={start} onChange={e=>setStart(e.target.value)}/></label>
      <label>{t("fm.ui_to")}<input type="date" value={end} onChange={e=>setEnd(e.target.value)}/></label>
    </div>
    {invalid && <p role="alert">{t("fm.ui_end_date_cannot_precede_start_date")}</p>}
    <Calendar mode="range" className="rdp-root rs-calendar" resetOnSelect defaultMonth={localDate(from || to)}
      selected={{from:localDate(start), to:localDate(end)}}
      onSelect={range=>{setStart(dateKey(range?.from)); setEnd(dateKey(range?.to));}}/>
    <div className="rs-actions">
      <button onClick={()=>apply("", "")}>{t("fm.ui_clear_dates")}</button>
      <button className="rs-primary" disabled={!!invalid} onClick={()=>apply(start,end)}>{t("fm.ui_apply")}</button>
    </div>
  </Modal>;
}

function Status({ item, en }) {
  const { t } = useLanguage();
  return <span className="rs-status" data-tone={reservationStatusTone(item.status)}>
    {item.status === "confirmed" && reservationPaymentSummary(item).tone === "emerald" ? t("work.paid") : en ? english[item.status] || item.status : reservationStatusLabel(item.status)}
  </span>;
}

function Payment({ item }) {
  const { lang } = useLanguage();
  const { tone, label } = reservationPaymentSummary(item);
  const enDesc = !item.invoiceId
    ? "No invoice"
    : item.invoiceStatus === "voided"
    ? "Voided"
    : tone === "emerald"
    ? "Paid " + money(item.paidAmount, "en")
    : item.paidAmount > 0
    ? `Paid ${money(item.paidAmount, "en")} / ${money(item.invoiceTotal ?? item.quotedTotal, "en")} · Due ${money(item.amountDue, "en")}`
    : "Due " + money(item.amountDue, "en");
  return <span data-tone={tone}>{lang === "en" ? enDesc : label}</span>;
}

function Details({ item, close, en, t, assign, reschedule }) {
  const confirmed = item.status === "confirmed";
  const l = en ? "en" : "vi";
  return <Modal title={t("fm.ui_reservation_details")} close={close}>
    <div className="rs-code"><strong>{item.reservationCode}</strong><Status item={item} en={en}/></div>
    <p>{t("fm.ui_created")} {stamp(item.createdAt, l)}</p>
    <div className="fm-unit-summary">
      <img src={models[rentalModelCode(item)].image} alt=""/>
      <div><h3>{item.unitCode || t("fm.ui_unassigned")} · {managerUnitType(item.unitTypeName, l)}</h3>
        <p>{date(item.startDate)} – {date(item.endDate)}</p></div>
    </div>
    <dl>
      {item.confirmedAt && <><dt>{t("fm.ui_confirmed")}</dt><dd>{stamp(item.confirmedAt, l)}</dd></>}
      {item.holdUntil && ["pending","awaiting_deposit","expired"].includes(item.status) &&
        <><dt>{t("fm.ui_hold_until")}</dt><dd>{stamp(item.holdUntil, l)}</dd></>}
      {item.cancelledAt && <><dt>{t("fm.ui_cancelled")}</dt><dd>{stamp(item.cancelledAt, l)}</dd></>}
      {item.cancellationReason && <><dt>{t("fm.ui_reason")}</dt><dd>{item.cancellationReason}</dd></>}
      <dt>{t("fm.ui_customer")}</dt><dd>{item.customerName}</dd>
      <dt>{t("fm.ui_phone")}</dt><dd>{item.customerPhone || "—"}</dd>
      <dt>Email</dt><dd>{item.customerEmail || "—"}</dd>
    </dl>
    <h3>{t("fm.ui_latest_invoice")}</h3>
    <Payment item={item}/>
    {item.invoiceId && <dl>
      <dt>{t("fm.ui_invoice")}</dt><dd>{item.invoiceNo}</dd>
      <dt>{t("fm.ui_total")}</dt><dd>{money(item.invoiceTotal, l)}</dd>
      <dt>{t("fm.ui_paid")}</dt><dd>{money(item.paidAmount, l)}</dd>
      <dt>{t("fm.ui_balance_due")}</dt><dd>{money(item.amountDue, l)}</dd>
    </dl>}
    {(confirmed || item.assignedStaffName || item.agreementId) && <dl className="rs-links">
      {(confirmed || item.assignedStaffName) && <><dt>{t("fm.ui_handover_staff")}</dt>
        <dd>{item.assignedStaffName || t("work.none")}</dd></>}
      {item.agreementId && <><dt>{t("fm.ui_agreement")}</dt><dd>{item.agreementNo}</dd></>}
    </dl>}
    <div className="rs-actions">
      {item.agreementId && <Link to={"/manager/agreements/"+item.agreementId}>{t("fm.ui_view_agreement")} <ArrowUpRight size={16}/></Link>}
      {confirmed && <button type="button" onClick={()=>reschedule(item)}>{en ? "Reschedule check-in" : "Dời lịch hẹn"}</button>}
      {confirmed && <button type="button" className="rs-primary" onClick={()=>assign(item.reservationId)}>{t("work.handover")}</button>}
    </div>
  </Modal>;
}

function RescheduleDialog({ item, close, en, onSaved }) {
  const [dateTime, setDateTime] = useState(() => item.startDate ? `${item.startDate}T09:00` : "");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(e) {
    e.preventDefault();
    if (!dateTime) {
      setError(en ? "Please choose a new check-in date and time." : "Vui lòng chọn ngày giờ hẹn mới.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await managerService.rescheduleCheckIn(item.reservationId, {
        startsAt: new Date(dateTime).toISOString(),
        reason: reason.trim() || undefined,
      });
      onSaved(en ? "Check-in appointment rescheduled." : "Đã dời lịch hẹn nhận kho.");
    } catch (err) {
      setError(err?.response?.data?.detail || err?.response?.data?.message || err?.message || (en ? "Failed to reschedule." : "Không thể dời lịch hẹn."));
    } finally {
      setSaving(false);
    }
  }

  return <Modal title={en ? "Reschedule check-in" : "Dời lịch hẹn nhận kho"} close={close}>
    <form className="rs-reschedule-form" onSubmit={submit} style={{ display: "grid", gap: "12px" }}>
      <p style={{ margin: 0 }}>{item.reservationCode} · {item.customerName}</p>
      <label style={{ display: "grid", gap: "4px" }}>
        <span>{en ? "New date & time" : "Ngày giờ hẹn mới"}</span>
        <input type="datetime-local" value={dateTime} onChange={e => setDateTime(e.target.value)} required />
      </label>
      <label style={{ display: "grid", gap: "4px" }}>
        <span>{en ? "Reason (optional)" : "Lý do (tùy chọn)"}</span>
        <textarea rows={3} value={reason} onChange={e => setReason(e.target.value)} placeholder={en ? "Customer requested a later arrival..." : "Khách xin lùi lịch nhận kho..."} />
      </label>
      {error && <p role="alert" style={{ color: "var(--danger, #c62828)", margin: 0 }}>{error}</p>}
      <div className="rs-actions">
        <button type="button" onClick={close} disabled={saving}>{en ? "Cancel" : "Hủy"}</button>
        <button type="submit" className="rs-primary" disabled={saving}>{saving ? (en ? "Saving..." : "Đang lưu...") : (en ? "Save schedule" : "Lưu lịch hẹn")}</button>
      </div>
    </form>
  </Modal>;
}

export default function ManagerReservations() {
  const { lang, t } = useLanguage();
  const en = lang === "en";

  const { facilityId, loading: facilityLoading } = useManagerFacility();
  const [params, setParams] = useSearchParams();
  const [notice, notify] = useState("");
  const [rescheduling, setRescheduling] = useState(null);
  const selected = Number(params.get("reservation"));
  function assign(id) {
    setModal(null);
    notify("");
    const next = new URLSearchParams(params);
    if (id) next.set("reservation", id);
    else next.delete("reservation");
    setParams(next, { replace:true });
  }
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
  const { subscribe, joinFacility } = useSignalR();
  useEffect(() => {
    if (!facilityId) return;
    joinFacility(Number(facilityId));
    const bump = () => setRefresh((r) => r + 1);
    const unsubs = [
      subscribe("ReservationConfirmed", bump),
      subscribe("NotificationReceived", bump),
      subscribe("ReceiveNotification", bump),
      subscribe("TaskAssigned", bump),
    ];
    return () => unsubs.forEach((off) => off());
  }, [facilityId, joinFacility, subscribe]);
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
    const query = buildReservationQuery({status,search:q,startFrom,startTo,pageNumber,pageSize:PAGE_SIZE,lang:en ? "en" : "vi"});
    if (query.error) { setError(query.error); return; }
    managerService.getReservations(facilityId,query.params).then(result=>{
      if (active) setPage({...result,updatedAt:new Date()});
    }).catch(err=>{if(active) setError(err.message || (en ? "API error" : "Lỗi kết nối máy chủ"));});
    return ()=>{active=false;};
  },[facilityId,status,q,startFrom,startTo,pageNumber,refresh,en]);
  const loading = facilityLoading || (!!facilityId && !page && !error);
  const reset = () => {setSearch("");setParams({}, {replace:true});};
  const columns = en ? ["Reservation","Customer","Unit","Move-in date","Status","Payment",t("work.owner")] :
    ["Mã đơn","Khách hàng","Ô kho","Ngày nhận kho","Trạng thái","Thanh toán",t("work.owner")];
  const offset = (pageNumber-1)*PAGE_SIZE;
  return <div className="fm-dashboard fm-reservations">
    <ManagerPageHeader title={t("nav.reservations")} en={en} loading={loading}
      updatedAt={page?.updatedAt} refresh={()=>setRefresh(n=>n+1)}/>
    {notice && <p role="status">{notice}</p>}
    <section className="rs-panel">
      <form className="rs-tools" onSubmit={e=>{e.preventDefault();update({q:search.trim()});}}>
        <div className="rs-search">
          <input type="search" aria-label={t("fm.ui_search_reservations")} value={search}
            onChange={e=>{setSearch(e.target.value);if(!e.target.value) update({q:""});}}
            placeholder={t("fm.ui_code_name_phone_or_email")}/>
          <button aria-label={t("fm.ui_search")}><Search size={18}/></button>
        </div>
        <select aria-label={columns[4]} value={status} onChange={e=>update({status:e.target.value})}>
          {RESERVATION_STATUS_OPTIONS.map(o=><option key={o.value} value={o.value}>{en?english[o.value]:o.label}</option>)}
        </select>
        <button type="button" onClick={()=>setModal("dates")}><CalendarDays size={17}/>
          {startFrom || startTo ? date(startFrom)+" – "+date(startTo) : columns[3]}</button>
        <button type="button" title={t("fm.ui_reset_filters")} onClick={reset}><RotateCcw size={16}/></button>
      </form>
      {loading ? <p role="status">{t("fm.ui_loading")}</p> :
        error || !facilityId ? <p role="alert">{error || t("fm.ui_no_facility_selected")}</p> :
        <>
          <div className="rs-count"><strong data-testid="reservation-total">{page.totalCount} {t("fm.ui_reservations")}</strong>
            <span>{t("fm.ui_newest_first")}</span></div>
          {page.items.length ? <table>
            <thead><tr>{columns.map(c=><th key={c}>{c}</th>)}<th/></tr></thead>
            <tbody>{page.items.map(item=>{
              const left = holdMinutesLeft(item,now);
              return <tr key={item.reservationId} data-testid="reservation-row" onClick={()=>setModal(item)}>
                <td><button aria-haspopup="dialog">{item.reservationCode}</button><small>{stamp(item.createdAt, lang)}</small></td>
                <td>{item.customerName}<small>{item.customerPhone || item.customerEmail}</small></td>
                <td>{item.unitCode || t("fm.ui_unassigned")}<small>{managerUnitType(item.unitTypeName, lang)}</small></td>
                <td data-label={columns[3]}>{date(item.startDate)}</td>
                <td><Status item={item} en={en}/>{left>0 && <small>{t("fm.ui_hold_left")+" "}{left} {t("fm.ui_min")}</small>}</td>
                <td><Payment item={item}/></td>
                <td data-label={columns[6]}>
                  {item.assignedStaffName || (item.status === "confirmed" ? t("work.none") : "—")}
                  {item.status === "confirmed" && <button className="fm-assign" type="button" aria-haspopup="dialog"
                    onClick={event=>{event.stopPropagation();assign(item.reservationId);}}>
                    {t(item.assignedStaffName ? "work.reassign" : "fm.ui_assign_staff")}
                  </button>}
                </td>
                <td><ChevronRight size={17}/></td>
              </tr>;
            })}</tbody>
          </table> : <p role="status">{t("fm.ui_no_reservations_found")}</p>}
          {(page.items.length>0 || pageNumber>1) && <footer>
            <span>{page.items.length ? (offset+1)+"–"+(offset+page.items.length)+" / "+page.totalCount : ""}</span>
            <button disabled={pageNumber<=1} aria-label={t("fm.ui_previous")} onClick={()=>update({page:pageNumber-1})}><ChevronLeft size={16}/></button>
            {pageNumber}
            <button disabled={pageNumber>=page.totalPages} aria-label={t("fm.ui_next")} onClick={()=>update({page:pageNumber+1})}><ChevronRight size={16}/></button>
          </footer>}
        </>}
    </section>
    {selected > 0 && facilityId ? <ManagerHandoverDialog key={facilityId+"-"+selected} reservationId={selected}
      close={()=>assign(null)} onSaved={message=>{assign(null);notify(message);setRefresh(n=>n+1);}}/> :
      rescheduling ? <RescheduleDialog item={rescheduling} en={en} close={()=>setRescheduling(null)}
        onSaved={message=>{setRescheduling(null);notify(message);setRefresh(n=>n+1);}}/> :
      modal==="dates" ? <ArrivalDates from={startFrom} to={startTo} t={t} close={close}
      apply={(from,to)=>{update({from,to});close();}}/> :
      modal && <Details assign={assign} reschedule={item=>{setModal(null);setRescheduling(item);}} item={modal} close={close} en={en} t={t}/>}
  </div>;
}
