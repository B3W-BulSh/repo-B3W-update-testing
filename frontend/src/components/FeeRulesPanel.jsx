import { useEffect, useState } from "react";
import { useLanguage } from "../context/LanguageContext";
import { useStorageNames } from "../hooks/useStorageNames";
import { operationsLabel } from "../locales/operations";
import managerService from "../api/managerCoreService";
import adminOps from "../api/adminOpsExtrasService";
import { feeErrorText, feePayload } from "../domain/usecases/feeRules";
import { formatVnd } from "../lib/utils";

const input = "mt-1 block w-full min-w-0 rounded-lg border border-stone-300 bg-white px-3 py-2";
const primary = "rounded-lg bg-[#295F56] px-4 py-2 font-semibold text-white disabled:opacity-50";
const secondary = "rounded-lg border border-stone-300 px-3 py-2 font-medium disabled:opacity-50";

export default function FeeRulesPanel({ facilityId, canEdit, refreshKey }) {
  const { lang } = useLanguage();
  const names = useStorageNames();
  const l = operationsLabel(lang);
  const types = {
    late_fee: l("Trễ hạn", "Late payment"), damage_fee: l("Hư hỏng", "Damage"),
    lost_key_fee: l("Mất chìa khóa", "Lost key"), maintenance_fee: l("Bảo trì", "Maintenance"), other: l("Khác", "Other"),
  };
  const methods = { flat: l("Cố định", "Flat"), percentage: l("Theo tỷ lệ", "Percentage"), per_day: l("Theo ngày", "Per day") };
  const global = l("Toàn hệ thống", "All facilities");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [reload, setReload] = useState(0);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState(null);
  const [saved, setSaved] = useState("");

  useEffect(() => {
    let active = true;
    const service = canEdit ? managerService : adminOps;
    const scope = facilityId ? { facilityId } : { globalOnly: true };
    service.getPricingFees({ ...scope, pageNumber: page, pageSize: 10 })
      .then(result => {
        if (!active) return;
        setData(result);
        setFailure(prev => prev?.action === "load" ? null : prev);
      })
      .catch(error => { if (active) setFailure({ error, action: "load" }); });
    return () => { active = false; };
  }, [canEdit, facilityId, page, reload, refreshKey]);

  function edit(rule) {
    setDraft(rule);
    setFailure(null);
    setSaved("");
  }

  async function save(rule, toggle = false) {
    if (!canEdit || saving) return;
    setSaving(true);
    setFailure(null);
    setSaved("");
    try {
      const payload = feePayload(rule, { toggle });
      await managerService.updatePricingFee(payload);
      setDraft(null);
      setSaved(payload.code);
      setReload(n => n + 1);
    } catch (error) {
      setFailure({ error, action: toggle ? "toggle" : "save" });
    } finally {
      setSaving(false);
    }
  }

  const late = draft?.feeType === "late_fee";
  const percentage = draft?.calculationMethod === "percentage";
  const field = name => ({
    name, className: input, value: draft[name] ?? "",
    onChange: e => setDraft({ ...draft, [name]: e.target.value }),
  });
  return <section aria-label={l("Biểu phí", "Fees")} className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h3 className="font-bold">{l("Biểu phí", "Fees")}</h3>
      {canEdit && !draft && <button className={primary} disabled={saving} onClick={() => edit({
        facilityId: facilityId || null, code: "", feeType: "late_fee", calculationMethod: "flat",
        graceDays: 0, validFrom: new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }), isActive: true,
      })}>{l("Tạo biểu phí", "Create fee")}</button>}
    </div>
    {saved && <p role="status" className="text-emerald-800">{l("Đã lưu biểu phí", "Saved fee")} · {saved}</p>}
    {failure && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">
      {feeErrorText(failure.error, lang, failure.action)}
      {failure.action === "load" && <button className="ml-3 underline" onClick={() => setReload(n => n + 1)}>{l("Thử lại", "Retry")}</button>}
    </p>}
    {canEdit && draft && <form onSubmit={e => { e.preventDefault(); save(draft); }}>
      <fieldset disabled={saving} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label>{l("Mã biểu phí", "Fee code")}<input {...field("code")} required maxLength={255} /></label>
        <label>{l("Phạm vi", "Scope")}<select {...field("facilityId")}>
          {facilityId && <option value={facilityId}>{l("Cơ sở đang chọn", "Selected facility")}</option>}
          <option value="">{global}</option>
        </select></label>
        <label>{l("Loại phí", "Fee type")}<select {...field("feeType")} onChange={e => setDraft({
          ...draft, feeType: e.target.value, calculationMethod: "flat", conditions: "{}", graceDays: 0, amount: "", ratePercent: "",
        })}>{Object.entries(types).map(([key, text]) => <option key={key} value={key}>{text}</option>)}</select></label>
        <label>{l("Ngày bắt đầu", "Start date")}<input {...field("validFrom")} type="date" required /></label>
        <label>{l("Ngày kết thúc", "End date")}<input {...field("validTo")} type="date" /></label>
        {late ? <p className="self-end rounded-lg bg-stone-100 p-3">{l("150% tiền thuê ngày, tính từ ngày quá hạn đầu tiên.", "150% of daily rent from the first overdue day.")}</p> : <>
          <label>{l("Cách tính", "Calculation")}<select {...field("calculationMethod")}>
            {Object.entries(methods).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
          </select></label>
          <label>{percentage ? l("Tỷ lệ (%)", "Rate (%)") : l("Số tiền (đ)", "Amount (VND)")}
            <input {...field(percentage ? "ratePercent" : "amount")} type="number" required min={percentage ? 0.0001 : 0} step={percentage ? 0.0001 : 0.01} />
          </label>
          <label>{l("Số ngày miễn phí", "Grace days")}<input {...field("graceDays")} type="number" min="0" required /></label>
        </>}
        <div className="col-span-full flex justify-end gap-2">
          <button type="button" className={secondary} onClick={() => edit(null)}>{l("Hủy", "Cancel")}</button>
          <button className={primary}>{l("Lưu biểu phí", "Save fee")}</button>
        </div>
      </fieldset>
    </form>}
    {!data && !failure && <p>{l("Đang tải…", "Loading…")}</p>}
    {data?.items?.length === 0 && <p>{l("Chưa có biểu phí.", "No fee rules yet.")}</p>}
    {data?.items?.map(rule => <article key={rule.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-200 pt-3">
      <div className="min-w-0 space-y-1 break-words">
        <strong>{rule.code}</strong> · {types[rule.feeType] ?? rule.feeType} · {rule.calculationMethod === "percentage" ? rule.ratePercent + "%" : formatVnd(rule.amount)}
        {rule.calculationMethod === "per_day" && l("/ngày", "/day")}
        <p className="text-stone-600">{names.facility(rule.facilityName) || global} · {rule.validFrom} → {rule.validTo || l("Không thời hạn", "No end date")}</p>
        <p className={rule.isActive ? "text-emerald-800" : "text-stone-600"}>{rule.isActive ? l("Đang bật", "Enabled") : l("Đã tạm ngưng", "Paused")}</p>
      </div>
      {canEdit && !draft && <div className="flex gap-2">
        <button disabled={saving} className={secondary} onClick={() => edit(rule)}>{l("Chỉnh sửa", "Edit")}</button>
        <button disabled={saving} className={secondary} onClick={() => save(rule, true)}>
          {rule.isActive ? l("Tạm ngưng", "Deactivate") : l("Kích hoạt", "Activate")}
        </button>
      </div>}
    </article>)}
    {data?.totalPages > 1 && <div className="flex justify-end gap-3">
      <button disabled={page === 1} onClick={() => setPage(page - 1)}>{l("Trang trước", "Previous")}</button>
      {page} / {data.totalPages}
      <button disabled={page >= data.totalPages} onClick={() => setPage(page + 1)}>{l("Trang sau", "Next")}</button>
    </div>}
  </section>;
}
