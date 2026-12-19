import { useManagerText } from "../hooks/useManagerText";
import { useEffect, useState, useRef, useCallback } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ArrowUpRight, ArrowRightLeft, Bell, CheckCircle2, ChevronRight, Map, Search, X, Warehouse } from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import { useStorageNames } from "../hooks/useStorageNames";
import { useManagerFacility } from "../context/ManagerFacilityContext";
import { useModalDialog } from "../hooks/useModalDialog";
import ManagerPageHeader from "../components/ManagerPageHeader";
import { models } from "../components/rentalModels";
import { rentalModelCode } from "../domain/usecases/rentalModelCode";
import { transferGroups, transferStates, transferDirections, hasTransferActions,
  transferDirection, matchesTransfer, compareTransfers } from "../domain/usecases/managerTransfers";
import managerService from "../api/managerCoreService";
import { DECISION_STATUS } from "../constants/managerConstants";
import "../styles/manager-transfers.css";

const day = value => value?.slice(0,10).split("-").reverse().join("/") || "—";
const amount = value => value == null ? "—" : Number(value).toLocaleString("vi-VN",{signDisplay:"exceptZero"}) + " ₫";
const timestamp = value => new Date(value).toLocaleString("en-GB", {
  timeZone:"Asia/Ho_Chi_Minh", dateStyle:"short", timeStyle:"short",
});

function playNotificationChime() {
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.12); // A5
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.4);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => ctx.close();
    osc.start();
    osc.stop(ctx.currentTime + 0.45);
  } catch {
    // Ignore audio permission limitations
  }
}

function Status({ status, t }) {
  const [,vi,en] = transferStates[status] || [];
  return <span className="tr-state" data-status={status}>{vi ? t(vi,en) : status || "—"}</span>;
}

function Unit({ unit, code, type, caption, t }) {
  const names = useStorageNames();
  const name = unit?.unitTypeName || type;
  const model = unit?.unitTypeCode || name ? models[rentalModelCode(unit || {unitTypeName:name,unitCode:code})] : null;
  return <span className="tr-unit">
    {caption && <small>{caption}</small>}
    {model ? <img key={model.image} src={model.image} alt="" loading="lazy"/> : <Warehouse size={32} aria-hidden/>}
    <span><strong>{code || t("fm.action.unassigned_transferrequests")}</strong>{name && <small>{names.unitType(name)}</small>}</span>
  </span>;
}

function Journey({ item, units, target, detail, t }) {
  const source = units.find(u=>u.id === item.fromUnitId || u.unitCode === item.fromUnitCode);
  const destination = target || units.find(u=>u.id === item.toUnitId);
  return <span className="tr-journey">
    <Unit unit={source} code={item.fromUnitCode || "#"+item.fromUnitId} t={t}
      caption={detail && t("fm.action.from")}/>
    <ArrowRight className="tr-arrow" size={detail ? 28 : 20} aria-hidden/>
    <Unit unit={destination} code={target?.unitCode || item.toUnitCode} type={item.requestedUnitTypeName}
      t={t} caption={detail && t("fm.action.to")}/>
  </span>;
}

function TransferDialog({ item, units, direction, facility, options, autoPick, draft, change, busy, decide, close, error, t }) {
  const names = useStorageNames();
  const ref = useRef(null);
  useModalDialog(ref);
  const incoming = direction === "incoming";
  const editable = hasTransferActions(item.status) && !incoming;
  const target = editable && options.find(u=>String(u.id) === draft.targetUnitId);
  const needPick = !item.toUnitCode && !target && !autoPick;
  const suggested = item.toUnitCode ? t("fm.action.keep_suggestion")+" ("+item.toUnitCode+")"
    : autoPick ? t("fm.action.automatic_selection")
    : options.length ? t("fm.action.select_unit") : t("fm.action.no_matching_units_available");
  return <dialog ref={ref} className="fm-handover-dialog tr-dialog" aria-labelledby="tr-title" data-lenis-prevent
    onCancel={e=>{e.preventDefault(); if (!busy) close();}}
    onClick={e=>{if(e.target === ref.current && !busy) close();}}>
    <div>
      <div className="fm-heading">
        <h2 id="tr-title">{t("fm.action.transfer_details")}</h2>
        <button disabled={busy} onClick={close} aria-label={t("fm.action.close")}><X size={19}/></button>
      </div>
      <div className="tr-sub"><span>#{item.id} · {t(...transferDirections[direction])}</span><Status status={item.status} t={t}/></div>
      <Journey item={item} units={units} target={target} detail t={t}/>
      <div className="tr-data">
        <dl>
          <dt>{t("fm.action.customer")}</dt><dd>{item.customerName || "—"}</dd>
          <dt>{t("fm.action.phone")}</dt><dd>{item.customerPhone || "—"}</dd>
          <dt>{t("fm.action.agreement")}</dt><dd>{item.agreementId && !incoming ?
            <Link target="_blank" rel="noopener" to={"/manager/agreements/"+item.agreementId}>{item.agreementNo || "#"+item.agreementId} <ArrowUpRight size={14}/></Link> : item.agreementNo || "—"}</dd>
          {item.createdAt && <><dt>{t("fm.action.created_transferrequests")}</dt><dd>{timestamp(item.createdAt)}</dd></>}
        </dl>
        <dl>
          <dt>{t("fm.action.destination")}</dt><dd>{facility}</dd>
          <dt>{t("fm.action.move_out_transferrequests")}</dt><dd>{day(item.moveOutDate)}</dd>
          <dt>{t("fm.action.move_in")}</dt><dd>{day(item.moveInDate)}</dd>
          {item.requestedEffectiveDate && !item.moveOutDate && <><dt>{t("fm.action.requested_date")}</dt><dd>{day(item.requestedEffectiveDate)}</dd></>}
          <dt>{t("fm.action.reschedules")}</dt><dd>{item.rescheduleCount ?? "—"}</dd>
        </dl>
      </div>
      <dl className="tr-cost">
        <dt>{t("fm.action.rent_difference")}</dt><dd>{amount(item.diffRentAmount)}</dd>
        <dt>{t("fm.action.deposit_difference")}</dt><dd>{amount(item.diffDepositAmount)}</dd>
      </dl>
      <h3>{t("fm.action.reason_and_notes")}</h3>
      <p>{item.reason || t("fm.action.not_specified")}</p>
      {item.reviewNotes && <p>{item.reviewNotes}</p>}
      {item.reviewedAt && <p>{t("fm.action.reviewed")} {timestamp(item.reviewedAt)}</p>}
      {incoming && hasTransferActions(item.status) && <p className="tr-info">{t("fm.action.the_sending_facility_reviews_this_request")}</p>}
      {editable && <fieldset disabled={busy}>
        <div className="tr-sub">
          <label htmlFor="tr-unit">{t("fm.action.destination_unit")} · {names.unitType(item.requestedUnitTypeName)}</label>
          {direction === "local" && <Link to="/manager/units" target="_blank" rel="noopener"><Map size={15}/> {t("fm.action.view_map")}</Link>}
        </div>
        <select id="tr-unit" value={draft.targetUnitId || ""} onChange={e=>change(item.id,"targetUnitId",e.target.value)}>
          <option value="">{suggested}</option>
          {options.map(u=><option key={u.id} value={u.id}>{u.unitCode} · {names.unitType(u.unitTypeName)}</option>)}
        </select>
        <label>{t("fm.action.customer_feedback")}
          <textarea rows={2} value={draft.reviewNotes || ""} placeholder={t("fm.action.enter_feedback")}
            onChange={e=>change(item.id,"reviewNotes",e.target.value)}/>
        </label>
        {error && <p role="alert">{error}</p>}
        <div className="tr-actions">
          <button onClick={()=>{if(window.confirm(t("fm.action.reject_this_transfer"))) decide(item.id,DECISION_STATUS.REJECTED);}}>
            {t("fm.action.reject")}
          </button>
          <button disabled={needPick} onClick={()=>decide(item.id,DECISION_STATUS.APPROVED)}>
            <CheckCircle2 size={16}/>{busy ? t("fm.action.processing") : t("fm.action.approve")}
          </button>
        </div>
      </fieldset>}
    </div>
  </dialog>;
}

export default function ManagerTransferRequests() {
  const { facilityId } = useManagerFacility();
  return <TransferWorkspace key={facilityId}/>;
}

function TransferWorkspace() {
  const en = useLanguage().lang === "en";
  const t = useManagerText();
  const [detailId,setDetailId] = useState(null);
  const [direction,setDirection] = useState("");
  const [status,setStatus] = useState("");
  const [units,setUnits] = useState([]);
  const [decisionError,setDecisionError] = useState("");
  const [unitRefresh,setUnitRefresh] = useState(0);
  const latest = useRef(0);
  const { facilityId, facilities = [], loading: facilityLoading, refreshTransferRequests: refreshContextTransfers } = useManagerFacility();
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [decidingId, setDecidingId] = useState(null);
  const [decisionDrafts, setDecisionDrafts] = useState({});
  const [filterTab, setFilterTab] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [lastUpdated, setLastUpdated] = useState(null);

  // Toast notification for incoming new requests
  const [incomingAlert, setIncomingAlert] = useState(null);
  const previousPendingIdsRef = useRef(new Set());
  const isInitialLoadRef = useRef(true);

  // Danh sách ô kho đang trống để quản lý chọn ô chuyển đến
  // freeByFacility[id] = danh sách ô trống của cơ sở đó (null = không xem được); ownCodes = mã ô của cơ sở mình
  const [freeByFacility, setFreeByFacility] = useState({});
  const [ownCodes, setOwnCodes] = useState(() => new Set());
  const toFree = (page) =>
    (Array.isArray(page) ? page : page?.items ?? [])
      .filter((u) => String(u.physicalStatus || "").toLowerCase() === "available")
      .sort((a, b) => String(a.unitCode).localeCompare(String(b.unitCode), "vi", { numeric: true }));
  useEffect(() => {
    if (!facilityId) return;
    let ignore = false;
    managerService
      .getUnits(facilityId, { pageSize: 500 })
      .then((page) => {
        if (ignore) return;
        const list = Array.isArray(page) ? page : page?.items ?? [];
        setUnits(list);
        setOwnCodes(new Set(list.map((u) => u.unitCode)));
        setFreeByFacility((m) => ({ ...m, [String(facilityId)]: toFree(page) }));
      })
      .catch(() => { if (!ignore) setFreeByFacility((m) => ({ ...m, [String(facilityId)]: [] })); });
    return ()=>{ignore=true;};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facilityId, unitRefresh]);

  const loadRequests = useCallback(async (silent = false) => {
    if (!facilityId) {
      if (!facilityLoading) setLoading(false);
      return;
    }
    const seq = ++latest.current;
    if (!silent) setRefreshing(true);
    try {
      const data = await managerService.getTransferRequests(facilityId);
      if (seq !== latest.current) return;
      setError("");
      const list = Array.isArray(data) ? data : [];
      setRequests(list.map(r=>({...r,status:r.status?.toLowerCase()})));
      setLastUpdated(new Date());

      // Identify pending requests
      const currentPending = list.filter(r=>hasTransferActions(r.status));

      // Detect newly arrived requests after initial mount
      if (!isInitialLoadRef.current) {
        const prevSet = previousPendingIdsRef.current;
        const brandNew = currentPending.find((r) => !prevSet.has(r.id));
        if (brandNew) {
          setIncomingAlert(brandNew);
          playNotificationChime();

        }
      }

      previousPendingIdsRef.current = new Set(currentPending.map((r) => r.id));
      isInitialLoadRef.current = false;
    } catch (err) {
      if (seq === latest.current) setError(err?.message || t("fm.action.could_not_load_transfers"));
    } finally {
      if (seq === latest.current) { setLoading(false); setRefreshing(false); }
    }
  }, [facilityId, facilityLoading, t]);

  useEffect(()=>{
    if (!notice) return;
    const timeout = setTimeout(()=>setNotice(""),4500);
    return ()=>clearTimeout(timeout);
  },[notice]);

  useEffect(()=>{
    if (!incomingAlert) return;
    const timeout = setTimeout(()=>setIncomingAlert(null),8000);
    return ()=>clearTimeout(timeout);
  },[incomingAlert]);

  // Initial load
  useEffect(() => {
    if (!facilityLoading && !facilityId) {
      setLoading(false);
    } else if (facilityId) {
      loadRequests(false);
    }
  }, [facilityId, facilityLoading, loadRequests]);

  // Live Auto-Polling every 10 seconds for real-time manager alerts
  useEffect(() => {
    if (!facilityId) return undefined;
    const interval = setInterval(() => {
      loadRequests(true);
    }, 10000);
    return () => clearInterval(interval);
  }, [facilityId, loadRequests]);

  function updateDraft(id, field, value) {
    setDecisionDrafts((prev) => ({ ...prev, [id]: { ...prev[id], [field]: value } }));
  }

  async function decide(id, decision) {
    const draft = decisionDrafts[id] || {};
    setDecidingId(id);
    setDecisionError("");
    setNotice("");
    try {
      await managerService.decideTransferRequest(id, {
        decision,
        targetUnitId: draft.targetUnitId ? Number(draft.targetUnitId) : undefined,
        reviewNotes: draft.reviewNotes || undefined,
      });
      setDetailId(null);
      setDecisionDrafts(prev=>({...prev,[id]:{}}));
      setUnitRefresh(n=>n+1);
      setNotice(
        decision === DECISION_STATUS.APPROVED
          ? t("fm.action.approved_transfer")+" #"+id
          : t("fm.action.rejected_transfer")+" #"+id
      );

      await loadRequests(false);
      if (refreshContextTransfers) refreshContextTransfers();
    } catch (err) {
      setDecisionError(err?.message || t("fm.action.could_not_process_transfer"));
    } finally {
      setDecidingId(null);
    }
  }

  // Yêu cầu chuyển sang cơ sở khác: thử tải ô trống của cơ sở đích (không có quyền xem thì để hệ thống tự chọn)
  useEffect(() => {
    const others = [...new Set(requests.map((r) => r.requestedFacilityId).filter((id) => id && String(id) !== String(facilityId)))];
    others
      .filter((id) => !(String(id) in freeByFacility))
      .forEach((id) => {
        managerService
          .getUnits(id, { pageSize: 500 })
          .then((page) => setFreeByFacility((m) => ({ ...m, [String(id)]: toFree(page) })))
          .catch(() => setFreeByFacility((m) => ({ ...m, [String(id)]: null })));
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requests, facilityId]);
  const facilityLabel = (id, fallbackName) =>
    fallbackName || facilities.find((f) => String(f.id) === String(id))?.name || (id ? t("fm.action.facility")+id : "—");

  const directionOf = r => transferDirection(r,facilityId,ownCodes);
  const item = requests.find(r=>r.id===detailId);
  const itemDirection = item && directionOf(item);
  const free = item && freeByFacility[itemDirection==="outgoing" ? item.requestedFacilityId : facilityId];
  const typeName = value => String(value || "").trim().toLowerCase();
  const options = (free || []).filter(u=>u.unitCode!==item.fromUnitCode &&
    typeName(u.unitTypeName)===typeName(item.requestedUnitTypeName));
  const open = id => {setDecisionError(""); setDetailId(id); setIncomingAlert(null);};
  const matches = requests.filter(r=>matchesTransfer(r,searchQuery) && (!direction || directionOf(r)===direction));
  const inGroup = (r,key) => key==="all" || transferStates[r.status]?.[0]===key;
  const rows = matches.filter(r=>inGroup(r,filterTab) && (!status || r.status===status)).sort(compareTransfers);
  const clear = () => {setFilterTab("all");setStatus("");setDirection("");setSearchQuery("");};

  return <div className="fm-dashboard fm-layout fm-transfers">
    <ManagerPageHeader title={t("fm.action.unit_transfers")} en={en} updatedAt={lastUpdated}
      loading={loading || refreshing} refresh={()=>{setUnitRefresh(n=>n+1);loadRequests();}}/>
    <section className="fm-attention">
      <div className="fm-filters">
        {Object.entries(transferGroups).map(([key,labels])=>
          <button key={key} aria-pressed={filterTab===key} onClick={()=>{setFilterTab(key);setStatus("");}}>
            {t(...labels)} <span>{matches.filter(r=>inGroup(r,key)).length}</span>
          </button>)}
      </div>
      <div className="tr-tools">
        <label><Search size={17}/><input type="search" value={searchQuery} onChange={e=>setSearchQuery(e.target.value)}
          aria-label={t("fm.action.find_transfer")} placeholder={t("fm.action.name_phone_agreement_or_unit")}/></label>
        <select aria-label={t("fm.action.direction")} value={direction} onChange={e=>setDirection(e.target.value)}>
          <option value="">{t("fm.action.all_directions")}</option>
          {Object.entries(transferDirections).filter(([key])=>key!=="unknown").map(([key,labels])=>
            <option key={key} value={key}>{t(...labels)}</option>)}
        </select>
        <select aria-label={t("fm.action.status")} value={status} onChange={e=>setStatus(e.target.value)}>
          <option value="">{t("fm.action.all_statuses")}</option>
          {Object.entries(transferStates).filter(([, [group]])=>filterTab==="all" || group===filterTab)
            .map(([key,[,vi,eng]])=><option key={key} value={key}>{t(vi,eng)}</option>)}
        </select>
        {(searchQuery || direction || status || filterTab!=="all") && <button onClick={clear}>{t("fm.action.reset")}</button>}
      </div>
      {notice && <div role="status" className="tr-info"><CheckCircle2 size={18}/>{notice}</div>}
      {incomingAlert && <button className="tr-info" onClick={()=>open(incomingAlert.id)}>
        <Bell size={17}/>{t("fm.action.new_transfer")} · {incomingAlert.customerName} · {incomingAlert.fromUnitCode} <ChevronRight size={16}/>
      </button>}
      {error && <p role="alert">{error}</p>}
      {loading ? <div className="fm-clear" role="status">{t("fm.action.loading_transfers")}</div> :
        !rows.length && !error ? <div className="fm-clear" role="status">
          <ArrowRightLeft size={29}/>
          <strong>{!facilityId ? t("fm.action.no_facility_selected") : requests.length ?
            t("fm.action.no_matching_transfers") : t("fm.action.no_transfer_requests_yet")}</strong>
        </div> :
        rows.map(r=>{
          const route = directionOf(r);
          return <button key={r.id} className="tr-row" aria-haspopup="dialog" onClick={()=>open(r.id)}>
            <span className="tr-person"><strong>{r.customerName || "#"+r.customerId}</strong>
              <small>{r.customerPhone}</small><small>{r.agreementNo}</small></span>
            <Journey item={r} units={units} t={t}/>
            <span className="tr-route"><strong>{t(...transferDirections[route])}</strong>
              {route==="outgoing" && <small>{facilityLabel(r.requestedFacilityId,r.requestedFacilityName)}</small>}
              <small>{t("fm.action.out")} · {day(r.moveOutDate)}</small>
              <small>{t("fm.action.in")} · {day(r.moveInDate)}</small></span>
            <Status status={r.status} t={t}/><ChevronRight size={18}/>
          </button>;
        })}
    </section>
    {item && <TransferDialog key={item.id} item={item} units={units} direction={itemDirection}
      facility={facilityLabel(item.requestedFacilityId,item.requestedFacilityName)}
      options={options} autoPick={itemDirection==="outgoing" && free===null} draft={decisionDrafts[item.id] || {}}
      change={updateDraft} busy={decidingId===item.id} decide={decide} close={()=>setDetailId(null)} error={decisionError} t={t}/>}
  </div>;
}
