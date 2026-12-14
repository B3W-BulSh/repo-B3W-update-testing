import { useEffect, useState } from "react";
import { apiClient } from "../api/apiClient";
import appConfig from "../config/appConfig";
import {
  isProtectedUploadUrl,
  resolveUploadRequestUrl as resolveUploadUrl,
} from "../domain/usecases/protectedUploadUrl";

export { isProtectedUploadUrl };

export function resolveUploadRequestUrl(url, apiBaseUrl = appConfig.api.baseUrl) {
  return resolveUploadUrl(url, apiBaseUrl);
}

function isSupportedUploadBlob(blob) {
  const contentType = (blob?.type || "").toLowerCase();
  return contentType.startsWith("image/") || contentType.startsWith("application/pdf");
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
        if (!isSupportedUploadBlob(blob)) {
          setBlobUrl("");
          onError?.(new Error(`Unsupported upload content-type: ${blob?.type || "unknown"}`));
          return;
        }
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
