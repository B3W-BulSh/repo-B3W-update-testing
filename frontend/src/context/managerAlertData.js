import { createContext, useContext } from "react";
import { formatVnd } from "../lib/utils";

const DAY_MS = 24 * 60 * 60 * 1000;

export function startOfToday() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}
export function daysUntil(value) {
  if (!value) return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  d.setHours(0, 0, 0, 0);
  return Math.round((d.getTime() - startOfToday().getTime()) / DAY_MS);
}
// Giờ ca trực: backend lưu giờ ca theo UTC giống trang Lịch trực
// Sửa chữ tiếng Việt bị lỗi mã hoá từ backend (UTF-8 bị đọc thành Windows-1252), vd "Kho thÆ°á»ng" → "Kho thường"
const CP1252 = { "€": 0x80, "‚": 0x82, "ƒ": 0x83, "„": 0x84, "…": 0x85, "†": 0x86, "‡": 0x87, "ˆ": 0x88, "‰": 0x89, "Š": 0x8a, "‹": 0x8b, "Œ": 0x8c, "Ž": 0x8e, "‘": 0x91, "’": 0x92, "“": 0x93, "”": 0x94, "•": 0x95, "–": 0x96, "—": 0x97, "˜": 0x98, "™": 0x99, "š": 0x9a, "›": 0x9b, "œ": 0x9c, "ž": 0x9e, "Ÿ": 0x9f };
export function fixText(value) {
  if (typeof value !== "string" || !/[ÃÄÆÅá»áº]/.test(value)) return value;
  try {
    const bytes = [];
    for (const ch of value) {
      const code = ch.codePointAt(0);
      if (code < 256) bytes.push(code);
      else if (CP1252[ch] != null) bytes.push(CP1252[ch]);
      else return value; // không phải lỗi mã hoá kiểu này
    }
    const out = new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(bytes));
    return out;
  } catch {
    return value;
  }
}

export function isColdUnit(unit) {
  const text = fixText(`${unit.storageCategory || ""} ${unit.categoryName || ""} ${unit.unitTypeName || ""}`).toLowerCase();
  return /cold|frozen|chill|lạnh|lanh/.test(text);
}
export function compactVnd(amount) {
  const n = Number(amount) || 0;
  if (Math.abs(n) >= 1e9) return `${(n / 1e9).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} tỷ ₫`;
  if (Math.abs(n) >= 1e6) return `${(n / 1e6).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} tr ₫`;
  return formatVnd(n);
}

export const ManagerAlerts = createContext(null);
export const useManagerAlerts = () => useContext(ManagerAlerts);
