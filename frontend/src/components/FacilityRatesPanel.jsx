import { managerUnitType } from "../locales/manager";
import { operationsLabel, operationsError } from "../locales/operations";
import { useLanguage } from "../context/LanguageContext";
import { useCallback, useEffect, useMemo, useState } from "react";
import managerService from "../api/managerCoreService";
import catalogApi from "../services/api/catalogApi";
import PAGINATION from "../constants/pagination";
import { formatVnd } from "../lib/utils";
import {
  RATE_STATE_LABELS,
  buildCreatePriceRangePayload,
  buildReplaceRatePayload,
  findEffectivePriceRange,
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
const tomorrowLocal = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return d.toLocaleDateString("en-CA");
};
const emptyForm = () => ({ unitTypeId: "", monthlyRate: "", depositAmount: "", bookingFee: "0", validFrom: todayLocal() });
const emptyRangeForm = () => ({ unitTypeId: "", minMonthlyRate: "", maxMonthlyRate: "", validFrom: todayLocal() });

// #157 & #219: facility rates + price ranges (FR-4-03) for the selected facility.
export default function FacilityRatesPanel({ facilityId, canEdit, readService = managerService }) {
  const { lang } = useLanguage();
  const label = operationsLabel(lang);
  const stateLabels = label(RATE_STATE_LABELS, { active: "Active", scheduled: "Scheduled", expired: "Expired" });
  const [rates, setRates] = useState([]);
  const [priceRanges, setPriceRanges] = useState([]);
  const [unitTypes, setUnitTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");

  const [rangeForm, setRangeForm] = useState(emptyRangeForm);
  const [savingRange, setSavingRange] = useState(false);
  const [rangeError, setRangeError] = useState("");
  const [rangeNotice, setRangeNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const [ratesRes, rangesRes] = await Promise.all([
        facilityId ? readService.getPricingRates(facilityId, { pageSize: PAGINATION.BATCH_PAGE_SIZE }) : Promise.resolve([]),
        readService.getPriceRanges(),
      ]);
      setRates(ratesRes?.items ?? (Array.isArray(ratesRes) ? ratesRes : []));
      setPriceRanges(Array.isArray(rangesRes) ? rangesRes : []);
    } catch (err) {
      setLoadError(operationsError(err, label("Không tải được biểu giá.", "Failed to load rates."), label));
    } finally {
      setLoading(false);
    }
  }, [facilityId, readService, label]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    catalogApi.getUnitTypes().then(setUnitTypes).catch(() => setUnitTypes([]));
  }, []);

  const today = todayLocal();
  const tomorrow = tomorrowLocal();
  const activePriceRange = useMemo(
    () => findEffectivePriceRange(priceRanges, form.unitTypeId, form.validFrom || today),
    [priceRanges, form.unitTypeId, form.validFrom, today],
  );
  const sortedRates = useMemo(
    () =>
      [...rates].sort((a, b) =>
        String(a.unitTypeName ?? "").localeCompare(String(b.unitTypeName ?? ""), "vi") ||
        String(b.validFrom).localeCompare(String(a.validFrom))),
    [rates],
  );
  const sortedPriceRanges = useMemo(
    () =>
      [...priceRanges].sort((a, b) =>
        String(a.unitTypeName ?? "").localeCompare(String(b.unitTypeName ?? ""), "vi") ||
        String(b.validFrom).localeCompare(String(a.validFrom))),
    [priceRanges],
  );

  const update = (field) => (event) => setForm((prev) => ({ ...prev, [field]: event.target.value }));
  const updateRange = (field) => (event) => setRangeForm((prev) => ({ ...prev, [field]: event.target.value }));

  const pickRangeUnitType = (event) => {
    const unitTypeId = event.target.value;
    const current = findEffectivePriceRange(priceRanges, unitTypeId, today);
    setRangeForm((prev) => ({
      ...prev,
      unitTypeId,
      minMonthlyRate: current ? String(current.minMonthlyRate) : "",
      maxMonthlyRate: current ? String(current.maxMonthlyRate) : "",
    }));
  };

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
    const { payload, error } = buildReplaceRatePayload(form, { facilityId, today, priceRanges, lang });
    if (error) {
      setFormError(error);
      return;
    }
    setSaving(true);
    try {
      await managerService.updatePricingRates(facilityId, payload);
      setNotice(label("Đã lưu giá mới. Giá đang áp dụng của loại kho này kết thúc vào ngày trước ngày bắt đầu của giá mới.", "Rate saved. The previous rate ends the day before the new rate starts."));
      setForm(emptyForm());
      await load();
    } catch (err) {
      setFormError(rateErrorText(err, undefined, lang));
    } finally {
      setSaving(false);
    }
  };

  const submitRange = async (event) => {
    event.preventDefault();
    setRangeError("");
    setRangeNotice("");
    const { payload, error } = buildCreatePriceRangePayload(rangeForm, { today, lang });
    if (error) {
      setRangeError(error);
      return;
    }
    setSavingRange(true);
    try {
      await managerService.createPriceRange(payload);
      setRangeNotice(label("Đã lưu khung giá mới.", "Price range saved."));
      setRangeForm(emptyRangeForm());
      await load();
    } catch (err) {
      setRangeError(rateErrorText(err, label("Không lưu được khung giá.", "Could not save the price range."), lang));
    } finally {
      setSavingRange(false);
    }
  };

  // #219: an active range stops from tomorrow; a range that has not started is cancelled (backend default).
  const closeRange = async (range) => {
    setRangeError("");
    setRangeNotice("");
    const cancel = range.validFrom > today;
    try {
      await managerService.closePriceRange(range.id, {});
      setRangeNotice(cancel ? label("Đã hủy khung giá chưa áp dụng.", "Scheduled range cancelled.") : label("Khung giá ngừng áp dụng từ ngày mai.", "The range will no longer apply tomorrow."));
      await load();
    } catch (err) {
      setRangeError(rateErrorText(err, label("Không đóng được khung giá.", "Could not close the price range."), lang));
    }
  };

  return (
    <section
      data-testid="facility-rates-panel"
      className="rounded-2xl border border-[#dfe7f5] bg-white p-5 shadow-[0_10px_28px_rgba(15,23,42,0.04)] space-y-4"
    >
      <div>
        <h3 className="text-[15px] font-bold text-[#0b1c30]">{label("Giá thuê theo loại kho của cơ sở", "Facility rates by unit type")}</h3>
        <p className="mt-0.5 text-xs text-slate-500">
          {label("Giá dùng cho báo giá đặt kho mới. Đơn đã đặt và hợp đồng đã ký giữ giá cũ. Đặt giá mới từ một ngày thì giá đang\r\n          áp dụng tự kết thúc vào ngày trước đó.", "Rates apply to new quotes. Existing bookings and contracts keep their prices. The previous rate ends the day before the new rate starts.")}
        </p>
      </div>

      {!canEdit && <p className="text-sm text-slate-600">{label("Chỉ Quản lý vận hành (BOM) được điều chỉnh giá thuê và khung giá.", "Only the Business Operations Manager can change rates and price ranges.")}</p>}
      {canEdit && (
        <form onSubmit={submit} className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 md:grid-cols-6">
          <label className="text-xs font-medium md:col-span-2">
            {label("Loại kho", "Unit type")}
            <select
              aria-label={label("Loại kho", "Unit type")}
              value={form.unitTypeId}
              onChange={pickUnitType}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">{label("Chọn loại kho", "Select unit type")}</option>
              {unitTypes.map((ut) => (
                <option key={ut.id} value={ut.id}>{managerUnitType(ut.name, lang)}</option>
              ))}
            </select>
          </label>
          <label className="text-xs font-medium">
            {label("Tiền thuê / tháng (đ)", "Monthly rent (VND)")}
            <input aria-label={label("Tiền thuê / tháng", "Monthly rent")} type="number" min="0" step="1" value={form.monthlyRate}
              onChange={update("monthlyRate")} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            {form.unitTypeId && (
              <span data-testid="effective-price-range-hint" className="mt-1 block text-[11px] text-slate-500">
                {activePriceRange
                  ? label(`Khung giá: ${formatVnd(activePriceRange.minMonthlyRate)} - ${formatVnd(activePriceRange.maxMonthlyRate)}`, `Price range: ${formatVnd(activePriceRange.minMonthlyRate)} - ${formatVnd(activePriceRange.maxMonthlyRate)}`)
                  : label("Chưa có khung giá hiệu lực cho ngày này.", "No price range applies on this date.")}
              </span>
            )}
          </label>
          <label className="text-xs font-medium">
            {label("Tiền cọc (đ)", "Deposit (VND)")}
            <input aria-label={label("Tiền cọc", "Deposit")} type="number" min="0" step="1" value={form.depositAmount}
              placeholder={label("Theo chính sách cọc", "Use deposit policy")} onChange={update(label("depositAmount", "Use deposit policy"))}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-medium">
            {label("Phí đặt chỗ (đ)", "Booking fee (VND)")}
            <input aria-label={label("Phí đặt chỗ", "Booking fee")} type="number" min="0" step="1" value={form.bookingFee}
              onChange={update("bookingFee")} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </label>
          <label className="text-xs font-medium">
            {label("Áp dụng từ", "Effective from")}
            <input aria-label={label("Áp dụng từ", "Effective from")} type="date" min={today} value={form.validFrom}
              onChange={update("validFrom")} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          </label>
          <div className="md:col-span-6 flex flex-wrap items-center justify-between gap-3">
            <p className="text-[11px] text-slate-500">
              {label("Để trống tiền cọc thì cọc = tiền thuê × số tháng cọc của chính sách cọc đang áp dụng vào ngày bắt đầu.", "Leave the deposit blank to multiply monthly rent by the deposit months in effect on the start date.")}
            </p>
            <button type="submit" disabled={saving}
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-50">
              {saving ? label("Đang lưu...", "Saving...") : label("Lưu giá mới", "Save rate")}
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
              <th className="px-3 py-2">{label("Loại kho", "Unit type")}</th>
              <th className="px-3 py-2 text-right">{label("Tiền thuê / tháng", "Monthly rent")}</th>
              <th className="px-3 py-2 text-right">{label("Tiền cọc", "Deposit")}</th>
              <th className="px-3 py-2 text-right">{label("Phí đặt chỗ", "Booking fee")}</th>
              <th className="px-3 py-2">{label("Hiệu lực", "Effective dates")}</th>
              <th className="px-3 py-2">{label("Trạng thái", "Status")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr><td colSpan={6} className="px-3 py-4 text-center text-slate-500">{label("Đang tải...", "Loading...")}</td></tr>
            ) : sortedRates.length === 0 ? (
              <tr><td colSpan={6} className="px-3 py-4 text-center text-slate-500">{label("Cơ sở này chưa có giá thuê nào.", "No rates yet for this facility.")}</td></tr>
            ) : (
              sortedRates.map((rate) => {
                const state = rateState(rate, today);
                return (
                  <tr key={rate.id} data-testid="facility-rate-row">
                    <td className="px-3 py-2 font-medium">{managerUnitType(rate.unitTypeName, lang)}</td>
                    <td className="px-3 py-2 text-right font-mono">{formatVnd(rate.monthlyRate)}</td>
                    <td className="px-3 py-2 text-right font-mono">{formatVnd(rate.depositAmount)}</td>
                    <td className="px-3 py-2 text-right font-mono">{formatVnd(rate.bookingFee)}</td>
                    <td className="px-3 py-2 text-xs">{rateRangeLabel(rate.validFrom, rate.validTo, lang)}</td>
                    <td className="px-3 py-2">
                      <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${STATE_BADGE[state]}`}>
                        {stateLabels[state]}
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="border-t border-slate-100 pt-4 space-y-3" data-testid="price-ranges-section">
        <div>
          <h4 className="text-sm font-bold text-[#0b1c30]">{label("Khung giá cho phép theo loại kho (FR-4-03)", "Allowed price ranges by unit type")}</h4>
          <p className="mt-0.5 text-xs text-slate-500">
            {label("BOM quy định biên độ tiền thuê tháng hợp lệ theo từng loại kho. Khung giá đã qua không bị sửa đổi để giữ lịch sử.", "Set monthly rent limits for each unit type. Past ranges are kept for reference.")}
          </p>
        </div>

        {canEdit && (
          <form onSubmit={submitRange} className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 md:grid-cols-5">
            <label className="text-xs font-medium">
              {label("Loại kho", "Unit type")}
              <select
                aria-label={label("Loại kho khung giá", "Unit type for price range")}
                value={rangeForm.unitTypeId}
                onChange={pickRangeUnitType}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
              >
                <option value="">{label("Chọn loại kho", "Select unit type")}</option>
                {unitTypes.map((ut) => (
                  <option key={ut.id} value={ut.id}>{managerUnitType(ut.name, lang)}</option>
                ))}
              </select>
            </label>
            <label className="text-xs font-medium">
              {label("Giá tối thiểu (đ)", "Minimum (VND)")}
              <input aria-label={label("Giá tối thiểu", "Minimum price")} type="number" min="0" step="1" value={rangeForm.minMonthlyRate}
                onChange={updateRange("minMonthlyRate")} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="text-xs font-medium">
              {label("Giá tối đa (đ)", "Maximum (VND)")}
              <input aria-label={label("Giá tối đa", "Maximum price")} type="number" min="0" step="1" value={rangeForm.maxMonthlyRate}
                onChange={updateRange("maxMonthlyRate")} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="text-xs font-medium">
              {label("Áp dụng từ", "Effective from")}
              <input aria-label={label("Khung giá áp dụng từ", "Price range effective from")} type="date" min={today} value={rangeForm.validFrom}
                onChange={updateRange("validFrom")} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <div className="flex items-end">
              <button type="submit" disabled={savingRange}
                className="w-full rounded-lg bg-[#0b1c30] px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50">
                {savingRange ? label("Đang lưu...", "Saving...") : label("Lưu khung giá", "Save price range")}
              </button>
            </div>
            {rangeError && <p role="alert" className="md:col-span-5 text-sm text-red-600">{rangeError}</p>}
            {rangeNotice && <p role="status" className="md:col-span-5 text-sm text-emerald-700">{rangeNotice}</p>}
          </form>
        )}

        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2">{label("Loại kho", "Unit type")}</th>
                <th className="px-3 py-2 text-right">{label("Giá tối thiểu", "Minimum price")}</th>
                <th className="px-3 py-2 text-right">{label("Giá tối đa", "Maximum price")}</th>
                <th className="px-3 py-2">{label("Hiệu lực", "Effective dates")}</th>
                <th className="px-3 py-2">{label("Trạng thái", "Status")}</th>
                {canEdit && <th className="px-3 py-2 text-right">{label("Thao tác", "Actions")}</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sortedPriceRanges.length === 0 ? (
                <tr><td colSpan={canEdit ? 6 : 5} className="px-3 py-4 text-center text-slate-500">{label("Chưa có khung giá nào.", "No price ranges yet.")}</td></tr>
              ) : (
                sortedPriceRanges.map((pr) => {
                  const state = rateState(pr, today);
                  const notStarted = pr.validFrom > today;
                  const canClose = canEdit && state !== "expired" && (notStarted || !pr.validTo || pr.validTo > tomorrow);
                  return (
                    <tr key={pr.id} data-testid="price-range-row">
                      <td className="px-3 py-2 font-medium">{managerUnitType(pr.unitTypeName, lang)}</td>
                      <td className="px-3 py-2 text-right font-mono">{formatVnd(pr.minMonthlyRate)}</td>
                      <td className="px-3 py-2 text-right font-mono">{formatVnd(pr.maxMonthlyRate)}</td>
                      <td className="px-3 py-2 text-xs">{rateRangeLabel(pr.validFrom, pr.validTo, lang)}</td>
                      <td className="px-3 py-2">
                        <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${STATE_BADGE[state]}`}>
                          {stateLabels[state]}
                        </span>
                      </td>
                      {canEdit && (
                        <td className="px-3 py-2 text-right">
                          {canClose && (
                            <button type="button" onClick={() => closeRange(pr)}
                              title={notStarted ? label("Khung chưa áp dụng sẽ bị hủy", "Cancel this scheduled range") : label("Hôm nay vẫn áp dụng, ngừng từ ngày mai", "Applies today and ends tomorrow")}
                              className="rounded-md border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100">
                              {notStarted ? label("Hủy khung giá", "Cancel range") : label("Đóng khung giá", "Close range")}
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
