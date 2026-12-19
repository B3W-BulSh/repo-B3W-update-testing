import { useAuth } from "../context/AuthContext";
import { BUSINESS_OPERATIONS_ROLES, hasAnyRole } from "../constants/roles";
import { operationsError, operationsLabel } from "../locales/operations";
import { useLanguage } from "../context/LanguageContext";
import { useCallback, useEffect, useState } from "react";
import adminPoliciesService from "../api/adminPoliciesService";
import {
  APPLIED_POLICY_TYPES,
  DEFAULT_POLICY_CONTENT,
  POLICY_TYPE_LABELS,
  canActivatePolicy,
  canReusePolicy,
  formatPolicyContentItems,
  parsePolicyFormValues,
  policyRangeLabel,
  policyStateLabel,
  serializePolicyFormValues,
  validatePolicyFormValues,
} from "../domain/usecases/adminPolicies";

const englishTypes = { rental_terms: "Rental terms", deposit: "Deposit", cancellation: "Cancellation", renewal: "Renewal", move_out: "Move-out", overdue: "Overdue", insurance: "Goods insurance" };

const STATE_BADGE = {
  active: "bg-emerald-100 text-emerald-700",
  scheduled: "bg-blue-100 text-blue-700",
  expired: "bg-zinc-100 text-zinc-600",
};

const todayLocal = () => new Date().toLocaleDateString("en-CA");

export default function AdminPoliciesPage() {
  const { user } = useAuth();
  const canEdit = hasAnyRole(user?.roles ?? [], BUSINESS_OPERATIONS_ROLES);
  const { lang } = useLanguage();
  const label = operationsLabel(lang);
  const typeName = (type) => label(POLICY_TYPE_LABELS[type]?.split(" (")[0], englishTypes[type]) ?? type;
  const FILTER_TYPES = [
    { value: "", label: label("Tất cả loại", "All types") },
    ...Object.keys(POLICY_TYPE_LABELS).map(value => ({ value, label: typeName(value) })),
  ];
  const [filterType, setFilterType] = useState("");
  const [policies, setPolicies] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const [policyType, setPolicyType] = useState("overdue");
  const [version, setVersion] = useState("");
  const [validFrom, setValidFrom] = useState(todayLocal);
  const [formValues, setFormValues] = useState(() => parsePolicyFormValues("overdue", DEFAULT_POLICY_CONTENT.overdue));

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await adminPoliciesService.getPolicies(filterType);
      setPolicies(data);
    } catch (err) {
      setError(operationsError(err, label("Lỗi tải dữ liệu.", "Failed to load policies."), label));
    } finally {
      setLoading(false);
    }
  }, [filterType, label]);

  useEffect(() => {
    load();
  }, [load]);

  const handleTypeChange = (nextType) => {
    setPolicyType(nextType);
    setFormValues(parsePolicyFormValues(nextType, DEFAULT_POLICY_CONTENT[nextType] || "{}"));
  };

  const updateField = (key, value) => {
    setFormValues((prev) => ({ ...prev, [key]: value }));
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!canEdit) return;
    const validationError = validatePolicyFormValues(policyType, formValues);
    if (validationError) {
      setError(validationError);
      return;
    }
    setSaving(true);
    setError("");
    try {
      const serializedContent = serializePolicyFormValues(policyType, formValues);
      await adminPoliciesService.createPolicy({
        policyType,
        version: version.trim(),
        validFrom: validFrom || null,
        content: serializedContent,
      });
      setVersion("");
      await load();
    } catch (err) {
      setError(operationsError(err, label("Không thể tạo chính sách.", "Unable to create the policy."), label));
    } finally {
      setSaving(false);
    }
  };

  const handleActivate = async (id) => {
    if (!canEdit) return;
    const ok = window.confirm(
      label("Phiên bản này sẽ áp dụng từ hôm nay. Phiên bản đang áp dụng sẽ kết thúc vào hôm qua, và các phiên bản hẹn sau sẽ bị huỷ. Tiếp tục?", "Apply this version today? The current version will end yesterday and later scheduled versions will be cancelled."),
    );
    if (!ok) return;
    setError("");
    try {
      await adminPoliciesService.activatePolicy(id);
      await load();
    } catch (err) {
      setError(operationsError(err, label("Không thể kích hoạt chính sách.", "Unable to activate this policy."), label));
    }
  };

  const handleReuse = (policy) => {
    setPolicyType(policy.policyType);
    setFormValues(parsePolicyFormValues(policy.policyType, policy.content));
    setVersion("");
    setValidFrom(todayLocal());
    setError("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{label("Quản lý phiên bản chính sách thuê", "Rental policy versions")}</h1>
          <p className="text-sm text-zinc-500">
            {canEdit ? label("Tạo và kích hoạt phiên bản chính sách. Hợp đồng cũ giữ nguyên phiên bản đã ký.\r\n            Phiên bản mới áp dụng từ ngày hiệu lực đến khi có phiên bản khác thay thế; các phiên bản hẹn từ ngày đó trở đi sẽ bị huỷ.", "Create and activate policy versions. Existing contracts keep their original terms. The new version replaces versions scheduled from its effective date.")
              : label("Bạn chỉ có quyền xem. Chỉ BOM được tạo và kích hoạt phiên bản chính sách.", "Read only. Only BOM can create and activate policy versions.")}
          </p>
          <p className="mt-1 text-sm text-zinc-500" data-testid="policy-applied-note">
            {label(
              "Quá hạn quy định số ngày ân hạn và thời điểm chuyển nợ xấu. Điều khoản thuê áp dụng cho hợp đồng mới. Gia hạn cho phép tạo hóa đơn trước 1–14 ngày và chọn kỳ hạn 1–12 tháng. Khi để trống tiền cọc trong biểu giá, hệ thống nhân tiền thuê với số tháng cọc có hiệu lực (1–3 tháng). Giá đã lưu được giữ nguyên. Khi hủy trước nhận kho, tiền thuê được hoàn theo số ngày báo trước, đúng ngày nhận hoàn 0% tiền thuê. Hoàn đủ cọc và bảo hiểm, không hoàn phí đặt chỗ. Chính sách trả kho chỉ cho phép xem.",
              "Overdue rules set grace and default periods. Rental terms apply to new contracts. Renewal invoices are issued 1–14 days in advance for terms of 1–12 months. A blank deposit uses 1–3 months of rent under the effective policy. Saved rates stay unchanged. Notice determines the rent refund, with no rent refunded on the move-in date. Before check-in the deposit and insurance are refundable in full, but the booking fee is retained. Move-out policies are read-only."
            )}
          </p>
        </div>
        <select
          aria-label={label("Lọc loại chính sách", "Filter by policy type")}
          value={filterType}
          onChange={(e) => setFilterType(e.target.value)}
          className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        >
          {FILTER_TYPES.map((t) => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {canEdit && <form onSubmit={handleCreate} className="grid gap-4 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900 md:grid-cols-4">
        <div>
          <label className="mb-1 block text-xs font-medium">{label("Loại chính sách", "Policy type")}</label>
          <select
            aria-label={label("Loại chính sách", "Policy type")}
            value={policyType}
            onChange={(e) => handleTypeChange(e.target.value)}
            className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
          >
            {APPLIED_POLICY_TYPES.map((value) => (
              <option key={value} value={value}>{typeName(value)}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">{label("Phiên bản", "Version")}</label>
          <input
            required
            placeholder={label("vd: v2.0", "e.g. v2.0")}
            value={version}
            onChange={(e) => setVersion(e.target.value)}
            className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">{label("Hiệu lực từ", "Effective from")}</label>
          <input
            type="date"
            aria-label={label("Hiệu lực từ", "Effective from")}
            min={todayLocal()}
            value={validFrom}
            onChange={(e) => setValidFrom(e.target.value)}
            className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
          />
        </div>
        <div className="flex items-end">
          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? label("Đang lưu...", "Saving...") : label("Tạo phiên bản mới", "Create version")}
          </button>
        </div>
        <div className="md:col-span-4 space-y-3">
          {policyType === "deposit" && (
            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium">{label("Số tháng đặt cọc (1–3 tháng)", "Deposit (1–3 months)")}</label>
                <input
                  type="number"
                  min={1}
                  max={3}
                  step={1}
                  required
                  value={formValues.deposit_months ?? 1}
                  onChange={(e) => updateField("deposit_months", e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                />
              </div>
            </div>
          )}

          {policyType === "cancellation" && (
            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium">{label("Báo trước hoàn 100% (1–60 ngày)", "Notice for full refund (1–60 days)")}</label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  step={1}
                  required
                  value={formValues.full_refund_min_days ?? 3}
                  onChange={(e) => updateField("full_refund_min_days", e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">{label("Báo trước hoàn một phần (ngày)", "Notice for partial refund (days)")}</label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  step={1}
                  required
                  value={formValues.partial_refund_min_days ?? 1}
                  onChange={(e) => updateField("partial_refund_min_days", e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">{label("Tỷ lệ hoàn một phần (0–100%)", "Partial refund (0–100%)")}</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  step={1}
                  required
                  value={formValues.partial_refund_percent ?? 50}
                  onChange={(e) => updateField("partial_refund_percent", e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                />
              </div>
            </div>
          )}

          {policyType === "renewal" && (
            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium">{label("Nhắc trước hạn (1–14 ngày)", "Reminder (1–14 days in advance)")}</label>
                <input
                  type="number"
                  min={1}
                  max={14}
                  step={1}
                  required
                  value={formValues.invoice_days_before_expiry ?? 7}
                  onChange={(e) => updateField("invoice_days_before_expiry", e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">{label("Gia hạn tối thiểu (1–12 tháng)", "Minimum extension (1–12 months)")}</label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  step={1}
                  required
                  value={formValues.min_months ?? 1}
                  onChange={(e) => updateField("min_months", e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">{label("Gia hạn tối đa (1–12 tháng)", "Maximum extension (1–12 months)")}</label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  step={1}
                  required
                  value={formValues.max_months ?? 12}
                  onChange={(e) => updateField("max_months", e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                />
              </div>
            </div>
          )}

          {policyType === "overdue" && (
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium">{label("Số ngày ân hạn (0–90 ngày)", "Grace period (0–90 days)")}</label>
                <input
                  type="number"
                  min={0}
                  max={90}
                  step={1}
                  required
                  value={formValues.grace_days ?? 3}
                  onChange={(e) => updateField("grace_days", e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">{label("Số ngày chuyển nợ xấu (1–365 ngày)", "Days until default (1–365 days)")}</label>
                <input
                  type="number"
                  min={1}
                  max={365}
                  step={1}
                  required
                  value={formValues.default_after_days ?? 30}
                  onChange={(e) => updateField("default_after_days", e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                />
              </div>
            </div>
          )}

          {policyType === "rental_terms" && (
            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium">{label("Số tháng thuê tối thiểu (1–12)", "Minimum rental period (1–12 months)")}</label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  step={1}
                  required
                  value={formValues.minimum_months ?? 1}
                  onChange={(e) => updateField("minimum_months", e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">{label("Chu kỳ thanh toán", "Billing cycle")}</label>
                <select
                  aria-label={label("Chu kỳ thanh toán", "Billing cycle")}
                  value={formValues.billing_cycle ?? "monthly"}
                  onChange={(e) => updateField("billing_cycle", e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                >
                  <option value="monthly">{label("Hàng tháng", "Monthly")}</option>
                  <option value="upfront">{label("Trả trước toàn kỳ", "Upfront")}</option>
                </select>
              </div>
              <div className="md:col-span-3">
                <label className="mb-1 block text-xs font-medium">{label("Ghi chú / tóm tắt điều khoản", "Notes / terms summary")}</label>
                <textarea
                  rows={2}
                  placeholder={label("Nhập mô tả điều khoản thuê...", "Describe the rental terms...")}
                  value={formValues.summary ?? ""}
                  onChange={(e) => updateField("summary", e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                />
              </div>
            </div>
          )}

          {policyType === "insurance" && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium">{label("Danh sách gói bảo hiểm (bắt buộc có ít nhất 1 gói 0 đ)", "Insurance plans (at least one free plan required)")}</span>
                <button
                  type="button"
                  onClick={() =>
                    updateField("plans", [
                      ...(formValues.plans || []),
                      { code: "", label: "", monthlyFee: 0, coverCap: 100000 },
                    ])
                  }
                  className="rounded border border-zinc-300 px-2 py-1 text-xs hover:bg-zinc-100 dark:border-zinc-700"
                >
                  {label("+ Thêm gói", "+ Add plan")}
                </button>
              </div>
              {(formValues.plans || []).map((plan, idx) => (
                <div key={idx} className="grid gap-2 md:grid-cols-5 items-end">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium">{label("Mã gói", "Plan code")}</label>
                    <input
                      required
                      value={plan.code}
                      onChange={(e) => {
                        const next = [...formValues.plans];
                        next[idx] = { ...next[idx], code: e.target.value };
                        updateField("plans", next);
                      }}
                      className="w-full rounded-lg border border-zinc-300 px-2.5 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium">{label("Tên gói", "Plan name")}</label>
                    <input
                      required
                      value={plan.label}
                      onChange={(e) => {
                        const next = [...formValues.plans];
                        next[idx] = { ...next[idx], label: e.target.value };
                        updateField("plans", next);
                      }}
                      className="w-full rounded-lg border border-zinc-300 px-2.5 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium">{label("Phí / tháng (đ)", "Monthly fee (VND)")}</label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={plan.monthlyFee}
                      onChange={(e) => {
                        const next = [...formValues.plans];
                        next[idx] = { ...next[idx], monthlyFee: e.target.value };
                        updateField("plans", next);
                      }}
                      className="w-full rounded-lg border border-zinc-300 px-2.5 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium">{label("Hạn mức tối đa (đ)", "Coverage limit (VND)")}</label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={plan.coverCap}
                      onChange={(e) => {
                        const next = [...formValues.plans];
                        next[idx] = { ...next[idx], coverCap: e.target.value };
                        updateField("plans", next);
                      }}
                      className="w-full rounded-lg border border-zinc-300 px-2.5 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={(formValues.plans || []).length <= 1}
                    onClick={() => updateField("plans", formValues.plans.filter((_, i) => i !== idx))}
                    className="rounded border border-red-200 px-2.5 py-1.5 text-xs text-red-600 hover:bg-red-50 disabled:opacity-40"
                  >
                    {label("Xoá", "Remove")}
                  </button>
                </div>
              ))}
            </div>
          )}

          <details className="text-xs text-zinc-500">
            <summary className="cursor-pointer select-none">{label("Xem trước JSON gửi lên API", "Preview JSON payload")}</summary>
            <pre className="mt-1 overflow-x-auto rounded bg-zinc-100 p-2 font-mono text-[11px] dark:bg-zinc-950">
              {serializePolicyFormValues(policyType, formValues)}
            </pre>
          </details>
        </div>
      </form>}

      <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-200 bg-zinc-50 text-xs uppercase dark:border-zinc-800 dark:bg-zinc-950">
            <tr>
              <th className="px-4 py-3">{label("Loại", "Type")}</th>
              <th className="px-4 py-3">{label("Phiên bản", "Version")}</th>
              <th className="px-4 py-3">{label("Hiệu lực", "Effective dates")}</th>
              <th className="px-4 py-3">{label("Nội dung", "Content")}</th>
              <th className="px-4 py-3">{label("Trạng thái", "Status")}</th>
              {canEdit && <th className="px-4 py-3 text-right">{label("Thao tác", "Actions")}</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {loading ? (
              <tr><td colSpan={canEdit ? 6 : 5} className="px-4 py-6 text-center text-zinc-500">{label("Đang tải...", "Loading...")}</td></tr>
            ) : policies.length === 0 ? (
              <tr><td colSpan={canEdit ? 6 : 5} className="px-4 py-6 text-center text-zinc-500">{label("Chưa có phiên bản chính sách nào.", "No policy versions yet.")}</td></tr>
            ) : (
              policies.map((p) => {
                const state = policyStateLabel(p);
                return (
                  <tr key={p.id} data-testid="policy-row">
                    <td className="px-4 py-3 font-medium">{typeName(p.policyType)}</td>
                    <td className="px-4 py-3">{p.version}</td>
                    <td className="px-4 py-3 text-xs">{policyRangeLabel(p.validFrom, p.validTo, lang)}</td>
                    <td className="max-w-md px-4 py-3 text-xs text-zinc-700 dark:text-zinc-200">
                      <ul className="space-y-1">
                        {formatPolicyContentItems(p.policyType, p.content, lang).map((item, idx) => (
                          <li key={idx} className="leading-relaxed">
                            {item.label ? (
                              <>
                                <span className="font-medium text-zinc-900 dark:text-zinc-100">{item.label}:</span>{" "}
                                <span>{item.value}</span>
                              </>
                            ) : (
                              <span>{item.value}</span>
                            )}
                          </li>
                        ))}
                      </ul>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${STATE_BADGE[state.tone]}`}>
                        {label(state.label, { active: "Active", scheduled: "Scheduled", expired: "Expired" }[state.tone])}
                      </span>
                      {!p.isApplied && (
                        <span className="ml-1 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                          {label("Chưa áp dụng vào nghiệp vụ", "For reference only")}
                        </span>
                      )}
                    </td>
                    {canEdit && <td className="px-4 py-3 text-right">
                      {canActivatePolicy(p) && (
                        <button
                          type="button"
                          onClick={() => handleActivate(p.id)}
                          className="rounded-md border border-blue-600 px-3 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50"
                        >
                          {label("Áp dụng ngay", "Apply now")}
                        </button>
                      )}
                      {canReusePolicy(p) && (
                        <button
                          type="button"
                          onClick={() => handleReuse(p)}
                          className="rounded-md border border-zinc-400 px-3 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                        >
                          {label("Dùng lại nội dung", "Reuse content")}
                        </button>
                      )}
                    </td>}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
