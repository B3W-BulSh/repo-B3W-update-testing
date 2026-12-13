import { useCallback, useEffect, useMemo, useState } from "react";
import managerService from "../api/managerCoreService";
import catalogApi from "../services/api/catalogApi";
import PAGINATION from "../constants/pagination";
import { formatVnd } from "../lib/utils";
import {
  RATE_STATE_LABELS,
  buildReplaceRatePayload,
  rateErrorText,
  rateRangeLabel,
  rateState,
} from "../domain/usecases/facilityRates";

const STATE_BADGE = {
  active: "bg-emerald-100 text-emerald-700",
  scheduled: "bg-blue-100 text-blue-700",
  expired: "bg-zinc-100 text-zinc-600",
};

const todayLocal = () => new Date().toLocaleDateString("en-CA");
const emptyForm = () => ({ unitTypeId: "", monthlyRate: "", depositAmount: "", bookingFee: "0", validFrom: todayLocal() });

// #157: facility rates (the price used by booking quotes) for the selected facility. BOM/Admin set a new
// price for a unit type from a date; the backend closes the current price at that date in the same transaction.
export default function FacilityRatesPanel({ facilityId, canEdit }) {
  const [rates, setRates] = useState([]);
  const [unitTypes, setUnitTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    if (!facilityId) {
      setRates([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError("");
    try {
      const res = await managerService.getPricingRates(facilityId, { pageSize: PAGINATION.BATCH_PAGE_SIZE });
      setRates(res?.items ?? (Array.isArray(res) ? res : []));
    } catch (err) {
      setLoadError(rateErrorText(err, "Không tải được biểu giá."));
    } finally {
      setLoading(false);
    }
  }, [facilityId]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    catalogApi.getUnitTypes().then(setUnitTypes).catch(() => setUnitTypes([]));
  }, []);

  const today = todayLocal();
  const sortedRates = useMemo(
    () =>
      [...rates].sort((a, b) =>
        String(a.unitTypeName ?? "").localeCompare(String(b.unitTypeName ?? ""), "vi") ||
        String(b.validFrom).localeCompare(String(a.validFrom))),
    [rates],
  );

  const update = (field) => (event) => setForm((prev) => ({ ...prev, [field]: event.target.value }));

  const pickUnitType = (event) => {
    const unitTypeId = event.target.value;
    const current = rates.find((r) => String(r.unitTypeId) === unitTypeId && rateState(r, today) === "active");
    setForm((prev) => ({
      ...prev,
      unitTypeId,
      monthlyRate: current ? String(current.monthlyRate) : prev.monthlyRate,
      bookingFee: current ? String(current.bookingFee) : prev.bookingFee,
      depositAmount: "",
    }));
  };

  const submit = async (event) => {
    event.preventDefault();
    setFormError("");
    setNotice("");
    const { payload, error } = buildReplaceRatePayload(form, { facilityId, today });
    if (error) {
      setFormError(error);
      return;
    }
    setSaving(true);
    try {
      await managerService.updatePricingRates(facilityId, payload);
      setNotice("Đã lưu giá mới. Giá đang áp dụng của loại kho này kết thúc vào ngày trước ngày bắt đầu của giá mới.");
      setForm(emptyForm());
      await load();
    } catch (err) {
      setFormError(rateErrorText(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      data-testid="facility-rates-panel"
      className="rounded-2xl border border-[#dfe7f5] bg-white p-5 shadow-[0_10px_28px_rgba(15,23,42,0.04)] space-y-4"
    >
      <div>
        <h3 className="text-[15px] font-bold text-[#0b1c30]">Giá thuê theo loại kho của cơ sở</h3>
        <p className="mt-0.5 text-xs text-slate-500">
          Giá dùng cho báo giá đặt kho mới. Đơn đã đặt và hợp đồng đã ký giữ giá cũ. Đặt giá mới từ một ngày thì giá đang
          áp dụng tự kết thúc vào ngày trước đó.
        </p>
      </div>

      {canEdit && (
        <form onSubmit={submit} className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 md:grid-cols-6">
          <label className="text-xs font-medium md:col-span-2">
            Loại kho
            <select
              aria-label="Loại kho"
              value={form.unitTypeId}
              onChange={pickUnitType}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">Chọn loại kho</option>
              {unitTypes.map((ut) => (
                <option key={ut.id} value={ut.id}>{ut.name}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium">
            Tiền thuê / tháng (đ)
            <input aria-label="Tiền thuê / tháng" type="number" min="0" step="1000" value={form.monthlyRate}
              onChange={update("monthlyRate")} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-medium">
            Tiền cọc (đ)
            <input aria-label="Tiền cọc" type="number" min="0" step="1000" value={form.depositAmount}
              placeholder="Theo chính sách cọc" onChange={update("depositAmount")}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-medium">
            Phí đặt chỗ (đ)
            <input aria-label="Phí đặt chỗ" type="number" min="0" step="1000" value={form.bookingFee}
              onChange={update("bookingFee")} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-medium">
            Áp dụng từ
            <input aria-label="Áp dụng từ" type="date" min={today} value={form.validFrom}
              onChange={update("validFrom")} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </label>
          <div className="md:col-span-6 flex flex-wrap items-center justify-between gap-3">
            <p className="text-[11px] text-slate-500">
              Để trống tiền cọc thì cọc = tiền thuê × số tháng cọc của chính sách cọc đang áp dụng vào ngày bắt đầu.
            </p>
            <button type="submit" disabled={saving}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50">
              {saving ? "Đang lưu..." : "Lưu giá mới"}
            </button>
          </div>
          {formError && <p role="alert" className="md:col-span-6 text-sm text-red-600">{formError}</p>}
          {notice && <p role="status" className="md:col-span-6 text-sm text-emerald-700">{notice}</p>}
        </form>
      )}

      {loadError && <p role="alert" className="text-sm text-red-600">{loadError}</p>}

      <div className="overflow-x-auto rounded-xl border border-slate-200">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500">
            <tr>
              <th className="px-3 py-2">Loại kho</th>
              <th className="px-3 py-2 text-right">Tiền thuê / tháng</th>
              <th className="px-3 py-2 text-right">Tiền cọc</th>
              <th className="px-3 py-2 text-right">Phí đặt chỗ</th>
              <th className="px-3 py-2">Hiệu lực</th>
              <th className="px-3 py-2">Trạng thái</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={6} className="px-3 py-4 text-center text-slate-500">Đang tải...</td></tr>
            ) : sortedRates.length === 0 ? (
              <tr><td colSpan={6} className="px-3 py-4 text-center text-slate-500">Cơ sở này chưa có giá thuê nào.</td></tr>
            ) : (
              sortedRates.map((rate) => {
                const state = rateState(rate, today);
                return (
                  <tr key={rate.id} data-testid="facility-rate-row">
                    <td className="px-3 py-2 font-medium">{rate.unitTypeName}</td>
                    <td className="px-3 py-2 text-right font-mono">{formatVnd(rate.monthlyRate)}</td>
                    <td className="px-3 py-2 text-right font-mono">{formatVnd(rate.depositAmount)}</td>
                    <td className="px-3 py-2 text-right font-mono">{formatVnd(rate.bookingFee)}</td>
                    <td className="px-3 py-2 text-xs">{rateRangeLabel(rate.validFrom, rate.validTo)}</td>
                    <td className="px-3 py-2">
                      <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${STATE_BADGE[state]}`}>
                        {RATE_STATE_LABELS[state]}
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
