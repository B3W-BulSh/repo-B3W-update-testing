import { loginReturnPath, resolveLoginDestination } from "../domain/usecases/loginDestination";
import { lazy, Suspense } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import PageTransition from "../components/PageTransition";
import PortalVisualTheme from "../components/PortalVisualTheme";
import Header, { HeaderShellContext } from "../components/Header";
import CustomerLayouts from "../layouts/CustomerLayouts";
import StaffLayouts from "../layouts/StaffLayouts";
import AdminLayouts from "../layouts/AdminLayouts";
import RequireAuth from "../components/RequireAuth";
import { STAFF_ROLES, MANAGER_ROLES, BUSINESS_OPERATIONS_ROLES, ADMIN_ROLES, CUSTOMER_ROLES } from "../constants/roles";
import { useLanguage } from "../context/LanguageContext";
import { useAuth } from "../hooks/useAuth";
import { getDefaultRouteForUser } from "../constants/roles";
import { canonicalPath } from "../constants/routePaths";

// Eagerly loaded critical guest routes for instant response
import CustomerHome from "../pages/CustomerHome";
import Locations from "../pages/Locations";
import ContactPage from "../pages/ContactPage";
import PortalAuthPage from "../pages/PortalAuthPage";
import AuthHandoff from "../pages/AuthHandoff";

import { CustomerActivityProvider } from "../context/CustomerActivityContext";
const CustomerVouchers = lazy(() => import("../pages/CustomerVouchers"));
const CustomerDashboard = lazy(() => import("../pages/CustomerDashboard"));
const CustomerStorageBooking = lazy(() => import("../pages/CustomerStorageBooking"));

// Lazy-loaded customer routes (code-split on demand)
const CustomerStorageDetail = lazy(() => import("../pages/CustomerStorageDetail"));
const CustomerBilling = lazy(() => import("../pages/CustomerBilling"));
const Profile = lazy(() => import("../pages/Profile"));
const CustomerPaymentCheckout = lazy(() => import("../pages/CustomerPaymentCheckout"));
const CustomerQrPayment = lazy(() => import("../pages/CustomerQrPayment"));
const CustomerReservationDetail = lazy(() => import("../pages/CustomerReservationDetail"));
const CustomerSupport = lazy(() => import("../pages/CustomerSupport"));
const HelpCenter = lazy(() => import("../pages/HelpCenter"));
const BookingFlow = lazy(() => import("../pages/BookingFlow"));
const StorageCatalog = lazy(() => import("../pages/StorageCatalog"));
const StorageTypeDetail = lazy(() => import("../pages/StorageTypeDetail"));
const CustomerMyUnits = lazy(() => import("../pages/CustomerMyUnits"));
const CustomerStoragePass = lazy(() => import("../pages/CustomerStoragePass"));

// Lazy-loaded staff portal
const StaffDashboard = lazy(() => import("../pages/StaffDashboard"));
const WarehouseBuilder = lazy(() => import("../pages/WarehouseBuilder"));
const AdminUnitTypesPage = lazy(() => import("../pages/AdminUnitTypesPage"));
const AdminDelinquentAndClaimsPage = lazy(() => import("../pages/AdminDelinquentAndClaimsPage"));
const StaffInspectionsPage = lazy(() => import("../pages/StaffInspectionsPage"));

// Lazy-loaded management & operations portal
const ManagerUnits = lazy(() => import("../pages/ManagerUnits"));
const ManagerDashboard = lazy(() => import("../pages/ManagerDashboard"));
const ManagerTransferRequests = lazy(() => import("../pages/ManagerTransferRequests"));
const ManagerChargeProposals = lazy(() => import("../pages/ManagerChargeProposals"));
const ManagerRefundApprovals = lazy(() => import("../pages/ManagerRefundApprovals"));
const ManagerAgreements = lazy(() => import("../pages/ManagerAgreements"));
const ManagerReservations = lazy(() => import("../pages/ManagerReservations"));
const ManagerAgreementDetailPage = lazy(() => import("../pages/ManagerAgreementDetailPage"));
const ManagerDelinquentCases = lazy(() => import("../pages/ManagerDelinquentCases"));
const ManagerFacilityUsersPage = lazy(() => import("../pages/ManagerFacilityUsersPage"));
const ManagerTicketsPage = lazy(() => import("../pages/ManagerTicketsPage"));
const ManagerExpiringContractsPage = lazy(() => import("../pages/ManagerExpiringContractsPage"));

// Lazy-loaded admin governance portal
const AdminDashboard = lazy(() => import("../pages/AdminDashboard"));
const AdminUsers = lazy(() => import("../pages/AdminUsers"));
const AdminUserDetail = lazy(() => import("../pages/AdminUserDetail"));
const AdminCrudPage = lazy(() => import("../pages/AdminCrudPage"));
const AdminLoginHistory = lazy(() => import("../pages/AdminLoginHistory"));
const AdminAuditLog = lazy(() => import("../pages/AdminAuditLog"));
const AdminPoliciesPage = lazy(() => import("../pages/AdminPoliciesPage"));
const ManagerPricing = lazy(() => import("../pages/ManagerPricing"));

const MANAGEMENT_PATH = /^\/(manager|admin|ops)(\/|$)/;

function RouteSuspenseFallback() {
  const { t } = useLanguage();
  return (
    <div className="flex min-h-[50vh] w-full items-center justify-center p-8">
      <div className="flex flex-col items-center gap-3">
        <span className="material-symbols-outlined animate-spin text-[32px] text-[#1d5fe5]">
          progress_activity
        </span>
        <span className="text-[12px] font-semibold text-[#8996a9]">{t("common.loading", "Đang tải dữ liệu...")}</span>
      </div>
    </div>
  );
}

function GuestAuth() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <RouteSuspenseFallback />;
  // PortalAuthPage owns the one-time return after expiry. Do not race its
  // navigation when adoptSession updates the user before the router commits.
  if (new URLSearchParams(location.search).get("sessionExpired") === "true") return <PortalAuthPage />;
  if (user) {
    const origin = location.state?.from;
    const query = new URLSearchParams(location.search);
    const from = loginReturnPath(
      typeof origin === "string"
        ? origin
        : origin?.pathname
          ? `${origin.pathname}${origin.search || ""}${origin.hash || ""}`
          : query.get("next") || ""
    );
    return <Navigate to={resolveLoginDestination(user, from)} replace />;
  }
  return <PortalAuthPage />;
}

// Every page that shows the GoBox top menu shares one header: it stays in place while only the page below changes.
// (Help centre, sign-in, the staff portal and the manager/admin console draw their own chrome.)
const SHELL_PATHS = [
  "/customer/vouchers",
  "/home", "/locations", "/contact", "/customer/support", "/customer/storage-detail", "/customer/legacy-booking", "/account/profile",
  "/customer/dashboard", "/customer/returns", "/customer/vouchers", "/storage", "/customer/booking", "/customer/qr-payment", "/customer/my-units", "/customer/access-control", "/customer/storage-pass", "/customer/storage-management",
  "/customer/billing", "/customer/checkout", "/customer/payment", "/customer/reservations",
  // Staff portal (/staff/dashboard, /staff/shifts) uses the same sidebar + topbar as the manager console instead.
];
const usesSharedHeader = (pathname) => SHELL_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));

// Central route table: public guest exploration (/home) plus protected routes.
function RouteAlias({ to }) {
  const location = useLocation();
  return <Navigate to={`${to}${location.search}${location.hash}`} state={location.state} replace />;
}
function RoleLanding() {
  const { user, loading } = useAuth();
  if (loading) return <RouteSuspenseFallback />;
  return <Navigate to={user ? getDefaultRouteForUser(user) : "/home"} replace />;
}
function AccessDenied() {
  const { lang } = useLanguage();
  return <div role="alert" className="p-8 text-center">{lang === "vi" ? "Tài khoản chưa có vai trò được hỗ trợ. Vui lòng liên hệ quản trị viên." : "Your account has no supported role. Please contact an administrator."}</div>;
}
function AppRoutes() {
  const location = useLocation();

  const { user } = useAuth();
  const canonical = canonicalPath(location.pathname);
  if (canonical !== location.pathname) return <Navigate to={`${canonical}${location.search}${location.hash}`} state={location.state} replace />;


  const managerProfile = location.pathname === "/account/profile" && getDefaultRouteForUser(user) === "/manager/dashboard";
  const shell = !managerProfile && usesSharedHeader(location.pathname);
  return (
    <CustomerActivityProvider>
    <HeaderShellContext.Provider value={shell}>
    <PortalVisualTheme managerProfile={managerProfile}>
    {shell && <Header shell />}
    <PageTransition>
      <Suspense fallback={<RouteSuspenseFallback />}>
        {/* Trang quản trị (manager/admin/ops) dùng chung key để sidebar + topbar không bị dựng lại khi đổi trang */}
        <Routes location={location} key={MANAGEMENT_PATH.test(location.pathname) ? "management-shell" : location.pathname}>
          {/* Default route opens Home page directly for guest exploration */}
          <Route path="/" element={<RoleLanding />} />
          <Route path="/access-denied" element={<AccessDenied />} />
          <Route path="/login" element={<GuestAuth />} />
          <Route path="/register" element={<GuestAuth />} />
          {/* Receives the session from the home-page sign-in popup */}
          <Route path="/auth-handoff" element={<AuthHandoff />} />

          {/* Public customer browsing */}
          <Route element={<CustomerLayouts />}>
            <Route path="/home" element={<CustomerHome />} />
            <Route path="/locations" element={<Locations />} />
            <Route path="/case-study" element={<Navigate to="/home" replace />} />
            <Route path="/contact" element={<ContactPage />} />
            {/* Public help centre; "Gửi yêu cầu" there leads to /support */}
            <Route path="/help" element={<HelpCenter />} />
            <Route path="/help/:topicId" element={<HelpCenter />} />
            {/* Public unit catalogue; booking actions below require Customer */}
            <Route path="/storage" element={<StorageCatalog />} />
            <Route path="/storage/:unitTypeId" element={<StorageTypeDetail />} />

            {/* Shared account page, followed by Customer-only routes */}
            <Route element={<RequireAuth />}>
              <Route path="/account/profile" element={managerProfile ? <AdminLayouts><Profile managerView /></AdminLayouts> : <Profile />} />
            </Route>
            <Route element={<RequireAuth allowedRoles={CUSTOMER_ROLES} />}>
              <Route path="/customer/storage-detail" element={<CustomerStorageDetail />} />
              <Route path="/customer/legacy-booking" element={<BookingFlow />} />
              <Route path="/customer/support" element={<CustomerSupport />} />
              <Route path="/customer/returns" element={<Navigate to="/customer/billing?tab=returns" replace />} />
              <Route path="/customer/vouchers" element={<CustomerVouchers />} />
              <Route path="/customer/dashboard" element={<CustomerDashboard />} />
              <Route path="/customer/booking" element={<CustomerStorageBooking />} />
              <Route path="/customer/my-units" element={<CustomerMyUnits />} />
              <Route path="/customer/my-storages" element={<RouteAlias to="/customer/my-units" />} />
              <Route path="/customer/access-control" element={<RouteAlias to="/customer/my-units" />} />
              <Route path="/customer/access-ccontrol" element={<RouteAlias to="/customer/access-control" />} />
              <Route path="/customer/storage-pass" element={<CustomerStoragePass />} />
              <Route path="/customer/storage-management" element={<RouteAlias to="/customer/my-units" />} />
            </Route>
            <Route element={<RequireAuth allowedRoles={CUSTOMER_ROLES} />}>
              <Route path="/customer/checkout" element={<CustomerPaymentCheckout />} />
              <Route path="/customer/qr-payment" element={<CustomerQrPayment />} />
              <Route path="/customer/reservations/:id" element={<CustomerReservationDetail />} />
              <Route path="/customer/payment" element={<CustomerPaymentCheckout />} />
              <Route path="/customer/billing" element={<CustomerBilling />} />
            </Route>
          </Route>

          {/* Protected staff portal */}
          <Route element={<RequireAuth allowedRoles={STAFF_ROLES} />}>
            <Route element={<StaffLayouts />}>
              <Route path="/staff/dashboard" element={<StaffDashboard />} />
              <Route path="/staff/shifts" element={<StaffDashboard initialTab="shifts" />} />
              <Route path="/staff/support-tickets" element={<RouteAlias to="/staff/dashboard" />} />
              <Route path="/staff/tickets" element={<RouteAlias to="/staff/dashboard" />} />
              <Route path="/staff/move-outs" element={<StaffInspectionsPage />} />
              <Route path="/staff/inspections" element={<StaffInspectionsPage />} />
              {/* Đóng/Vô hiệu hóa toàn bộ route dẫn tới trang tạo đơn tại quầy (Walk-in Booking) */}
              <Route path="/staff/walk-in" element={<RouteAlias to="/staff/dashboard" />} />
              <Route path="/staff/walk-in-booking" element={<RouteAlias to="/staff/dashboard" />} />
              <Route path="/staff/booking" element={<RouteAlias to="/staff/dashboard" />} />
            </Route>
          </Route>

          {/* Protected management portal: shared layout chrome for Manager & Admin */}
          <Route element={<RequireAuth allowedRoles={[...MANAGER_ROLES, ...BUSINESS_OPERATIONS_ROLES, ...ADMIN_ROLES]} />}>
          <Route element={<AdminLayouts />}>
            {/* Manager operations console: accessible to Facility Managers only */}
            <Route element={<RequireAuth allowedRoles={MANAGER_ROLES} />}>
              <Route path="/manager/dashboard" element={<ManagerDashboard />} />
              <Route path="/manager/dashboard/attention" element={<ManagerDashboard />} />
              <Route path="/manager/dashboard/handovers" element={<RouteAlias to="/manager/reservations" />} />
              <Route path="/manager/units" element={<ManagerUnits />} />
              <Route path="/manager/transfer-requests" element={<ManagerTransferRequests />} />
              <Route path="/manager/shifts" element={<Navigate to="/manager/dashboard?tab=tasks" replace />} />
              <Route path="/manager/reservations/handovers" element={<RouteAlias to="/manager/reservations" />} />
              <Route path="/manager/tickets" element={<ManagerTicketsPage />} />
              <Route path="/manager/move-outs" element={<ManagerExpiringContractsPage />} />
              <Route path="/manager/expiring-contracts" element={<ManagerExpiringContractsPage />} />
              <Route path="/manager/charge-proposals" element={<ManagerChargeProposals />} />
              <Route path="/manager/refund-approvals" element={<ManagerRefundApprovals />} />
              <Route path="/manager/reservations" element={<ManagerReservations />} />
              <Route path="/manager/agreements" element={<ManagerAgreements />} />
              <Route path="/manager/agreements/:id" element={<ManagerAgreementDetailPage />} />
              <Route path="/manager/delinquent-cases" element={<ManagerDelinquentCases />} />
              <Route path="/manager/users" element={<ManagerFacilityUsersPage />} />
              <Route path="/manager/facility-users" element={<ManagerFacilityUsersPage />} />
            </Route>

            <Route element={<RequireAuth allowedRoles={BUSINESS_OPERATIONS_ROLES} />}>
              <Route path="/ops/dashboard" element={<AdminDashboard />} />
              <Route path="/ops/revenue" element={<AdminDashboard section="revenue" />} />
              <Route path="/ops/capacity" element={<AdminDashboard section="capacity" />} />
              <Route path="/ops/facility-report" element={<AdminDashboard section="facilities" />} />
              <Route path="/ops/warehouse-builder" element={<WarehouseBuilder />} />
              <Route path="/ops/facilities" element={<AdminCrudPage resource="facilities" />} />
              <Route path="/ops/facilities/:id" element={<AdminCrudPage resource="facilities" />} />
              <Route path="/ops/pricing" element={<ManagerPricing />} />
              <Route path="/ops/policies" element={<AdminPoliciesPage />} />
              <Route path="/ops/unit-types" element={<AdminUnitTypesPage />} />
              <Route path="/ops/delinquent" element={<AdminDelinquentAndClaimsPage initialTab="delinquent" />} />
              <Route path="/ops/compensation" element={<AdminDelinquentAndClaimsPage initialTab="claims" />} />
            </Route>

            {/* Admin governance portal: strictly restricted to System Administrators */}
            <Route element={<RequireAuth allowedRoles={ADMIN_ROLES} />}>
              <Route path="/admin/dashboard" element={<AdminDashboard />} />
              <Route path="/admin/revenue" element={<AdminDashboard key="revenue" section="revenue" />} />
              <Route path="/admin/capacity" element={<AdminDashboard key="capacity" section="capacity" />} />
              <Route path="/admin/facility-report" element={<AdminDashboard key="facilities" section="facilities" />} />
              <Route path="/admin/warehouse-builder" element={<WarehouseBuilder readOnly />} />
              <Route path="/admin/facilities" element={<AdminCrudPage key="facilities" resource="facilities" />} />
              <Route path="/admin/facilities/:id" element={<AdminCrudPage key="facility-detail" resource="facilities" />} />
              <Route path="/admin/users" element={<AdminUsers />} />
              <Route path="/admin/users/:id" element={<AdminUserDetail />} />
              <Route path="/admin/login-history" element={<AdminLoginHistory />} />
              <Route path="/admin/audit-log" element={<AdminAuditLog />} />
              <Route path="/admin/pricing" element={<ManagerPricing readOnly />} />
              <Route path="/admin/policies" element={<AdminPoliciesPage />} />
            </Route>
          </Route>

          </Route>

          {/* Catch-all fallback */}
          <Route path="*" element={<RoleLanding />} />
        </Routes>
      </Suspense>
    </PageTransition>
    </PortalVisualTheme>
    </HeaderShellContext.Provider>
    </CustomerActivityProvider>
  );
}

export default AppRoutes;
