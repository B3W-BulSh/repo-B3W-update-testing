import { useSearchParams } from "react-router-dom";
import FeeRulesPanel from "../components/FeeRulesPanel";
import { operationsError, operationsLabel } from "../locales/operations";
import { useLanguage } from "../context/LanguageContext";
import { useStorageNames } from "../hooks/useStorageNames";
import { useCallback, useEffect, useState } from "react";
import catalogApi from "../services/api/catalogApi";
import adminOps from "../api/adminOpsExtrasService";
import managerService from "../api/managerCoreService";
import { useManagerFacility } from "../context/ManagerFacilityContext";
import { useAuth } from "../context/AuthContext";
import { BUSINESS_OPERATIONS_ROLES, hasAnyRole } from "../constants/roles";
import { FacilityBarActions } from "../components/FacilitySwitcher";
import FacilityRatesPanel from "../components/FacilityRatesPanel";
import { voucherErrorText } from "../domain/usecases/voucherErrors";
import { formatVnd } from "../lib/utils";
import PAGINATION from "../constants/pagination";
export default function ManagerPricing({ readOnly = false }) {
  const { user } = useAuth();
  const { facilityId } = useManagerFacility();
  if (readOnly || !hasAnyRole(user?.roles || [], BUSINESS_OPERATIONS_ROLES)) {
    return <div className="space-y-4">
      <FacilityRatesPanel facilityId={facilityId} canEdit={false} readService={adminOps} />
      <FeeRulesPanel key={facilityId} facilityId={facilityId} canEdit={false} />
    </div>;
  }
  return <PricingDestination />;
}

function PricingDestination() {
  const { lang } = useLanguage();
  const { facilities, loading, setFacilityId } = useManagerFacility();
  const [params, setParams] = useSearchParams();
  const requested = params.get("facilityId");
  const target = facilities.find(f => String(f.id) === requested);
  useEffect(() => {
    if (loading || !target) return;
    setFacilityId(target.id);
    const next = new URLSearchParams(params);
    next.delete("facilityId");
    setParams(next, { replace: true });
  }, [loading, target, params, setFacilityId, setParams]);

  // Never mount editable forms against a fallback while resolving a builder link.
  if (requested === null) return loading ? null : <OperationsPricing />;
  if (loading || target) return null;
  return <p role="alert">{lang === "vi" ? "Không tìm thấy cơ sở đã chọn. Vui lòng kiểm tra lại." : "Selected facility unavailable. Please check your selection."}
    <button className="ml-2 underline" onClick={() => setParams({}, { replace: true })}>{lang === "vi" ? "Về biểu giá" : "Back to pricing"}</button></p>;
}

function OperationsPricing() {
  const { lang } = useLanguage();
  const names = useStorageNames();
  const label = operationsLabel(lang);
  const { facilityId, facilities, loading: loadingFacilities } = useManagerFacility();
  const { user } = useAuth();
  const userRoles = (user?.roles || []).map((r) => r.toLowerCase());
  const canEditPricing = hasAnyRole(userRoles, BUSINESS_OPERATIONS_ROLES);

  // Feedback states
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  // TAB 3: PROMOTIONS
  const [promoPage, setPromoPage] = useState(1);
  const [promoPages, setPromoPages] = useState(0);
  const [promotions, setPromotions] = useState([]);
  const [showPromoModal, setShowPromoModal] = useState(false);
  const [promoForm, setPromoForm] = useState({
    code: "",
    name: "",
    discountType: "percentage",
    discountValue: "",
    maxDiscountAmount: "",
    usageLimit: "100",
    perCustomerLimit: "1",
    validFrom: new Date().toISOString().slice(0, 10),
    validTo: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    unitTypeId: "",
    minMonths: "",
  });
  const [savingPromo, setSavingPromo] = useState(false);
  const [promoTypes, setPromoTypes] = useState([]);
  useEffect(() => {
    if (showPromoModal) catalogApi.getUnitTypes().then(setPromoTypes).catch(err => setError(err.message));
  }, [showPromoModal]);
  const promoField = name => ({
    name, value: promoForm[name],
    onChange: e => setPromoForm({ ...promoForm, [name]: e.target.value }),
    className: "mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2",
  });



  // Fetch Rates & Promotions
  const [ratesReloadKey, setRatesReloadKey] = useState(0);
  const loadRatesAndPromos = useCallback(() => {
    setLoading(true);
    setError("");
    setRatesReloadKey((k) => k + 1);
  }, []);

  useEffect(() => {
    let active = true;
    async function fetchRatesAndPromos() {
      try {
        const promosRes = await managerService.getPromotions({ pageNumber: promoPage, pageSize: PAGINATION.BATCH_PAGE_SIZE });

        if (active) {
          setPromoPages(promosRes?.totalPages ?? 1);
          setPromotions(promosRes?.items ?? (Array.isArray(promosRes) ? promosRes : []));
        }
      } catch (err) {
        if (active) setError(operationsError(err, label("Không tải được giá và khuyến mãi.", "Failed to load rates and promotions."), label));
      } finally {
        if (active) setLoading(false);
      }
    }
    fetchRatesAndPromos();
    return () => { active = false; };
  }, [facilityId, ratesReloadKey, promoPage, label]);

  // Promotions handlers
  const handleTogglePromo = async (promoId, currentActive) => {
    if (!canEditPricing || savingPromo) return;
    setSavingPromo(true);
    try {
      await managerService.updatePromotionStatus(promoId, !currentActive);
      setNotice(label("Đã cập nhật trạng thái voucher.", "Voucher status updated."));
      loadRatesAndPromos();
      setTimeout(() => setNotice(""), 3000);
    } catch (err) {
      setError(voucherErrorText(err, label("Không thể đổi trạng thái voucher.", "Failed to change voucher status."), lang));
    } finally {
      setSavingPromo(false);
    }
  };

  const handleCreatePromo = async (e) => {
    e.preventDefault();
    if (!canEditPricing || savingPromo || !facilityId) return;
    const normalizedCode = promoForm.code.trim().toUpperCase();
    if (!normalizedCode || !promoForm.discountValue) {
      setError("Vui lòng nhập mã voucher và giá trị giảm.");
      return;
    }
    if (!/^[A-Z0-9_-]{3,30}$/.test(normalizedCode)) {
      setError("Mã voucher phải dài 3–30 ký tự (chỉ gồm A-Z, 0-9, '-', '_').");
      return;
    }
    setSavingPromo(true);
    setError("");

    try {
      const rules = [];
      if (facilityId) {
        rules.push({ ruleType: "facility", operator: "eq", ruleValue: String(facilityId) });
      }
      if (promoForm.unitTypeId) {
        rules.push({ ruleType: "unit_type", operator: "eq", ruleValue: String(promoForm.unitTypeId) });
      }
      if (promoForm.minMonths) {
        rules.push({ ruleType: "minimum_months", operator: "gte", ruleValue: String(promoForm.minMonths) });
      }

      const validFromIso = promoForm.validFrom
        ? new Date(`${promoForm.validFrom}T00:00:00+07:00`).toISOString()
        : new Date().toISOString();
      const validToIso = promoForm.validTo
        ? new Date(`${promoForm.validTo}T23:59:59+07:00`).toISOString()
        : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

      const payload = {
        code: normalizedCode,
        name: promoForm.name.trim() || normalizedCode,
        discountType: promoForm.discountType,
        discountValue: Number(promoForm.discountValue),
        maxDiscountAmount:
          promoForm.discountType === "percentage" && promoForm.maxDiscountAmount
            ? Number(promoForm.maxDiscountAmount)
            : undefined,
        usageLimit: promoForm.usageLimit ? Number(promoForm.usageLimit) : undefined,
        perCustomerLimit: promoForm.perCustomerLimit ? Number(promoForm.perCustomerLimit) : undefined,
        validFrom: validFromIso,
        validTo: validToIso,
        isActive: true,
        rules,
      };

      await managerService.createPromotion(payload);
      setPromoPage(1);
      setNotice(`Đã tạo voucher "${payload.code}" thành công.`);
      setShowPromoModal(false);
      setPromoForm({
        code: "",
        name: "",
        discountType: "percentage",
        discountValue: "",
        maxDiscountAmount: "",
        usageLimit: "100",
        perCustomerLimit: "1",
        validFrom: new Date().toISOString().slice(0, 10),
        validTo: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
        unitTypeId: "",
        minMonths: "",
      });
      loadRatesAndPromos();
      setTimeout(() => setNotice(""), 4000);
    } catch (err) {
      setError(voucherErrorText(err, label("Không thể tạo voucher.", "Unable to create voucher."), lang));
    } finally {
      setSavingPromo(false);
    }
  };
  return (
    <div className="space-y-4">
      {/* #157: facility rates used by booking quotes (BOM sets a new price from a date). */}
      <FacilityRatesPanel key={`rates-${facilityId}`} facilityId={facilityId} canEdit={canEditPricing} />
      {!loadingFacilities && <FeeRulesPanel key={`fees-${facilityId}`} facilityId={facilityId} canEdit={canEditPricing} refreshKey={ratesReloadKey} />}

      {/* Top Facility Bar Action: Refresh button placed in FacilitySwitcher */}
      <FacilityBarActions>
        <button
          type="button"
          onClick={loadRatesAndPromos}
          disabled={loading}
          className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition disabled:opacity-50"
        >
          {loading ? label("Đang tải lại...", "Refreshing...") : label("Làm mới", "Refresh")}
        </button>
      </FacilityBarActions>

      {/* Notice Banner */}
      {notice && (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-800">
          {notice}
        </div>
      )}

      {/* Error Banner */}
      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-800">
          {error}
        </div>
      )}

      {canEditPricing && <section className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5 text-sm" aria-label="Voucher">
        <div className="flex items-center justify-between gap-3">
          <h3 className="font-bold">Voucher</h3>
          <button type="button" className="rounded-lg bg-[#295F56] px-4 py-2 font-semibold text-white"
            disabled={!facilityId || savingPromo} aria-expanded={showPromoModal}
            onClick={() => setShowPromoModal(!showPromoModal)}>
            {showPromoModal ? label("Đóng", "Close") : label("Tạo voucher", "Create voucher")}
          </button>
        </div>
        {showPromoModal && <form onSubmit={handleCreatePromo} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <p className="col-span-full">{label("Áp dụng tại", "Applies at")} {facilities.find(f => String(f.id) === String(facilityId))?.name}</p>
          <label>{label("Mã voucher", "Voucher code")}<input {...promoField("code")} required minLength={3} maxLength={30} /></label>
          <label>{label("Tên chương trình", "Campaign name")}<input {...promoField("name")} /></label>
          <label>{label("Loại giảm", "Discount type")}<select {...promoField("discountType")}>
            <option value="percentage">%</option><option value="fixed">VND</option>
          </select></label>
          <label>{label("Giá trị giảm", "Discount value")}<input {...promoField("discountValue")} type="number" min="1" required max={promoForm.discountType === "percentage" ? 100 : undefined} /></label>
          {promoForm.discountType === "percentage" && <label>{label("Giảm tối đa", "Maximum discount")} (VND)<input {...promoField("maxDiscountAmount")} type="number" min="1" /></label>}
          <label>{label("Loại kho", "Unit type")}<select {...promoField("unitTypeId")}>
            <option value="">{label("Tất cả", "All")}</option>
            {promoTypes.map(type => <option value={type.id} key={type.id}>{names.unitType(type.name)}</option>)}
          </select></label>
          <label>{label("Số tháng tối thiểu", "Minimum months")}<input {...promoField("minMonths")} type="number" min="1" /></label>
          <label>{label("Tổng lượt dùng", "Total uses")}<input {...promoField("usageLimit")} type="number" min="1" /></label>
          <label>{label("Lượt dùng mỗi khách", "Uses per customer")}<input {...promoField("perCustomerLimit")} type="number" min="1" /></label>
          <label>{label("Từ ngày", "Start date")}<input {...promoField("validFrom")} type="date" required /></label>
          <label>{label("Đến ngày", "End date")}<input {...promoField("validTo")} type="date" min={promoForm.validFrom} required /></label>
          <button className="self-end rounded-lg bg-[#A33229] px-4 py-2 font-bold text-white" disabled={savingPromo || !facilityId}>{label("Lưu voucher", "Save voucher")}</button>
        </form>}
        {promotions.filter(p => !p.rules?.some(r => r.ruleType === "facility" && r.ruleValue !== String(facilityId))).map(p => {
          const unitTypeRule = p.rules?.find(r => r.ruleType === "unit_type");
          const minMonthsRule = p.rules?.find(r => r.ruleType === "minimum_months");
          const unitTypeName = unitTypeRule
            ? (promoTypes.find(t => String(t.id) === String(unitTypeRule.ruleValue))?.name ? names.unitType(promoTypes.find(t => String(t.id) === String(unitTypeRule.ruleValue)).name) : `#${unitTypeRule.ruleValue}`)
            : null;
          const validFromText = p.validFrom ? String(p.validFrom).slice(0, 10) : "—";
          const validToText = p.validTo ? String(p.validTo).slice(0, 10) : "—";
          const used = p.usedCount ?? 0;
          const limit = p.usageLimit ?? "∞";
          return (
            <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 pt-3">
              <div className="space-y-0.5">
                <div>
                  <strong>{p.code}</strong> · {p.name} · {p.discountType === "percentage" ? `${p.discountValue}%` : formatVnd(p.discountValue)}
                  {!p.rules?.some(r => r.ruleType === "facility") && <small className="ml-2 text-stone-500">{label("Tất cả cơ sở", "All facilities")}</small>}
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-stone-600">
                  <span>{label("Loại kho:", "Unit type:")} {unitTypeName || label("Tất cả", "All")}</span>
                  {minMonthsRule && <span>{label("Tối thiểu:", "Min:")} {minMonthsRule.ruleValue} {label("tháng", "mo")}</span>}
                  <span>{label("Hạn:", "Valid:")} {validFromText} → {validToText}</span>
                  <span>{label("Đã dùng:", "Used:")} {used} / {limit}</span>
                </div>
              </div>
              <button type="button" disabled={savingPromo || loading} className="rounded-lg border px-3 py-2 font-semibold"
                onClick={() => handleTogglePromo(p.id, p.isActive)}>
                {p.isActive ? label("Tạm ngưng", "Deactivate") : label("Kích hoạt", "Activate")}
              </button>
            </div>
          );
        })}
        {promoPages > 1 && <div className="flex items-center justify-end gap-3">
          <button type="button" disabled={loading || promoPage <= 1} onClick={() => { setLoading(true); setPromoPage(promoPage - 1); }}>{label("Trang trước", "Previous")}</button>
          <span>{promoPage} / {promoPages}</span>
          <button type="button" disabled={loading || promoPage >= promoPages} onClick={() => { setLoading(true); setPromoPage(promoPage + 1); }}>{label("Trang sau", "Next")}</button>
        </div>}
      </section>}
    </div>
  );
}
