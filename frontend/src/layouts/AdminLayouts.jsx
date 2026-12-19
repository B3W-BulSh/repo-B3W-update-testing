import { localizeInvalidField, clearFieldError } from "../locales/operations";
import { ManagerAlertsProvider } from "../context/ManagerAlerts";
import { Suspense, useCallback, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import AdminSidebar from "../components/AdminSidebar";
import AdminTopbar from "../components/AdminTopbar";
import { useManagementShell } from "../hooks/useManagementShell";
import { ManagerFacilityProvider, useManagerFacility } from "../context/ManagerFacilityContext";
import "../styles/admin.css";
import "../styles/admin-reference.css";
import "../styles/admin-tasks.css";
import FacilitySwitcher from "../components/FacilitySwitcher";

import { ManagerRail, ManagerSections } from "../components/ManagerNavigation";
import "../styles/manager-workspace.css";

function ContentLoading() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center" role="status" aria-live="polite">
      <span className="material-symbols-outlined animate-spin text-[28px] text-[#835132]" aria-hidden="true">progress_activity</span>
    </div>
  );
}

function ManagementShell({ children }) {
  const {
    profile,
    sidebarNav,
    logout,
  } = useManagementShell();

  const { pathname } = useLocation();
  const { beforeLogout } = useManagerFacility();
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const closeMobileSidebar = useCallback(() => setMobileSidebarOpen(false), []);

  // Check if current route is an Admin route or user is Admin
  const isAdminView = Boolean(profile?.isAdmin || profile?.isOperations || pathname.startsWith("/admin/"));

  // Khớp item menu đang kích hoạt: chính xác hoặc tiền tố cho các trang chi tiết
  const activeId = sidebarNav
    .flatMap((group) => group.items)
    .find(
      (item) =>
        pathname === item.to ||
        (item.to !== "/admin/dashboard" && pathname.startsWith(item.to))
    )?.id;

  // Trang Manager không hiện thanh "Facility" nữa (cơ sở được phân công tự chọn trong ManagerFacilityContext).
  // Chỉ trang giá của Ops vẫn cần chọn cơ sở.

  const shell = (
    <div className={`admin-shell ${isAdminView ? "admin-reference admin-task-shell" : "fm-shell"} relative flex min-h-screen bg-white dark:bg-zinc-950 text-[#0b1c30] dark:text-zinc-100`}>
      <AdminSidebar
        navGroups={sidebarNav}
        activeId={activeId}
        isOpen={mobileSidebarOpen}
        onClose={closeMobileSidebar}
        isAdmin={Boolean(isAdminView)}
        isOperations={profile?.isOperations}
        homePath={profile?.isOperations ? "/ops/dashboard" : profile?.isAdmin ? "/admin/dashboard" : "/manager/dashboard"}
      >
        {!isAdminView ? <ManagerRail groups={sidebarNav} active={activeId} close={closeMobileSidebar} /> : null}
      </AdminSidebar>
      <div className="management-column flex min-w-0 flex-1 flex-col w-full">
        <AdminTopbar
          managerView={!isAdminView}
          profile={profile}
          navGroups={sidebarNav}
          activeId={activeId}
          pageTitle={sidebarNav.flatMap((group) => group.items).find((item) => item.id === activeId)?.label}
          logout={logout} beforeLogout={beforeLogout}
          onToggleMobileSidebar={() => setMobileSidebarOpen((prev) => !prev)}
        >
          {!isAdminView && <ManagerSections groups={sidebarNav} active={activeId} />}
        </AdminTopbar>
        {(pathname === "/ops/pricing" || pathname === "/admin/pricing") && <FacilitySwitcher />}
        <main id="admin-content"
          onInvalid={profile?.isOperations ? localizeInvalidField : undefined}
          onInput={profile?.isOperations ? clearFieldError : undefined}
          className="admin-content min-w-0 flex-1 w-full px-4 py-6 lg:px-8 lg:py-8">
          {/* Chỉ phần nội dung đổi khi chuyển trang; sidebar/topbar giữ nguyên */}
          <div key={pathname} className="gb-page-in">
            <Suspense fallback={<ContentLoading />}>
              {children ?? <Outlet />}
            </Suspense>
          </div>
        </main>
      </div>
    </div>
  );
  return isAdminView ? shell : <ManagerAlertsProvider>{shell}</ManagerAlertsProvider>;
}

/**
 * Layout hợp nhất cho toàn bộ giao diện quản trị (Admin & Manager).
 * Đảm bảo dùng chung khung giao diện (Sidebar, Topbar, FacilityProvider)
 * nhưng vẫn phân quyền và tách biệt các chức năng và Dashboard của từng bên.
 */
export function AdminLayouts({ children }) {
  const { pathname } = useLocation();
  const centralPricing = pathname === "/ops/pricing";
  return (
    <ManagerFacilityProvider key={centralPricing ? "pricing" : "main"} centralPricing={centralPricing}>
      <ManagementShell>{children}</ManagementShell>
    </ManagerFacilityProvider>
  );
}

export default AdminLayouts;
