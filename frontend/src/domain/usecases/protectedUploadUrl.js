export function isProtectedUploadUrl(url) {
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith("data:") || trimmed.startsWith("blob:")) return false;
  try {
    if (/^https?:\/\//i.test(trimmed)) {
      return new URL(trimmed).pathname.startsWith("/uploads/");
    }
  } catch {
    return false;
  }
  return trimmed.startsWith("/uploads/");
}

export function resolveUploadRequestUrl(url, apiBaseUrl = "") {
  const trimmed = url.trim();
  const pathWithQuery = /^https?:\/\//i.test(trimmed)
    ? (() => {
        const parsed = new URL(trimmed);
        return `${parsed.pathname}${parsed.search}`;
      })()
    : trimmed;

  const base = (apiBaseUrl || "").trim();
  if (/^https?:\/\//i.test(base)) {
    return `${new URL(base).origin}${pathWithQuery}`;
  }
  return pathWithQuery;
}
