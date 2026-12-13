// Backend-aligned access eligibility and navigation helpers for Customer My Units & Storage Pass.
// Mirrors SelfStorageSystem.Domain.Constants.RentalAgreementStatusConstants and
// CustomerRentalService / FacilityStaffService.Flow3And6V1 credential lifecycle rules.

const ACCESSIBLE_AGREEMENT_STATUSES = new Set([
  "active",
  "expiring_soon",
  "extended",
  "move_out_scheduled",
  "draft",
  "scheduled",
  "overdue",
  "defaulted",
  "suspended",
  "confirmed",
  "pending_payment",
]);

const AWAITING_HANDOVER_STATUSES = new Set([
  "draft",
  "scheduled",
]);

const SUSPENDED_AGREEMENT_STATUSES = new Set([
  "overdue",
  "defaulted",
  "suspended",
]);

const ENDED_AGREEMENT_STATUSES = new Set([
  "terminated",
  "completed",
  "ended",
  "cancelled",
]);

export function normalizeAgreementStatus(status) {
  return typeof status === "string" ? status.trim().toLowerCase() : "";
}

export function parseValidAgreementId(raw) {
  if (typeof raw === "number") {
    return Number.isSafeInteger(raw) && raw > 0 ? raw : null;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const parsed = Number(trimmed);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

export function isEndedAgreementStatus(status) {
  return ENDED_AGREEMENT_STATUSES.has(normalizeAgreementStatus(status));
}

export function canAccessStorageAgreement(rental) {
  if (!rental || rental.isReservationFallback) return false;
  return ACCESSIBLE_AGREEMENT_STATUSES.has(normalizeAgreementStatus(rental.status));
}

export function isAwaitingHandoverRental(rental) {
  if (!rental) return false;
  return !rental.checkedInAt || AWAITING_HANDOVER_STATUSES.has(normalizeAgreementStatus(rental.status));
}

export function isSuspendedStorageRental(rental, credentials = null) {
  const credentialStatus = normalizeAgreementStatus(credentials?.status);
  if (credentials?.suspended || credentialStatus === "suspended" || credentialStatus === "revoked" || Boolean(credentials?.suspendedReason)) {
    return true;
  }
  if (!rental) return false;
  return SUSPENDED_AGREEMENT_STATUSES.has(normalizeAgreementStatus(rental.status)) || Boolean(rental.hasOverdueDebt);
}

export function canFetchAccessCredentials(rental) {
  return canAccessStorageAgreement(rental) && !isAwaitingHandoverRental(rental);
}

export function canFetchStoredItems(rental, isUnitUnlocked) {
  return Boolean(isUnitUnlocked) && canFetchAccessCredentials(rental);
}

export function activeCustomerNavKey(pathname) {
  if (["/customer/returns", "/customer/billing", "/customer/checkout", "/customer/payment", "/customer/reservations"].some(path => pathname === path || pathname.startsWith(path + "/"))) return "billing";
  if (pathname === "/customer/dashboard") return "dashboard";
  if (pathname === "/storage" || pathname.startsWith("/storage/")) return "rent";
  if (pathname === "/customer/booking" || pathname === "/customer/qr-payment") return "rent";
  if (
    pathname === "/customer/my-units" ||
    pathname === "/customer/storage-pass" ||
    pathname.startsWith("/customer/storage-pass/")
  ) {
    return "my-units";
  }
  if (pathname === "/customer/access-control") return "access";
  return undefined;
}
