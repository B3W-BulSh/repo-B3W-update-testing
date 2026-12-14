export const ILLUSTRATIVE_ROWS = 3;
export const ILLUSTRATIVE_COLS = 4;
export const ILLUSTRATIVE_UNIT_COUNT = ILLUSTRATIVE_ROWS * ILLUSTRATIVE_COLS;

// 2.5D Isometric architectural projection configuration (2:1 dimetric slope)
// +u: down-right along a row of 4 units
// +v: down-left across the 3 rows from back to front
// +z: straight up (cutaway wall height)
export const ISO_CONFIG = {
  viewWidth: 980,
  viewHeight: 576,
  originX: 520,
  originY: 108,
  scaleX: 0.85,
  scaleY: 0.425,
  bayWidthU: 96,
  bayDepthV: 66,
  bayHeightZ: 28,
  colGapU: 16,
  aisleDepthV: 94,
};

export function projectIso(u, v, z = 0) {
  const x = ISO_CONFIG.originX + (u - v) * ISO_CONFIG.scaleX;
  const y = ISO_CONFIG.originY + (u + v) * ISO_CONFIG.scaleY - z;
  return { x: Number(x.toFixed(2)), y: Number(y.toFixed(2)) };
}

export function isColdUnitCode(unitCode) {
  const code = String(unitCode || "").toUpperCase();
  return code.includes("-COLD-") || code.includes("-FRZ-") || code.startsWith("FRZ-");
}

export function classifyUnitLocationState(data) {
  if (!data) return "count_mismatch";
  if (!data.hasAssignedUnit) return "unassigned";

  const units = Array.isArray(data.units) ? data.units : [];

  if (data.isIllustrative === false) {
    if (!data.hasMapLayout || units.length === 0) {
      return "not_in_map";
    }

    const validCoords = units.every(
      (u) =>
        Number.isFinite(Number(u?.x)) &&
        Number.isFinite(Number(u?.y)) &&
        Number(u?.width) > 0 &&
        Number(u?.height) > 0
    );
    if (!validCoords) {
      return "not_in_map";
    }

    const uniqueIds = new Set(units.map((u) => Number(u?.unitId)).filter((id) => Number.isInteger(id) && id > 0));
    if (uniqueIds.size !== units.length) {
      return "not_in_map";
    }

    const customerMatches = units.filter((u) => Boolean(u?.isCustomerUnit));
    return customerMatches.length === 1 ? "ready" : "not_in_map";
  }

  const expected = Number(data.expectedUnitCount) || ILLUSTRATIVE_UNIT_COUNT;
  const actual = Number.isFinite(Number(data.actualUnitCount)) ? Number(data.actualUnitCount) : units.length;

  if (data.layoutIssueCode === "unit_count_mismatch" || actual !== expected) {
    return "count_mismatch";
  }

  if (units.length !== expected) {
    return "count_mismatch";
  }

  // Ensure every slot has a unique real unitId (never duplicate or fabricate cells)
  const uniqueIds = new Set(units.map((u) => Number(u?.unitId)).filter((id) => Number.isInteger(id) && id > 0));
  if (uniqueIds.size !== expected) {
    return "count_mismatch";
  }

  const customerMatches = units.filter((u) => Boolean(u?.isCustomerUnit));
  if (!data.hasMapLayout || customerMatches.length !== 1) {
    return "not_in_map";
  }

  return "ready";
}

export function buildCoordinateSlots(units = []) {
  if (!Array.isArray(units) || units.length === 0) {
    return { slots: [], viewWidth: ISO_CONFIG.viewWidth, viewHeight: ISO_CONFIG.viewHeight };
  }

  const raw = units.map((u) => ({
    unitId: Number(u.unitId),
    unitCode: String(u.unitCode || "").trim(),
    isCold: isColdUnitCode(u.unitCode),
    isCustomerUnit: Boolean(u.isCustomerUnit),
    x: Number(u.x),
    y: Number(u.y),
    width: Math.max(1, Number(u.width) || 22),
    height: Math.max(1, Number(u.height) || 16),
    rotationDegrees: Number(u.rotationDegrees) || 0,
  }));

  const minX = Math.min(...raw.map((u) => u.x));
  const minY = Math.min(...raw.map((u) => u.y));
  const maxX = Math.max(...raw.map((u) => u.x + u.width));
  const maxY = Math.max(...raw.map((u) => u.y + u.height));

  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const viewWidth = ISO_CONFIG.viewWidth;
  const viewHeight = ISO_CONFIG.viewHeight;
  const padX = 72;
  const padTop = 86;
  const padBottom = 56;
  const scale = Math.min((viewWidth - padX * 2) / spanX, (viewHeight - padTop - padBottom) / spanY);
  const offsetX = (viewWidth - spanX * scale) / 2 - minX * scale;
  const offsetY = padTop + (viewHeight - padTop - padBottom - spanY * scale) / 2 - minY * scale;

  const slots = raw.map((u) => {
    const sx = Number((u.x * scale + offsetX).toFixed(2));
    const sy = Number((u.y * scale + offsetY).toFixed(2));
    const sw = Number((u.width * scale).toFixed(2));
    const sh = Number((u.height * scale).toFixed(2));
    return {
      ...u,
      sx,
      sy,
      sw,
      sh,
      centerX: Number((sx + sw / 2).toFixed(2)),
      centerY: Number((sy + sh / 2).toFixed(2)),
    };
  });

  return { slots, viewWidth, viewHeight };
}

export function buildIllustrativeSlots(units = []) {
  if (!Array.isArray(units) || units.length !== ILLUSTRATIVE_UNIT_COUNT) {
    return [];
  }

  const colPitch = ISO_CONFIG.bayWidthU + ISO_CONFIG.colGapU;
  const rowPitch = ISO_CONFIG.bayDepthV + ISO_CONFIG.aisleDepthV;

  return units.map((unit, idx) => {
    const rowIndex =
      Number.isInteger(unit.rowIndex) && unit.rowIndex >= 0 && unit.rowIndex < ILLUSTRATIVE_ROWS
        ? unit.rowIndex
        : Math.floor(idx / ILLUSTRATIVE_COLS);
    const colIndex =
      Number.isInteger(unit.colIndex) && unit.colIndex >= 0 && unit.colIndex < ILLUSTRATIVE_COLS
        ? unit.colIndex
        : idx % ILLUSTRATIVE_COLS;

    const u = colIndex * colPitch;
    const v = rowIndex * rowPitch;
    const du = ISO_CONFIG.bayWidthU;
    const dv = ISO_CONFIG.bayDepthV;
    const dz = ISO_CONFIG.bayHeightZ;
    const center = projectIso(u + du / 2, v + dv / 2, dz / 2);

    return {
      unitId: Number(unit.unitId),
      unitCode: String(unit.unitCode || "").trim(),
      isCold: isColdUnitCode(unit.unitCode),
      rowIndex,
      colIndex,
      isCustomerUnit: Boolean(unit.isCustomerUnit),
      u,
      v,
      du,
      dv,
      dz,
      centerX: center.x,
      centerY: center.y,
    };
  });
}

export function formatCustomerUnitTooltip(unitCode, lang = "vi") {
  const code = String(unitCode || "").trim();
  if (lang === "en") {
    return code ? `Your unit · ${code}` : "Your unit";
  }
  return code ? `Kho của bạn · ${code}` : "Kho của bạn";
}
