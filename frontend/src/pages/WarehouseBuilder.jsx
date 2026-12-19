import ManagerFacilityContext from "../context/ManagerFacilityContext";
import { useContext, useEffect, useEffectEvent, useState } from "react";
import { Link, useBlocker } from "react-router-dom";
import { Check, Trash2, Eraser, LockKeyhole, Plus, RotateCcw, RotateCw, Minus, Save, WandSparkles } from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import WarehouseRateDialog from "../components/WarehouseRateDialog";
import { archiveUnit, discardDraft, getPlan, listWarehouses, savePlan } from "../api/warehousePlanService";
import { blankZone, generateZone, slotCode, summarize, typesOf } from "../domain/usecases/warehousePlan";
import { buildIllustrativeSlots } from "../domain/usecases/unitLocationMap";
import FacilityIsometricMap from "../components/FacilityIsometricMap";
import WarehouseOrbit from "../components/WarehouseOrbit";
import "../styles/warehouse-builder.css";

const errorText = e => e?.response?.data?.message || e?.message || String(e);
const number = n => String(n).padStart(2, "0");

export default function WarehouseBuilder({ readOnly = false, staffFacility }) {
  const { lang } = useLanguage();
  const l = (vi, en) => lang === "vi" ? vi : en;
  const [facilities, setFacilities] = useState([]);
  const management = useContext(ManagerFacilityContext);
  const registerLogoutGuard = management?.registerLogoutGuard;
  const [selection, setSelection] = useState("");
  const id = staffFacility || selection;
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  const [counts, setCounts] = useState({});
  const total = Object.values(counts).reduce((a,b) => a+b, 0);
  const unsaved = dirty || total > 0;
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const waitingForSelection = !readOnly && management?.loading;
  const initialize = useEffectEvent(items => {
    const preferred = !readOnly && items.find(f => f.id === management?.facilityId);
    const initial = preferred?.id ?? items[0]?.id;
    setFacilities(items);
    setSelection(String(initial ?? ""));
    if (!readOnly && initial && !preferred) management?.setFacilityId(initial);
    setLoaded(true);
  });
  useEffect(() => {
    if (loaded || waitingForSelection) return;
    let active = true;
    listWarehouses().then(items => {
      if (active) initialize(items);
    }).catch(e => { if (active) setError(errorText(e)); });
    return () => { active = false; };
  }, [loaded, waitingForSelection]);

  // Router navigation includes browser Back/Forward and programmatic redirects.
  const blocker = useBlocker(unsaved);
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    if (window.confirm(lang === "vi" ? "Rời trang và bỏ thay đổi chưa lưu?" : "Discard unsaved changes and leave?")) {
      blocker.proceed();
    } else {
      blocker.reset();
    }
  }, [blocker, lang]);

  useEffect(() => {
    if (!unsaved) return;
    const warn = e => { e.preventDefault(); e.returnValue = true; };
    window.addEventListener("beforeunload", warn);
    // Sign-out clears the session before the browser unloads the document.
    const unregister = registerLogoutGuard?.(() => {
      if (!window.confirm(lang === "vi" ? "Đăng xuất và bỏ thay đổi chưa lưu?" : "Sign out and discard unsaved changes?")) return false;
      window.removeEventListener("beforeunload", warn);
      return true;
    });
    return () => {
      unregister?.();
      window.removeEventListener("beforeunload", warn);
    };
  }, [unsaved, lang, registerLogoutGuard]);

  return <section className="wb">
    {!staffFacility && <header>
      <h1>{readOnly ? l("Mặt bằng 3D","3D warehouse maps") : l("Thiết kế mặt bằng 3D","3D warehouse builder")}</h1>
      <select aria-label={l("Cơ sở","Facility")} value={id} disabled={busy} onChange={e => {
        if (unsaved && !window.confirm(l("Bỏ thay đổi chưa lưu?","Discard unsaved changes?"))) return;
        setDirty(false); setCounts({});
        setSelection(e.target.value);
        if (!readOnly) management?.setFacilityId(Number(e.target.value));
      }}>
        {facilities.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
      </select>
    </header>}
    {error && <p role="alert">{error}</p>}
    {loaded && !id && <p>{l("Chưa có cơ sở.","No facilities yet.")} {!readOnly && <Link to="/ops/facilities">{l("Tạo cơ sở","Create facility")}</Link>}</p>}
    {loaded && id && <Editor key={id} {...{id, facilities, lang, l, readOnly, dirty, setDirty, busy, setBusy, counts, setCounts, total}} />}
  </section>;
}

const MAX_ZONES = 2;

function Editor({ id, facilities, lang, l, readOnly, dirty, setDirty, busy, setBusy, counts, setCounts, total }) {
  const [history, setHistory] = useState([]);
  const [rateType, setRateType] = useState(null);
  const [plan, setPlan] = useState(null);
  const [zones, setZones] = useState([]);
  const [z, setZ] = useState(0);
  const [stale, setStale] = useState(false);
  const [comparison, setComparison] = useState([]);

  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [zoom, setZoom] = useState(1);
  const [reset, setReset] = useState(0);
  const [flat, setFlat] = useState(false);
  const [webglUnavailable, setWebglUnavailable] = useState(false);
  const [turns, setTurns] = useState(0);
  const isFlat = flat || webglUnavailable;
  const [selected, setSelected] = useState(null);
  useEffect(() => {
    let active = true;
    getPlan(id).then(data => {
      if (!active) return;
      setPlan(data);
      const initial = !readOnly && data.draft ? data.draft : data.published.map(typesOf);
      setZones(initial.length || readOnly ? initial : [blankZone()]);
    }).catch(e => { if (active) setError(errorText(e)); });
    return () => { active = false; };
  }, [id, readOnly]);

  const previous = history.at(-1);
  function undo() {
    if (total || !previous || busy || readOnly || rateType) return;
    setHistory(items => items.slice(0, -1));
    setZones(previous.zones);
    setDirty(previous.dirty);
    setError("");
    go(previous.z);
  }
  const undoFromKeyboard = useEffectEvent(undo);
  const canUndo = !total && !!previous && !busy && !readOnly && !rateType;
  useEffect(() => {
    if (!canUndo) return;
    const keydown = e => {
      if (e.defaultPrevented || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey ||
          e.key.toLowerCase() !== "z" || e.target.isContentEditable ||
          e.target.closest?.("input,textarea,select,dialog")) return;
      e.preventDefault();
      undoFromKeyboard();
    };
    window.addEventListener("keydown", keydown);
    return () => window.removeEventListener("keydown", keydown);
  }, [canUndo]);

  if (!plan) return error ? <p role="alert">{error}</p> : <p>{l("Đang tải mặt bằng…","Loading layout…")}</p>;
  if (!zones.length) return <p>{l("Chưa có khu đã xuất bản.","No published zones yet.")}</p>;

  const { published, types } = plan;
  const zone = zones[z];
  const fixed = published[z] || blankZone();
  const free = fixed.filter(x => !x).length;
  const available = types.filter(t => t.bookable);
  const unavailable = [...new Set(zones.flatMap((row, k) => row.filter((v,i) =>
    v && !published[k]?.[i] && !available.some(t => t.id === v))))];
  const missingRates = available.filter(t => !(t.rate > 0) && zones.some((row,k) =>
    row.some((v,i) => v === t.id && !published[k]?.[i])));

  const summary = summarize(zones, published, types);
  const locale = lang === "vi" ? "vi-VN" : "en-US";
  const money = n => n == null ? "—" : n.toLocaleString(locale) + " ₫";
  const zoneName = i => l("Khu ", "Zone ") + number(i + 1);
  const slots = buildIllustrativeSlots(zone.map((typeId, i) => {
    const type = types.find(t => t.id === typeId);
    return { unitId: i + 1, unitCode: fixed[i]?.code || slotCode(id,z,i),
      unitTypeCode: type?.code, unitTypeName: type?.name, areaM2: type?.areaM2,
      isCustomerUnit: selected === i };
  }), isFlat ? turns : 0, true).map((s,i) => ({
    ...s, empty: !zone[i], model: zone[i] ? s.model : "empty",
    shortName: zone[i] ? number(i+1) : "+ " + number(i+1),
    statusColor: fixed[i] ? "#295f56" : zone[i] ? "#b23c2d" : null,
    label: s.unitCode,
  }));
  function resetView() {
    setTurns(0); setZoom(1); setReset(n => n+1);
  }
  function go(index) {
    setZ(index); setSelected(null); setCounts({}); setNotice(""); resetView();
  }
  function edit(next) {
    setHistory(items => [...items.slice(-49), { zones, z, dirty }]);
    setZones(next);
    setDirty(true); setNotice(""); setError("");
  }
  function change(next) {
    edit(zones.map((old,i) => i === z ? next : old));
  }
  async function clearDraft() {
    if (!window.confirm(l("Xóa toàn bộ bản nháp của cơ sở này? Ô đã xuất bản và giá đã lưu sẽ được giữ nguyên.",
        "Discard this facility's entire draft? Published units and saved rates will be kept."))) return;
    setBusy(true);
    setError("");
    try {
      const saved = plan.draft ? await discardDraft(id, plan.revision) : plan;
      setPlan(saved);
      setZones(saved.published.length ? saved.published.map(typesOf) : [blankZone()]);
      setDirty(false);
      setHistory([]);
      go(0);
      setNotice(l("Đã xóa bản nháp.","Draft discarded."));
    } catch (e) { failed(e); }
    finally { setBusy(false); }
  }
  async function rateSaved() {
    setError("");
    setNotice(l("Đã lưu giá.","Rate saved."));
    try {
      const latest = await getPlan(id);
      if (latest.layoutVersion !== plan.layoutVersion ||
          JSON.stringify(latest.published) !== JSON.stringify(plan.published)) {
        setStale(true); setError(l("Mặt bằng đã thay đổi. Tải lại trước khi lưu.","Layout changed. Reload before saving."));
      } else {
        setPlan(latest);
      }
    } catch {
      setStale(true); setError(l("Không tải được giá mới. Hãy tải lại trang.","Could not refresh rates. Reload the page."));
    } finally { setRateType(null); }
  }
  function pick(slot) { setSelected(slot - 1); }
  function failed(e) {
    setNotice("");
    setError(errorText(e));
    if (e.status === 409 || !e.status || e.status >= 500) setStale(true);
  }
  function restore(latest) {
    const rows = latest.draft ?? latest.published.map(typesOf);
    setZones(rows.length ? rows : [blankZone()]);
    setPlan(latest); setHistory([]); setDirty(false); setStale(false);
    setError(""); go(0);
  }
  async function reload() {
    if (dirty && !window.confirm(l("Tải lại và giữ bản hiện tại chỉ để đối chiếu?", "Reload and keep this version for comparison only?"))) return;
    setBusy(true);
    try {
      const latest = await getPlan(id);
      if (dirty) setComparison(zones.map(row => row.map(v => types.find(t => t.id === v)?.code ?? "–").join(" · ")));
      restore(latest);
    } catch (e) { failed(e); }
    finally { setBusy(false); }
  }
  async function archive(unit) {
    if (total > 0 || !unit?.canArchive || dirty || busy || stale) return;
    if (!window.confirm(l("Xóa ô đã xuất bản ", "Remove published unit ") + unit.code + " · " +
        facilities.find(f => String(f.id) === id)?.name + l("? Không thể hoàn tác.", "? This cannot be undone."))) return;
    setBusy(true);
    try {
      restore(await archiveUnit(id, unit.id, plan.revision));
      setNotice(l("Đã xóa ô ", "Removed unit ") + unit.code);
    } catch (e) { failed(e); }
    finally { setBusy(false); }
  }
  function replace(next) {
    if (!next || busy) return;
    if (zone.some((v,i) => v && !fixed[i]) && !window.confirm(l("Thay các ô nháp của khu này?","Replace draft units in this zone?"))) return;
    change(next); setSelected(null); setCounts({});
  }
  async function submit(publish) {
    if (total || busy || stale) return;
    if (publish && !window.confirm(l("Xuất bản " + summary.additions + " ô mới tại ", "Publish " + summary.additions + " new units at ") +
      facilities.find(f => String(f.id) === id)?.name + "?\n" +
      zones.flatMap((row, k) => types.flatMap(type => {
        const n = row.filter((v,i) => v === type.id && !published[k]?.[i]).length;
        return n ? [zoneName(k) + " · " + type.name + " (" + type.code + ") × " + n] : [];
      })).join("\n"))) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const saved = await savePlan(id, plan.revision, zones, publish);
      setHistory([]); setPlan(saved); setZones(saved.draft || saved.published.map(typesOf));
      setDirty(false); setCounts({}); setSelected(null);
      setNotice(publish ? l("Đã xuất bản mặt bằng.","Layout published.") : l("Đã lưu bản nháp.","Draft saved."));
    } catch (e) { failed(e); }
    finally { setBusy(false); }
  }
  const emptyZone = zones.findIndex((row,i) => i >= published.length && row.every(x => !x));
  const chosen = fixed[selected];
  const selectedType = types.find(t => t.id === zone[selected]);
  return <fieldset disabled={busy}>
    <div className="wb-bar">
      <div className="wb-zones">
        {zones.map((row,i) => <button key={i} aria-pressed={z===i} disabled={total > 0 && z !== i} onClick={() => { if (z !== i) go(i); }}>{zoneName(i)} · {row.filter(Boolean).length}/12</button>)}
        {!readOnly && <button disabled={total > 0 || zones.length >= MAX_ZONES || busy}
          onClick={() => { edit([...zones,blankZone()]); go(zones.length); }}>
          <Plus/>{zones.length >= MAX_ZONES ? l("Tối đa 2 khu","2-zone limit") : l("Thêm khu","Add zone")}
        </button>}
        {!readOnly && zones.length > Math.max(1,published.length) && <button disabled={total > 0} onClick={() => {
          if (zones.at(-1).some(Boolean) && !window.confirm(l("Bỏ khu nháp cuối cùng?", "Remove the last draft zone?"))) return;
          edit(zones.slice(0,-1)); go(0);
        }}><Eraser/>{l("Bỏ khu nháp ", "Remove draft zone ")}{number(zones.length)}</button>}
      </div>
      {!readOnly && <div className="wb-actions">
        <button title="Ctrl+Z" disabled={!canUndo} onClick={undo}><RotateCcw/>{l("Hoàn tác","Undo")}</button>
        <button disabled={stale || (!dirty && !plan.draft) || total > 0} onClick={clearDraft}><Eraser/>{l("Xóa bản nháp","Discard draft")}</button>
        <button disabled={total > 0 || stale || !dirty} onClick={() => submit(false)}><Save/>{l("Lưu nháp","Save draft")}</button>
        <button className="wb-primary" disabled={total > 0 || stale || !summary.additions || !!summary.blocked.length || emptyZone >= 0} onClick={() => submit(true)}>
          <Check/>{l("Xuất bản","Publish")} {summary.additions > 0 && "· " + summary.additions}
        </button>
      </div>}
    </div>
    {error && <p role="alert">{error}</p>}
    {total > 0 && <p role="status">{l("Nhấn Tạo mặt bằng để áp dụng số lượng mới hoặc Đặt lại số lượng để giữ bản hiện tại.", "Generate layout to apply the new quantities or reset quantities to keep the current layout.")}</p>}
    {!total && notice && <p role="status">{notice}</p>}
    {stale && <p role="alert">{l("Cần kiểm tra phiên bản trên máy chủ trước khi lưu tiếp.", "Check the server version before saving again.")} <button onClick={reload}>{l("Tải lại để đối chiếu","Reload to compare")}</button></p>}
    {!!comparison.length && <details open><summary>{l("Bản trước khi tải lại (chỉ xem)", "Previous layout (read only)")}</summary>
      {comparison.map((row,i) => <p key={i}>{zoneName(i)} · {row}</p>)}</details>}
    {!readOnly && !!unavailable.length && <p role="alert">{l("Loại kho không còn cho thuê. Tạo lại khu với loại khác: ", "Unavailable types. Regenerate with other types: ")}
      {unavailable.map(v => types.find(t => t.id === v)?.name ?? "#" + v).join(", ")} · <Link to="/ops/unit-types">{l("Loại ô kho","Unit types")}</Link></p>}
    {!readOnly && !!missingRates.length && <p role="alert">{l("Chưa có giá hiệu lực: ","No effective rate: ")}{missingRates.map(t => t.name).join(", ")}. {dirty && l("Lưu nháp trước khi chuyển trang. ","Save the draft before leaving. ")}<Link to={`/ops/pricing?facilityId=${id}`}>{l("Biểu giá","Pricing")}</Link></p>}
    {!readOnly && !stale && missingRates.map(t =>
      <button className="wb-set-price" disabled={total > 0} key={t.id} onClick={() => setRateType(t)}>
        <Plus/>{l("Đặt giá","Set rate")} · {t.code}
      </button>)}
    {!readOnly && rateType && <WarehouseRateDialog facility={facilities.find(f => String(f.id) === String(id))}
      type={rateType} today={plan.today} {...{lang, l, money}} onClose={() => setRateType(null)} onSaved={rateSaved}/>}
    {!readOnly && emptyZone >= 0 && summary.additions > 0 && <p role="alert">{zoneName(emptyZone)} {emptyZone === 0
      ? l("còn trống. Hãy tạo ô ở khu đầu tiên trước.", "is empty. Generate units in the first zone first.")
      : l("còn trống. Thêm ô hoặc bỏ khu trước khi xuất bản.","is empty. Fill or remove it before publishing.")}</p>}
    <div className="wb-main">
      {!readOnly && <aside>
        <strong>{l("Tạo nhanh","Quick setup")} · {zoneName(z)}</strong>
        <p>{l("Chọn số lượng ô mới. Các ô đã xuất bản giữ nguyên vị trí.", "Choose quantities for new units. Published units stay in place.")}</p>
        {!free ? <p><LockKeyhole/> {l("Khu đã đủ 12 ô.","All 12 slots are published.")}</p> : <>
          {!available.length && <Link to="/ops/unit-types">{l("Chưa có loại kho cho thuê","No bookable types available")}</Link>}
          {available.map(type => {
            const count = counts[type.id] || 0;
            return <div className="wb-count" key={type.id}>
              <span><b>{type.name}</b><small>{type.code} · {type.areaM2} m² · {type.rate ? money(type.rate) : l("Chưa có giá","No rate")}</small></span>
              <button aria-label={"− " + type.code} disabled={!count} onClick={() => setCounts({...counts,[type.id]:count-1})}>−</button>
              <b>{count}</b>
              <button aria-label={"+ " + type.code} disabled={stale || total>=free} onClick={() => setCounts({...counts,[type.id]:count+1})}>+</button>
            </div>;
          })}
          <button className="wb-primary" disabled={!total || stale} onClick={() => replace(generateZone(fixed,counts))}><WandSparkles/>{l("Tạo mặt bằng","Generate layout")} · {total}/{free}</button>
          <button disabled={!total} onClick={() => setCounts({})}>{l("Đặt lại số lượng","Reset quantities")}</button>
          {zone.some((v,i) => v && !fixed[i]) && <button disabled={stale || total > 0} onClick={() => replace(typesOf(fixed))}>{l("Xóa các ô nháp trong khu","Clear draft units in this zone")}</button>}
        </>}
      </aside>}
      <div className="wb-preview">
        <div className="wb-bar">
          <strong>{zoneName(z)} · {zone.filter(Boolean).length}/12</strong>
          <span>{readOnly ? l("Chỉ xem","View only") : dirty ? l("Chưa lưu","Unsaved") : !readOnly && (plan.draft || !published.length) ? l("Bản nháp","Draft") : l("Đã xuất bản","Published")}</span>
          <div className="wb-actions">
            {!readOnly && <button className="wb-remove" disabled={total > 0 || !chosen?.canArchive || dirty || stale}
              onClick={() => archive(chosen)}><Trash2/>{l("Xóa ô đã xuất bản","Remove published unit")}{chosen && " · " + number(selected+1)}</button>}
            {isFlat && <>
              <button aria-label={l("Xoay trái","Rotate left")} onClick={() => setTurns(n => (n+3)%4)}><RotateCcw/></button>
              <button aria-label={l("Xoay phải","Rotate right")} onClick={() => setTurns(n => (n+1)%4)}><RotateCw/></button>
              <button aria-label={l("Thu nhỏ","Zoom out")} disabled={zoom <= 1} onClick={() => setZoom(n => n-0.25)}><Minus/></button>
              <button aria-label={l("Phóng to","Zoom in")} disabled={zoom >= 3} onClick={() => setZoom(n => n+0.25)}><Plus/></button>
            </>}
            <button onClick={resetView}>{l("Đặt lại góc nhìn","Reset view")}</button>
            {!webglUnavailable && <button onClick={() => {setFlat(!flat); resetView();}}>{flat ? "3D" : "2.5D"}</button>}
          </div>
        </div>
        {!readOnly && <small className="wb-selection" aria-live="polite">
          {chosen ? <><b>{chosen.code}</b> · {!chosen.canArchive
            ? l("Không thể xóa vì ô không khả dụng hoặc đã có lịch sử nghiệp vụ.", "Unavailable units or units with history cannot be removed.")
            : stale ? l("Tải lại trước khi xóa.", "Reload before removing.")
            : total > 0 ? l("Áp dụng hoặc đặt lại số lượng trước khi xóa.", "Apply or reset quantities before removing a unit.")
            : dirty ? l("Lưu nháp trước khi xóa ô.", "Save the draft before removing a unit.")
            : l("Ô chưa có lịch sử nghiệp vụ, có thể xóa.", "This unit has no history and can be removed.")}</>
            : l("Chọn ô đã xuất bản trên bản đồ để kiểm tra quyền xóa.", "Select a published unit on the map to check whether it can be removed.")}
        </small>}
        {isFlat ? <div className="wb-scene wb-flat" key={reset}>
          <div style={{width: zoom * 100 + "%", minWidth: 520 * zoom}}>
            <FacilityIsometricMap facilityTitle={zoneName(z)} tooltipText={l("Chọn vị trí","Select a slot")}
              {...{slots, lang, turns}} onSelect={pick} scaledWidth="100%" scaledHeight="auto" />
          </div>
        </div> : <div className="wb-scene">
          <WarehouseOrbit {...{slots,lang,zoom,setZoom,reset}} turns={0} onSelect={pick}
            fallback={() => {setWebglUnavailable(true); resetView();}}/>
        </div>}
        <div className="wb-grid">
          {slots.map((s,i) => <button key={i} title={s.unitCode} data-live={!!fixed[i]} aria-pressed={selected===i} onClick={() => pick(i+1)}>
            {fixed[i] && <LockKeyhole/>}{number(i+1)} · {zone[i] ? types.find(t => t.id===zone[i])?.code || "?" : "+"}
          </button>)}
        </div>
        <p>{selected !== null ? [slots[selected].unitCode, selectedType?.name, fixed[selected]?.isListed === false ? l("Đang ẩn","Hidden") : fixed[selected] ? l("Đã xuất bản","Published") : zone[selected] ? l("Bản nháp","Draft") : l("Trống","Empty")].filter(Boolean).join(" · ") :
          l("Biểu tượng khóa đánh dấu ô đã xuất bản.","A lock marks a published unit.")}</p>
      </div>
    </div>
    <footer>
      <span>{l("Toàn cơ sở","Facility total")} <b>{summary.count} / {zones.length*12} {l("ô","units")}</b></span>
      <span>{l("Diện tích kho","Storage area")} <b>{summary.area.toLocaleString(locale)} m²</b></span>
      {!readOnly && <span>{l("Tiền thuê lý thuyết khi lấp đầy / tháng","Monthly rent at full occupancy")} <b>{money(summary.revenue)}</b></span>}
    </footer>
  </fieldset>;
}
