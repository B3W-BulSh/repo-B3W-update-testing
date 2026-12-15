import { useSearchParams } from "react-router-dom";
import { useRef, useState } from "react";
import { CheckCircle2, ChevronRight, X } from "lucide-react";
import { staffOptionId } from "../domain/usecases/staffAssignment";
import { rentalModelCode } from "../domain/usecases/rentalModelCode";
import { useModalDialog } from "../hooks/useModalDialog";
import { models } from "./rentalModels";
import { GoodsSummary } from "./BookingGoods";
import ManagerPageHeader from "./ManagerPageHeader";

const dateKey = date => date.toLocaleDateString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" });
const displayDate = date => date?.slice(0, 10).split("-").reverse().join("/") || "—";

function StaffPicker({ item, staff, busy, onAssign, en, staffUnavailable }) {
  const current = String(item.assignedStaffId ?? "");
  const [value, setValue] = useState(current);
  const available = staff.some(person => staffOptionId(person) === value);
  if (staffUnavailable) return <small role="alert">{en ? "Staff unavailable" : "Không tải được nhân viên"}</small>;
  return <div className="fm-pick">
    <select aria-label={(en ? "Assign staff " : "Giao nhân viên ") + item.reservationCode}
      disabled={busy || (!current && !staff.length)} value={value} onChange={e => setValue(e.target.value)}>
      <option value="">{current ? (en ? "Unassign" : "Gỡ phân công") : !staff.length ?
        (en ? "No staff" : "Chưa có nhân viên") : (en ? "Assign staff" : "Giao nhân viên")}</option>
      {current && !staff.some(p => staffOptionId(p) === current) &&
        <option value={current}>{item.assignedStaffName || current}</option>}
      {staff.map(person => <option key={staffOptionId(person)} value={staffOptionId(person)}>
        {person.fullName || person.name || person.email}
      </option>)}
    </select>
    {value !== current && <button type="button" disabled={busy || (!!value && !available)}
      onClick={() => onAssign(item.reservationId, value)}>
      {value ? (en ? "Save" : "Lưu") : (en ? "Confirm removal" : "Xác nhận gỡ")}
    </button>}
  </div>;
}

function HandoverDialog({ item, close, message, action, options, onSwap }) {
  const dialog = useRef(null);
  useModalDialog(dialog);
  const { en, busy } = options;
  const [unit, setUnit] = useState("");
  const [reason, setReason] = useState("");
  const units = item.availableBackupUnits || [];
  const t = (vi, english) => en ? english : vi;
  return <dialog ref={dialog} className="fm-handover-dialog" aria-labelledby="handover-title" data-lenis-prevent
    onCancel={event => { event.preventDefault(); if (!busy) close(); }}
    onClick={event => { if (event.target === dialog.current && !busy) close(); }}>
    <div>
      <div className="fm-heading">
        <h2 id="handover-title">{t("Chi tiết bàn giao","Handover details")}</h2>
        <button type="button" disabled={busy} onClick={close} aria-label={t("Đóng","Close")}><X size={21}/></button>
      </div>
      <div className="fm-unit-summary">
        <img src={models[rentalModelCode(item)].image} alt="" />
        <div><h3>{item.assignedUnitCode || t("Chưa gán ô","No unit assigned")} · {item.unitTypeName}{item.expectedArrivalTime && <strong>{item.expectedArrivalTime}</strong>}</h3>
        <p>{item.reservationCode}</p></div>
      </div>
      <dl>
        <dt>{t("Khách hàng","Customer")}</dt><dd>{item.customerName}</dd>
        <dt>{t("Điện thoại","Phone")}</dt><dd>{item.customerPhone || "—"}</dd>
        {item.expectedArrivalTime && <><dt>{t("Giờ đến dự kiến","Expected arrival")}</dt><dd>{item.expectedArrivalTime}</dd></>}
        <dt>{t("Thời gian thuê","Rental period")}</dt><dd>{displayDate(item.startDate)} – {displayDate(item.endDate)}</dd>
      </dl>
      <GoodsSummary categories={item.goodsCategories} description={item.goodsDescription}/>
      <h3>{t("Nhân viên nhận kho","Assigned staff")}</h3>
      <StaffPicker key={item.assignedStaffId} item={item} {...options}/>
      {action === "staff" && message}
      <h3>{item.assignedUnitId ? t("Đổi ô kho","Change unit") : t("Gán ô kho","Assign unit")}</h3>
      {units.length ? <>
        <select aria-label={t("Ô kho thay thế","Replacement unit")} disabled={busy} value={unit} onChange={e=>setUnit(e.target.value)}>
          <option value="">{t("Chọn ô kho","Choose unit")}</option>
          {units.map(u => <option key={u.unitId} value={u.unitId}>{u.unitCode} · {u.unitTypeName}</option>)}
        </select>
        {unit && <><input disabled={busy} value={reason} onChange={e=>setReason(e.target.value)}
          aria-label={t("Lý do","Reason")} placeholder={t("Lý do (tùy chọn)","Reason (optional)")}/>
          <button className="fm-confirm" type="button" disabled={busy} onClick={()=>onSwap(item,{storageUnitId:unit,reason})}>
            {t("Xác nhận chọn ô","Confirm unit")}
          </button></>}
      </> : <p>{t("Chưa có ô khác để chọn.","No other units listed.")}</p>}
      {action === "unit" && message}
    </div>
  </dialog>;
}

export default function ManagerHandovers({ bookings, now, en, loading, updatedAt, refresh, unavailable,
  staff, staffUnavailable, busy, notice, error, onAssign, onSwap }) {
  const [action, setAction] = useState(null);
  const [params, setParams] = useSearchParams();
  const selected = Number(params.get("reservation"));
  const setSelected = id => setParams(id ? { reservation: String(id) } : {}, { replace: true });
  const active = bookings.find(b => b.reservationId === selected);
  const today = dateKey(new Date(now));
  const tomorrow = dateKey(new Date(now + 86400000));
  const days = new Map();
  for (const item of bookings) {
    const key = item.startDate.slice(0,10);
    if (!days.has(key)) days.set(key, []);
    days.get(key).push(item);
  }
  const options = { en, staff, staffUnavailable, busy, onAssign: (id, value) => { setAction("staff"); onAssign(id, value); } };
  const t = (vi, english) => en ? english : vi;
  const message = error ? <div role="alert">{error}</div> : notice && (
    <div className="fm-handover-success" role="status">
      <CheckCircle2 size={21} aria-hidden="true" />
      <span>{notice}</span>
    </div>
  );
  return <>
    <ManagerPageHeader title={t("Chờ bàn giao","Pending handovers")} en={en} refresh={refresh} loading={loading || busy} updatedAt={updatedAt}/>
    <section id="fm-handover" aria-label={t("Lịch nhận kho","Check-ins")}>
      {unavailable ? <p role="alert">{t("Không tải được lịch nhận kho.","Could not load check-ins.")}</p> :
        !bookings.length && <p>{t("Chưa có đơn chờ bàn giao.","No pending handovers.")}</p>}
      {[...days.keys()].sort().map(day => {
        const items = days.get(day);
        const label = day < today ? t("Đã qua ngày nhận","Past arrival date") : day === today ? t("Hôm nay","Today") :
          day === tomorrow ? t("Ngày mai","Tomorrow") : new Date(day).toLocaleDateString(en?"en-GB":"vi-VN",{weekday:"long",timeZone:"Asia/Ho_Chi_Minh"});
        return <section key={day} className="fm-day">
          <h2><time dateTime={day}>{label} · {displayDate(day)}</time>
            <small>{items.length} {t("đơn",items.length === 1 ? "booking" : "bookings")}</small>
          </h2>
          {items.map(item => <button key={item.reservationId} className="fm-order fm-open" type="button" onClick={()=>{ setAction(null); setSelected(item.reservationId); }} aria-haspopup="dialog">
              <img src={models[rentalModelCode(item)].image} alt="" />
              <span>
                {item.assignedUnitId
                  ? <strong>{item.assignedUnitCode || "—"}</strong>
                  : <span className="fm-assignment" data-state="missing">{t("Chưa gán ô kho","No unit assigned")}</span>}
                {item.unitTypeName}{item.expectedArrivalTime && <strong>{item.expectedArrivalTime}</strong>}
              </span>
              <span><strong>{item.customerName}</strong>{item.customerPhone || "—"}</span>
              <span className="fm-staff-status">
                <span className="fm-assignment" data-state={item.assignedStaffId ? "assigned" : "waiting"}>
                  {item.assignedStaffId ? t("Đã phân công","Assigned") : t("Chưa phân công","Unassigned")}
                </span>
                {item.assignedStaffId ? item.assignedStaffName : null}
              </span>
              <ChevronRight size={18}/>
            </button>)}
        </section>;
      })}
      {active && <HandoverDialog key={active.reservationId + "-" + active.assignedUnitId} item={active}
        close={()=>setSelected(null)} options={options} message={message} action={action}
        onSwap={(item, draft) => { setAction("unit"); onSwap(item, draft); }}/>}
    </section>
  </>;
}
