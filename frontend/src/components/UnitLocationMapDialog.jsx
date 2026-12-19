import { lazy, Suspense, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { RotateCcw, RotateCw, AlertTriangle, Crosshair, MapPin, Maximize2, Minus, Plus, RefreshCw } from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import { useStorageNames } from "../hooks/useStorageNames";
import { useModalDialog } from "../hooks/useModalDialog";
import rentalService from "../api/customerRentalService";
import FacilityIsometricMap from "./FacilityIsometricMap";
import {
  ILLUSTRATIVE_UNIT_COUNT,
  ISO_CONFIG,
  buildCustomerSlots,
  classifyUnitLocationState,
  formatCustomerUnitTooltip,
} from "../domain/usecases/unitLocationMap";

const WarehouseOrbit = lazy(() => import("./WarehouseOrbit"));
const MIN_ZOOM = 1;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.25;

export default function UnitLocationMapDialog({
  agreementId,
  highlightModel = false,
  fallbackUnitCode = "",
  fallbackFacilityName = "",
  onClose,
}) {
  const [flat, setFlat] = useState(false);
  const [reset, setReset] = useState(0);
  const [focus, setFocus] = useState(0);
  const [turns, setTurns] = useState(0);
  const dialogRef = useRef(null);
  const frameRef = useRef(null);
  const viewportRef = useRef(null);
  const titleId = useId();
  const { lang } = useLanguage();
  const names = useStorageNames();
  const isEn = lang === "en";
  const text = (vi, en) => (isEn ? en : vi);

  useModalDialog(dialogRef);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [mapData, setMapData] = useState(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [zoom, setZoom] = useState(1); // 1 = fit-to-view; >1 = zoomed with pan/scroll
  const [baseFitWidth, setBaseFitWidth] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [pinnedTooltip, setPinnedTooltip] = useState(false);

  // Measure the outer frame so scrolling the inner viewport cannot resize the map.
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return undefined;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      const { viewWidth, viewHeight } = ISO_CONFIG;
      setBaseFitWidth(Math.floor(Math.min(width, height * viewWidth / viewHeight, viewWidth)));
    });
    observer.observe(frame);
    return () => observer.disconnect();
  }, [loading, mapData]);

  // Fetch fresh unit location map whenever agreementId changes (zero stale state between units).
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    setMapData(null);
    setZoom(1);
    setHovered(false);
    setFocused(false);
    setPinnedTooltip(false);

    if (!agreementId) {
      setLoading(false);
      setError(text("Không xác định được hợp đồng cần xem vị trí kho.", "Unable to determine the rental agreement."));
      return undefined;
    }

    rentalService
      .getUnitLocationMap(agreementId)
      .then((data) => {
        if (!active) return;
        setMapData(data);
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err?.message ||
            text("Không tải được sơ đồ vị trí kho. Vui lòng thử lại.", "Unable to load the unit location diagram. Please try again.")
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agreementId, reloadToken]);

  const viewState = useMemo(() => classifyUnitLocationState(mapData), [mapData]);
  const highlight = highlightModel || pinnedTooltip || focus > 0;
  const slots = useMemo(
    () => (viewState === "ready" ? buildCustomerSlots(mapData?.units, turns).map(slot => ({ ...slot, highlightModel: highlight })) : []),
    [viewState, mapData?.units, turns, highlight]
  );
  const customerSlot = useMemo(() => slots.find((s) => s.isCustomerUnit) || null, [slots]);

  const tooltipText = useMemo(
    () => formatCustomerUnitTooltip(customerSlot?.unitCode || mapData?.assignedUnitCode || fallbackUnitCode, lang),
    [customerSlot?.unitCode, mapData?.assignedUnitCode, fallbackUnitCode, lang]
  );

  const showTooltip = hovered || focused || pinnedTooltip;

  const { viewWidth, viewHeight } = ISO_CONFIG;
  const aspect = viewHeight / viewWidth;
  const scaledWidth = Math.round(baseFitWidth * zoom);
  const scaledHeight = Math.floor(scaledWidth * aspect);

  const centerCustomerUnit = useCallback(
    (targetZoom = zoom) => {
      const vp = viewportRef.current;
      if (!vp || !customerSlot) return;
      const w = Math.round(baseFitWidth * targetZoom);
      const h = Math.round(w * aspect);
      const relX = customerSlot.centerX / viewWidth;
      const relY = customerSlot.centerY / viewHeight;
      const targetLeft = Math.max(0, relX * w - vp.clientWidth / 2);
      const targetTop = Math.max(0, relY * h - vp.clientHeight / 2);
      vp.scrollTo({ left: targetLeft, top: targetTop, behavior: "auto" });
    },
    [aspect, baseFitWidth, customerSlot, viewHeight, viewWidth, zoom]
  );

  useEffect(() => {
    if (!flat || viewState !== "ready" || !customerSlot || zoom <= 1) return;
    const frame = requestAnimationFrame(() => centerCustomerUnit(zoom));
    return () => cancelAnimationFrame(frame);
  }, [flat, viewState, customerSlot, zoom, centerCustomerUnit]);

  const handleFocusMyUnit = () => {
    // On mobile or narrow viewports, zooming in slightly makes door plaques crystal clear while centering on the customer's bay
    const nextZoom = zoom <= 1 && baseFitWidth < 680 ? 1.75 : zoom <= 1 ? 1.35 : zoom;
    setZoom(nextZoom);
    setPinnedTooltip(true);
    if (flat) requestAnimationFrame(() => centerCustomerUnit(nextZoom));
    else setFocus(n => n+1);
  };

  const facilityTitle = names.facility(mapData?.facilityName || fallbackFacilityName) || "GoBox";
  const facilityAddress = mapData?.facilityAddress || "";
  const expectedCount = Number(mapData?.expectedUnitCount) || ILLUSTRATIVE_UNIT_COUNT;
  const actualCount = Number.isFinite(Number(mapData?.actualUnitCount)) ? Number(mapData?.actualUnitCount) : 0;

  return createPortal(
    <dialog
      ref={dialogRef}
      className="rental-action-dialog rental-map-dialog"
      data-lenis-prevent
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <header className="rental-map-header">
        <div className="rental-map-header-info">
          <p className="rental-map-subtitle">
            {facilityTitle}
            {facilityAddress ? ` · ${facilityAddress}` : ""}
          </p>
          <div className="rental-map-title-wrap">
            <h2 id={titleId}>{text("Vị trí kho", "Unit location")}</h2>
            {viewState === "ready" && (
              <span className="rental-map-unit-pill">
                <MapPin size={13} aria-hidden="true" />
                {tooltipText}
              </span>
            )}
          </div>
        </div>

        <div className="rental-map-header-actions">
          {viewState === "ready" && (
            <div className="rental-map-controls" role="group" aria-label={text("Điều khiển thu phóng sơ đồ", "Diagram zoom controls")}>
              <button type="button" aria-label={text("Xoay trái", "Rotate left")} onClick={() => setTurns(t => (t + 3) % 4)}><RotateCcw size={15} /></button>
              <button type="button" aria-label={text("Xoay phải", "Rotate right")} onClick={() => setTurns(t => (t + 1) % 4)}><RotateCw size={15} /></button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.max(MIN_ZOOM, Number((z - ZOOM_STEP).toFixed(2))))}
                disabled={zoom <= MIN_ZOOM}
                aria-label={text("Thu nhỏ sơ đồ", "Zoom out")}
                title={text("Thu nhỏ", "Zoom out")}
              >
                <Minus size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="rental-map-fit-btn"
                onClick={() => { setTurns(0); setZoom(1); setReset(n => n+1); }}
                aria-label={text("Xem toàn cảnh", "Fit to view")}
                title={text("Toàn cảnh", "Fit to view")}
              >
                {zoom === 1 ? <Maximize2 size={13} aria-hidden="true" /> : `${Math.round(zoom * 100)}%`}
              </button>
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(MAX_ZOOM, Number((z + ZOOM_STEP).toFixed(2))))}
                disabled={zoom >= MAX_ZOOM}
                aria-label={text("Phóng to sơ đồ", "Zoom in")}
                title={text("Phóng to", "Zoom in")}
              >
                <Plus size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={handleFocusMyUnit}
                aria-label={text("Tập trung vào kho của bạn", "Focus your unit")}
                title={text("Về kho của bạn", "Focus your unit")}
              >
                <Crosshair size={14} aria-hidden="true" />
              </button>
              <button type="button" onClick={() => {setZoom(1); setTurns(0); setFlat(!flat);}}>{flat ? "3D" : "2.5D"}</button>
            </div>
          )}

          <button
            type="button"
            autoFocus
            className="rental-map-close-btn"
            onClick={onClose}
            aria-label={text("Đóng", "Close")}
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              close
            </span>
          </button>
        </div>
      </header>

      <div className="rental-map-stage">
        {loading ? (
          <div className="rental-map-state" role="status">
            <p>{text("Đang tải sơ đồ vị trí kho…", "Loading unit location diagram…")}</p>
          </div>
        ) : error ? (
          <div className="rental-map-state is-error" role="alert">
            <p>{error}</p>
            <button
              type="button"
              className="rental-map-retry"
              onClick={() => setReloadToken((n) => n + 1)}
            >
              <RefreshCw size={15} aria-hidden="true" />
              {text("Thử lại", "Retry")}
            </button>
          </div>
        ) : viewState === "unassigned" ? (
          <div className="rental-map-state" role="status">
            <MapPin size={28} aria-hidden="true" className="rental-map-state-icon" />
            <h3>{text("Hợp đồng chưa được phân bổ ô kho cụ thể", "No specific unit has been allocated yet")}</h3>
            <p>
              {text(
                "Hợp đồng này hiện chưa gắn với một ô kho cố định. Vị trí kho sẽ hiển thị sau khi cơ sở hoàn tất phân bổ ô kho.",
                "This agreement is not yet linked to a specific storage unit. The unit position will appear once the facility allocates a unit."
              )}
            </p>
          </div>
        ) : viewState === "count_mismatch" ? (
          <div className="rental-map-state is-warn" role="status">
            <AlertTriangle size={28} aria-hidden="true" className="rental-map-state-warn" />
            <h3>
              {text(
                `Dữ liệu cơ sở hiện có ${actualCount} ô kho (cần đúng ${expectedCount} ô cho sơ đồ 3 dãy × 4 ô)`,
                `Facility currently has ${actualCount} listed units (expected exactly ${expectedCount} for the 3 × 4 diagram)`
              )}
            </h3>
            <p>
              {text(
                "Hệ thống không tự nhân đôi hoặc tạo thêm ô giả để khớp sơ đồ. Vui lòng liên hệ cơ sở để kiểm tra lại danh sách ô kho niêm yết.",
                "The diagram will not fabricate or duplicate units to fit the layout. Please contact the facility to verify listed units."
              )}
            </p>
            <dl className="rental-map-fallback-meta">
              <div>
                <dt>{text("Cơ sở", "Facility")}</dt>
                <dd>{facilityTitle}</dd>
              </div>
              {(mapData?.assignedUnitCode || fallbackUnitCode) && (
                <div>
                  <dt>{text("Mã kho của bạn", "Your unit")}</dt>
                  <dd>{mapData?.assignedUnitCode || fallbackUnitCode}</dd>
                </div>
              )}
            </dl>
          </div>
        ) : viewState === "not_in_map" ? (
          <div className="rental-map-state" role="status">
            <MapPin size={28} aria-hidden="true" className="rental-map-state-icon" />
            <h3>{text("Chưa xác định được ô kho trên sơ đồ cơ sở", "Unit could not be matched on the facility diagram")}</h3>
            <p>
              {text(
                "Ô kho thuộc hợp đồng này không nằm trong danh sách 12 ô đang hiển thị của cơ sở nên hệ thống không đánh dấu ngẫu nhiên.",
                "The unit assigned to this agreement is not in the facility's 12 displayed units, so no cell is highlighted."
              )}
            </p>
            <dl className="rental-map-fallback-meta">
              <div>
                <dt>{text("Cơ sở", "Facility")}</dt>
                <dd>{facilityTitle}</dd>
              </div>
              {(mapData?.assignedUnitCode || fallbackUnitCode) && (
                <div>
                  <dt>{text("Mã kho của bạn", "Your unit")}</dt>
                  <dd>{mapData?.assignedUnitCode || fallbackUnitCode}</dd>
                </div>
              )}
            </dl>
          </div>
        ) : (
          <>
            <div className="rental-map-frame" ref={frameRef}>
              <div
                ref={viewportRef}
                className="rental-map-viewport"
                data-lenis-prevent
                role="region"
                aria-label={text(`Mô hình minh họa cơ sở ${facilityTitle}`, `${facilityTitle} illustrative model`)}
              >
                {!flat ? <Suspense fallback={null}>
                  <WarehouseOrbit showPin {...{slots,lang,zoom,setZoom,turns,reset,focus}}
                    tooltip={pinnedTooltip ? tooltipText : ""}
                    onTogglePin={() => setPinnedTooltip(v => !v)}
                    fallback={() => {setZoom(1); setFlat(true);}} />
                </Suspense> : <FacilityIsometricMap turns={turns}
                  facilityTitle={facilityTitle}
                  slots={slots}
                  customerSlot={customerSlot}
                  tooltipText={tooltipText}
                  showTooltip={showTooltip}
                  pinnedTooltip={pinnedTooltip}
                  onHoverChange={setHovered}
                  onFocusChange={setFocused}
                  onTogglePin={() => setPinnedTooltip((v) => !v)}
                  scaledWidth={scaledWidth}
                  scaledHeight={scaledHeight}
                  lang={lang}
                />}
              </div>
            </div>

            <footer className="rental-map-footer">
              <div className="rental-map-legend" aria-label={text("Chú giải", "Legend")}>
                <span className="rental-map-legend-item">
                  <span className="rental-map-swatch is-mine" aria-hidden="true">
                    <MapPin size={10} strokeWidth={2.5} />
                  </span>
                  {text("Kho của bạn", "Your unit")}
                </span>
                <span className="rental-map-legend-item">
                  <span className="rental-map-swatch is-standard" aria-hidden="true" />
                  {text("Kho thường", "Standard")}
                </span>
                <span className="rental-map-legend-item">
                  <span className="rental-map-swatch is-cold" aria-hidden="true" />
                  {text("Kho đông lạnh", "Freezer storage")}
                </span>
              </div>
              <span className="rental-map-illustrative-note">
                {text("Sơ đồ minh họa", "Illustrative diagram")}
              </span>
              <span className="sr-only" aria-live="polite">
                {showTooltip ? tooltipText : ""}
              </span>
            </footer>
          </>
        )}
      </div>
    </dialog>,
    document.body
  );
}
