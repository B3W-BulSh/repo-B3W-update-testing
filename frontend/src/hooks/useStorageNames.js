import { useMemo } from "react";
import { useLanguage } from "../context/LanguageContext";
import { customerEnglish } from "../locales/customerEnglish";
import { facilityAddress, facilityName, placeText, unitTypeName } from "../domain/usecases/storageNames";

// Facility names, addresses and unit type names from the database, in the selected language.
export function useStorageNames() {
  const { lang } = useLanguage();
  return useMemo(() => ({
    facility: (name) => facilityName(name, lang),
    address: (...parts) => facilityAddress(parts, lang),
    place: (text) => placeText(text, lang),
    unitType: (name) => unitTypeName(name, lang, customerEnglish),
  }), [lang]);
}
