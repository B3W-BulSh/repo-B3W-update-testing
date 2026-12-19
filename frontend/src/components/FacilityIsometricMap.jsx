import UnitMapPin from "./UnitMapPin";
import { useId, useMemo } from "react";
import { ISO_CONFIG, projectIso, rotatePoint } from "../domain/usecases/unitLocationMap";

function pts(coords) {
  return coords.map((p) => `${p.x},${p.y}`).join(" ");
}

function quad(p1, p2, p3, p4) {
  return `M${p1.x} ${p1.y} L${p2.x} ${p2.y} L${p3.x} ${p3.y} L${p4.x} ${p4.y} Z`;
}

// Reusable 3D isometric box primitive (top, front-left v=v1, front-right u=u1)
function IsoBox({ u, v, z = 0, du, dv, dz, top, left, right, stroke = "#7e6d56", strokeWidth = 0.85 }) {
  const b10 = projectIso(u + du, v, z);
  const b11 = projectIso(u + du, v + dv, z);
  const b01 = projectIso(u, v + dv, z);
  const t00 = projectIso(u, v, z + dz);
  const t10 = projectIso(u + du, v, z + dz);
  const t11 = projectIso(u + du, v + dv, z + dz);
  const t01 = projectIso(u, v + dv, z + dz);

  return (
    <g>
      <path d={quad(t00, t10, t11, t01)} fill={top} stroke={stroke} strokeWidth={strokeWidth} strokeLinejoin="round" />
      <path d={quad(t01, t11, b11, b01)} fill={left} stroke={stroke} strokeWidth={strokeWidth} strokeLinejoin="round" />
      <path d={quad(t10, t11, b11, b10)} fill={right} stroke={stroke} strokeWidth={strokeWidth} strokeLinejoin="round" />
    </g>
  );
}

// Decorative common-area wooden pallet with stacked cardboard cartons (never inside customer bays)
function IsoPalletWithBoxes({ u, v }) {
  return (
    <g aria-hidden="true">
      {/* Subtle contact shadow */}
      <polygon
        points={pts([
          projectIso(u - 2, v + 3, 0),
          projectIso(u + 42, v + 3, 0),
          projectIso(u + 42, v + 35, 0),
          projectIso(u - 2, v + 35, 0),
        ])}
        fill="#67533e"
        opacity="0.14"
      />
      {/* Wooden pallet base */}
      <IsoBox u={u} v={v} z={0} du={38} dv={30} dz={4.5} top="#c9ab7f" left="#a8885c" right="#92744a" stroke="#7d6442" strokeWidth={0.8} />
      {/* Pallet plank lines */}
      {[9, 19].map((offset) => {
        const a = projectIso(u, v + offset, 4.5);
        const b = projectIso(u + 38, v + offset, 4.5);
        return <line key={offset} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#8f7249" strokeWidth="0.7" opacity="0.65" />;
      })}
      {/* Cardboard boxes matching RentalUnitModel warm kraft tones */}
      <IsoBox u={u + 3} v={v + 3} z={4.5} du={16} dv={14} dz={13} top="#e3c291" left="#cda46a" right="#b38953" stroke="#8f6c3f" strokeWidth={0.8} />
      <IsoBox u={u + 20} v={v + 4} z={4.5} du={14} dv={13} dz={10.5} top="#e8cca0" left="#d1ab73" right="#b88e56" stroke="#8f6c3f" strokeWidth={0.8} />
      <IsoBox u={u + 8} v={v + 16} z={4.5} du={15} dv={11} dz={10} top="#dfbc87" left="#c69d62" right="#aa8049" stroke="#8f6c3f" strokeWidth={0.8} />
      <IsoBox u={u + 6} v={v + 5} z={17.5} du={12} dv={10} dz={8.5} top="#ecd4ae" left="#d5b17a" right="#bc945d" stroke="#8f6c3f" strokeWidth={0.75} />
    </g>
  );
}

// Decorative common-area flatbed push cart / hand trolley
function IsoPushCart({ u, v }) {
  const handleBase1 = projectIso(u + 4, v + 3, 5);
  const handleTop1 = projectIso(u + 4, v + 3, 21);
  const handleBase2 = projectIso(u + 4, v + 19, 5);
  const handleTop2 = projectIso(u + 4, v + 19, 21);
  const wheel1 = projectIso(u + 8, v + 22, 1.5);
  const wheel2 = projectIso(u + 30, v + 22, 1.5);

  return (
    <g aria-hidden="true">
      <polygon
        points={pts([
          projectIso(u - 1, v + 2, 0),
          projectIso(u + 38, v + 2, 0),
          projectIso(u + 38, v + 25, 0),
          projectIso(u - 1, v + 25, 0),
        ])}
        fill="#67533e"
        opacity="0.14"
      />
      <circle cx={wheel1.x} cy={wheel1.y} r="2.6" fill="#46443f" />
      <circle cx={wheel2.x} cy={wheel2.y} r="2.6" fill="#46443f" />
      {/* Flatbed deck */}
      <IsoBox u={u} v={v} z={3} du={34} dv={22} dz={3} top="#79909c" left="#566c77" right="#455862" stroke="#3c4c54" strokeWidth={0.8} />
      {/* Single decorative carton on cart */}
      <IsoBox u={u + 12} v={v + 4} z={6} du={16} dv={13} dz={11} top="#e3c291" left="#cda46a" right="#b38953" stroke="#8f6c3f" strokeWidth={0.8} />
      {/* Push handle rail */}
      <path
        d={`M${handleBase1.x} ${handleBase1.y} L${handleTop1.x} ${handleTop1.y} L${handleTop2.x} ${handleTop2.y} L${handleBase2.x} ${handleBase2.y}`}
        fill="none"
        stroke="#495760"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </g>
  );
}

// Decorative common-area supply rack in the back service corner
function IsoUtilityRack({ u, v }) {
  const posts = [
    [u, v],
    [u + 36, v],
    [u + 36, v + 18],
    [u, v + 18],
  ];
  return (
    <g aria-hidden="true">
      <polygon
        points={pts([
          projectIso(u - 2, v + 2, 0),
          projectIso(u + 39, v + 2, 0),
          projectIso(u + 39, v + 21, 0),
          projectIso(u - 2, v + 21, 0),
        ])}
        fill="#67533e"
        opacity="0.13"
      />
      {/* Back posts */}
      {posts.slice(0, 2).map(([pu, pv], idx) => {
        const b = projectIso(pu, pv, 0);
        const t = projectIso(pu, pv, 26);
        return <line key={idx} x1={b.x} y1={b.y} x2={t.x} y2={t.y} stroke="#6d767d" strokeWidth="1.4" />;
      })}
      {/* Lower shelf + boxes */}
      <IsoBox u={u} v={v} z={6} du={36} dv={18} dz={2} top="#b7bec2" left="#8e979c" right="#788187" stroke="#626b70" strokeWidth={0.7} />
      <IsoBox u={u + 3} v={v + 3} z={8} du={12} dv={11} dz={8} top="#e3c291" left="#cda46a" right="#b38953" stroke="#8f6c3f" strokeWidth={0.75} />
      <IsoBox u={u + 19} v={v + 4} z={8} du={13} dv={10} dz={7} top="#d5e6ef" left="#a8c7d8" right="#8aaec2" stroke="#65889c" strokeWidth={0.75} />
      {/* Upper shelf + box */}
      <IsoBox u={u} v={v} z={20} du={36} dv={18} dz={2} top="#c7cdd0" left="#9ba3a8" right="#838b90" stroke="#626b70" strokeWidth={0.7} />
      <IsoBox u={u + 8} v={v + 3} z={22} du={14} dv={11} dz={7.5} top="#e8cca0" left="#d1ab73" right="#b88e56" stroke="#8f6c3f" strokeWidth={0.75} />
      {/* Front posts */}
      {posts.slice(2).map(([pu, pv], idx) => {
        const b = projectIso(pu, pv, 0);
        const t = projectIso(pu, pv, 26);
        return <line key={idx} x1={b.x} y1={b.y} x2={t.x} y2={t.y} stroke="#5d666c" strokeWidth="1.5" />;
      })}
    </g>
  );
}

// Reusable 2.5D Isometric Cutaway Storage Bay matching GoBox's RentalUnitModel architecture.
// Roof is cut away so customer sees low walls, interior floor, doorway frame, and roll-up shutter facing the aisle.
function IsoStorageBay({
  onSelect,
  slot,
  tooltipText,
  pinnedTooltip,
  onHoverChange,
  onFocusChange,
  onTogglePin,
}) {
  const { u, v, du, dv, dz, isCold, isCustomerUnit, unitId } = slot;
  const unitCode = slot.shortName ?? slot.unitCode;
  const highlighted = isCustomerUnit && slot.highlightModel !== false;
  const wallT = 5.5; // cutaway wall thickness

  // Palette harmonised with RentalUnitModel.jsx & HOME_CORE.md
  const pal = isCold
    ? {
        rimTop: "#e3eff6",
        wallFront: "#cce0ec",
        wallSide: "#9fb9c9",
        wallInsideBack: "#bcd3e2",
        wallInsideLeft: "#d9e8f2",
        floorInside: highlighted ? "var(--unit-selected-soft, #fbe8e8)" : "#edf6fb",
        stroke: highlighted ? "var(--unit-selected, #b9382e)" : "#67889d",
        doorTop: "#89a4b0",
        doorBot: "#536f7c",
        doorSlatDark: "#455e6a",
        doorSlatLight: "#c4d8e2",
        frame: highlighted ? "var(--unit-selected, #c9372c)" : "#4f626d",
      }
    : {
        rimTop: "#efe7d8",
        wallFront: "#d8c8ad",
        wallSide: "#b5a085",
        wallInsideBack: "#c6b497",
        wallInsideLeft: "#dfd2bc",
        floorInside: highlighted ? "var(--unit-selected-soft, #fdeaea)" : "#f4eee2",
        stroke: highlighted ? "var(--unit-selected, #b9382e)" : "#95836b",
        doorTop: "#af9a7b",
        doorBot: "#8d775b",
        doorSlatDark: "#7a6850",
        doorSlatLight: "#dfd2bc",
        frame: highlighted ? "var(--unit-selected, #c9372c)" : "#655846",
      };

  // Outer footprint corners
  const b10 = projectIso(u + du, v, 0);
  const b11 = projectIso(u + du, v + dv, 0);
  const b01 = projectIso(u, v + dv, 0);

  // Outer top corners (z = dz)
  const t00 = projectIso(u, v, dz);
  const t10 = projectIso(u + du, v, dz);
  const t11 = projectIso(u + du, v + dv, dz);
  const t01 = projectIso(u, v + dv, dz);

  // Inner cutaway cavity corners
  const ib00 = projectIso(u + wallT, v + wallT, 0);
  const ib10 = projectIso(u + du - wallT, v + wallT, 0);
  const ib11 = projectIso(u + du - wallT, v + dv - wallT, 0);
  const ib01 = projectIso(u + wallT, v + dv - wallT, 0);

  const it00 = projectIso(u + wallT, v + wallT, dz);
  const it10 = projectIso(u + du - wallT, v + wallT, dz);
  const it11 = projectIso(u + du - wallT, v + dv - wallT, dz);
  const it01 = projectIso(u + wallT, v + dv - wallT, dz);

  // Front doorway & roll-up shutter on v = v + dv face (facing corridor!)
  const doorMarginU = 13;
  const doorH = dz - 6;
  const dL0 = projectIso(u + doorMarginU, v + dv, 0);
  const dR0 = projectIso(u + du - doorMarginU, v + dv, 0);
  const dR1 = projectIso(u + du - doorMarginU, v + dv, doorH);
  const dL1 = projectIso(u + doorMarginU, v + dv, doorH);

  // Frame slightly wider/taller around roll-up shutter
  const fL0 = projectIso(u + doorMarginU - 3, v + dv, 0);
  const fR0 = projectIso(u + du - doorMarginU + 3, v + dv, 0);
  const fR1 = projectIso(u + du - doorMarginU + 3, v + dv, doorH + 2.5);
  const fL1 = projectIso(u + doorMarginU - 3, v + dv, doorH + 2.5);

  // Horizontal roll-up shutter slats (5 evenly spaced ribs)
  const slats = [0.18, 0.36, 0.54, 0.72, 0.88].map((frac) => {
    const sz = doorH * frac;
    return {
      a: projectIso(u + doorMarginU + 1, v + dv, sz),
      b: projectIso(u + du - doorMarginU - 1, v + dv, sz),
    };
  });

  // Door handle near bottom center of shutter
  const hA = projectIso(u + du / 2 - 7, v + dv, 4);
  const hB = projectIso(u + du / 2 + 7, v + dv, 4);

  // Subtle vertical corrugation lines on right exterior side wall (u = u + du)
  const sideRibs = [0.22, 0.44, 0.66, 0.84].map((frac) => ({
    top: projectIso(u + du, v + dv * frac, dz - 1.5),
    bot: projectIso(u + du, v + dv * frac, 1.5),
  }));

  // Customer highlight: subtle red floor apron right outside doorway + red floor glow rim
  const apron = [
    projectIso(u - 3, v + dv + 1, 0),
    projectIso(u + du + 3, v + dv + 1, 0),
    projectIso(u + du + 3, v + dv + 16, 0),
    projectIso(u - 3, v + dv + 16, 0),
  ];

  // Compact horizontal door-threshold nameplate tucked neatly in front of the roll-up door
  const plaqueAnchor = slot.turns || onSelect
    ? projectIso(u + du / 2, v + dv / 2, dz - 6)
    : projectIso(u + du / 2, v + dv + 17, 0);
  const plaqueW = Math.max(66, unitCode.length * 5.9 + (isCold ? 20 : 12));
  const plaqueH = 17;

  const content = slot.empty ? (
    <>
      <polygon points={pts([projectIso(u,v,0), projectIso(u+du,v,0), projectIso(u+du,v+dv,0), projectIso(u,v+dv,0)])}
        fill={highlighted ? "#cce7dd" : "#fffdf6"} stroke="#295f56" strokeDasharray="5 3" />
      <text x={slot.centerX} y={slot.centerY + dz / 2} fill="#295f56" fontSize="13" fontWeight="600" textAnchor="middle">
        {unitCode}
      </text>
    </>
  ) : (
    <>
      {/* Ground ambient contact shadow */}
      <polygon
        points={pts([
          projectIso(u - 3, v + 4, 0),
          projectIso(u + du + 4, v + 4, 0),
          projectIso(u + du + 4, v + dv + 6, 0),
          projectIso(u - 3, v + dv + 6, 0),
        ])}
        fill={highlighted ? "var(--unit-selected, #b9382e)" : "#5e4e3a"}
        opacity={highlighted ? "0.18" : "0.12"}
      />

      {/* Customer threshold highlight apron */}
      {highlighted && (
        <polygon
          points={pts(apron)}
          fill="#fde4e4"
          stroke="var(--unit-selected, #c9372c)"
          strokeWidth="1.2"
          strokeDasharray="3.5 2.5"
        />
      )}

      {/* Cutaway interior floor */}
      <path d={quad(ib00, ib10, ib11, ib01)} fill={pal.floorInside} stroke={pal.stroke} strokeWidth="0.6" />

      {/* Cutaway interior visible back walls (back u-wall at v=v+wallT, left v-wall at u=u+wallT) */}
      <path d={quad(it00, it10, ib10, ib00)} fill={pal.wallInsideBack} stroke={pal.stroke} strokeWidth="0.6" />
      <path d={quad(it00, it01, ib01, ib00)} fill={pal.wallInsideLeft} stroke={pal.stroke} strokeWidth="0.6" />

      {/* Subtle interior divider floor line for architectural depth */}
      <line
        x1={projectIso(u + wallT + 8, v + dv / 2, 0).x}
        y1={projectIso(u + wallT + 8, v + dv / 2, 0).y}
        x2={projectIso(u + du - wallT - 8, v + dv / 2, 0).x}
        y2={projectIso(u + du - wallT - 8, v + dv / 2, 0).y}
        stroke={pal.stroke}
        strokeWidth="0.6"
        opacity="0.28"
      />

      {/* Exterior right side wall (u = u + du) with subtle corrugation ribs */}
      <path d={quad(t10, t11, b11, b10)} fill={pal.wallSide} stroke={pal.stroke} strokeWidth="1" strokeLinejoin="round" />
      {sideRibs.map((rib, idx) => (
        <line
          key={idx}
          x1={rib.top.x}
          y1={rib.top.y}
          x2={rib.bot.x}
          y2={rib.bot.y}
          stroke={pal.stroke}
          strokeWidth="0.9"
          opacity="0.32"
        />
      ))}

      {/* Exterior front wall (v = v + dv) facing the aisle */}
      <path d={quad(t01, t11, b11, b01)} fill={pal.wallFront} stroke={pal.stroke} strokeWidth="1" strokeLinejoin="round" />

      {slot.turns === 3 && <g>
        <path d={quad(projectIso(u+du,v+11,0), projectIso(u+du,v+dv-11,0),
          projectIso(u+du,v+dv-11,doorH), projectIso(u+du,v+11,doorH))} fill={pal.doorBot} stroke={pal.frame} strokeWidth="3" />
        {slats.map((rib,index) => {
          const z = (index+1)*doorH/6;
          const a = projectIso(u+du,v+12,z);
          const b = projectIso(u+du,v+dv-12,z);
          return <line key={index} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={pal.doorSlatLight} strokeWidth=".8"/>;
        })}
      </g>}
      {!slot.turns && <>
      {/* Doorway frame (red on customer unit, architectural charcoal/slate otherwise) */}
      <path
        d={quad(fL1, fR1, fR0, fL0)}
        fill={pal.frame}
        stroke={highlighted ? "var(--unit-selected, #9f241b)" : pal.stroke}
        strokeWidth={highlighted ? "1.6" : "0.8"}
        strokeLinejoin="round"
      />

      {/* Corrugated roll-up shutter door */}
      <path d={quad(dL1, dR1, dR0, dL0)} fill={pal.doorTop} stroke={pal.doorSlatDark} strokeWidth="0.7" />
      <path
        d={quad(
          projectIso(u + doorMarginU, v + dv, doorH * 0.45),
          projectIso(u + du - doorMarginU, v + dv, doorH * 0.45),
          dR0,
          dL0
        )}
        fill={pal.doorBot}
        opacity="0.45"
      />
      {slats.map((s, idx) => (
        <line key={idx} x1={s.a.x} y1={s.a.y} x2={s.b.x} y2={s.b.y} stroke={pal.doorSlatDark} strokeWidth="0.85" opacity="0.75" />
      ))}
      {/* Shutter bottom rail & handle */}
      <line x1={hA.x} y1={hA.y} x2={hB.x} y2={hB.y} stroke={pal.doorSlatLight} strokeWidth="1.6" strokeLinecap="round" />

      </>}
      {/* Cutaway wall top rim (4 wall caps forming crisp architectural cutaway edge) */}
      <path d={quad(t00, t10, it10, it00)} fill={pal.rimTop} stroke={pal.stroke} strokeWidth="0.85" strokeLinejoin="round" />
      <path d={quad(t10, t11, it11, it10)} fill={pal.rimTop} stroke={pal.stroke} strokeWidth="0.85" strokeLinejoin="round" />
      <path d={quad(t01, t11, it11, it01)} fill={pal.rimTop} stroke={pal.stroke} strokeWidth="0.85" strokeLinejoin="round" />
      <path d={quad(t00, t01, it01, it00)} fill={pal.rimTop} stroke={pal.stroke} strokeWidth="0.85" strokeLinejoin="round" />

      {/* Selected perimeter rim on customer's unit */}
      {highlighted && (
        <path
          d={quad(t00, t10, t11, t01)}
          fill="none"
          stroke="var(--unit-selected, #c9372c)"
          strokeWidth="2.2"
          strokeLinejoin="round"
        />
      )}

      {/* Subtle top-edge highlight matching RentalUnitModel */}
      {!highlighted && (
        <polyline
          points={pts([t01, t11, t10])}
          fill="none"
          stroke="#fffefa"
          strokeWidth="1.1"
          opacity="0.65"
        />
      )}

      {/* Compact readable door-threshold nameplate */}
      <g className="iso-bay-plaque" pointerEvents="none">
        <rect
          x={plaqueAnchor.x - plaqueW / 2}
          y={plaqueAnchor.y - plaqueH / 2}
          width={plaqueW}
          height={plaqueH}
          rx="4"
          fill={isCustomerUnit ? "var(--unit-selected-soft, #fde8e8)" : "#fffefa"}
          stroke={isCustomerUnit ? "var(--unit-selected, #c9372c)" : isCold ? "#8bb6d1" : "#cfc7b8"}
          strokeWidth={isCustomerUnit ? "1.3" : "0.95"}
        />
        {isCold && (
          <g transform={`translate(${plaqueAnchor.x - plaqueW / 2 + 8.5}, ${plaqueAnchor.y})`} aria-hidden="true">
            <path
              d="M0 -3.6 V3.6 M-3.1 -1.8 L3.1 1.8 M-3.1 1.8 L3.1 -1.8"
              stroke={isCustomerUnit ? "var(--unit-selected, #c9372c)" : "#12629f"}
              strokeWidth="1.15"
              strokeLinecap="round"
            />
          </g>
        )}
        <text
          x={plaqueAnchor.x + (isCold ? 5 : 0)}
          y={plaqueAnchor.y + 3.2}
          textAnchor="middle"
          className={`iso-bay-label${isCustomerUnit ? " is-mine" : ""}${isCold ? " is-cold" : ""}`}
        >
          {unitCode}
        </text>
        {slot.statusColor && <circle cx={plaqueAnchor.x + plaqueW / 2 - 2} cy={plaqueAnchor.y - 7} r="5" fill={slot.statusColor} stroke="white" strokeWidth="1.5" />}
      </g>
    </>
  );

  if (onSelect && slot.selectable !== false) {
    return (
      <g role="button" tabIndex={0} className="iso-bay iso-manager-unit" opacity={slot.dim ? 0.35 : 1} data-unit-id={unitId}
        aria-label={slot.label} aria-pressed={isCustomerUnit}
        onClick={() => onSelect(unitId)}
        onKeyDown={e => {
          if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(unitId); }
        }}>
        <title>{slot.label}</title>
        {content}
      </g>
    );
  }
  if (isCustomerUnit) {
    return (
      <g
        className="iso-bay iso-bay-mine"
        role="button"
        tabIndex={0}
        aria-label={tooltipText}
        aria-pressed={pinnedTooltip}
        data-testid="map-customer-unit"
        data-unit-id={unitId}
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
        {content}
      </g>
    );
  }

  return (
    <g className="iso-bay" opacity={slot.dim ? 0.35 : 1} data-testid="map-other-unit" data-unit-id={unitId}>
      {content}
    </g>
  );
}

export default function FacilityIsometricMap({
  facilityTitle,
  turns = 0,
  onSelect,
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
  lang = "vi",
}) {
  const uid = useId().replace(/:/g, "");
  const isEn = lang === "en";
  const text = (vi, en) => (isEn ? en : vi);
  const { viewWidth, viewHeight, bayDepthV, aisleDepthV, bayWidthU, colGapU } = ISO_CONFIG;

  // Painter's algorithm sort: back-to-front by (u + v) so front units naturally layer over back units
  const orderedSlots = useMemo(
    () => [...slots].sort((a, b) => a.u + a.v - (b.u + b.v)),
    [slots]
  );

  // Facility slab bounds in 3D isometric floor coordinates
  const slab = { u0: -108, u1: 478, v0: -28, v1: 458, thickness: 18 };
  const floor = (u, v, z) => {
    const point = rotatePoint(u, v, turns);
    return projectIso(point.u, point.v, z);
  };
  function prop(u, v) {
    const center = rotatePoint(u + 24, v + 18, turns);
    return { u: center.u - 24, v: center.v - 18 };
  }
  const bounds = turns % 2 ? { u0: -58, u1: 428, v0: -78, v1: 508 } : slab;
  const s00 = projectIso(bounds.u0, bounds.v0, 0);
  const s10 = projectIso(bounds.u1, bounds.v0, 0);
  const s11 = projectIso(bounds.u1, bounds.v1, 0);
  const s01 = projectIso(bounds.u0, bounds.v1, 0);
  const sb10 = projectIso(bounds.u1, bounds.v0, -slab.thickness);
  const sb11 = projectIso(bounds.u1, bounds.v1, -slab.thickness);
  const sb01 = projectIso(bounds.u0, bounds.v1, -slab.thickness);

  // Row corridor center V coordinates (each row's front aisle)
  const rowPitch = bayDepthV + aisleDepthV;
  const colEndU = 3 * (bayWidthU + colGapU) + bayWidthU;
  const corridorSpineU = -52;
  const aisleVCenters = [
    bayDepthV + 48, // Aisle in front of Row 0
    rowPitch + bayDepthV + 48, // Aisle in front of Row 1
    2 * rowPitch + bayDepthV + 38, // Front walkway in front of Row 2
  ];

  // Entrance mat & threshold positioned on the front-left slab edge (u = slab.u0)
  const entV0 = 196;
  const entV1 = 276;
  const entLabelPos = floor(slab.u0 - 16, (entV0 + entV1) / 2, 4);

  // Floating pin & tooltip anchor strictly above customer's bay
  const pinAnchor = customerSlot
    ? projectIso(customerSlot.u + customerSlot.du / 2, customerSlot.v + customerSlot.dv / 2, customerSlot.dz + 6)
    : null;

  const tooltipPos = useMemo(() => {
    if (!pinAnchor) return null;
    const pillW = Math.min(viewWidth - 40, Math.max(186, tooltipText.length * 7.6 + 28));
    const clampedX = Math.max(20 + pillW / 2, Math.min(viewWidth - 20 - pillW / 2, pinAnchor.x));
    const pillY = Math.max(14, pinAnchor.y - 68);
    return { clampedX, pillY, pillW };
  }, [pinAnchor, tooltipText.length, viewWidth]);

  return (
    <svg
      className="rental-map-svg iso-diorama-svg"
      width={scaledWidth}
      height={scaledHeight}
      viewBox={`0 0 ${viewWidth} ${viewHeight}`}
      role={onSelect ? "group" : "img"}
      aria-label={`${facilityTitle} — ${tooltipText}`}
    >
      <defs>
        <filter id={`slab-shadow-${uid}`} x="-8%" y="-8%" width="116%" height="122%">
          <feDropShadow dx="0" dy="10" stdDeviation="10" floodColor="#5a4b38" floodOpacity="0.14" />
        </filter>
      </defs>

      {/* 1. Architectural facility slab base with thickness & soft ambient shadow */}
      <g filter={`url(#slab-shadow-${uid})`}>
        {/* Slab bevelled side edges */}
        <path d={quad(s01, s11, sb11, sb01)} fill="#d2c6b2" stroke="#a69780" strokeWidth="1.2" strokeLinejoin="round" />
        <path d={quad(s10, s11, sb11, sb10)} fill="#bba990" stroke="#a69780" strokeWidth="1.2" strokeLinejoin="round" />
        {/* Main floor platform */}
        <path d={quad(s00, s10, s11, s01)} fill="#f4efe4" stroke="#b9ab94" strokeWidth="1.3" strokeLinejoin="round" />
      </g>

      {!turns && <>
      {/* Low perimeter curb walls along back-left (u0) and back-right (v0) edges */}
      <g aria-hidden="true">
        <path
          d={quad(projectIso(slab.u0, slab.v0, 12), projectIso(slab.u1, slab.v0, 12), s10, s00)}
          fill="#e2d8c7"
          stroke="#b3a48d"
          strokeWidth="1"
        />
        <path
          d={quad(projectIso(slab.u0, slab.v0, 12), projectIso(slab.u0, entV0, 12), projectIso(slab.u0, entV0, 0), s00)}
          fill="#d6cab6"
          stroke="#b3a48d"
          strokeWidth="1"
        />
        <path
          d={quad(projectIso(slab.u0, entV1, 12), projectIso(slab.u0, slab.v1, 12), s01, projectIso(slab.u0, entV1, 0))}
          fill="#d6cab6"
          stroke="#b3a48d"
          strokeWidth="1"
        />
      </g>

      </>}
      {/* 2. Corridors, aisles, entrance threshold, and subtle directional floor guide lines */}
      <g aria-hidden="true">
        {/* Main spine corridor floor */}
        <polygon
          points={pts([
            floor(-82, 4, 0),
            floor(-20, 4, 0),
            floor(-20, 444, 0),
            floor(-82, 444, 0),
          ])}
          fill="#eae4d7"
        />

        {/* Horizontal row aisles */}
        {aisleVCenters.map((av, idx) => (
          <polygon
            key={`aisle-floor-${idx}`}
            points={pts([
              floor(-22, av - 24, 0),
              floor(colEndU + 18, av - 24, 0),
              floor(colEndU + 18, av + 22, 0),
              floor(-22, av + 22, 0),
            ])}
            fill="#eae4d7"
          />
        ))}

        {/* Entrance threshold apron */}
        <polygon
          points={pts([
            floor(slab.u0, entV0, 0),
            floor(slab.u0 + 30, entV0, 0),
            floor(slab.u0 + 30, entV1, 0),
            floor(slab.u0, entV1, 0),
          ])}
          fill="var(--gate-soft, #e9dcf7)"
          stroke="var(--gate-color, #7038a0)"
          strokeWidth="1.2"
        />

        {/* Subtle dashed directional walkway lines connecting Entrance -> Spine -> all 3 rows */}
        <polyline
          points={pts([
            floor(slab.u0 + 6, (entV0 + entV1) / 2, 0),
            floor(corridorSpineU, (entV0 + entV1) / 2, 0),
          ])}
          fill="none"
          stroke="var(--gate-color, #7038a0)"
          strokeWidth="1.8"
          strokeDasharray="4 4"
          opacity="0.72"
        />
        <polyline
          points={pts([
            floor(corridorSpineU, aisleVCenters[0], 0),
            floor(corridorSpineU, aisleVCenters[2], 0),
          ])}
          fill="none"
          stroke="#6f8d88"
          strokeWidth="1.6"
          strokeDasharray="5 5"
          opacity="0.65"
        />
        {aisleVCenters.map((av, idx) => (
          <line
            key={`guide-${idx}`}
            x1={floor(corridorSpineU, av, 0).x}
            y1={floor(corridorSpineU, av, 0).y}
            x2={floor(colEndU - 18, av, 0).x}
            y2={floor(colEndU - 18, av, 0).y}
            stroke="#8a9f9b"
            strokeWidth="1.35"
            strokeDasharray="5 5"
            opacity="0.6"
          />
        ))}

        {/* Entrance badge label */}
        <g transform={`translate(${entLabelPos.x - 16}, ${entLabelPos.y - 6})`}>
          <rect x="-34" y="-11" width="68" height="22" rx="5" fill="var(--gate-color, #7038a0)" stroke="var(--gate-color, #7038a0)" strokeWidth="1.2" />
          <text x="0" y="4" textAnchor="middle" className="iso-entrance-badge">
            {text("Lối ra vào", "Entry / Exit")}
          </text>
        </g>
      </g>

      {/* 3. Back common-area decorative utility rack (strictly outside storage bays) */}
      <IsoUtilityRack {...prop(-86, -12)} />

      {/* 4. All 12 Isometric Cutaway Storage Bays in back-to-front painter's order */}
      {orderedSlots.map((slot) => (
        <IsoStorageBay
          key={slot.unitId}
          slot={slot}
          onSelect={onSelect}
          tooltipText={tooltipText}
          pinnedTooltip={pinnedTooltip}
          onHoverChange={onHoverChange}
          onFocusChange={onFocusChange}
          onTogglePin={onTogglePin}
        />
      ))}

      {/* 5. Front-left common loading-zone decorative props (pallet + cartons + push cart) */}
      <IsoPalletWithBoxes {...prop(-88, 366)} />
      <IsoPushCart {...prop(-86, 308)} />

      {pinAnchor && <UnitMapPin size={46} x={pinAnchor.x - 23} y={pinAnchor.y - 52} />}

      {/* 7. Interactive tooltip ("Kho của bạn · [mã kho]") on top-most layer */}
      {showTooltip && tooltipPos && (
        <g className="rental-map-tooltip" pointerEvents="none" data-testid="map-unit-tooltip">
          <rect
            x={tooltipPos.clampedX - tooltipPos.pillW / 2}
            y={tooltipPos.pillY}
            width={tooltipPos.pillW}
            height="30"
            rx="6"
            fill="#282828"
          />
          <text
            x={tooltipPos.clampedX}
            y={tooltipPos.pillY + 19}
            textAnchor="middle"
            fill="#fffefa"
            fontSize="12.5"
            fontWeight="600"
          >
            {tooltipText}
          </text>
        </g>
      )}
    </svg>
  );
}
