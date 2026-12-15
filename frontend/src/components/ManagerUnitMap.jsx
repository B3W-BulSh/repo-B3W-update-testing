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
const colors = { available: "#087960", occupied: "#a24a28", maintenance: "#bd6100", reserved: "#315bbc" };
const color = (status) => colors[status] || "#636573";

export default function ManagerUnitMap({ units, facility, lang, statusNames, selectedId, select, updatedAt, refreshing, refresh }) {
  const [filter, setFilter] = useState(null);
  const counts = new Map(["available","reserved","occupied","maintenance"].map(key => [key, 0]));
  for (const { physicalStatus } of units) counts.set(physicalStatus, (counts.get(physicalStatus) || 0) + 1);
  const active = counts.get(filter) ? filter : null;
  const [turns, setTurns] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [reset, setReset] = useState(0);
  const [flat, setFlat] = useState(false);
  const [pageIndex, setPage] = useState(0);
  const viewport = useRef(null);
  const t = (vi, en) => (lang === "vi" ? vi : en);
  const pages = Math.ceil(units.length / capacity);
  const page = Math.max(0, Math.min(pageIndex, pages - 1));
  // Same ordinal order as CustomerRentalService. Hidden units follow listed units.
  const sorted = [...units].sort(
    (a, b) =>
      Number(b.isListed) - Number(a.isListed) ||
      (a.unitCode < b.unitCode ? -1 : a.unitCode > b.unitCode ? 1 : a.id - b.id),
  );
  const slice = sorted.slice(page * capacity, (page + 1) * capacity);
  const slots = buildIllustrativeSlots(
    slice.map((u) => ({
      unitId: u.id,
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
      dim: !!active && active !== u.physicalStatus && selectedId !== u.id,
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
    [RotateCcw, t("Xoay trái", "Rotate left"), () => setTurns((n) => (n + 3) % 4)],
    [RotateCw, t("Xoay phải", "Rotate right"), () => setTurns((n) => (n + 1) % 4)],
    [Minus, t("Thu nhỏ", "Zoom out"), () => setZoom(Math.max(1, zoom - 0.25)), zoom <= 1],
    [Plus, t("Phóng to", "Zoom in"), () => setZoom(Math.min(3, zoom + 0.25)), zoom >= 3],
  ];
  return (
    <div className="fm-map-page">
    <ManagerPageHeader title={t("Ô kho & mặt bằng","Units & layout")} en={lang === "en"} updatedAt={updatedAt} refresh={refresh} loading={refreshing}/>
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
              title={t("Đặt lại góc nhìn", "Reset view")}
              aria-label={t("Đặt lại góc nhìn", "Reset view")}
              onClick={home}
            >
              <Maximize2 size={17} />
            </button>
            <button
              type="button"
              onClick={() => {
                home();
                setFlat(!flat);
              }}
            >
              {flat ? "3D" : "2.5D"}
            </button>
          </div>
        )}
      </header>
      <div className="unit-viewport" ref={viewport} data-lenis-prevent>
        {!slots.length ? (
          <p>{t("Chưa có ô kho", "No units")}</p>
        ) : flat ? (
          <div className="unit-flat" style={{ width: zoom * 100 + "%", minWidth: 560 * zoom }}>
            <FacilityIsometricMap
              facilityTitle={facility}
              slots={slots}
              tooltipText={t("Chọn ô kho", "Select unit")}
              onSelect={select}
              turns={turns}
              lang={lang}
              scaledWidth="100%"
              scaledHeight="auto"
            />
          </div>
        ) : (
          <Suspense fallback={<p>{t("Đang tải 3D…", "Loading 3D…")}</p>}>
            <WarehouseOrbit
              {...{ slots, lang, zoom, setZoom, turns, reset }}
              onSelect={select}
              fallback={() => {
                setFlat(true);
                home();
              }}
            />
          </Suspense>
        )}
      </div>
      <footer>
        {[...counts].map(([key, count]) => (
          <button key={key} type="button" className="unit-filter" aria-pressed={active === key}
            disabled={!count} onClick={() => {
              const next = active === key ? null : key;
              setFilter(next);
              if (next && !slice.some(u => u.physicalStatus === next)) {
                setPage(Math.floor(sorted.findIndex(u => u.physicalStatus === next) / capacity));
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
              aria-label={t("Trang trước", "Previous")}
              onClick={() => {
                home();
                setPage(page - 1);
              }}
            >
              <ChevronLeft size={16} />
            </button>
            {page + 1}/{pages}
            <button
              disabled={page + 1 >= pages}
              aria-label={t("Trang sau", "Next")}
              onClick={() => {
                home();
                setPage(page + 1);
              }}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </footer>
    </section>
    </div>
  );
}
