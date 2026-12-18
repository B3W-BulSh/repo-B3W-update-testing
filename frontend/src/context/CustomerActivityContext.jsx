import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { useRentalPreview } from "../hooks/useRentalPreview";
import { useAuth } from "../hooks/useAuth";
import { useSignalR } from "./SignalRContext";
import { CUSTOMER_ROLES, hasAnyRole } from "../constants/roles";
import rentalsApi from "../api/customerRentalService";
import { summarizeRentals } from "../domain/usecases/customerSummary";

const ActivityContext = createContext(null);
export const useCustomerActivity = () => useContext(ActivityContext);

export function CustomerActivityProvider({ children }) {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const { subscribe } = useSignalR();
  const customerPage = pathname.startsWith("/customer/") || pathname.startsWith("/storage") || pathname === "/account/profile";
  const owner = customerPage && hasAnyRole(user?.roles || [], CUSTOMER_ROLES) ? user.id : null;
  const [snapshot, setSnapshot] = useState(null);
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion(n => n + 1), []);
  useEffect(() => {
    if (owner == null) { setSnapshot(null); return; }
    let active = true;
    function update(part) {
      if (active) setSnapshot(old => ({ ...(old?.owner === owner ? old : {}), owner, ...part }));
    }
    // A completed move-out can still have an unpaid damage invoice.
    rentalsApi.getMyRentals("all").then(rentals => update({ rentals, rentalError: false }))
      .catch(() => update({ rentals: null, rentalError: true }));
    rentalsApi.getPendingBankInfoRefunds(true).then(refunds => update({ refunds, refundError: false }))
      .catch(() => update({ refunds: null, refundError: true }));
    return () => { active = false; };
  }, [owner, pathname, version]);
  useEffect(() => {
    if (owner == null) return;
    const unsubscribe = subscribe("NotificationReceived", refresh);
    const unsubscribePayment = subscribe("PaymentSucceeded", refresh);
    window.addEventListener("focus", refresh);
    return () => { unsubscribe(); unsubscribePayment(); window.removeEventListener("focus", refresh); };
  }, [owner, subscribe, refresh]);

  const data = snapshot?.owner === owner ? snapshot : null;
  const { refunds, rentalError, refundError } = data || {};
  const rentals = useRentalPreview(data?.rentals);
  const returning = (rentals || []).filter(r => ["move_out_scheduled", "checkout_pending"].includes(r.status) || r.penaltyAmount > 0);
  const cases = new Set(returning.map(r => String(r.agreementId)));
  for (const r of refunds || []) cases.add(r.agreementId == null ? `refund-${r.refundId}` : String(r.agreementId));
  return <ActivityContext.Provider value={{ rentals, refunds, returning, rentalError, refundError, refresh,
    unitCount: rentals && summarizeRentals(rentals).current.length, caseCount: rentals && refunds ? cases.size : null }}>
    {children}
  </ActivityContext.Provider>;
}
