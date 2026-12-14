import { Suspense, useCallback, useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import AdminSidebar from "../components/AdminSidebar";
import AdminTopbar from "../components/AdminTopbar";
import { useManagementShell } from "../hooks/useManagementShell";
import { ManagerFacilityProvider } from "../context/ManagerFacilityContext";
import "../styles/admin.css";
import "../styles/admin-reference.css";
import "../styles/admin-tasks.css";
import FacilitySwitcher from "../components/FacilitySwitcher";

function ContentLoading() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center" role="status" aria-live="polite">
      <span className="material-symbols-outlined animate-spin text-[28px] text-[#835132]" aria-hidden="true">progress_activity</span>
    </div>
  );
}

function ManagementShell() {
  const {
    profile,
    sidebarNav,
    logout,
  } = useManagementShell();

  const { pathname } = useLocation();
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

  return (
    <div className={`admin-shell ${isAdminView ? "admin-reference admin-task-shell" : ""} relative flex min-h-screen bg-white dark:bg-zinc-950 text-[#0b1c30] dark:text-zinc-100`}>
      <AdminSidebar
        navGroups={sidebarNav}
        activeId={activeId}
        isOpen={mobileSidebarOpen}
        onClose={closeMobileSidebar}
        isAdmin={Boolean(isAdminView)}
        homePath={profile?.isOperations ? "/ops/dashboard" : profile?.isAdmin ? "/admin/dashboard" : "/manager/dashboard"}
      />
      <div className="flex min-w-0 flex-1 flex-col w-full">
        <AdminTopbar
          profile={profile}
          navGroups={sidebarNav}
          activeId={activeId}
          pageTitle={sidebarNav.flatMap((group) => group.items).find((item) => item.id === activeId)?.label}
          logout={logout}
          onToggleMobileSidebar={() => setMobileSidebarOpen((prev) => !prev)}
        />
        {pathname === "/ops/pricing" && <FacilitySwitcher />}
        <main id="admin-content" className="admin-content min-w-0 flex-1 w-full px-4 py-6 lg:px-8 lg:py-8">
          {/* Chỉ phần nội dung đổi khi chuyển trang; sidebar/topbar giữ nguyên */}
          <div key={pathname} className="gb-page-in">
            <Suspense fallback={<ContentLoading />}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>
    </div>
  );
}

/**
 * Layout hợp nhất cho toàn bộ giao diện quản trị (Admin & Manager).
 * Đảm bảo dùng chung khung giao diện (Sidebar, Topbar, FacilityProvider)
 * nhưng vẫn phân quyền và tách biệt các chức năng và Dashboard của từng bên.
 */
export function AdminLayouts() {
  return (
    <ManagerFacilityProvider>
      <ManagementShell />
    </ManagerFacilityProvider>
  );
}

export default AdminLayouts;
