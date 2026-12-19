import { useSearchParams } from "react-router-dom";
import { useManagerText } from "../hooks/useManagerText";
import { useCallback, useEffect, useState } from "react";
import { CalendarCheck, CheckCircle2, ChevronRight, Search } from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import { useStorageNames } from "../hooks/useStorageNames";
import { useManagerFacility } from "../context/ManagerFacilityContext";
import service from "../api/managerExpiringContractsService";
import AssignInspectionModal from "../components/AssignInspectionModal";
import ManagerPageHeader from "../components/ManagerPageHeader";
import StaffAvatar from "../components/StaffAvatar";
import { models } from "../components/rentalModels";
import { rentalModelCode } from "../domain/usecases/rentalModelCode";
import { groups, stages, caseInfo, matchesDeadline } from "../domain/usecases/managerMoveOut";
import "../styles/manager-move-out.css";

const localToday = () => new Date().toLocaleDateString("sv-SE",{timeZone:"Asia/Ho_Chi_Minh"});

function Deadline({ info, t }) {
  const {days,moveDate,due,closed,group} = info;
  const label = moveDate ? t("fm.action.move_out") : t("fm.action.expiry");
  const active = !closed && group!=="reviewed" && days!=null;
  const urgency = !active || days>7 ? "" : days<=0 ? "urgent" : days<=3 ? "soon" : "week";
  const remaining = days===0 ? t("fm.action.today") :
    days<0 ? t("quá "+(-days)+" ngày",(-days)+" days past") : t("còn "+days+" ngày",days+" days left");
  return <span>
    <strong>{due?.slice(0,10).split("-").reverse().join("/") || "—"}</strong>
    <small data-urgency={urgency}>{label}{active && " · "+remaining}</small>
  </span>;
}

export default function ManagerExpiringContractsPage() {
  const {facilityId,loading} = useManagerFacility();
  return <Cases key={facilityId} facilityId={facilityId} facilityLoading={loading}/>;
}

function Cases({ facilityId,facilityLoading }) {
  const {lang,t:translate} = useLanguage();
  const names = useStorageNames();
  const en = lang==="en";
  const t = useManagerText();
  const [items,setItems] = useState([]);
  const [updated,setUpdated] = useState(null);
  const [error,setError] = useState("");
  const [notice,setNotice] = useState("");
  const [loading,setLoading] = useState(true);
  const [params,setParams] = useSearchParams();
  const agreementNo = params.get("agreementNo");
  const selected = agreementNo ? items.find(item => item.agreementNo === agreementNo) : null;
  function setSelected(item) {
    const next = new URLSearchParams(params);
    if (item) next.set("agreementNo",item.agreementNo);
    else next.delete("agreementNo");
    setParams(next,{replace:true});
  }
  const [search,setSearch] = useState("");
  const [tab,setTab] = useState("all");
  const [deadline,setDeadline] = useState("");
  const [stage,setStage] = useState("");
  const [today,setToday] = useState(localToday);

  const load = useCallback(async ()=>{
    if (!facilityId) return;
    setLoading(true);
    setError("");
    try {
      const data = await service.getExpiringCases({facilityId:Number(facilityId)});
      setItems(data);
      setToday(localToday());
      setUpdated(new Date());
    } catch(err) {
      setError(err?.message || "Không tải được danh sách hợp đồng.");
    } finally {
      setLoading(false);
    }
  },[facilityId]);

  useEffect(()=>{load();},[load]);
  useEffect(()=>{
    const timer = setInterval(()=>setToday(localToday()),60000);
    return ()=>clearInterval(timer);
  },[]);
  useEffect(()=>{
    if (!notice) return;
    const timer = setTimeout(()=>setNotice(""),5000);
    return ()=>clearTimeout(timer);
  },[notice]);

  const busy = facilityLoading || (!!facilityId && loading);
  const query = search.trim().toLowerCase();
  const matches = items.map(item=>({item,info:caseInfo(item,today)}))
    .filter(({item,info})=>matchesDeadline(info,deadline) && (!query ||
      [item.agreementNo,item.customerName,item.customerPhone,item.unitCode,item.assignedStaffName]
        .some(v=>v?.toLowerCase().includes(query))));
  const inTab = (info,key)=>key==="all" || info.group===key;
  const rows = matches.filter(({info})=>inTab(info,tab) && (!stage || stage===info.stage))
    .sort((a,b)=>Number(a.info.closed)-Number(b.info.closed) || (a.info.days??Infinity)-(b.info.days??Infinity));
  const filters = [
    ["",t("fm.action.all_dates")],["today",t("fm.action.today_expiringcontractspage")],
    ["3",t("fm.action.within_3_days")],["7",t("fm.action.within_7_days")],
    ["overdue",t("fm.action.overdue_agreements")],["early",t("fm.action.early_move_out")],
  ];
  function reset() {setSearch("");setTab("all");setStage("");setDeadline("");}

  return <div className="fm-dashboard fm-layout fm-moveout">
    <ManagerPageHeader title={translate("nav.expiring_moveout","Hết hạn & trả kho")}
      en={en} updatedAt={updated} loading={busy} refresh={load}/>
    {agreementNo && !selected && !busy && !error && <p role="alert">
      {en ? "Agreement unavailable at this facility" : "Không tìm thấy hợp đồng tại cơ sở này"} · {agreementNo}
    </p>}
    <section className="fm-attention">
      <div className="fm-filters">
        {Object.entries(groups).map(([key,labels])=>
          <button key={key} aria-pressed={tab===key} onClick={()=>{setTab(key);setStage("");}}>
            {t(...labels)}<span>{matches.filter(({info})=>inTab(info,key)).length}</span>
          </button>)}
      </div>
      <div className="mo-tools">
        <label><Search size={17}/><input type="search" value={search} onChange={e=>setSearch(e.target.value)}
          aria-label={t("fm.action.search_agreements")} placeholder={t("fm.action.customer_phone_agreement_unit_or_staff")}/></label>
        <select aria-label={t("fm.action.deadline")} value={deadline} onChange={e=>setDeadline(e.target.value)}>
          {filters.map(([value,label])=><option key={value} value={value}>{label}</option>)}
        </select>
        <select aria-label={t("fm.action.status")} value={stage} onChange={e=>{setStage(e.target.value);setTab("all");}}>
          <option value="">{t("fm.action.all_statuses")}</option>
          {Object.entries(stages).filter(([key])=>key!=="unknown").map(([key,labels])=>
            <option key={key} value={key}>{t(...labels)}</option>)}
        </select>
        {(search || deadline || stage || tab!=="all") && <button onClick={reset}>{t("fm.action.reset")}</button>}
      </div>
      {notice && <div className="mo-success" role="status"><CheckCircle2 size={18}/>{notice}</div>}
      {error ? <p role="alert">{error}</p> : busy ? <div role="status" className="fm-clear">{t("fm.action.loading")}</div> :
        !rows.length ? <div className="fm-clear" role="status"><CalendarCheck size={32}/>
          <strong>{!facilityId ? t("fm.action.no_facility_selected") : items.length ?
            t("fm.action.no_matching_agreements") :
            t("fm.action.no_expiring_agreements_or_move_outs")}</strong>
        </div> :
        rows.map(({item,info})=>
          <button className="mo-row" key={item.id} aria-haspopup="dialog" onClick={()=>setSelected(item)}>
            <span className="mo-unit"><img src={models[rentalModelCode(item)].image} alt=""/>
              <span><strong>{item.unitCode || "—"}</strong><small>{names.unitType(item.unitTypeName)}</small></span>
            </span>
            <span><strong>{item.customerName}</strong><small>{item.customerPhone}</small><small>{item.agreementNo}</small></span>
            <Deadline info={info} t={t}/>
            <span><strong data-stage={info.stage}>{t(...stages[info.stage])}</strong>
              {item.assignedStaffName && <small className="mo-staff"><StaffAvatar size={23} name={item.assignedStaffName}/>{item.assignedStaffName}</small>}
              {info.early>0 && <small>{t("Trả trước hạn "+info.early+" ngày",info.early+" days early")}</small>}
            </span>
            <ChevronRight size={17}/>
          </button>)}
    </section>
    {selected && <AssignInspectionModal agreement={selected} info={caseInfo(selected,today)} facilityId={facilityId}
      t={t} onClose={()=>setSelected(null)} onSuccess={()=>{
        setSelected(null);
        setNotice(t("fm.action.inspection_assigned")+" · "+selected.agreementNo);
        load();
      }}/>}
  </div>;
}
