import { Outlet } from "react-router-dom";
import { RoleAlertsProvider } from "../context/RoleAlertsContext";

// Composition root for staff-facing operations routes.
function StaffLayouts() {
  return (
    <RoleAlertsProvider>
      <Outlet />
    </RoleAlertsProvider>
  );
}

export default StaffLayouts;
