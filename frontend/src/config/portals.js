import { getPortalOrigins } from "./portalOrigins";
import { withLanguage } from "../domain/usecases/languageHandoff";
export const portals = getPortalOrigins(window.location.origin, import.meta.env);
export const appUrl = (path = "/login") => `${portals.app}${path}`;
export const siteUrl = (path = "/home") => `${portals.site}${path}`;

// Adds `?lang=` only when `href` goes to the other GoBox origin (never to third-party sites).
export const withPortalLanguage = (href, lang) =>
  withLanguage(href, lang, window.location.origin, [portals.site, portals.app]);

// Use for window.location changes that leave this origin: the other origin has its own
// localStorage, so the chosen language travels in the URL (see LanguageContext).
export function crossOriginUrl(href) {
  let lang = null;
  try { lang = localStorage.getItem("app_language"); } catch { /* storage blocked */ }
  return withPortalLanguage(href, lang);
}
