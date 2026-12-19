import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { getPortalRedirect } from "../config/portalOrigins";
import { portals, crossOriginUrl } from "../config/portals";

export default function PortalBoundary({ children }) {
  const location = useLocation();
  const target = getPortalRedirect({ ...location, origin: window.location.origin }, portals);
  useEffect(() => {
    if (target) window.location.replace(crossOriginUrl(target));
  }, [target]);
  return target ? null : children;
}
