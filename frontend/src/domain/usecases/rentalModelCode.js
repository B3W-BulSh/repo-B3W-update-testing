// Rental summaries may provide only the localized type name and floor area.
export function rentalModelCode(rental = {}) {
  const code = String(rental.unitTypeCode || "").toUpperCase();
  if (/^(STD|FRZ)-[SML]$/.test(code)) return code;

  const name = String(rental.unitTypeName || "").normalize("NFC").toLowerCase();
  const cold = rental.storageMode === "frozen" || code.startsWith("FRZ-") ||
    /lạnh|frozen|freeze|cold/.test(name) || /-COLD-/i.test(rental.unitCode);
  const area = Number(rental.areaM2);
  let size = "M";
  if (rental.sizeCode === "small" || /nhỏ|small|mini/.test(name)) size = "S";
  else if (rental.sizeCode === "large" || /lớn|large/.test(name)) size = "L";
  else if (rental.sizeCode !== "medium" && !/vừa|medium/.test(name)) {
    if (area > 0 && area <= 4) size = "S";
    else if (area > 20) size = "L";
  }
  return (cold ? "FRZ-" : "STD-") + size;
}
