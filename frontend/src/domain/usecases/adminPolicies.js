// #27: policy versions for the BOM screen. The backend returns `state` (active | scheduled | expired),
// `isApplied` (the business logic reads this type) and an EXCLUSIVE `validTo`: the version ends before that day.

export const POLICY_TYPE_LABELS = {
  rental_terms: "Điều khoản thuê (rental_terms)",
  deposit: "Đặt cọc (deposit)",
  cancellation: "Hủy đơn (cancellation)",
  renewal: "Gia hạn (renewal)",
  move_out: "Trả kho (move_out)",
  overdue: "Quá hạn (overdue)",
};

// Must match PolicyVersionHelper.AppliedPolicyTypes in the backend.
export const APPLIED_POLICY_TYPES = ["overdue", "rental_terms", "renewal", "deposit", "cancellation"];

export const DEFAULT_POLICY_CONTENT = {
  overdue: '{"grace_days":3,"default_after_days":30}',
  rental_terms: '{"minimum_months":1,"billing_cycle":"monthly"}',
  // #152: >= full days before the move-in date 100 % of rent, >= partial days the percent, otherwise 0 %; deposit always refunded.
  cancellation: '{"full_refund_min_days":3,"partial_refund_min_days":1,"partial_refund_percent":50}',
  // #151: whole months 1-3; used when a facility rate is saved without its own deposit.
  deposit: '{"deposit_months":1}',
  // #153: lead time 1-14 days, renewal length 1-12 months (min <= max).
  renewal: '{"invoice_days_before_expiry":7,"min_months":1,"max_months":12}',
};

const STATE_LABELS = {
  active: { label: "Đang áp dụng", tone: "active" },
  scheduled: { label: "Hẹn áp dụng", tone: "scheduled" },
  expired: { label: "Hết hiệu lực", tone: "expired" },
};

export function policyStateLabel(policy) {
  return STATE_LABELS[policy?.state] || STATE_LABELS.expired;
}

const pad = (n) => String(n).padStart(2, "0");

function parseIsoDate(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ""));
  return m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : null;
}

function formatUtcDate(date) {
  return `${pad(date.getUTCDate())}/${pad(date.getUTCMonth() + 1)}/${date.getUTCFullYear()}`;
}

export function formatPolicyDate(value) {
  const date = parseIsoDate(value);
  return date ? formatUtcDate(date) : "";
}

// validTo is exclusive, so the last day in effect is validTo - 1.
export function policyRangeLabel(validFrom, validTo) {
  const from = formatPolicyDate(validFrom);
  const end = parseIsoDate(validTo);
  if (!end) return `Từ ${from}, đến khi có phiên bản mới`;
  end.setUTCDate(end.getUTCDate() - 1);
  return `${from} → hết ngày ${formatUtcDate(end)}`;
}

export function canActivatePolicy(policy) {
  return Boolean(policy?.isApplied) && policy?.state === "scheduled";
}

export function canReusePolicy(policy) {
  return Boolean(policy?.isApplied) && policy?.state === "expired";
}
