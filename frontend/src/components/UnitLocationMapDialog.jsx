import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle, Crosshair, MapPin, Maximize2, Minus, Plus, RefreshCw } from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import { useModalDialog } from "../hooks/useModalDialog";
import rentalService from "../api/customerRentalService";
import FacilityIsometricMap from "./FacilityIsometricMap";
import {
  ILLUSTRATIVE_UNIT_COUNT,
  ISO_CONFIG,
  buildCoordinateSlots,
  buildIllustrativeSlots,
  classifyUnitLocationState,
  formatCustomerUnitTooltip,
} from "../domain/usecases/unitLocationMap";

const MIN_ZOOM = 1;
const MAX_ZOOM = 2.25;
const ZOOM_STEP = 0.25;

function FacilityCoordinateMap({
  facilityTitle,
  areaLabel,
  slots,
  customerSlot,
  tooltipText,
  showTooltip,
  pinnedTooltip,
  onHoverChange,
  onFocusChange,
  onTogglePin,
  scaledWidth,
  scaledHeight,
}) {
  const { viewWidth, viewHeight } = ISO_CONFIG;
  const pillW = Math.min(viewWidth - 40, Math.max(186, tooltipText.length * 7.6 + 28));
  const tipX = customerSlot
    ? Math.max(20 + pillW / 2, Math.min(viewWidth - 20 - pillW / 2, customerSlot.centerX))
    : viewWidth / 2;
  const tipY = customerSlot ? Math.max(18, customerSlot.sy - 44) : 24;

  return (
    <svg
      className="rental-map-svg"
      width={scaledWidth}
      height={scaledHeight}
      viewBox={`0 0 ${viewWidth} ${viewHeight}`}
      role="img"
      aria-label={`${facilityTitle} — ${tooltipText}`}
    >
      <rect x="24" y="24" width={viewWidth - 48} height={viewHeight - 48} rx="14" fill="#f4efe4" stroke="#b9ab94" strokeWidth="1.5" />
      {areaLabel && (
        <text x="44" y="54" fontSize="13" fontWeight="700" fill="#5e5344">
          {areaLabel}
        </text>
      )}
      {slots.map((slot) => {
        const fill = slot.isCustomerUnit ? "#fde8e8" : slot.isCold ? "#d4e7f2" : "#e3d6bf";
        const stroke = slot.isCustomerUnit ? "#c9372c" : slot.isCold ? "#5f869e" : "#95836b";
        const textColor = slot.isCustomerUnit ? "#9f241b" : slot.isCold ? "#244c63" : "#403b34";
        const transform = slot.rotationDegrees
          ? `rotate(${slot.rotationDegrees} ${slot.centerX} ${slot.centerY})`
          : undefined;
        const fontSize = Math.max(10, Math.min(13, Math.floor(slot.sw / 8)));
        const common = (
          <>
            <rect
              x={slot.sx}
              y={slot.sy}
              width={slot.sw}
              height={slot.sh}
              rx="8"
              fill={fill}
              stroke={stroke}
              strokeWidth={slot.isCustomerUnit ? 2.6 : 1.5}
            />
            <text
              x={slot.centerX}
              y={slot.centerY + 4}
              textAnchor="middle"
              fontSize={fontSize}
              fontWeight={slot.isCustomerUnit ? "700" : "600"}
              fill={textColor}
            >
              {slot.unitCode}
            </text>
          </>
        );

        if (slot.isCustomerUnit) {
          return (
            <g
              key={slot.unitId}
              className="iso-bay iso-bay-mine"
              transform={transform}
              role="button"
              tabIndex={0}
              aria-label={tooltipText}
              aria-pressed={pinnedTooltip}
              data-testid="map-customer-unit"
              data-unit-id={slot.unitId}
              onMouseEnter={() => onHoverChange(true)}
              onMouseLeave={() => onHoverChange(false)}
              onFocus={() => onFocusChange(true)}
              onBlur={() => onFocusChange(false)}
              onClick={onTogglePin}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onTogglePin();
                }
              }}
            >
              {common}
            </g>
          );
        }

        return (
          <g key={slot.unitId} transform={transform} data-testid="map-other-unit" data-unit-id={slot.unitId}>
            {common}
          </g>
        );
      })}

      {showTooltip && customerSlot && (
        <g className="rental-map-tooltip" pointerEvents="none" data-testid="map-unit-tooltip">
          <rect x={tipX - pillW / 2} y={tipY} width={pillW} height="30" rx="15" fill="#9f241b" />
          <text x={tipX} y={tipY + 19} textAnchor="middle" fontSize="12.5" fontWeight="700" fill="#ffffff">
            {tooltipText}
          </text>
        </g>
      )}
    </svg>
  );
}

export default function UnitLocationMapDialog({
  agreementId,
  fallbackUnitCode = "",
  fallbackFacilityName = "",
  onClose,
}) {
  const dialogRef = useRef(null);
  const frameRef = useRef(null);
  const viewportRef = useRef(null);
  const titleId = useId();
  const { lang } = useLanguage();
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

  const isCoordinateMap = mapData?.isIllustrative === false;
  const viewState = useMemo(() => classifyUnitLocationState(mapData), [mapData]);
  const coordinateLayout = useMemo(
    () => (viewState === "ready" && isCoordinateMap ? buildCoordinateSlots(mapData?.units) : null),
    [viewState, isCoordinateMap, mapData?.units]
  );
  const slots = useMemo(() => {
    if (viewState !== "ready") return [];
    return isCoordinateMap ? coordinateLayout?.slots || [] : buildIllustrativeSlots(mapData?.units);
  }, [viewState, isCoordinateMap, coordinateLayout, mapData?.units]);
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
    if (viewState !== "ready" || !customerSlot || zoom <= 1) return;
    const frame = requestAnimationFrame(() => centerCustomerUnit(zoom));
    return () => cancelAnimationFrame(frame);
  }, [viewState, customerSlot, zoom, centerCustomerUnit]);

  const handleFocusMyUnit = () => {
    // On mobile or narrow viewports, zooming in slightly makes door plaques crystal clear while centering on the customer's bay
    const nextZoom = zoom <= 1 && baseFitWidth < 680 ? 1.75 : zoom <= 1 ? 1.35 : zoom;
    setZoom(nextZoom);
    setPinnedTooltip(true);
    requestAnimationFrame(() => centerCustomerUnit(nextZoom));
  };

  const facilityTitle = mapData?.facilityName || fallbackFacilityName || "GoBox";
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
                onClick={() => setZoom(1)}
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
                isCoordinateMap
                  ? "Ô kho thuộc hợp đồng này chưa có vị trí trên bản đồ mặt bằng của khu vực."
                  : "Ô kho thuộc hợp đồng này không nằm trong danh sách 12 ô đang hiển thị của cơ sở nên hệ thống không đánh dấu ngẫu nhiên.",
                isCoordinateMap
                  ? "The unit assigned to this agreement does not have a saved position on this area's floor map."
                  : "The unit assigned to this agreement is not in the facility's 12 displayed units, so no cell is highlighted."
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
                aria-label={
                  isCoordinateMap
                    ? text(`Bản đồ vị trí cơ sở ${facilityTitle}`, `${facilityTitle} floor map`)
                    : text(`Mô hình minh họa cơ sở ${facilityTitle}`, `${facilityTitle} illustrative model`)
                }
              >
                {isCoordinateMap ? (
                  <FacilityCoordinateMap
                    facilityTitle={facilityTitle}
                    areaLabel={[mapData?.parentAreaName, mapData?.assignedAreaName || mapData?.assignedAreaCode].filter(Boolean).join(" · ")}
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
                  />
                ) : (
                  <FacilityIsometricMap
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
                  />
                )}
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
                  {text("Kho đông lạnh", "Cold storage")}
                </span>
              </div>
              {!isCoordinateMap && (
                <span className="rental-map-illustrative-note">
                  {text("Sơ đồ minh họa", "Illustrative diagram")}
                </span>
              )}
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
