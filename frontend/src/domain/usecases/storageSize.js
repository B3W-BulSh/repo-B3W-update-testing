const labels = { small: "Small", medium: "Medium", large: "Large" };
export function storageSizeCode(unitType) {
  return Object.hasOwn(labels, unitType?.sizeCode) ? unitType.sizeCode : null;
}
export function storageSizeLabel(code) {
  return labels[code] || "Unclassified";
}

// Same wording as the unit type names (data/storageCatalog.js, locales/customerEnglish.js):
// "Medium Freezer Unit · 20 m²" in English, "Kho đông lạnh Vừa · 20 m²" in Vietnamese.
const TYPE_NAMES = {
  en: { size: { small: "Compact", medium: "Medium", large: "Large" }, mode: { standard: "Standard", frozen: "Freezer" } },
  vi: { size: { small: "Nhỏ", medium: "Vừa", large: "Lớn" }, mode: { standard: "Kho thường", frozen: "Kho đông lạnh" } },
};
export function compactStorageType(unit, lang = "en") {
  const code = storageSizeCode(unit);
  if (!code) return unit.unitTypeName || "—";
  const names = TYPE_NAMES[lang === "vi" ? "vi" : "en"];
  const mode = names.mode[unit.storageMode];
  const size = names.size[code];
  const name = lang === "vi"
    ? [mode ?? "Kho", size].join(" ")
    : [size, mode, "Unit"].filter(Boolean).join(" ");
  return [name, unit.areaM2 != null ? `${unit.areaM2} m²` : null].filter(Boolean).join(" · ");
}
