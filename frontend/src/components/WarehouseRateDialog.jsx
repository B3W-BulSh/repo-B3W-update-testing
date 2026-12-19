import { useEffect, useRef, useState } from "react";
import managerService from "../api/managerCoreService";
import { buildReplaceRatePayload, findEffectivePriceRange, rateErrorText } from "../domain/usecases/facilityRates";

export default function WarehouseRateDialog({ facility, type, today, lang, l, money, onClose, onSaved }) {
  const dialog = useRef(null);
  const [loadError, setLoadError] = useState(null);
  const [ranges, setRanges] = useState(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    const el = dialog.current;
    el.showModal();
    let active = true;
    managerService.getPriceRanges().then(data => {
      if (active) setRanges(data);
    }).catch(e => { if (active) setLoadError(e); });
    return () => { active = false; el.close(); };
  }, []);
  const range = findEffectivePriceRange(ranges, type.id, today);
  async function submit(e) {
    e.preventDefault();
    if (saving || !ranges) return;
    const form = Object.fromEntries(new FormData(e.currentTarget));
    const result = buildReplaceRatePayload({ ...form, unitTypeId: type.id, validFrom: today },
      { facilityId: facility.id, today, priceRanges: ranges, lang });
    if (result.error) return setError(result.error);
    setSaving(true);
    try {
      // Quick setup fills a missing price only. Never supersede a concurrent rate.
      await managerService.updatePricingRates(facility.id, { ...result.payload, replaceCurrentRate: false, createOnly: true });
      await onSaved();
    } catch (err) {
      setSaving(false);
      setError(rateErrorText(err, undefined, lang));
    }
  }
  return <dialog ref={dialog} className="wb-rate" aria-labelledby="wb-rate-title"
    onCancel={e => { e.preventDefault(); if (!saving) onClose(); }}>
    <form onSubmit={submit}>
      <h2 id="wb-rate-title">{l("Thiết lập giá nhanh","Quick rate setup")}</h2>
      <p>{facility.name} · {type.name} ({type.code})</p>
      <p>{l("Áp dụng ngay từ ","Effective from ")}{today}. {l("Xóa nháp hoặc hoàn tác sẽ giữ giá đã lưu.","Discarding or undoing a layout keeps saved rates.")}</p>
      {range && <strong>{money(range.minMonthlyRate)} – {money(range.maxMonthlyRate)}</strong>}
      <label>{l("Tiền thuê / tháng (₫)","Monthly rent (VND)")}<input name="monthlyRate" type="number" min="1" required /></label>
      <label>{l("Tiền cọc (₫)","Deposit (VND)")}<input name="depositAmount" type="number" min="0" placeholder={l("Theo chính sách cọc","Use deposit policy")} /></label>
      <label>{l("Phí đặt chỗ (₫)","Booking fee (VND)")}<input name="bookingFee" type="number" min="0" defaultValue="0" /></label>
      {loadError && <p role="alert">{rateErrorText(loadError, undefined, lang)}</p>}
      {error && <p role="alert">{error}</p>}
      <div className="wb-actions">
        <button type="button" disabled={saving} onClick={onClose}>{l("Hủy","Cancel")}</button>
        <button className="wb-primary" disabled={!ranges || saving}>{l("Lưu giá","Save rate")}</button>
      </div>
    </form>
  </dialog>;
}
