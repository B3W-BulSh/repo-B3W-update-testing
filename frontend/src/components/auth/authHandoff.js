import { loginReturnPath } from "../../domain/usecases/loginDestination";
import { appUrl, crossOriginUrl } from "../../config/portals";

// The public site (gobox.com / localhost) and the app (app.gobox.com / app.localhost) keep
// separate browser storage. After signing in from the home-page popup, the access token is
// handed to the app origin in the URL fragment (never sent to a server), where
// pages/AuthHandoff.jsx stores it and removes it from the address bar straight away.
export const HANDOFF_PREFIX = "#token=";

// `nextPath` (an app path such as "/customer/booking") sends the visitor to the page they asked for.
export function handOffToApp(accessToken, nextPath) {
  if (!accessToken) return;
  // Signing in from a page that is already on the app host (e.g. /booking step 3):
  // come back to that same page afterwards instead of the role's default page.
  const onApp = new URL(appUrl("/")).origin === window.location.origin;
  const target = loginReturnPath(nextPath || (onApp ? window.location.pathname + window.location.search : ""));
  const next = target ? `?next=${encodeURIComponent(target)}` : "";
  window.location.assign(crossOriginUrl(`${appUrl("/auth-handoff")}${next}${HANDOFF_PREFIX}${encodeURIComponent(accessToken)}`));
}
