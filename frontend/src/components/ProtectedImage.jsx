import { useEffect, useState } from "react";
import { apiClient } from "../api/apiClient";
import appConfig from "../config/appConfig";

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

function resolveUploadRequestUrl(url) {
  const trimmed = url.trim();
  const pathWithQuery = /^https?:\/\//i.test(trimmed)
    ? (() => {
        const parsed = new URL(trimmed);
        return `${parsed.pathname}${parsed.search}`;
      })()
    : trimmed;

  const base = appConfig.api.baseUrl || "";
  if (/^https?:\/\//i.test(base)) {
    return `${new URL(base).origin}${pathWithQuery}`;
  }
  return pathWithQuery;
}

export async function openProtectedFile(url) {
  if (!isProtectedUploadUrl(url)) {
    window.open(url, "_blank", "noopener,noreferrer");
    return;
  }
  const blob = await apiClient.get(resolveUploadRequestUrl(url), {
    baseURL: "",
    responseType: "blob",
  });
  const objectUrl = URL.createObjectURL(blob);
  window.open(objectUrl, "_blank", "noopener,noreferrer");
  setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
}

export default function ProtectedImage({ src, alt = "", onError, ...props }) {
  const needsAuth = isProtectedUploadUrl(src);
  const [blobUrl, setBlobUrl] = useState(needsAuth ? "" : src || "");

  useEffect(() => {
    if (!needsAuth) {
      setBlobUrl(src || "");
      return undefined;
    }

    let cancelled = false;
    let objectUrl = "";

    apiClient
      .get(resolveUploadRequestUrl(src), {
        baseURL: "",
        responseType: "blob",
      })
      .then((blob) => {
        if (cancelled) return;
        objectUrl = URL.createObjectURL(blob);
        setBlobUrl(objectUrl);
      })
      .catch((err) => {
        if (!cancelled) {
          setBlobUrl("");
          onError?.(err);
        }
      });

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [src, needsAuth]);

  if (!blobUrl) return null;
  return <img src={blobUrl} alt={alt} onError={onError} {...props} />;
}
