import { getPortalOrigins } from "./portalOrigins";
import { withLanguage } from "../domain/usecases/languageHandoff";
export const portals = getPortalOrigins(window.location.origin, import.meta.env);
export const appUrl = (path = "/login") => `${portals.app}${path}`;
export const siteUrl = (path = "/home") => `${portals.site}${path}`;

// Use for window.location changes that leave this origin: the other origin has its own
// localStorage, so the chosen language travels in the URL (see LanguageContext).
export function crossOriginUrl(href) {
  let lang = null;
  try { lang = localStorage.getItem("app_language"); } catch { /* storage blocked */ }
  return withLanguage(href, lang, window.location.origin);
}
