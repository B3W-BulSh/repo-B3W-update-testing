import { useEffect, useState } from "react";
import { useAuth } from "./useAuth";
import catalogApi from "../services/api/catalogApi";

export function useVouchers() {
  const { user } = useAuth();
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const owner = user?.id;
  useEffect(() => {
    if (!owner) return;
    let active = true;
    catalogApi.getMyVouchers().then(items => {
      if (active) setResult({ owner, items });
    }).catch(() => {
      if (active) setResult({ owner, failed: true });
    });
    return () => { active = false; };
  }, [owner, attempt]);
  const current = result?.owner === owner ? result : null;
  return {
    items: current?.items,
    available: current?.items?.filter(item => item.status === "available") ?? [],
    failed: current?.failed,
    retry() { setResult(null); setAttempt(n => n + 1); },
  };
}
