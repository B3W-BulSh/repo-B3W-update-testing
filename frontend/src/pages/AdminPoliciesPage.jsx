import { useCallback, useEffect, useState } from "react";
import adminPoliciesService from "../api/adminPoliciesService";
import {
  APPLIED_POLICY_TYPES,
  DEFAULT_POLICY_CONTENT,
  POLICY_TYPE_LABELS,
  canActivatePolicy,
  canReusePolicy,
  parsePolicyFormValues,
  policyRangeLabel,
  policyStateLabel,
  serializePolicyFormValues,
  validatePolicyFormValues,
} from "../domain/usecases/adminPolicies";

const FILTER_TYPES = [
  { value: "", label: "Tất cả loại" },
  ...Object.entries(POLICY_TYPE_LABELS).map(([value, label]) => ({ value, label })),
];

const STATE_BADGE = {
  active: "bg-emerald-100 text-emerald-700",
  scheduled: "bg-blue-100 text-blue-700",
  expired: "bg-zinc-100 text-zinc-600",
};

const todayLocal = () => new Date().toLocaleDateString("en-CA");

export default function AdminPoliciesPage() {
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
      setError(err.message || "Lỗi tải dữ liệu.");
    } finally {
      setLoading(false);
    }
  }, [filterType]);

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
      setError(err.message || "Không thể tạo chính sách.");
    } finally {
      setSaving(false);
    }
  };

  const handleActivate = async (id) => {
    const ok = window.confirm(
      "Phiên bản này sẽ áp dụng từ hôm nay. Phiên bản đang áp dụng sẽ kết thúc vào hôm qua, và các phiên bản hẹn sau sẽ bị huỷ. Tiếp tục?",
    );
    if (!ok) return;
    setError("");
    try {
      await adminPoliciesService.activatePolicy(id);
      await load();
    } catch (err) {
      setError(err.message || "Không thể kích hoạt chính sách.");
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
          <h1 className="text-2xl font-bold">Quản lý phiên bản chính sách thuê</h1>
          <p className="text-sm text-zinc-500">
            Tạo và kích hoạt phiên bản chính sách (BOM / Admin). Hợp đồng cũ giữ nguyên phiên bản đã ký.
            Phiên bản mới áp dụng từ ngày hiệu lực đến khi có phiên bản khác thay thế; các phiên bản hẹn từ ngày đó trở đi sẽ bị huỷ.
          </p>
          <p className="mt-1 text-sm text-zinc-500" data-testid="policy-applied-note">
            Đang áp dụng vào nghiệp vụ: <strong>Quá hạn</strong> (số ngày ân hạn, số ngày chuyển nợ xấu), <strong>Điều khoản thuê</strong> (gắn vào hợp đồng mới), <strong>Gia hạn</strong> (số ngày trước hạn tạo hoá đơn gia hạn và hoá đơn tháng: 1–14; số tháng gia hạn tối thiểu/tối đa: 1–12), <strong>Đặt cọc</strong> (số tháng cọc 1–3, số nguyên: khi lưu giá cơ sở mà không nhập tiền cọc, cọc = tiền thuê × số tháng của phiên bản có hiệu lực vào ngày giá bắt đầu; giá đã lưu giữ nguyên) và <strong>Huỷ đơn</strong> (khách huỷ đơn đã thanh toán trước ngày nhận kho: báo trước từ full_refund_min_days ngày hoàn 100% tiền thuê, từ partial_refund_min_days ngày hoàn partial_refund_percent%, đúng ngày nhận kho 0%; cọc luôn hoàn đủ, phí đặt chỗ không hoàn). Trả kho chưa được nối vào nghiệp vụ nên chỉ xem,
            chưa tạo được phiên bản mới.
          </p>
        </div>
        <select
          aria-label="Lọc loại chính sách"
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

      <form onSubmit={handleCreate} className="grid gap-4 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900 md:grid-cols-4">
        <div>
          <label className="mb-1 block text-xs font-medium">Loại chính sách</label>
          <select
            aria-label="Loại chính sách"
            value={policyType}
            onChange={(e) => handleTypeChange(e.target.value)}
            className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
          >
            {APPLIED_POLICY_TYPES.map((value) => (
              <option key={value} value={value}>{POLICY_TYPE_LABELS[value]}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Phiên bản</label>
          <input
            required
            placeholder="vd: v2.0"
            value={version}
            onChange={(e) => setVersion(e.target.value)}
            className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Hiệu lực từ</label>
          <input
            type="date"
            aria-label="Hiệu lực từ"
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
            {saving ? "Đang lưu..." : "Tạo phiên bản mới"}
          </button>
        </div>
        <div className="md:col-span-4 space-y-3">
          {policyType === "deposit" && (
            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium">Số tháng đặt cọc (1–3 tháng)</label>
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
                <label className="mb-1 block text-xs font-medium">Báo trước hoàn 100% (1–60 ngày)</label>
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
                <label className="mb-1 block text-xs font-medium">Báo trước hoàn một phần (ngày)</label>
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
                <label className="mb-1 block text-xs font-medium">Tỷ lệ hoàn một phần (0–100%)</label>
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
                <label className="mb-1 block text-xs font-medium">Nhắc trước hạn (1–14 ngày)</label>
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
                <label className="mb-1 block text-xs font-medium">Gia hạn tối thiểu (1–12 tháng)</label>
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
                <label className="mb-1 block text-xs font-medium">Gia hạn tối đa (1–12 tháng)</label>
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
                <label className="mb-1 block text-xs font-medium">Số ngày ân hạn (0–90 ngày)</label>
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
                <label className="mb-1 block text-xs font-medium">Số ngày chuyển nợ xấu (1–365 ngày)</label>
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
                <label className="mb-1 block text-xs font-medium">Số tháng thuê tối thiểu (1–12)</label>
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
                <label className="mb-1 block text-xs font-medium">Chu kỳ thanh toán</label>
                <select
                  aria-label="Chu kỳ thanh toán"
                  value={formValues.billing_cycle ?? "monthly"}
                  onChange={(e) => updateField("billing_cycle", e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-950"
                >
                  <option value="monthly">Hàng tháng (monthly)</option>
                  <option value="upfront">Trả trước toàn kỳ (upfront)</option>
                </select>
              </div>
              <div className="md:col-span-3">
                <label className="mb-1 block text-xs font-medium">Ghi chú / tóm tắt điều khoản</label>
                <textarea
                  rows={2}
                  placeholder="Nhập mô tả điều khoản thuê..."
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
                <span className="text-xs font-medium">Danh sách gói bảo hiểm (bắt buộc có ít nhất 1 gói 0 đ)</span>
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
                  + Thêm gói
                </button>
              </div>
              {(formValues.plans || []).map((plan, idx) => (
                <div key={idx} className="grid gap-2 md:grid-cols-5 items-end">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium">Mã gói</label>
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
                    <label className="mb-1 block text-[11px] font-medium">Tên gói</label>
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
                    <label className="mb-1 block text-[11px] font-medium">Phí / tháng (đ)</label>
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
                    <label className="mb-1 block text-[11px] font-medium">Hạn mức tối đa (đ)</label>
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
                    Xoá
                  </button>
                </div>
              ))}
            </div>
          )}

          <details className="text-xs text-zinc-500">
            <summary className="cursor-pointer select-none">Xem trước JSON gửi lên API</summary>
            <pre className="mt-1 overflow-x-auto rounded bg-zinc-100 p-2 font-mono text-[11px] dark:bg-zinc-950">
              {serializePolicyFormValues(policyType, formValues)}
            </pre>
          </details>
        </div>
      </form>

      <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-200 bg-zinc-50 text-xs uppercase dark:border-zinc-800 dark:bg-zinc-950">
            <tr>
              <th className="px-4 py-3">Loại</th>
              <th className="px-4 py-3">Phiên bản</th>
              <th className="px-4 py-3">Hiệu lực</th>
              <th className="px-4 py-3">Nội dung</th>
              <th className="px-4 py-3">Trạng thái</th>
              <th className="px-4 py-3 text-right">Thao tác</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {loading ? (
              <tr><td colSpan={6} className="px-4 py-6 text-center text-zinc-500">Đang tải...</td></tr>
            ) : policies.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-6 text-center text-zinc-500">Chưa có phiên bản chính sách nào.</td></tr>
            ) : (
              policies.map((p) => {
                const state = policyStateLabel(p);
                return (
                  <tr key={p.id} data-testid="policy-row">
                    <td className="px-4 py-3 font-medium">{p.policyType}</td>
                    <td className="px-4 py-3">{p.version}</td>
                    <td className="px-4 py-3 text-xs">{policyRangeLabel(p.validFrom, p.validTo)}</td>
                    <td className="px-4 py-3 font-mono text-xs">{p.content}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${STATE_BADGE[state.tone]}`}>
                        {state.label}
                      </span>
                      {!p.isApplied && (
                        <span className="ml-1 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800">
                          Chưa áp dụng vào nghiệp vụ
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {canActivatePolicy(p) && (
                        <button
                          type="button"
                          onClick={() => handleActivate(p.id)}
                          className="rounded-md border border-blue-600 px-3 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50"
                        >
                          Áp dụng ngay
                        </button>
                      )}
                      {canReusePolicy(p) && (
                        <button
                          type="button"
                          onClick={() => handleReuse(p)}
                          className="rounded-md border border-zinc-400 px-3 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                        >
                          Dùng lại nội dung
                        </button>
                      )}
                    </td>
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
