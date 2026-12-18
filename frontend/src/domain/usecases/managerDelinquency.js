// #307, BR-REN-04: the FM may liquidate only after the lifecycle job moved the agreement
// to `defaulted` (overdue past the liquidation threshold). The backend rejects other states.
const CLOSED_CASE_STATUSES = new Set(["cured", "waived"]);

export function isOpenDelinquencyCase(item) {
  return Boolean(item) && !CLOSED_CASE_STATUSES.has(String(item.status ?? "").toLowerCase());
}

export function canLiquidateCase(item) {
  return isOpenDelinquencyCase(item) && String(item.agreementStatus ?? "").toLowerCase() === "defaulted";
}
