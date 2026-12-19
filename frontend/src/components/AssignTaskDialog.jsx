import { useEffect, useRef, useState } from "react";
import { ClipboardList, Clock3, Wrench, X } from "lucide-react";
import { useModalDialog } from "../hooks/useModalDialog";
import { useManagerFacility } from "../context/ManagerFacilityContext";
import { useLanguage } from "../context/LanguageContext";
import { loadFacilityUnits } from "../api/loadFacilityUnits";
import managerService from "../api/managerCoreService";
import { workDeadline } from "../domain/usecases/managerWork";
import { useStorageNames } from "../hooks/useStorageNames";

function MaintenanceFields({ facilityId }) {
  const { t } = useLanguage();
  const [location, setLocation] = useState("");
  const [units, setUnits] = useState([]);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let live = true;
    loadFacilityUnits(facilityId).then(list => { if (live) setUnits(list); })
      .catch(() => { if (live) setUnits(null); });
    return () => { live = false; };
  }, [facilityId, retry]);
  return <>
    <label className="grid gap-1">{t("maintenance.location")}
      <select required name="location" value={location} onChange={e=>setLocation(e.target.value)}>
        <option value="">{t("work.pickLocation")}</option>
        <option value="area">{t("maintenance.area")}</option>
        {units?.map(u=><option key={u.id} value={u.id}>{t("maintenance.unit")} · {u.unitCode}</option>)}
      </select>
      {!units && <span role="alert">{t("maintenance.failed")} <button type="button" onClick={()=>setRetry(n=>n+1)}>{t("common.retry")}</button></span>}
      {location === "area" && <input required pattern=".*\S.*" name="area" maxLength={255}
        aria-label={t("maintenance.areaName")} placeholder={t("maintenance.areaName")}/>}
    </label>
    <label className="grid content-start gap-1">{t("maintenance.category")}
      <select required name="category">
        <option value="">{t("work.pickCategory")}</option>
        {["door","lock","electrical","cooling","plumbing","fire_safety","other"].map(k=>
          <option key={k} value={k}>{t("maintenance."+k)}</option>)}
      </select>
    </label>
  </>;
}

export default function AssignTaskDialog({ staff, facilityId, closing, onSaved, close, today, now }) {
  const names = useStorageNames();
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [type, setType] = useState("maintenance");
  const dialog = useRef(null);
  useModalDialog(dialog);
  const { activeFacility } = useManagerFacility();
  const [description, setDescription] = useState("");
  const [date, setDate] = useState(today);
  const deadline = workDeadline(date || today, closing, now);
  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const title = values.get("title").trim();
    if (!title || busy) return;
    setBusy(true);
    setMessage("");
    try {
      await managerService.createStaffTask(facilityId, {
        internalOnly: true, assignedEmployeeId: Number(values.get("staff")), title, taskType: type,
        ...(type === "maintenance" && {
          maintenanceUnitId: values.get("area") == null ? Number(values.get("location")) : null,
          maintenanceLocation: values.get("area")?.trim(),
          maintenanceCategory: values.get("category"),
          maintenanceDescription: values.get("description").trim(),
        }),
        dueAt: workDeadline(date, closing, Date.now()),
      });
    } catch (error) {
      setMessage(error.message || t("work.error"));
      setBusy(false);
      return;
    }
    onSaved();
  }

  return <dialog ref={dialog} className="fm-task-dialog" aria-labelledby="assignment-title" data-lenis-prevent
    onCancel={event=>{event.preventDefault(); if (!busy) close();}}>
    <form onSubmit={submit}>
      <header>
        <div><h2 id="assignment-title">{t("work.create")}</h2><p>{names.facility(activeFacility?.name)}</p></div>
        <button type="button" disabled={busy} onClick={close} aria-label={t("common.close")}><X size={19}/></button>
      </header>
      <div className="fm-task-fields">
        <fieldset className="fm-task-types">
          <legend>{t("work.type")}</legend>
          {["maintenance","other"].map((key,index)=>{
            const Icon = index ? ClipboardList : Wrench;
            return <label key={key}>
              <input type="radio" className="sr-only" name="type" value={key} checked={type===key} onChange={()=>setType(key)}/>
              <Icon size={18}/>{t("work."+key)}
            </label>;
          })}
        </fieldset>
        <label className="fm-wide">{t("work.taskTitle")}
          <input required name="title" maxLength={255} pattern=".*\S.*" placeholder={t("work.name")}/>
        </label>
        {type==="maintenance" && <MaintenanceFields facilityId={facilityId}/>}
        <label>{t("work.owner")}
          <select required name="staff" defaultValue="">
            <option value="">{t(staff.length ? "work.pickStaff" : "work.noStaff")}</option>
            {staff.map(p=><option key={p.employeeId ?? p.userId} value={p.employeeId ?? p.userId}>{p.fullName}</option>)}
          </select>
        </label>
        <label>{t("work.day")}
          <input required type="date" min={today} value={date} onChange={e=>setDate(e.target.value)}/>
        </label>
        {type==="maintenance" && <label className="fm-wide">{t("maintenance.description")}
          <textarea required name="description" rows={3} minLength={10} maxLength={500} value={description}
            placeholder={t("maintenance.hint")} onChange={e=>{
              setDescription(e.target.value);
              e.target.setCustomValidity(e.target.value.trim().length < 10 ? t("maintenance.hint") : "");
            }}/>
          <small>{description.length}/500</small>
        </label>}
      </div>
      {message && <p role="alert">{message}</p>}
      <footer>
        <span><Clock3 size={16}/>{t("work.due")} · {date ? deadline.slice(11,16)+" · "+deadline.slice(0,10).split("-").reverse().join("/") : "—"}</span>
        <button type="button" disabled={busy} onClick={close}>{t("common.cancel")}</button>
        <button type="submit" disabled={busy || !staff.length}>{t(busy ? "common.loading" : "work.assign")}</button>
      </footer>
    </form>
  </dialog>;
}
