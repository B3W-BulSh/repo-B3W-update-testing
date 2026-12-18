import { useLanguage } from "../context/LanguageContext";
import { ROLE_OPTIONS, USER_STATUS_OPTIONS, USER_ROLES } from "../constants/roles";

const vietnamese = {
  [USER_ROLES.CUSTOMER]: "Khách hàng",
  [USER_ROLES.FACILITY_STAFF]: "Nhân viên cơ sở",
  [USER_ROLES.FACILITY_MANAGER]: "Quản lý cơ sở",
  [USER_ROLES.BUSINESS_OPERATIONS_MANAGER]: "Quản lý vận hành kinh doanh",
  [USER_ROLES.SYSTEM_ADMINISTRATOR]: "Quản trị viên hệ thống",
  active: "Hoạt động",
  disabled: "Vô hiệu hóa",
  locked: "Đã khóa",
};

export function useAdminUserLabels() {
  const { lang, t } = useLanguage();
  const label = (vi, en) => lang === "vi" ? vi : en;
  const localize = ([code, en]) => [code, label(vietnamese[code] ?? en, en)];
  const roles = ROLE_OPTIONS.map(localize);
  const statuses = USER_STATUS_OPTIONS.map(localize);
  const roleLabel = code => roles.find(([key]) => key === code)?.[1] ?? code;
  const statusLabel = code => statuses.find(([key]) => key === code)?.[1] ?? code;
  const locale = label("vi-VN", "en-US");
  const dateTime = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeStyle: "short" });
  const dateOnly = new Intl.DateTimeFormat(locale, { dateStyle: "short", timeZone: "UTC" });
  function formatDate(value) {
    if (!value) return "—";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "—";
    return (String(value).length === 10 ? dateOnly : dateTime).format(date);
  }
  return { t, label, roles, statuses, roleLabel, statusLabel, formatDate };
}
