import { formatCustomerUnitName } from "../domain/usecases/unitLocationMap";
import { Fragment, useId, useLayoutEffect, useRef, useState } from "react";
import { ArrowRightLeft, CalendarPlus, ChevronRight, DoorOpen, FileText, KeyRound, LayoutGrid, LogOut, MapPin, Package, Receipt, ScrollText, Share2, Snowflake, Stamp, TriangleAlert, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useModalDialog } from "../hooks/useModalDialog";
import { canAccessStorageAgreement } from "../domain/usecases/storageEntryAccess";
import { rentalModelCode } from "../domain/usecases/rentalModelCode";
import { useLanguage } from "../context/LanguageContext";
import UnitInformation from "./UnitInformation";
import CheckInPass from "./CheckInPass";
import RentalMapPanel from "./RentalMapPanel";
import "../styles/rental-workspace.css";
import { useStorageNames } from "../hooks/useStorageNames";

const rentAmount = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

function Overlay({ children, title, close, wheel = false }) {
  const ref = useRef(null);
  useModalDialog(ref);
  return <dialog ref={ref} className={wheel ? "mu-wheel" : "rental-action-dialog"} aria-label={title}
    data-lenis-prevent onCancel={e => { e.preventDefault(); close(); }}
    onClick={e => { if (e.target === ref.current) close(); }}>
    {children}
  </dialog>;
}

function ActionWheel({ actions, close, text, code }) {
  const filter = useId();
  const points = actions.map((_, i) => {
    const angle = i * 2 * Math.PI / actions.length;
    return { "--x": Math.sin(angle) * 35 + "%", "--y": -Math.cos(angle) * 35 + "%" };
  });
  return <Overlay wheel title={text("Thao tác","Actions") + " · " + code} close={close}>
    <svg width="0" height="0" aria-hidden="true"><filter id={filter}>
      <feGaussianBlur stdDeviation="8" />
      <feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9" />
    </filter></svg>
    <div aria-hidden="true" className="mu-blobs" style={{filter:"url(#" + filter + ")"}}>
      <i/>{points.map((p,i) => <i key={i} style={p}/>)}
    </div>
    <button type="button" className="mu-close" aria-label={text("Đóng","Close")} onClick={close}><X/>{code.replace(/^Gobox\d+-/i,"")}</button>
    {actions.map(({label, icon: Icon, run, danger, testId},i) =>
      <button type="button" key={label} style={points[i]} className={danger ? "mu-danger" : ""}
        data-testid={testId} onClick={() => { close(); run(); }}><Icon size={22}/>{label}</button>)}
  </Overlay>;
}

const visibleRows = 4;
const branch = u => u.facilityId || u.facilityName;

export default function RentalWorkspace({ units, unit, select, text, onAction, onRefresh, onMap, onRenew, onHandover, onContract }) {
  const names = useStorageNames();
  const { lang, formatDate } = useLanguage();
  const navigate = useNavigate();
  const [overlay, setOverlay] = useState(null);
  const close = () => setOverlay(null);
  const [pickedId, setPickedId] = useState(null);
  const highlightModel = pickedId === unit.id;
  function pickUnit(id) {
    setPickedId(id);
    select(id);
  }
  const rental = unit.rawRental;
  const sites = [...new Map(units.map(u => [branch(u),names.facility(u.facilityName)]))];
  const rows = units.filter(u => branch(u) === branch(unit));
  const panelId = useId();
  const tableRef = useRef(null);
  const selectedIndex = rows.findIndex(row => row.id === unit.id);
  // Reveal map and deep-link selections without scrolling the surrounding page.
  useLayoutEffect(() => {
    const pane = tableRef.current;
    const row = pane.querySelector('tr[data-selected="true"]');
    if (!row) return;
    const header = pane.querySelector("thead").offsetHeight;
    const top = row.offsetTop - header;
    const details = row.nextElementSibling;
    const bottom = details.offsetTop + details.offsetHeight - pane.clientHeight;
    if (top < pane.scrollTop) pane.scrollTop = top;
    else if (bottom > pane.scrollTop) pane.scrollTop = bottom;
  }, [unit.id, selectedIndex]);
  const access = rental.checkedInAt && canAccessStorageAgreement(rental);
  const actions = [];
  function add(icon, label, run, danger = false, testId) {
    actions.push({icon, label, run, danger, testId});
  }
  add(FileText,text("Hợp đồng","Agreement"), () => setOverlay("details"));
  add(Stamp,text("Văn bản hợp đồng","Contract document"), () => onContract(unit), false, "btn-view-contract");
  if (access) add(Share2,text("Chia sẻ","Share access"), () => onAction({kind:"share", unit}));
  if (rental.checkedInAt) add(ScrollText,text("Biên bản","Handover"), () => onHandover(unit), false, "btn-view-handover");
  const isPastEndDate = Boolean(unit.endDate && rental.facilityToday && unit.endDate < rental.facilityToday);
  const canRenew = Boolean(unit.endDate)
    && !["terminated", "move_out"].includes(unit.status)
    && !["defaulted", "expired"].includes(unit.rawStatus)
    && !isPastEndDate
    && unit.daysLeft <= 7;
  if (canRenew)
    add(CalendarPlus,text("Gia hạn","Renew"), () => onRenew(unit));
  if (unit.status === "overdue" && !canRenew)
    add(Receipt,text("Thanh toán","Pay invoice"), () => navigate("/customer/billing"));
  const changes = unit.status !== "terminated" && unit.rawStatus !== "defaulted" && unit.rawStatus !== "checkout_pending" && !unit.penaltyAmount;
  if (changes) add(ArrowRightLeft,text("Chuyển kho","Transfer"), () => onAction({kind:"transfer",unit}));
  add(TriangleAlert,text("Báo sự cố","Report issue"), () => navigate("/customer/support",{state:{agreementId:unit.agreementId,unitCode:unit.unitCode}}));
  if (changes && unit.status !== "pending") {
    if (unit.status === "upcoming") add(LogOut,text("Hủy đặt kho","Cancel rental"), () => rental.cancellableReservationId
      ? navigate("/customer/reservations/" + rental.cancellableReservationId)
      : navigate("/customer/support",{state:{agreementId:rental.agreementId,requestKind:"preStartCancellation"}}),true);
    else add(LogOut,text("Trả kho","Move out"), () => onAction({kind:"return",unit}),true);
  }
  const unitPanel = (
    <section className="mu-selected" id={panelId} aria-label={formatCustomerUnitName(unit.unitCode)}>
      {unit.status === "upcoming" && (
        <div className="mu-rate">{text("Nhận kho","Move-in")} <strong>{formatDate(rental.startDate)}</strong></div>
      )}
      <div className="mu-actions">
        <button type="button" aria-haspopup="dialog" aria-expanded={overlay === "menu"}
          className="mu-more unit-action-wave" onClick={() => setOverlay("menu")}>
          <LayoutGrid size={18} aria-hidden="true"/>
          {text("Quản lý kho", "Manage unit")}
          <ChevronRight size={18} aria-hidden="true"/>
        </button>
        {access && <>
          <button type="button" className="mu-pin" onClick={() => onAction({kind:"access",unit})}><KeyRound size={18}/>{text("Xem mã PIN","View PIN")}</button>
          <button type="button" className="mu-enter" onClick={() => navigate("/customer/storage-pass?agreementId=" + unit.agreementId)}><DoorOpen size={18}/>{text("Vào kho","Enter storage")}</button>
        </>}
        {rental.checkInReservationId && !rental.checkedInAt &&
          <CheckInPass key={rental.checkInReservationId} rental={rental} text={text} date={formatDate(rental.startDate)} onRefresh={onRefresh}/>}
      </div>
    </section>
  );
  return <>
    <div className="mu-sites">
      {sites.map(([id,name]) => {
        const group = units.filter(u => branch(u) === id);
        return <button key={id} type="button" aria-pressed={id === branch(unit)} onClick={() => {
          if (id !== branch(unit)) { setPickedId(null); select(group[0].id); }
        }}><MapPin size={17}/>{name}<b>{group.length}</b></button>;
      })}
    </div>
    <div className="mu-board">
      <div className="mu-left">
        <div className="mu-table" ref={tableRef} style={{ "--visible-rows": visibleRows }}
          data-lenis-prevent={rows.length > visibleRows ? "" : undefined}>
          <table aria-label={names.facility(unit.facilityName)}>
            <thead><tr><th>{text("Ô kho","Unit")}</th><th>{text("Ngày hết hạn","Rental ends")}</th>
              <th>{text("Trạng thái","Status")}</th><th>{text("Giá Thuê","Monthly rent")}</th><th>{text("Loại kho","Type")}</th><th>{text("Diện tích","Area")}</th><th/></tr></thead>
            <tbody>{rows.map(row => {
              const cold = rentalModelCode(row.rawRental).startsWith("FRZ-");
              const selected = row.id === unit.id;
              return <Fragment key={row.id}>
                <tr data-selected={selected}>
                  <td><button type="button" onClick={() => pickUnit(row.id)} aria-expanded={selected} aria-controls={selected ? panelId : undefined}>{formatCustomerUnitName(row.unitCode)}</button></td>
                  <td>{row.endDate ? formatDate(row.endDate) : "—"}</td>
                  <td><span className="mu-status" data-status={row.status}>{row.statusLabel}</span></td>
                  <td><strong className="mu-rent">{row.rawRental.monthlyRate != null ? rentAmount.format(row.rawRental.monthlyRate) + " VND" : "—"}</strong></td>
                  <td><span className={cold ? "mu-cold" : "mu-dry"}>{cold ? <Snowflake size={15}/> : <Package size={15}/>}
                    {cold ? text("Đông lạnh","Frozen") : text("Thường","Standard")}</span></td>
                  <td>{row.rawRental.areaM2 != null ? row.rawRental.areaM2 + " m²" : "—"}</td><td><ChevronRight size={16}/></td>
                </tr>
                {selected && <tr className="mu-detail-row"><td colSpan={7}>{unitPanel}</td></tr>}
              </Fragment>;
            })}
            {Array.from({ length: Math.max(0, visibleRows - rows.length) }, (_, i) => (
              <tr key={"empty-" + i} aria-hidden="true"><td colSpan={7}/></tr>
            ))}
            </tbody>
          </table>
        </div>
        <small className="mu-signature">
          © <span>GoBox.</span> {text("Bảo lưu mọi quyền.", "All rights reserved.")}
        </small>
      </div>
      <RentalMapPanel key={branch(unit)} {...{lang, text, unit, highlightModel}} select={pickUnit}
        units={rows} expand={() => onMap({ ...unit, highlightModel })}/>
    </div>
    {overlay === "menu" && <ActionWheel {...{actions,close,text}} code={formatCustomerUnitName(unit.unitCode)}/>}
    {overlay === "details" && <Overlay title={formatCustomerUnitName(unit.unitCode)} close={close}>
      <header className="rental-dialog-header"><h2>{text("Chi tiết kho & hợp đồng","Unit & agreement details")}</h2>
        <button type="button" aria-label={text("Đóng","Close")} onClick={close}><X/></button></header>
      <div className="rental-dialog-content"><UnitInformation rental={rental}/></div>
    </Overlay>}
  </>;
}
