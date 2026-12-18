const CLOSED_CASE_STATUSES = new Set(["cured", "waived"]);

export function isOpenDelinquencyCase(item) {
  return Boolean(item?.status) && !item.resolvedAt && !CLOSED_CASE_STATUSES.has(String(item.status ?? "").toLowerCase());
}

export function canLiquidateCase(item) {
  return isOpenDelinquencyCase(item) && item.canLiquidate === true &&
    String(item.agreementStatus ?? "").toLowerCase() === "defaulted";
}
