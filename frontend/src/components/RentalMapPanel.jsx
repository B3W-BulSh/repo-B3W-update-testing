import { lazy, Suspense, useEffect, useState } from "react";
import { useLanguage } from "../context/LanguageContext";
import { Expand, MapPin, RotateCw, Scan } from "lucide-react";
import rentalService from "../api/customerRentalService";
import { buildCustomerSlots, classifyUnitLocationState, formatCustomerUnitName } from "../domain/usecases/unitLocationMap";
import FacilityIsometricMap from "./FacilityIsometricMap";
import { useStorageNames } from "../hooks/useStorageNames";

const WarehouseOrbit = lazy(() => import("./WarehouseOrbit"));

export default function RentalMapPanel({ unit, units, lang, text, select, expand, highlightModel }) {
  const names = useStorageNames();
  const { t } = useLanguage();
  const [result, setMap] = useState(null);
  const [retry, setRetry] = useState(0);
  const [flat, setFlat] = useState(false);
  const [turns, setTurns] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [reset, setReset] = useState(0);
  // The floor plan is shared by the agreements at this branch. Never reuse it across sites.
  const source = units.find(u => u.rawRental.checkedInAt && u.storageUnitId)?.agreementId
    ?? units.find(u => u.storageUnitId)?.agreementId ?? unit.agreementId;
  useEffect(() => {
    let active = true;
    rentalService.getUnitLocationMap(source).then(data => {
      if (active) setMap({ source, data, state: classifyUnitLocationState(data) });
    }).catch(() => { if (active) setMap({ source, state: "error" }); });
    return () => { active = false; };
  }, [source, retry]);

  const map = result?.source === source ? result : null;
  const slots = map?.state === "ready" ? buildCustomerSlots(map.data.units, flat ? turns : 0).map(slot => {
    const matches = units.filter(u => u.storageUnitId
      ? Number(u.storageUnitId) === slot.unitId : u.unitCode === slot.unitCode);
    const match = matches.find(u => u.id === unit.id) || matches[0];
    return { ...slot, highlightModel, isCustomerUnit: match?.id === unit.id, selectable: !!match,
      rentalId: match?.id, statusColor: flat && match && match.id !== unit.id ? "var(--unit-owned)" : undefined };
  }) : [];
  const current = slots.find(s => s.isCustomerUnit);
  function pick(id) {
    const slot = slots.find(s => s.unitId === id);
    if (slot?.rentalId) select(slot.rentalId);
  }
  const loading = <p role="status">{text("Đang tải sơ đồ…","Loading map…")}</p>;
  return <section className="mu-map">
    <header>
      <h2><MapPin size={19}/>{text("Sơ đồ kho","Facility map")}</h2>
      <div>
        <button type="button" disabled={!current} title={text("Xoay 90°","Rotate 90°")} onClick={() => setTurns(t => t + 1)}><RotateCw size={17}/></button>
        <button type="button" disabled={!current} title={text("Đặt lại góc nhìn","Reset view")} onClick={() => { setTurns(0); setZoom(1); setReset(n => n + 1); }}><Scan size={18}/></button>
        <button type="button" data-testid="btn-unit-location" title={text("Phóng to","Expand map")} onClick={expand}><Expand size={17}/></button>
      </div>
    </header>
    <div className="mu-map-body">
    <div className="mu-scene">
      {!map ? loading : !current ? <div role="status">
        <p>{text("Chưa có sơ đồ cho ô kho này.","Map unavailable for this unit.")}</p>
        <button type="button" onClick={() => { setMap(null); setRetry(n => n + 1); }}>{text("Thử lại","Retry")}</button>
      </div> : flat ?
        <FacilityIsometricMap {...{lang, slots, turns}} facilityTitle={names.facility(unit.facilityName)} customerSlot={current}
          onSelect={pick} scaledWidth="100%" scaledHeight="100%" tooltipText={formatCustomerUnitName(unit.unitCode)}/> :
        <Suspense fallback={loading}>
          <WarehouseOrbit showPin {...{slots, lang, zoom, setZoom, turns, reset}} onSelect={pick} fallback={() => setFlat(true)} />
        </Suspense>}
    </div>
    {units.length > 1 && <nav className="mu-switch" aria-label={t("work.quick")}>
      {units.map(row => <button key={row.id} type="button" aria-pressed={row.id === unit.id}
        onClick={() => select(row.id)}>{formatCustomerUnitName(row.unitCode)}</button>)}
    </nav>}
    </div>
    <footer><span><i/>{text("Đang chọn","Selected")}</span><span><i/>{text("Ô của bạn","Your units")}</span></footer>
  </section>;
}
