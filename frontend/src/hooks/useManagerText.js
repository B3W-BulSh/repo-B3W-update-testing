import { useCallback } from "react";
import { useLanguage } from "../context/LanguageContext";

// Some shared dialogs still supply a pair of computed labels.
export function useManagerText() {
  const { lang, t } = useLanguage();
  return useCallback((key, english) => {
    if (english === undefined) return t(key);
    return lang === "en" ? english : key;
  }, [lang, t]);
}
