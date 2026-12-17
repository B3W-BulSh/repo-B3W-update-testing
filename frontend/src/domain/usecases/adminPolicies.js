// #27: policy versions for the BOM screen. The backend returns `state` (active | scheduled | expired),
// `isApplied` (the business logic reads this type) and an EXCLUSIVE `validTo`: the version ends before that day.

export const POLICY_TYPE_LABELS = {
  rental_terms: "Điều khoản thuê (rental_terms)",
  deposit: "Đặt cọc (deposit)",
  cancellation: "Hủy đơn (cancellation)",
  renewal: "Gia hạn (renewal)",
  move_out: "Trả kho (move_out)",
  overdue: "Quá hạn (overdue)",
  insurance: "Bảo hiểm hàng hóa (insurance)",
};

// Must match PolicyVersionHelper.AppliedPolicyTypes in the backend.
export const APPLIED_POLICY_TYPES = ["overdue", "rental_terms", "renewal", "deposit", "cancellation", "insurance"];

export const DEFAULT_POLICY_CONTENT = {
  overdue: '{"grace_days":3,"default_after_days":30}',
  rental_terms: '{"minimum_months":1,"billing_cycle":"monthly"}',
  // #152: >= full days before the move-in date 100 % of rent, >= partial days the percent, otherwise 0 %; deposit always refunded.
  cancellation: '{"full_refund_min_days":3,"partial_refund_min_days":1,"partial_refund_percent":50}',
  // #151: whole months 1-3; used when a facility rate is saved without its own deposit.
  deposit: '{"deposit_months":1}',
  // #153: lead time 1-14 days, renewal length 1-12 months (min <= max).
  renewal: '{"invoice_days_before_expiry":7,"min_months":1,"max_months":12}',
  insurance: '{"plans":[{"code":"BASIC","label":"Cơ bản","monthlyFee":0,"coverCap":100000},{"code":"ADVANCED","label":"Nâng cao","monthlyFee":2000,"coverCap":500000},{"code":"PREMIUM","label":"Cao cấp","monthlyFee":5000,"coverCap":1000000}]}',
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
export function policyRangeLabel(validFrom, validTo, lang = "vi") {
  const from = formatPolicyDate(validFrom);
  const end = parseIsoDate(validTo);
  if (!end) return lang === "en" ? `From ${from} until the next version` : `Từ ${from}, đến khi có phiên bản mới`;
  end.setUTCDate(end.getUTCDate() - 1);
  return `${from} → ${lang === "en" ? "through" : "hết ngày"} ${formatUtcDate(end)}`;
}

export function canActivatePolicy(policy) {
  return Boolean(policy?.isApplied) && policy?.state === "scheduled";
}

export function canReusePolicy(policy) {
  return Boolean(policy?.isApplied) && policy?.state === "expired";
}

export const POLICY_FORM_DEFAULTS = {
  overdue: { grace_days: 3, default_after_days: 30 },
  rental_terms: { minimum_months: 1, billing_cycle: "monthly", summary: "" },
  cancellation: { full_refund_min_days: 3, partial_refund_min_days: 1, partial_refund_percent: 50 },
  deposit: { deposit_months: 1 },
  renewal: { invoice_days_before_expiry: 7, min_months: 1, max_months: 12 },
  move_out: { refund_percent: 100, summary: "" },
  insurance: {
    plans: [
      { code: "BASIC", label: "Cơ bản", monthlyFee: 0, coverCap: 100000 },
      { code: "ADVANCED", label: "Nâng cao", monthlyFee: 2000, coverCap: 500000 },
      { code: "PREMIUM", label: "Cao cấp", monthlyFee: 5000, coverCap: 1000000 },
    ],
  },
};

export function parsePolicyFormValues(policyType, content) {
  const defaults = POLICY_FORM_DEFAULTS[policyType] || {};
  let parsed = {};
  try {
    const obj = typeof content === "string" ? JSON.parse(content || "{}") : content;
    if (obj && typeof obj === "object" && !Array.isArray(obj)) {
      parsed = obj;
    }
  } catch {
    parsed = {};
  }

  if (policyType === "insurance") {
    const plans = Array.isArray(parsed.plans) && parsed.plans.length > 0
      ? parsed.plans.map((p) => ({
          code: String(p.code || "").trim().toUpperCase(),
          label: String(p.label || "").trim(),
          monthlyFee: Number(p.monthlyFee ?? 0),
          coverCap: Number(p.coverCap ?? 0),
        }))
      : defaults.plans.map((p) => ({ ...p }));
    return { plans };
  }

  const next = { ...defaults };
  for (const key of Object.keys(defaults)) {
    if (parsed[key] !== undefined && parsed[key] !== null) {
      next[key] = typeof defaults[key] === "number" ? Number(parsed[key]) : String(parsed[key]);
    }
  }
  return next;
}

export function serializePolicyFormValues(policyType, values) {
  if (policyType === "insurance") {
    const plans = (Array.isArray(values?.plans) ? values.plans : []).map((p) => ({
      code: String(p.code || "").trim().toUpperCase(),
      label: String(p.label || "").trim(),
      monthlyFee: Number(p.monthlyFee ?? 0),
      coverCap: Number(p.coverCap ?? 0),
    }));
    return JSON.stringify({ plans });
  }
  const defaults = POLICY_FORM_DEFAULTS[policyType] || {};
  const payload = {};
  for (const key of Object.keys(defaults)) {
    if (typeof defaults[key] === "number") {
      payload[key] = Number(values?.[key] ?? defaults[key]);
    } else {
      const strVal = String(values?.[key] ?? defaults[key] ?? "").trim();
      if (strVal || key !== "summary") {
        payload[key] = strVal;
      }
    }
  }
  return JSON.stringify(payload);
}

export function validatePolicyFormValues(policyType, values) {
  if (policyType === "deposit") {
    const m = Number(values?.deposit_months);
    if (!Number.isInteger(m) || m < 1 || m > 3) return "Số tháng đặt cọc phải là số nguyên từ 1 đến 3.";
  } else if (policyType === "cancellation") {
    const full = Number(values?.full_refund_min_days);
    const partial = Number(values?.partial_refund_min_days);
    const pct = Number(values?.partial_refund_percent);
    if (!Number.isInteger(full) || full < 1 || full > 60) return "Số ngày báo trước hoàn 100% phải từ 1 đến 60.";
    if (!Number.isInteger(partial) || partial < 1 || partial > 60) return "Số ngày báo trước hoàn một phần phải từ 1 đến 60.";
    if (partial > full) return "Số ngày hoàn một phần không được lớn hơn số ngày hoàn 100%.";
    if (!Number.isInteger(pct) || pct < 0 || pct > 100) return "Tỷ lệ hoàn một phần phải từ 0% đến 100%.";
  } else if (policyType === "renewal") {
    const lead = Number(values?.invoice_days_before_expiry);
    const minM = Number(values?.min_months);
    const maxM = Number(values?.max_months);
    if (!Number.isInteger(lead) || lead < 1 || lead > 14) return "Số ngày nhắc trước hạn phải từ 1 đến 14.";
    if (!Number.isInteger(minM) || minM < 1 || minM > 12) return "Số tháng gia hạn tối thiểu phải từ 1 đến 12.";
    if (!Number.isInteger(maxM) || maxM < 1 || maxM > 12) return "Số tháng gia hạn tối đa phải từ 1 đến 12.";
    if (minM > maxM) return "Số tháng tối thiểu không được lớn hơn số tháng tối đa.";
  } else if (policyType === "overdue") {
    const grace = Number(values?.grace_days);
    const defDays = Number(values?.default_after_days);
    if (!Number.isInteger(grace) || grace < 0 || grace > 90) return "Số ngày ân hạn phải từ 0 đến 90.";
    if (!Number.isInteger(defDays) || defDays < 1 || defDays > 365) return "Số ngày chuyển nợ xấu phải từ 1 đến 365.";
    if (grace > defDays) return "Số ngày ân hạn không được lớn hơn số ngày chuyển nợ xấu.";
  } else if (policyType === "rental_terms") {
    const minM = Number(values?.minimum_months);
    if (!Number.isInteger(minM) || minM < 1 || minM > 12) return "Số tháng thuê tối thiểu phải từ 1 đến 12.";
  } else if (policyType === "insurance") {
    const plans = Array.isArray(values?.plans) ? values.plans : [];
    if (plans.length === 0) return "Cần ít nhất 1 gói bảo hiểm.";
    if (!plans.some((p) => Number(p.monthlyFee) === 0)) return "Phải có ít nhất 1 gói bảo hiểm miễn phí (0 đ/tháng).";
    for (const p of plans) {
      if (!String(p.code || "").trim() || !String(p.label || "").trim()) return "Mã và tên gói bảo hiểm không được để trống.";
      if (Number(p.monthlyFee) < 0 || Number(p.coverCap) <= 0) return "Phí/tháng phải >= 0 và hạn mức bồi thường phải > 0.";
    }
  }
  return "";
}
