import { useMemo } from "react";
import { useLocation } from "react-router-dom";

// Local UI preview only. Never synthesize agreements or grant access.
export function useRentalPreview(rentals) {
  const { pathname, search } = useLocation();
  const previewId = import.meta.env.DEV && pathname === "/customer/my-units"
    ? new URLSearchParams(search).get("previewUnit")
    : null;
  return useMemo(() => {
    if (!previewId || !rentals) return rentals;
    return rentals.filter(r => String(r.agreementId) === previewId &&
      r.status === "active" && r.checkedInAt && !r.isReservationFallback);
  }, [rentals, previewId]);
}
