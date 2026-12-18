import { ILLUSTRATIVE_UNIT_COUNT as capacity } from "./unitLocationMap.js";

export const blankZone = () => Array(capacity).fill(null);
export const typesOf = zone => zone.map(unit => unit?.typeId ?? null);
export const slotCode = (facility, zone, slot) =>
  "GB" + facility + "-Z" + String(zone + 1).padStart(2, "0") + "-" + String(slot + 1).padStart(2, "0");

export function generateZone(published, quantities) {
  const queue = [];
  for (const [type, count] of Object.entries(quantities)) {
    if (!Number.isInteger(count) || count < 0 || count > capacity) return null;
    for (let n = 0; n < count; n++) queue.push(Number(type));
  }
  if (queue.length > published.filter(x => !x).length) return null;
  return published.map(unit => unit?.typeId ?? queue.shift() ?? null);
}

export function copyZone(source, published) {
  if (!source?.some(Boolean) || published.some(Boolean)) return null;
  return typesOf(source);
}

export function summarize(zones, published, types) {
  let count = 0, additions = 0, area = 0, revenue = 0, missing = false;
  const blocked = new Set();
  zones.forEach((zone, z) => zone.forEach((id, i) => {
    if (!id) return;
    const type = types.find(t => t.id === id);
    count++;
    area += type?.areaM2 || 0;
    revenue += type?.rate || 0;
    if (!type?.rate) missing = true;
    if (!published[z]?.[i]) {
      additions++;
      if (!type?.bookable || !(type.rate > 0)) blocked.add(type?.name || "#" + id);
    }
  }));
  return { count, additions, area, revenue: missing ? null : revenue, blocked: [...blocked] };
}
