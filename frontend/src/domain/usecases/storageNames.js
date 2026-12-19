// Facility and unit type names are stored once in the database: facility names in Vietnamese
// ("Kho Lê Lợi - Chi nhánh Thủ Đức"), addresses unaccented in English ("01 Vo Van Ngan, Ho Chi Minh City"),
// unit types in Vietnamese ("Kho thường Nhỏ"). These helpers show them in the selected language.

const CITIES = [
  ["Ho Chi Minh City", "TP. Hồ Chí Minh"],
  ["Thu Duc City", "TP. Thủ Đức"],
  ["Ha Noi", "Hà Nội"],
  ["Hanoi", "Hà Nội"],
  ["Da Nang", "Đà Nẵng"],
];

const VI_LETTERS = /[̀-ͯ]/g;
export function stripVietnameseMarks(text) {
  return String(text).normalize("NFD").replace(VI_LETTERS, "").replace(/đ/g, "d").replace(/Đ/g, "D");
}

// "Kho Lê Lợi - Chi nhánh Thủ Đức" <-> "Le Loi Storage - Thu Duc Branch"
export function facilityName(name, lang) {
  const text = String(name ?? "").trim();
  if (!text) return text;
  if (lang === "en") {
    const match = /^Kho (.+?)\s*[-–]\s*Chi nhánh (.+)$/i.exec(text);
    if (match) return `${stripVietnameseMarks(match[1])} Storage - ${stripVietnameseMarks(match[2])} Branch`;
    const plain = /^Kho (.+)$/i.exec(text);
    return plain ? `${stripVietnameseMarks(plain[1])} Storage` : text;
  }
  return text;
}

// City names inside an address follow the selected language; street names are kept as stored.
export function placeText(text, lang) {
  let value = String(text ?? "");
  if (!value) return value;
  for (const [en, vi] of CITIES) {
    value = lang === "vi" ? value.split(en).join(vi) : value.split(vi).join(en);
  }
  return value;
}

export function facilityAddress(parts, lang) {
  const seen = new Set();
  return parts
    .filter(Boolean)
    .map(part => placeText(part, lang))
    .filter(part => (seen.has(part) ? false : seen.add(part)))
    .join(", ");
}

// `english` maps Vietnamese unit type names to English (locales/customerEnglish.js).
export function unitTypeName(name, lang, english) {
  const text = String(name ?? "").trim();
  if (!text || !english) return text;
  if (lang === "en") return english[text] ?? text;
  return Object.keys(english).find(vi => english[vi] === text) ?? text;
}
