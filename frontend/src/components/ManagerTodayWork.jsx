import ManagerHandoverDialog from "./ManagerHandovers";
import MaintenanceDetails from "./MaintenanceDetails";
import AssignTaskDialog from "./AssignTaskDialog";
import { useModalDialog } from "../hooks/useModalDialog";
import { useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowUpRight, Info, Plus, Search, UserRoundPlus } from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import managerService from "../api/managerCoreService";
import { localDay, isUnassigned, workForDay, workStates, workTypes } from "../domain/usecases/managerWork";

const board = "/manager/dashboard?tab=tasks";
export function TodaySummary({ items }) {
  const { t } = useLanguage();
  return <section>
    <div className="fm-heading"><h2>{t("work.title")}</h2><Link to={board}>{t("work.board")} <ArrowUpRight size={14}/></Link></div>
    {!items ? <p role="alert">{t("work.failed")}</p> : <>
      {workTypes.map((type, i) => {
        const count = items.filter(w => w.type === type).length;
        return (i < 4 || count > 0) && <Link key={type} to={board + "&type=" + type}>{t("work."+type)}<b>{count}</b></Link>;
      })}
      <div className="flex flex-wrap gap-2 py-2 text-xs font-semibold">
        <Link className="rounded-full border px-2 py-1 hover:underline" to={board + "&assignment=unassigned"}>
          {t("work.none")} · {items.filter(isUnassigned).length}
        </Link>
        {workStates.map(state => <Link key={state} className="rounded-full border px-2 py-1 hover:underline"
          to={board + "&state=" + state}>{t("work."+state)} · {items.filter(w => w.state === state).length}</Link>)}
      </div>
      <small>{t("work.note")}</small>
    </>}
  </section>;
}

const field = "rounded-lg border bg-white px-3 py-2 min-w-0";
function CancelTaskDialog({ task, facilityId, close, onSaved }) {
  const { t } = useLanguage();
  const dialog = useRef(null);
  useModalDialog(dialog);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function submit(event) {
    event.preventDefault();
    if (busy || !reason.trim()) return;
    setBusy(true);
    setFailed(false);
    try {
      await managerService.cancelStaffTask(facilityId, task.id, reason.trim());
    } catch {
      setFailed(true);
      setBusy(false);
      return;
    }
    onSaved();
  }

  return <dialog ref={dialog} className="fm-handover-dialog" aria-labelledby="cancel-task-title" data-lenis-prevent
    onCancel={e=>{ e.preventDefault(); if (!busy) close(); }}>
    <div>
      <h2 id="cancel-task-title">{t("work.cancelTask")}</h2>
      <p className="mt-3"><strong>{task.title}</strong> · {task.assignee || t("work.none")}</p>
      <p className="my-3">{t("work.cancelPrompt")}</p>
      <form onSubmit={submit}>
        <label className="grid gap-2 font-semibold">{t("work.cancelReason")}
          <textarea required rows={3} maxLength={500} disabled={busy} value={reason}
            onChange={e=>setReason(e.target.value)} className="rounded-xl border p-3 font-normal"/>
        </label>
        {failed && <p role="alert">{t("work.cancelFailed")}</p>}
        <div className="mt-4 flex flex-wrap justify-end gap-3">
          <button type="button" className="px-3 py-2" disabled={busy} onClick={close}>{t("work.keep")}</button>
          <button type="submit" className="fm-confirm" disabled={busy || !reason.trim()}>{t("work.confirmCancel")}</button>
        </div>
      </form>
    </div>
  </dialog>;
}

export default function ManagerTodayWork({ schedule, now, staff, facilityId, refresh }) {
  const { t, lang } = useLanguage();
  const [params, setParams] = useSearchParams();
  const [assigning, setAssigning] = useState(false);
  const [search, setSearch] = useState("");
  const [selected, select] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const [notice, notify] = useState("");
  const today = localDay(now);
  const day = params.get("day") || today;
  const items = workForDay(schedule, now, day);
  if (!items) return <p role="alert">{t("work.failed")}</p>;
  function filter(key, value) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    setParams(next, { replace: true });
  }
  const list = items.filter(w => ["type","state"].every(k => !params.get(k) || w[k] === params.get(k))
    && (params.get("assignment") !== "unassigned" || isUnassigned(w))
    && [w.title, w.assignee, t("work."+w.type)].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
  return <>
    <div className="fm-heading fm-board-title">
      <div className="flex items-center gap-2">
        <h1>{t("work.board")}</h1>
        <button type="button" aria-label={t("work.info")} popoverTarget="fm-work-help"><Info size={18}/></button>
        <p popover="auto" id="fm-work-help">{t("work.note")} {t("work.hint")}</p>
      </div>
      <button className="fm-assign fm-new-task" type="button" aria-haspopup="dialog" disabled={!staff}
        onClick={()=>{notify("");setAssigning(true);}}><Plus size={17}/>{t("work.assign")}</button>
    </div>
    {assigning && <AssignTaskDialog {...{staff, facilityId, today, now}} closing={schedule.closingTime}
      close={()=>setAssigning(false)} onSaved={()=>{ setAssigning(false); notify(t("work.ok")); refresh(); }}/>}
    <section id="fm-details" className="fm-work-board text-sm" aria-label={t("work.board")}>
    {!staff && <p role="alert">{t("work.staffError")}</p>}
    <div className="fm-task-filters flex flex-wrap gap-2">
      <input type="date" className={field} value={day} onChange={e=>filter("day", e.target.value)} aria-label={t("work.day")}/>
      {[["type",workTypes],["state",workStates]].map(([key, options]) =>
        <select key={key} className={field} value={params.get(key)||""} onChange={e=>filter(key,e.target.value)} aria-label={t(key==="type"?"work.type":"work.status")}>
          <option value="">{t(key==="type"?"work.type":"work.status")} · {t("work.all")}</option>
          {options.map(k=><option key={k} value={k}>{t("work."+k)}</option>)}
        </select>)}
      <select className={field} aria-label={t("work.responsible")} value={params.get("assignment") || ""}
        onChange={e=>filter("assignment",e.target.value)}>
        <option value="">{t("work.responsible")} · {t("work.all")}</option>
        <option value="unassigned">{t("work.none")}</option>
      </select>
      <label className="fm-task-search"><Search size={17}/><input type="search" className={field+" grow"} placeholder={t("work.search")} aria-label={t("work.search")} value={search} onChange={e=>setSearch(e.target.value)}/></label>
    </div>
    {notice && <p className="py-2 font-semibold" role="status">{notice}</p>}
    {!!list.length && <div className="fm-work-row fm-work-columns gap-3">
      <span>{t("work.task")}</span><span>{t("work.responsible")}</span>
      <span>{t("work.status")}</span><span>{t("work.actions")}</span>
    </div>}
    {!list.length && <p className="py-6 text-center">{t("work.empty")}</p>}
    {list.map(w => {
      const url = { return: "/manager/expiring-contracts?agreementNo="+encodeURIComponent(w.title), ticket: "/manager/tickets?q="+encodeURIComponent(w.title.split(" · ")[0]) }[w.source];
      return <article className="fm-work-row items-center gap-3 border-b py-4" key={w.source+w.id}>
        <div className="min-w-0 break-words"><strong>{w.urgent && t("work.urgent")+" · "}{t("work."+w.type)}</strong>
          <div>{url ? <Link className="underline" to={url}>{w.title} ↗</Link> : w.title}</div><MaintenanceDetails task={w}/></div>
        <span>{w.assignee || t("work.none")}</span>
        <div className="fm-work-state"><strong className={w.state==="overdue"?"text-[#a33229]":"text-[#295f56]"}>{t("work."+w.state)} {w.status==="blocked" && "· "+t("work.blocked")}</strong>
          <div>{t("work.due")} · {new Date(w.dueAt).toLocaleString(lang==="en"?"en-GB":"vi-VN",{dateStyle:"short",timeStyle:"short",timeZone:"Asia/Ho_Chi_Minh"})}</div></div>
        {w.canCancel && <button type="button" className="rounded-xl border border-current px-3 py-2 font-semibold text-[var(--ct-accent)]"
          aria-haspopup="dialog" onClick={()=>{ notify(""); setCancelling(w); }}>{t("work.cancelTask")}</button>}
        {w.source === "reservation" && <button type="button" className="fm-assign" aria-haspopup="dialog"
          onClick={() => { notify(""); select(w.id); }}><UserRoundPlus size={16}/>{t("fm.ui_assign_staff")}</button>}
      </article>;
    })}
    {cancelling && <CancelTaskDialog task={cancelling} facilityId={facilityId} close={()=>setCancelling(null)}
      onSaved={()=>{ setCancelling(null); notify(t("work.cancelled")+" · "+cancelling.title); refresh(); }}/>}
    {selected && <ManagerHandoverDialog reservationId={selected} close={()=>select(null)}
      onSaved={message => { select(null); notify(message); refresh(); }}/>}
    </section>
  </>;
}
