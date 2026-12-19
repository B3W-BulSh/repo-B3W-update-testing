import { useAuth } from "../context/AuthContext";
import { useManagerFacility } from "../context/ManagerFacilityContext";
import { useLanguage } from "../context/LanguageContext";
import { ADMIN_ROLES, BUSINESS_OPERATIONS_ROLES, MANAGER_ROLES, hasAnyRole } from "../constants/roles";
import { useStorageNames } from "./useStorageNames";

/**
 * Hook thống nhất shell dữ liệu cho giao diện Quản trị (Admin & Manager).
 * - Hỗ trợ đa ngôn ngữ (VIE & ENG) đồng bộ tự động.
 * - Tự động nhận diện quyền của người dùng (Admin / Manager).
 * - Cập nhật số lượng thông báo (badge) cho các mục cần duyệt.
 */
export function useManagementShell() {
  const names = useStorageNames();
  const { user, logout } = useAuth();
  const { activeFacility, loading: facilityLoading, pendingTransferCount, pendingTransfers } = useManagerFacility();
  const { t, lang } = useLanguage();
  const label = (vi, en) => lang === "vi" ? vi : en;

  const userRoles = (user?.roles || []).map((r) => r.toLowerCase());
  const isAdmin = hasAnyRole(userRoles, ADMIN_ROLES);
  const isOperations = hasAnyRole(userRoles, BUSINESS_OPERATIONS_ROLES);
  const isManager = hasAnyRole(userRoles, MANAGER_ROLES);

  const roleLabel = isAdmin
    ? t("nav.system_admin_group", "System Administrator")
    : isOperations
    ? t("nav.business_ops_group", "Business Operations Manager")
    : isManager
    ? t("nav.manager_ops", "Facility Manager")
    : "System Operations";

  const profile = {
    name: user?.fullName || user?.email?.split("@")[0] || "Administrator",
    email: user?.email || "",
    avatarUrl: user?.avatarUrl || null,
    role: roleLabel,
    roles: user?.roles || [],
    isAdmin,
    isOperations,
    isManager,
  };

  const activeHub = facilityLoading
    ? t("common.loading", "Loading facility...")
    : isAdmin || isOperations
    ? label("Hệ thống trung tâm", "Central System")
    : activeFacility
    ? `${activeFacility.code} — ${names.facility(activeFacility.name)}`
    : label("Tất cả cơ sở", "All Facilities");

  const statusBanner = {
    label: isAdmin ? "Admin Governance" : isOperations ? "Business Operations" : "Manager Console",
    detail: "TLS 1.3 • Online",
  };

  // Admin System Governance Group (Role 5)
  const adminGroupOperations = {
    id: "admin-operations",
    label: t("nav.system_admin_group", "System Administration"),
    badge: "SYS-ADMIN",
    items: [
      { id: "admin-facilities", label: t("nav.facilities", "Facilities Management"), icon: "warehouse", to: "/admin/facilities" },
      { id: "admin-warehouse-builder", label: label("Mặt bằng 3D", "3D warehouse maps"), icon: "view_in_ar", to: "/admin/warehouse-builder" },
      { id: "admin-pricing", label: t("nav.pricing", "Pricing Table"), icon: "payments", to: "/admin/pricing" },
      { id: "admin-policies", label: t("nav.policies", "Rental Policies"), icon: "gavel", to: "/admin/policies" },
      { id: "admin-users", label: t("nav.users_permissions", "Users & Permissions"), icon: "manage_accounts", to: "/admin/users" },
      { id: "admin-audit-log", label: label("Nhật ký hoạt động", "Audit logs"), icon: "history", to: "/admin/audit-log" },
      { id: "admin-login-history", label: label("Lịch sử đăng nhập", "Login history"), icon: "login", to: "/admin/login-history" },
    ],
  };

  // Business Operations Manager Groups (Role 4)
  const opsGroupReports = {
    id: "ops-reports",
    label: label("Báo cáo & Hiệu suất", "Reports & Monitoring"),
    items: [
      { id: "ops-overview", label: label("Tổng quan", "Overview"), icon: "dashboard", to: "/ops/dashboard" },
      { id: "ops-revenue", label: label("Doanh thu", "Revenue"), icon: "monitoring", to: "/ops/revenue" },
      { id: "ops-capacity", label: label("Công suất kho", "Storage capacity"), icon: "donut_large", to: "/ops/capacity" },
      { id: "ops-facility-report", label: label("Báo cáo cơ sở", "Facility report"), icon: "table_chart", to: "/ops/facility-report" },
    ],
  };

  const opsGroupOperations = {
    id: "ops-operations",
    label: label("Cơ sở & Chính sách giá", "Facilities & Policies"),
    badge: "BIZ-OPS",
    items: [
      { id: "ops-facilities", label: t("nav.facilities", "Facilities Management"), icon: "warehouse", to: "/ops/facilities" },
      { id: "ops-warehouse-builder", label: label("Thiết kế mặt bằng 3D", "3D warehouse builder"), icon: "view_in_ar", to: "/ops/warehouse-builder" },
      { id: "ops-unit-types", label: label("Loại ô kho", "Unit Types"), icon: "category", to: "/ops/unit-types" },
      { id: "ops-pricing", label: t("nav.pricing", "Pricing & Fee Rules"), icon: "payments", to: "/ops/pricing" },
      { id: "ops-policies", label: t("nav.policies", "Rental Policies"), icon: "gavel", to: "/ops/policies" },
      { id: "ops-delinquent", label: label("Quá hạn & Bồi thường", "Overdue & Claims"), icon: "receipt_long", to: "/ops/delinquent" },
    ],
  };

  // Manager Facility Operations Group
  const managerGroupOperations = {
    id: "manager-operations",
    label: t("nav.operations_group", "OPERATIONS"),
    badge: "FACILITY",
    items: [
      { id: "manager-dashboard", label: t("nav.dashboard", "Dashboard"), icon: "space_dashboard", to: "/manager/dashboard" },
      { id: "manager-reservations", label: t("nav.reservations", "Reservations"), icon: "book_online", to: "/manager/reservations" },
      { id: "manager-units", label: t("nav.units_layout", "Units & Layout"), icon: "grid_view", to: "/manager/units" },
      {
        id: "manager-transfer-requests",
        label: t("nav.transfers", "Transfers"),
        icon: "swap_horiz",
        to: "/manager/transfer-requests",
        badge: pendingTransferCount > 0 ? pendingTransferCount : undefined,
      },
      { id: "manager-tickets", label: t("nav.tickets", "Tickets"), icon: "support_agent", to: "/manager/tickets" },
      { id: "manager-expiring-contracts", label: t("nav.expiring_moveout", "Expiring & Move-out"), icon: "event_repeat", to: "/manager/expiring-contracts" },
      { id: "manager-users", label: t("nav.staff_customers", "Staff & Customers"), icon: "groups", to: "/manager/users" },
    ],
  };

  // Manager Finance Group
  const managerGroupFinance = {
    id: "manager-finance",
    label: t("nav.finance_group", "FINANCE"),
    badge: "OPERATIONS",
    items: [
      { id: "manager-refund-approvals", label: t("nav.refund_approvals", "Refund Approvals"), icon: "currency_exchange", to: "/manager/refund-approvals" },
      { id: "manager-charge-proposals", label: t("fm.charges.title"), icon: "receipt_long", to: "/manager/charge-proposals" },
      { id: "manager-agreements", label: t("nav.agreements", "Agreements"), icon: "contract", to: "/manager/agreements" },
      { id: "manager-delinquent-cases", label: t("nav.overdue", "Overdue"), icon: "assignment_late", to: "/manager/delinquent-cases" },
    ],
  };

  let sidebarNav = [];
  if (isAdmin) {
    sidebarNav = [adminGroupOperations];
  } else if (isOperations) {
    sidebarNav = [opsGroupReports, opsGroupOperations];
  } else {
    sidebarNav = [managerGroupOperations, managerGroupFinance];
  }

  const sidebarFooter = { version: "v2.0-UNIFIED" };
  const sidebarSectionBadge = isAdmin
    ? { label: "Admin Console", tag: "SYS-ADMIN" }
    : isOperations
    ? { label: "Business Ops", tag: "BIZ-OPS" }
    : { label: "Manager Console", tag: "FACILITY" };
  const sidebarNetworkStatus = { label: "System Security", detail: "TLS 1.3 • AES-256" };

  return {
    user,
    logout,
    isAdmin,
    isOperations,
    isManager,
    profile,
    activeHub,
    statusBanner,
    sidebarNav,
    sidebarFooter,
    sidebarSectionBadge,
    sidebarNetworkStatus,
    pendingTransferCount,
    pendingTransfers,
  };
}
