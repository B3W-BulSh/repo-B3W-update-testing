import { useEffect, useState } from "react";
import apiClient from "../api/apiClient";
import { insurancePlans } from "../domain/usecases/bookingProtection";

export function useInsurancePlans(provided) {
  const [plans, setPlans] = useState([]);
  const [planError, setPlanError] = useState(false);
  const [planAttempt, setPlanAttempt] = useState(0);
  useEffect(() => {
    if (provided) return;
    let active = true;
    apiClient.get("/v1/insurance-plans")
      .then(response => insurancePlans(response.data))
      .then(list => { if (active) setPlans(list); })
      .catch(() => { if (active) setPlanError(true); });
    return () => { active = false; };
  }, [provided, planAttempt]);

  function retry() {
    setPlanError(false);
    setPlanAttempt(n => n + 1);
  }
  return { plans: provided ?? plans, planError, retry };
}
