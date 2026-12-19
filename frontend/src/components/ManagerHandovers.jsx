import { managerUnitType } from "../locales/manager";
import ManagerUnitMap from "./ManagerUnitMap";
import { useLanguage } from "../context/LanguageContext";
import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { staffOptionId } from "../domain/usecases/staffAssignment";
import { rentalModelCode } from "../domain/usecases/rentalModelCode";
import { useModalDialog } from "../hooks/useModalDialog";
import { models } from "./rentalModels";
import { GoodsSummary } from "./BookingGoods";
import managerService from "../api/managerCoreService";
import { useManagerFacility } from "../context/ManagerFacilityContext";
import { parseStaffSelection } from "../domain/usecases/staffAssignment";
import { loadFacilityUnits } from "../api/loadFacilityUnits";
import { useStorageNames } from "../hooks/useStorageNames";

const rows = result => result.value?.items ?? result.value ?? [];


const displayDate = date => date?.slice(0, 10).split("-").reverse().join("/") || "—";

function StaffPicker({ item, staff, busy, onAssign, staffUnavailable }) {
  const { t } = useLanguage();
  const current = String(item.assignedStaffId ?? "");
  const [value, setValue] = useState(current);
  const available = staff.some(person => staffOptionId(person) === value);
  if (staffUnavailable) return <small role="alert">{t("fm.ui_staff_unavailable")}</small>;
  return <div className="fm-pick">
    <select aria-label={(t("fm.ui_assign_staff")+" ") + item.reservationCode}
      disabled={busy || (!current && !staff.length)} value={value} onChange={e => setValue(e.target.value)}>
      <option value="">{current ? (t("fm.ui_unassign")) : !staff.length ?
        (t("fm.ui_no_staff")) : (t("fm.ui_assign_staff"))}</option>
      {current && !staff.some(p => staffOptionId(p) === current) &&
        <option value={current}>{item.assignedStaffName || current}</option>}
      {staff.map(person => <option key={staffOptionId(person)} value={staffOptionId(person)}>
        {person.fullName || person.name || person.email}
      </option>)}
    </select>
    {value !== current && <button type="button" disabled={busy || (!!value && !available)}
      onClick={() => onAssign(item.reservationId, value)}>
      {value ? (t("fm.ui_save")) : (t("fm.ui_confirm_removal"))}
    </button>}
  </div>;
}

function SwapDialog({ item, facility, units, close, busy, error, submit }) {
  const { t, lang } = useLanguage();
  const dialog = useRef(null);
  useModalDialog(dialog);
  const [unit, setUnit] = useState("");
  const [reason, setReason] = useState("");
  const eligible = new Set(item.availableBackupUnits.filter(u => u.unitTypeId === item.unitTypeId &&
    u.physicalStatus === "available" && u.unitId !== item.assignedUnitId).map(u => u.unitId));
  const choices = units?.filter(u => eligible.has(u.id)) ?? [];
  function choose(id) {
    if (!busy && eligible.has(id)) setUnit(id);
  }
  return <dialog ref={dialog} className="fm-handover-dialog fm-swap" aria-labelledby="swap-title" data-lenis-prevent
    onCancel={e => { e.preventDefault(); if (!busy) close(); }}
    onClick={e => { if (e.target === dialog.current && !busy) close(); }}>
    <div>
      <div className="fm-heading">
        <h2 id="swap-title">{t(item.assignedUnitId ? "fm.ui_change_unit" : "fm.ui_assign_unit")} · {item.reservationCode}</h2>
        <button type="button" disabled={busy} onClick={close} aria-label={t("fm.ui_close")}><X size={21}/></button>
      </div>
      <p className="my-2">{item.assignedUnitCode} · {managerUnitType(item.unitTypeName, lang)} — {t("work.change")}</p>
      {!units ? <p role="alert">{t("work.swapError")}</p> : !choices.length ? <p>{t("fm.ui_no_other_units_listed")}</p> :
        <ManagerUnitMap units={units} facility={facility} lang={lang} eligibleIds={eligible} selectedId={unit}
          select={choose} statusNames={{}}/>}
      {error && <p role="alert">{error}</p>}
      <div className="fm-swap-controls">
        <button type="button" onClick={close} disabled={busy}>← {lang === "vi" ? "Quay lại" : "Back"}</button>
        <output aria-live="polite">{t("work.unit")} · {choices.find(u => u.id === unit)?.unitCode || "—"}</output>
        <input disabled={busy} value={reason} onChange={e=>setReason(e.target.value)}
          aria-label={t("fm.ui_reason")} placeholder={t("fm.ui_reason_optional")}/>
        <button className="fm-confirm" type="button" disabled={busy || !eligible.has(unit)}
          onClick={()=>submit(item,{storageUnitId:unit,reason})}>{t("fm.ui_confirm_unit")}</button>
      </div>
    </div>
  </dialog>;
}

export default function ManagerHandoverDialog({ reservationId, close, onSaved }) {
  const names = useStorageNames();
  const dialog = useRef(null);
  useModalDialog(dialog);
  const { facilityId, activeFacility } = useManagerFacility();
  const { t, lang } = useLanguage();
  const [swapping, setSwapping] = useState(false);
  const [revision, reload] = useState(0);
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState("");
  const refresh = () => reload(n => n + 1);

  useEffect(() => {
    let current = true;
    Promise.allSettled([
      managerService.getFacilityCheckIns(facilityId, { status: "confirmed" }),
      managerService.getFacilityStaff(facilityId, { pageSize: 100 }),
      loadFacilityUnits(facilityId),
    ]).then(([orders, staff, units]) => {
      if (current) setData({ item: rows(orders).find(row=>row.reservationId === reservationId),
        unavailable: orders.status === "rejected", staffUnavailable: staff.status === "rejected",
        staff: rows(staff).filter(p => (!p.assignmentRole || p.assignmentRole === "facility_staff") && (p.employmentStatus ?? p.status ?? "active") === "active"), units: units.value });
    });
    return () => { current = false; };
  }, [facilityId, reservationId, revision]);

  async function save(action, fallback) {
    if (busy) return;
    setBusy(true);
    fail("");
    try { onSaved(await action()); }
    catch (err) { fail(err.message || t(fallback)); }
    finally { setBusy(false); }
  }

  function onAssign(id, value) {
    const selection = parseStaffSelection(value);
    if (!selection.ok) return fail(t("work.invalid"));
    return save(async () => {
      const result = await managerService.assignCheckInStaff(id, { staffUserId: selection.staffUserId });
      return result.assignedStaffName ? t("work.ok")+" "+result.assignedStaffName : t("work.unassign");
    }, "work.error");
  }

  function onSwap(item, draft) {
    const storageUnitId = Number(draft.storageUnitId);
    if (!item.availableBackupUnits?.some(u => u.unitId === storageUnitId)) return fail(t("work.swapError"));
    return save(async () => {
      const res = await managerService.assignReservationUnit(item.reservationId, {
        storageUnitId, reason: draft.reason.trim() || t("work.handover"),
      });
      return [t("work.swap"), res.oldUnitCode || "—", "→", res.newUnitCode, res.customerNotifiedByEmail && t("work.mail")].filter(Boolean).join(" ");
    }, "work.swapError");
  }
  const item = data?.item;
  const units = item?.availableBackupUnits || [];
  return <>
  <dialog ref={dialog} className="fm-handover-dialog" aria-labelledby="handover-title" data-lenis-prevent
    onCancel={event => { event.preventDefault(); if (!busy) close(); }}
    onClick={event => { if (event.target === dialog.current && !busy) close(); }}>
    <div>
      <div className="fm-heading">
        <h2 id="handover-title">{t("work.handover")}</h2>
        <button type="button" disabled={busy} onClick={close} aria-label={t("fm.ui_close")}><X size={21}/></button>
      </div>
      {!data ? <p role="status">{t("common.loading")}</p> : !item ? <>
        <p role="alert">{t(data.unavailable ? "fm.ui_could_not_load_check_ins" : "fm.ui_no_pending_handovers")}</p>
        <button type="button" onClick={() => { setData(null); refresh(); }}>{t("common.retry")}</button>
      </> : <>
      <div className="fm-unit-summary">
        <img src={models[rentalModelCode(item)].image} alt="" />
        <div><h3>{item.assignedUnitCode || t("fm.ui_no_unit_assigned")} · {managerUnitType(item.unitTypeName, lang)}</h3>
        <p>{item.reservationCode}</p></div>
      </div>
      <dl>
        <dt>{t("work.facility")}</dt><dd>{names.facility(activeFacility?.name)}</dd>
        <dt>{t("work.unit")}</dt><dd>{item.assignedUnitCode || "—"}</dd>
        <dt>{t("work.owner")}</dt><dd>{item.assignedStaffName || t("work.none")}</dd>
        <dt>{t("fm.ui_customer")}</dt><dd>{item.customerName}</dd>
        <dt>{t("fm.ui_phone")}</dt><dd>{item.customerPhone || "—"}</dd>
        {item.expectedArrivalTime && <><dt>{t("fm.ui_expected_arrival")}</dt><dd>{item.expectedArrivalTime}</dd></>}
        <dt>{t("fm.ui_rental_period")}</dt><dd>{displayDate(item.startDate)} – {displayDate(item.endDate)}</dd>
      </dl>
      <GoodsSummary categories={item.goodsCategories} description={item.goodsDescription}/>
      <h3>{t("fm.ui_assigned_staff")}</h3>
      <StaffPicker key={item.assignedStaffId} item={item} staff={data.staff} staffUnavailable={data.staffUnavailable} busy={busy} onAssign={onAssign}/>
      {!swapping && error && <p role="alert">{error}</p>}
      {units.length ? <button className="fm-change" type="button" disabled={busy}
        onClick={()=>{ fail(""); setSwapping(true); }}>{t(item.assignedUnitId ? "fm.ui_change_unit" : "fm.ui_assign_unit")} →</button>
        : <p>{t("fm.ui_no_other_units_listed")}</p>}

      </>}
    </div>
  </dialog>
      {swapping && <SwapDialog item={item} units={data.units} facility={names.facility(activeFacility?.name)}
        close={()=>{ fail(""); setSwapping(false); }} error={error} busy={busy} submit={onSwap}/>}
  </>;
}
