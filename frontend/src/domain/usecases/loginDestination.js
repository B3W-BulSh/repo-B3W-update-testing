import { canonicalPath } from "../../constants/routePaths.js";
import { ADMIN_ROLES, BUSINESS_OPERATIONS_ROLES, MANAGER_ROLES, STAFF_ROLES, CUSTOMER_ROLES, hasAnyRole, getDefaultRouteForUser } from "../../constants/roles.js";

export function loginReturnPath(path = "") {
  if (!path.startsWith("/") || path.startsWith("//") || /[\\\s]/.test(path)) return "";
  const route = path.split(/[?#]/)[0];
  return ["/", "/home", "/contact", "/login", "/register", "/auth-handoff"].includes(route) ? "" : canonicalPath(path);
}

export function resolveLoginDestination(user, path = "") {
  const next = loginReturnPath(path);
  const route = next.split(/[?#]/)[0];
  const roles = user?.roles || [];
  const groups = [
    ["/customer/", CUSTOMER_ROLES],
    ["/staff/", STAFF_ROLES],
    ["/manager/", MANAGER_ROLES],
    ["/admin/", ADMIN_ROLES],
    ["/ops/", BUSINESS_OPERATIONS_ROLES],
  ];
  if (route === "/account/profile" && getDefaultRouteForUser(user) !== "/access-denied") return next;
  if (groups.some(([prefix, allowed]) => route.startsWith(prefix) && hasAnyRole(roles, allowed))) return next;
  return getDefaultRouteForUser(user);
}

const expiredKey = "gobox:expired-return";

export function rememberExpiredReturn(storage, rawUser, path) {
  try {
    storage.removeItem(expiredKey);
    const id = JSON.parse(rawUser)?.id;
    const next = loginReturnPath(path);
    if (id && next) storage.setItem(expiredKey, JSON.stringify({ id, next }));
  } catch {
    // A missing or unreadable identity must never authorize a return path.
  }
}

export function afterAuthentication(user, path, expired, storage) {
  let previous;
  try {
    const saved = storage.getItem(expiredKey);
    storage.removeItem(expiredKey);
    previous = JSON.parse(saved);
  } catch {
    previous = null;
  }
  if (expired && (!user?.id || previous?.id !== user.id || previous.next !== loginReturnPath(path))) {
    return getDefaultRouteForUser(user);
  }
  return resolveLoginDestination(user, path);
}
