// The public site (localhost / gobox.com) and the app (app.localhost / app.gobox.com) keep separate
// localStorage, so the chosen language is carried in a `lang` query parameter when moving between them.
export const LANG_PARAM = "lang";
const LANGS = ["vi", "en"];

// Adds the current language to a URL that moves to the other GoBox origin (site <-> app).
// `portalOrigins` lists those origins; any other URL (same origin, third-party sites such as
// Zalo or Google Maps, the API, mailto:, tel:) is returned unchanged.
export function withLanguage(href, lang, currentOrigin, portalOrigins = []) {
  if (!href || !LANGS.includes(lang)) return href;
  let url;
  try {
    url = new URL(href, currentOrigin);
  } catch {
    return href;
  }
  if (!/^https?:$/.test(url.protocol) || url.origin === currentOrigin) return href;
  if (!portalOrigins.includes(url.origin)) return href;
  url.searchParams.set(LANG_PARAM, lang);
  return url.toString();
}

// Reads a valid `lang` parameter and returns it with the URL that no longer carries it.
export function takeLanguageFromUrl(href) {
  const url = new URL(href);
  const lang = url.searchParams.get(LANG_PARAM);
  if (!LANGS.includes(lang)) return { lang: null, cleanUrl: null };
  url.searchParams.delete(LANG_PARAM);
  return { lang, cleanUrl: url.pathname + url.search + url.hash };
}
