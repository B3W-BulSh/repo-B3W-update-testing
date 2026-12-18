import { useLanguage } from "../context/LanguageContext";
import { lazy, Suspense, useRef, useState } from "react";
import { RotateCcw, RotateCw, Plus, Minus, Maximize2, ChevronLeft, ChevronRight } from "lucide-react";
import ManagerPageHeader from "./ManagerPageHeader";
import FacilityIsometricMap from "./FacilityIsometricMap";
import {
  buildIllustrativeSlots,
  ILLUSTRATIVE_UNIT_COUNT as capacity,
} from "../domain/usecases/unitLocationMap";
import "../styles/manager-unit-map.css";

const WarehouseOrbit = lazy(() => import("./WarehouseOrbit"));
const colors = { paid: "#295f56", available: "#087960", occupied: "#a24a28", maintenance: "#bd6100", reserved: "#315bbc" };
const color = (status) => colors[status] || "#636573";

export default function ManagerUnitMap({ units, facility, lang, statusNames, selectedId, select, updatedAt, refreshing, refresh, eligibleIds }) {
  const [filter, setFilter] = useState(null);
  const counts = new Map(["available","occupied","maintenance"].map(key => [key, 0]));
  const displayUnits = units.map(u => u.paidAwaitingCheckIn ? {...u, physicalStatus:"paid"} : u);
  for (const { physicalStatus } of displayUnits) counts.set(physicalStatus, (counts.get(physicalStatus) || 0) + 1);
  const active = counts.get(filter) ? filter : null;
  const [turns, setTurns] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [reset, setReset] = useState(0);
  const [unavailable, setUnavailable] = useState(false);
  const [flat, setFlat] = useState(false);
  const [pageIndex, setPage] = useState(0);
  const viewport = useRef(null);
  const { t } = useLanguage();
  const fixed = displayUnits.filter(u => Number.isInteger(u.mapSlot));
  const fixedPages = fixed.length ? 1 + Math.floor(Math.max(...fixed.map(u => u.mapSlot)) / capacity) : 0;
  const pages = fixedPages + Math.ceil((units.length - fixed.length) / capacity);
  const page = Math.max(0, Math.min(pageIndex, pages - 1));
  // Same ordinal order as CustomerRentalService. Hidden units follow listed units.
  const sorted = displayUnits.filter(u => !Number.isInteger(u.mapSlot)).sort(
    (a, b) =>
      Number(b.isListed) - Number(a.isListed) ||
      (a.unitCode < b.unitCode ? -1 : a.unitCode > b.unitCode ? 1 : a.id - b.id),
  );
  const start = (page - fixedPages) * capacity;
  const slice = page < fixedPages
    ? fixed.filter(u => Math.floor(u.mapSlot / capacity) === page)
    : sorted.slice(start, start + capacity);
  const slots = buildIllustrativeSlots(
    slice.map((u) => ({
      unitId: u.id,
      rowIndex: Math.floor((u.mapSlot ?? NaN) % capacity / 4),
      colIndex: (u.mapSlot ?? NaN) % 4,
      unitCode: u.unitCode,
      unitTypeCode: u.unitTypeCode,
      unitTypeName: u.unitTypeName,
      areaM2: u.areaM2,
      isCustomerUnit: selectedId === u.id,
    })),
    flat ? turns : 0,
    true,
  ).map((slot, index) => {
    const u = slice[index];
    return {
      ...slot,
      selectable: eligibleIds?.has(u.id),
      dim: eligibleIds ? !eligibleIds.has(u.id) : !!active && active !== u.physicalStatus && selectedId !== u.id,
      statusColor: color(u.physicalStatus),
      label: u.unitCode + " · " + (statusNames[u.physicalStatus] || u.physicalStatus),
    };
  });

  function home() {
    setTurns(0);
    setZoom(1);
    setReset((n) => n + 1);
    viewport.current?.scrollTo(0, 0);
  }
  const actions = [
    [RotateCcw, t("fm.action.rotate_left"), () => setTurns((n) => (n + 3) % 4)],
    [RotateCw, t("fm.action.rotate_right"), () => setTurns((n) => (n + 1) % 4)],
    [Minus, t("fm.action.zoom_out"), () => setZoom(Math.max(1, zoom - 0.25)), zoom <= 1],
    [Plus, t("fm.action.zoom_in"), () => setZoom(Math.min(3, zoom + 0.25)), zoom >= 3],
  ];
  return (
    <div className="fm-map-page">
    {!eligibleIds && <ManagerPageHeader title={t("fm.action.units_layout")} en={lang === "en"} updatedAt={updatedAt} refresh={refresh} loading={refreshing}/>}
    <section className="unit-map">
      <header>
        <div>
          <h2>{facility || "GoBox"}</h2>
        </div>
        {!!slots.length && (
          <div className="unit-tools">
            {actions.map(([Icon, name, act, disabled]) => (
              <button
                key={name}
                type="button"
                title={name}
                aria-label={name}
                disabled={disabled}
                onClick={act}
              >
                <Icon size={17} />
              </button>
            ))}
            <button
              type="button"
              title={t("fm.action.reset_view")}
              aria-label={t("fm.action.reset_view")}
              onClick={home}
            >
              <Maximize2 size={17} />
            </button>
            {!eligibleIds && <button
              type="button"
              onClick={() => {
                home();
                setFlat(!flat);
              }}
            >
              {flat ? "3D" : "2.5D"}
            </button>}
          </div>
        )}
      </header>
      <div className="unit-viewport" ref={viewport} data-lenis-prevent>
        {unavailable ? <p role="status">{t("fm.action.3d_unavailable_choose_a_unit_below")}</p> : !slots.length ? (
          <p>{t("fm.action.no_units")}</p>
        ) : flat ? (
          <div className="unit-flat" style={{ width: zoom * 100 + "%", minWidth: 560 * zoom }}>
            <FacilityIsometricMap
              facilityTitle={facility}
              slots={slots}
              tooltipText={t("fm.action.select_unit")}
              onSelect={select}
              turns={turns}
              lang={lang}
              scaledWidth="100%"
              scaledHeight="auto"
            />
          </div>
        ) : (
          <Suspense fallback={<p>{t("fm.action.loading_3d")}</p>}>
            <WarehouseOrbit
              {...{ slots, lang, zoom, setZoom, turns, reset }}
              onSelect={select}
              fallback={() => {
                if (eligibleIds) return setUnavailable(true);
                setFlat(true);
                home();
              }}
            />
          </Suspense>
        )}
      </div>
      {(!eligibleIds || pages > 1) && <footer>
        {!eligibleIds && [...counts].map(([key, count]) => (
          <button key={key} type="button" className="unit-filter" aria-pressed={active === key}
            disabled={!count} onClick={() => {
              const next = active === key ? null : key;
              setFilter(next);
              if (next && !slice.some(u => u.physicalStatus === next)) {
                const match = fixed.find(u => u.physicalStatus === next);
                if (match) setPage(Math.floor(match.mapSlot / capacity));
                else {
                  const idx = sorted.findIndex(u => u.physicalStatus === next);
                  if (idx >= 0) setPage(fixedPages + Math.floor(idx / capacity));
                }
              }
            }}>
            <i style={{ background: color(key) }} />
            {statusNames[key] || key} · {count}
          </button>
        ))}
        {pages > 1 && (
          <div className="unit-tools">
            <button
              disabled={!page}
              aria-label={t("fm.action.previous")}
              onClick={() => {
                home();
                setPage(page - 1);
              }}
            >
              <ChevronLeft size={16} />
            </button>
            {lang === "vi" ? "Khu" : "Zone"} {page + 1}/{pages}
            <button
              disabled={page + 1 >= pages}
              aria-label={t("fm.action.next")}
              onClick={() => {
                home();
                setPage(page + 1);
              }}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </footer>}
    </section>
    </div>
  );
}
