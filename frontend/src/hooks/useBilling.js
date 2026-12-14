import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import paymentService from "../api/customerPaymentService";
import { useAuth } from "./useAuth";
import { useSignalR } from "../context/SignalRContext";
import { billingRows } from "../domain/usecases/billingOverview";

export function useBilling() {
  const { user, refreshUser } = useAuth();
  const { subscribe } = useSignalR();
  const [snapshot, setSnapshot] = useState(null);
  const [now, setNow] = useState(Date.now);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const owner = user?.id;
  const request = useRef(0);
  const refresh = useRef(refreshUser);
  useEffect(() => { refresh.current = refreshUser; }, [refreshUser]);
  const reloadInvoices = useCallback(async () => {
    const id = ++request.current;
    setLoading(true);
    try {
      const data = await paymentService.getOverview();
      if (id !== request.current) return;
      setSnapshot({ owner, data });
      setNow(Date.now());
      setError("");
      refresh.current?.();
    } catch (e) {
      if (id === request.current) setError(e.message || "Billing unavailable");
    } finally {
      if (id === request.current) setLoading(false);
    }
  }, [owner]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) reloadInvoices(); });
    const off = ["NotificationReceived","PaymentSucceeded"].map(event => subscribe(event, reloadInvoices));
    window.addEventListener("focus", reloadInvoices);
    return () => {
      active = false;
      off.forEach(fn => fn());
      window.removeEventListener("focus", reloadInvoices);
    };
  }, [subscribe, reloadInvoices]);

  const data = snapshot?.owner === owner ? snapshot?.data : null;
  const rows = useMemo(() => billingRows(data, now), [data, now]);
  const dueRows = rows.filter(r => r.group === "due");
  const ticking = rows.some(r => ["due","processing"].includes(r.group) && r.holdUntil);
  useEffect(() => {
    if (!ticking) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [ticking]);
  return { rows, data, now, due:dueRows.reduce((sum,r) => sum+r.amount,0), loading, error, reloadInvoices };
}
