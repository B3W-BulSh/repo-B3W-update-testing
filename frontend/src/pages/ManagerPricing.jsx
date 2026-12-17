import SelectDropdown from "@/components/ui/select-dropdown";
import DatePicker from "@/components/ui/date-picker";
import { operationsError, operationsLabel } from "../locales/operations";
import { useLanguage } from "../context/LanguageContext";
import { useCallback, useEffect, useState } from "react";
import { X } from "lucide-react";
// facilities loaded via ManagerFacilityContext
import catalogApi from "../services/api/catalogApi";
import adminOps from "../api/adminOpsExtrasService";
import managerService from "../api/managerCoreService";
import { useManagerFacility } from "../context/ManagerFacilityContext";
import { useAuth } from "../context/AuthContext";
import { ADMIN_ROLES, BUSINESS_OPERATIONS_ROLES, hasAnyRole } from "../constants/roles";
import { FacilityBarActions } from "../components/FacilitySwitcher";
import FacilityRatesPanel from "../components/FacilityRatesPanel";
import { voucherErrorText } from "../domain/usecases/voucherErrors";
import { formatVnd } from "../lib/utils";
import PAGINATION from "../constants/pagination";


function getCleanCondition(raw) {
  if (!raw) return "";
  if (typeof raw === "string" && raw.trim().startsWith("{")) {
    try {
      const obj = JSON.parse(raw);
      return obj.description || obj.notes || obj.reason || raw;
    } catch {
      return raw;
    }
  }
  return raw;
}

function parseTypeAndSize(unitTypeName) {
  const name = String(unitTypeName || "").toLowerCase();
  let typeLabel = "Kho hàng khô";
  if (name.includes("seafood") || name.includes("freeze") || name.includes("đông lạnh") || name.includes("hải sản")) {
    typeLabel = "Kho đông lạnh / Hải sản";
  } else if (name.includes("warm") || name.includes("heated") || name.includes("sưởi")) {
    typeLabel = "Kho sưởi ấm";
  } else if (name.includes("climate") || name.includes("nhiệt độ")) {
    typeLabel = "Kho kiểm soát nhiệt độ";
  } else if (name.includes("locker") || name.includes("tủ khóa")) {
    typeLabel = "Tủ khóa thông minh";
  }

  let sizeLabel = "Small (3 m²)";
  if (name.includes("mini") || name.includes("1 m2") || name.includes("1 m²")) {
    sizeLabel = "Mini (1 m²)";
  } else if (name.includes("small") || name.includes("3 m2") || name.includes("3 m²")) {
    sizeLabel = "Small (3 m²)";
  } else if (name.includes("medium") || name.includes("6 m2") || name.includes("6 m²")) {
    sizeLabel = "Medium (6 m²)";
  } else if ((name.includes("large") && !name.includes("extra")) || name.includes("10 m2") || name.includes("10 m²")) {
    sizeLabel = "Large (10 m²)";
  } else if (name.includes("extra large") || name.includes("xl") || name.includes("16 m2") || name.includes("16 m²")) {
    sizeLabel = "Extra Large (16 m²)";
  }

  return { typeLabel, sizeLabel };
}

const FEE_TYPE_TRANSLATIONS = {
  vi: {
    late_fee: "Phí trễ hạn thanh toán",
    late_payment: "Phí trễ hạn thanh toán",
    damage_fee: "Phí hư hỏng / Vệ sinh",
    damage: "Bồi thường hư hại ô kho",
    cleaning: "Phí dọn dẹp vệ sinh kho",
    lost_key_fee: "Phí mất chìa / thẻ từ",
    key_replacement: "Cấp lại chìa khóa / thẻ",
    lock_cut: "Phí cắt khóa khẩn cấp",
    maintenance_fee: "Phí bảo trì định kỳ",
    other: "Phí dịch vụ / Chuyển kho",
    booking_fee: "Phí giữ chỗ đặt kho",
    admin: "Phí thủ tục hành chính",
    overstay: "Phí quá hạn lưu kho",
    service: "Phí dịch vụ hỗ trợ",
  },
  en: {
    late_fee: "Late Payment Fee",
    late_payment: "Late Payment Fee",
    damage_fee: "Damage & Cleaning Fee",
    damage: "Damage Compensation",
    cleaning: "Unit Cleaning Fee",
    lost_key_fee: "Lost Key / RFID Card Fee",
    key_replacement: "Key Replacement",
    lock_cut: "Emergency Lock Cut",
    maintenance_fee: "Maintenance Fee",
    other: "Administrative / Transfer Fee",
    booking_fee: "Storage Reservation Fee",
    admin: "Administrative Fee",
    overstay: "Overstay Storage Fee",
    service: "Customer Service Fee",
  },
};

const feeTypes = [
  ["late_fee", "Late Fee (Phí trễ hạn)"],
  ["damage_fee", "Damage / Cleaning Fee (Phí hỏng / vệ sinh)"],
  ["lost_key_fee", "Lost Key Fee (Phí mất chìa / thẻ)"],
  ["maintenance_fee", "Maintenance Fee (Phí bảo trì)"],
  ["other", "Other / Administrative (Phí khác / chuyển kho)"],
  ["late_payment", "Late Payment Fee"],
  ["cleaning", "Cleaning Fee"],
  ["damage", "Damage Compensation"],
  ["key_replacement", "Key Replacement"],
  ["lock_cut", "Lock Cutting"],
  ["overstay", "Overstay Surcharge"],
  ["booking_fee", "Booking Fee"],
  ["admin", "Administrative Fee"],
];

const calculationMethods = [
  ["flat", "Flat Fixed (Cố định)"],
  ["per_day", "Per Day (Theo ngày)"],
  ["percentage", "Percentage (%)"],
  ["fixed", "Fixed"],
  ["monthly", "Monthly"],
];

const FEE_TEMPLATES = [
  {
    name: "Standard Late Fee (50,000₫/day)",
    code: "LATE_STANDARD",
    feeType: "late_payment",
    calculationMethod: "daily_accrual",
    amount: "50000",
    ratePercent: "",
    graceDays: 3,
    conditions: "Applied after 3 grace days of overdue payment, daily accrual 50,000 VND",
  },
  {
    name: "Standard Cleaning Fee (150,000₫)",
    code: "CLEAN_STANDARD",
    feeType: "cleaning",
    calculationMethod: "fixed_amount",
    amount: "150000",
    ratePercent: "",
    graceDays: 0,
    conditions: "Cleaning surcharge when unit is returned unclean upon move-out",
  },
  {
    name: "Basic Damage Penalty (500,000₫)",
    code: "DAMAGE_BASIC",
    feeType: "damage",
    calculationMethod: "fixed_amount",
    amount: "500000",
    ratePercent: "",
    graceDays: 0,
    conditions: "Standard penalty for physical damage (heavy scratches, bent door, broken lock)",
  },
];

function getStandardFeeCode(type) {
  const map = {
    late_payment: "LATE_FEE_01",
    cleaning: "CLEAN_FEE_01",
    damage: "DMG_FEE_01",
    maintenance_fee: "MAINT_FEE_01",
    key_replacement: "KEY_REP_01",
    lock_cut: "LOCK_CUT_01",
    overstay: "OVERSTAY_01",
    booking_fee: "BOOKING_FEE_01",
    vat_tax: "VAT_TAX_01",
    admin: "ADMIN_FEE_01",
    service: "SERVICE_FEE_01",
  };
  return map[type] || `${(type || "FEE").toUpperCase()}_01`;
}

const initialFeeFilters = {
  Search: "",
  FeeType: "",
  IsActive: "",
  GlobalOnly: "",
  PageSize: PAGINATION.DEFAULT_PAGE_SIZE,
};

const initialFeeForm = {
  id: undefined,
  facilityId: "",
  code: "",
  feeType: "late_payment",
  calculationMethod: "fixed_amount",
  amount: "",
  ratePercent: "",
  graceDays: 0,
  conditions: "",
  validFrom: new Date().toISOString().split("T")[0],
  validTo: "",
  isActive: true,
};

export default function ManagerPricing() {
  const { user } = useAuth();
  const { facilityId } = useManagerFacility();
  if (hasAnyRole(user?.roles || [], ADMIN_ROLES)) {
    return <FacilityRatesPanel facilityId={facilityId} canEdit={false} readService={adminOps} />;
  }
  return <OperationsPricing />;
}

function OperationsPricing() {
  const { t, lang, formatCurrency } = useLanguage();
  const label = operationsLabel(lang);
  const { facilityId, facilities } = useManagerFacility();
  const { user } = useAuth();
  const userRoles = (user?.roles || []).map((r) => r.toLowerCase());
  const canEditPricing = hasAnyRole(userRoles, BUSINESS_OPERATIONS_ROLES);

  // Active Tab: "fees" | "rates" | "promotions"
  const [activeTab, setActiveTab] = useState("fees");

  // Feedback states
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  // TAB 1: FEES & SURCHARGES
  const [feeFilters, setFeeFilters] = useState(initialFeeFilters);
  const [feeQuery, setFeeQuery] = useState({ ...initialFeeFilters, PageNumber: 1 });
  const [feeData, setFeeData] = useState(null);
  const [loadingFees, setLoadingFees] = useState(true);
  const facilitiesList = Array.isArray(facilities) ? facilities : [];

  // Fee modal state
  const [showFeeModal, setShowFeeModal] = useState(false);
  const [feeFormData, setFeeFormData] = useState(initialFeeForm);
  const [savingFee, setSavingFee] = useState(false);

  // TAB 2: RATES -> FacilityRatesPanel (#157) loads and saves facility rates itself.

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



  // Fetch Pricing Fees via GET /api/manager/pricing/fees
  const [feeReloadKey, setFeeReloadKey] = useState(0);
  const loadFees = useCallback(() => {
    setLoadingFees(true);
    setFeeReloadKey((k) => k + 1);
  }, []);

  useEffect(() => {
    let active = true;
    async function fetchFees() {
      try {
        const res = await managerService.getPricingFees({
          ...feeQuery,
          FacilityId: feeQuery.FacilityId || undefined,
          GlobalOnly: feeQuery.GlobalOnly === "" ? undefined : feeQuery.GlobalOnly === "true",
          IsActive: feeQuery.IsActive === "" ? undefined : feeQuery.IsActive === "true",
        });
        if (active) setFeeData(res);
      } catch (err) {
        if (active) setError(operationsError(err, label("Không tải được biểu phí.", "Failed to load fee policies."), label));
      } finally {
        if (active) setLoadingFees(false);
      }
    }
    fetchFees();
    return () => { active = false; };
  }, [feeQuery, feeReloadKey, label]);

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

  // Refresh all
  const handleRefreshAll = () => {
    loadFees();
    loadRatesAndPromos();
  };

  // Fees handlers - Reactive (no manual Apply button required)
  const handleFeeFilterChange = (field, value) => {
    const nextFilters = { ...feeFilters, [field]: value };
    setFeeFilters(nextFilters);
    setFeeQuery({ ...nextFilters, PageNumber: 1 });
  };

  const handleResetFeeFilters = () => {
    setFeeFilters(initialFeeFilters);
    setFeeQuery({ ...initialFeeFilters, PageNumber: 1 });
  };

  const openCreateFeeModal = () => {
    if (!canEditPricing) return;
    setFeeFormData({
      ...initialFeeForm,
      facilityId: facilityId ? String(facilityId) : "",
      code: "LATE_FEE_01",
    });
    setShowFeeModal(true);
  };

  const openEditFeeModal = (fee) => {
    if (!canEditPricing) return;
    setFeeFormData({
      id: fee.id,
      facilityId: fee.facilityId ? String(fee.facilityId) : "",
      code: fee.code || "",
      feeType: fee.feeType || "late_payment",
      calculationMethod: fee.calculationMethod || "fixed_amount",
      amount: fee.amount != null ? String(fee.amount) : "",
      ratePercent: fee.ratePercent != null ? String(fee.ratePercent) : "",
      graceDays: fee.graceDays ?? 0,
      conditions: fee.conditions || "",
      validFrom: fee.validFrom ? fee.validFrom.split("T")[0] : "",
      validTo: fee.validTo ? fee.validTo.split("T")[0] : "",
      isActive: fee.isActive ?? true,
    });
    setShowFeeModal(true);
  };

  const handleSaveFee = async (e) => {
    e.preventDefault();
    if (!canEditPricing) {
      setError("Chỉ Quản lý vận hành kinh doanh (BOM) mới có quyền chỉnh sửa quy tắc phí.");
      return;
    }
    setSavingFee(true);
    setError("");

    const payload = {
      id: feeFormData.id ? Number(feeFormData.id) : 0,
      facilityId: feeFormData.facilityId ? Number(feeFormData.facilityId) : null,
      code: feeFormData.code.trim().toUpperCase(),
      feeType: feeFormData.feeType,
      calculationMethod: feeFormData.calculationMethod,
      amount: feeFormData.amount !== "" ? Number(feeFormData.amount) : null,
      ratePercent: feeFormData.ratePercent !== "" ? Number(feeFormData.ratePercent) : null,
      graceDays: Number(feeFormData.graceDays) || 0,
      conditions: feeFormData.conditions?.trim() || "",
      validFrom: feeFormData.validFrom || new Date().toISOString().split("T")[0],
      validTo: feeFormData.validTo ? feeFormData.validTo : null,
      isActive: Boolean(feeFormData.isActive),
    };

    try {
      await managerService.updatePricingFee(payload);
      setNotice(
        feeFormData.id
          ? `Pricing fee policy "${payload.code}" updated successfully.`
          : `New pricing fee policy "${payload.code}" created successfully.`
      );
      setShowFeeModal(false);
      setFeeFormData(initialFeeForm);
      loadFees();
      setTimeout(() => setNotice(""), 4000);
    } catch (err) {
      setError(err?.message || "Failed to save pricing fee policy.");
    } finally {
      setSavingFee(false);
    }
  };

  const handleToggleFeeStatus = async (fee) => {
    if (!canEditPricing) {
      setError("Chỉ Quản lý vận hành kinh doanh (BOM) mới có quyền chỉnh sửa quy tắc phí.");
      return;
    }
    const nextStatus = !fee.isActive;
    const payload = {
      id: fee.id,
      facilityId: fee.facilityId != null ? fee.facilityId : null,
      code: fee.code,
      feeType: fee.feeType,
      calculationMethod: fee.calculationMethod,
      amount: fee.amount != null ? fee.amount : null,
      ratePercent: fee.ratePercent != null ? fee.ratePercent : null,
      graceDays: fee.graceDays ?? 0,
      conditions: fee.conditions || "",
      validFrom: fee.validFrom ? fee.validFrom.split("T")[0] : new Date().toISOString().split("T")[0],
      validTo: fee.validTo ? fee.validTo.split("T")[0] : null,
      isActive: nextStatus,
    };

    try {
      await managerService.updatePricingFee(payload);
      setNotice(`Fee policy "${fee.code}" status updated to ${nextStatus ? "Active" : "Inactive"}.`);
      loadFees();
      setTimeout(() => setNotice(""), 4000);
    } catch (err) {
      setError(err?.message || "Failed to update fee status.");
    }
  };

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

  const feesList = feeData?.items ?? [];

  return (
    <div className="space-y-4">
      {/* #157: facility rates used by booking quotes (BOM sets a new price from a date). */}
      <FacilityRatesPanel facilityId={facilityId} canEdit={canEditPricing} />

      {/* Top Facility Bar Action: Refresh button placed in FacilitySwitcher */}
      <FacilityBarActions>
        <button
          type="button"
          onClick={handleRefreshAll}
          disabled={loading || loadingFees}
          className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition disabled:opacity-50"
        >
          {loading || loadingFees ? label("Đang tải lại...", "Refreshing...") : label("Làm mới", "Refresh")}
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
            {promoTypes.map(type => <option value={type.id} key={type.id}>{type.name}</option>)}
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
            ? (promoTypes.find(t => String(t.id) === String(unitTypeRule.ruleValue))?.name || `#${unitTypeRule.ruleValue}`)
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

      {/* Tab Navigation Pill Bar with Right-side Primary Action */}
      {!canEditPricing && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-950 flex items-center gap-2.5 shadow-xs">
          <span className="material-symbols-outlined text-amber-600 text-[20px]">lock</span>
          <div>
            <p className="font-bold text-amber-900">
              Chế độ chỉ xem biểu giá
            </p>
            <p className="text-[11px] text-amber-700 mt-0.5">
              Chỉ Quản lý vận hành kinh doanh (BOM) mới có quyền điều chỉnh đơn giá và chính sách biểu phí.
            </p>
          </div>
        </div>
      )}
      {false && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-bold text-white shadow-xs">
                <span className="material-symbols-outlined text-[16px]">receipt_long</span>
                Phí vận hành &amp; Phạt ({feeData?.totalCount ?? feesList.length})
              </span>
            </div>

            <div>
              {canEditPricing && (
                <button
                  type="button"
                  onClick={openCreateFeeModal}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs hover:bg-blue-700 transition"
                >
                  <span className="material-symbols-outlined text-[16px]">add</span>
                  {t("manager.add_pricing", "Thêm biểu phí")}
                </button>
              )}

              {!canEditPricing && (
                <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 mr-2">
                  🔒 Chế độ xem (Manager)
                </span>
              )}
            </div>
          </div>

          {/* TAB 1: FEES & SURCHARGES SECTION */}
          {activeTab === "fees" && (
            <div className="space-y-4">
              {/* Fees Filter Bar - Clean 4-column Grid */}
              <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-center">
                  <input
                    type="search"
                    placeholder={t("pricing.search_fee_placeholder", "Tìm kiếm mã phí, điều kiện áp dụng...")}
                    value={feeFilters.Search}
                    onChange={(e) => handleFeeFilterChange("Search", e.target.value)}
                    className="w-full h-10 rounded-xl border border-zinc-200/90 dark:border-zinc-800 bg-white px-3.5 text-xs text-zinc-900 placeholder-zinc-400 outline-none focus:border-zinc-400 focus:ring-2 focus:ring-zinc-900/10 transition"
                  />
                  <SelectDropdown
                    value={feeFilters.FeeType}
                    onChange={(e) => handleFeeFilterChange("FeeType", e.target.value)}
                    className="w-full"
                  >
                    <option value="">{t("common.all", "Tất cả loại phí")}</option>
                    {feeTypes.map(([val, label]) => (
                      <option key={val} value={val}>{label}</option>
                    ))}
                  </SelectDropdown>
                  <SelectDropdown
                    value={feeFilters.GlobalOnly}
                    onChange={(e) => handleFeeFilterChange("GlobalOnly", e.target.value)}
                    className="w-full"
                  >
                    <option value="">{t("common.all", "Tất cả phạm vi")}</option>
                    <option value="true">Toàn hệ thống (Global)</option>
                    <option value="false">{t("common.facility", "Theo cơ sở")}</option>
                  </SelectDropdown>
                  <div className="flex items-center gap-2">
                    <div className="flex-1">
                      <SelectDropdown
                        value={feeFilters.IsActive}
                        onChange={(e) => handleFeeFilterChange("IsActive", e.target.value)}
                        className="w-full"
                      >
                        <option value="">{t("common.all", "Tất cả trạng thái")}</option>
                        <option value="true">{t("status.active", "Đang áp dụng")}</option>
                        <option value="false">Không kích hoạt</option>
                      </SelectDropdown>
                    </div>
                    {(feeFilters.Search || feeFilters.FeeType || feeFilters.GlobalOnly || feeFilters.IsActive) && (
                      <button
                        type="button"
                        onClick={handleResetFeeFilters}
                        className="shrink-0 h-10 rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 transition cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Fees Data Table */}
              <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50/80 text-[10px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2.5">{t("manager.fee_code", "Mã phí")}</th>
                      <th className="px-4 py-2.5">{t("manager.scope", "Phạm vi")}</th>
                      <th className="px-4 py-2.5">{t("manager.category", "Danh mục")}</th>
                      <th className="px-4 py-2.5">{t("manager.method", "Phương thức")}</th>
                      <th className="px-4 py-2.5 text-right">{t("manager.rate_amount", "Mức phí / Tỷ lệ")}</th>
                      <th className="px-4 py-2.5 text-center">{t("manager.grace_period", "Thời gian ân hạn")}</th>
                      <th className="px-4 py-2.5">{t("manager.effective_date", "Hiệu lực")}</th>
                      <th className="px-4 py-2.5 text-center">{t("common.status", "Trạng thái")}</th>
                      <th className="px-4 py-2.5 text-right">{t("manager.actions", "Thao tác")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loadingFees ? (
                      <tr>
                        <td colSpan={9} className="py-12 text-center text-xs text-slate-400">
                          Đang tải chính sách biểu phí...
                        </td>
                      </tr>
                    ) : feesList.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="py-12 text-center text-xs text-slate-400">
                          Không tìm thấy chính sách biểu phí phù hợp.
                        </td>
                      </tr>
                    ) : (
                      feesList.map((fee) => {
                        const langKey = lang === "vi" ? "vi" : "en";
                        const feeTypeLabel = FEE_TYPE_TRANSLATIONS[langKey]?.[fee.feeType] || feeTypes.find(([val]) => val === fee.feeType)?.[1] || fee.feeType;
                        const calcMethodLabel = calculationMethods.find(([val]) => val === fee.calculationMethod)?.[1] || fee.calculationMethod;
                        const cleanCondition = getCleanCondition(fee.conditions);

                        return (
                          <tr key={fee.id} className="hover:bg-slate-50/60 transition">
                            <td className="px-4 py-2.5 font-sans font-semibold tracking-wide text-slate-800 dark:text-zinc-100">
                              {fee.code}
                            </td>
                            <td className="px-4 py-2.5">
                              {fee.facilityName ? (
                                <span className="font-medium text-slate-800 dark:text-zinc-200">{fee.facilityName}</span>
                              ) : (
                                <span className="inline-flex items-center rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 px-2 py-0.5 text-[10px] font-medium text-blue-700 dark:text-blue-300">
                                  Toàn hệ thống
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-2.5 font-sans">
                              <span className="font-medium text-slate-800 dark:text-zinc-100">{feeTypeLabel}</span>
                              {cleanCondition && (
                                <p className="max-w-[240px] truncate text-[11px] text-slate-500 dark:text-zinc-400 font-sans mt-0.5" title={cleanCondition}>
                                  {cleanCondition}
                                </p>
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-slate-600">{calcMethodLabel}</td>
                            <td className="px-4 py-2.5 text-right font-medium text-slate-900">
                              {fee.amount != null && fee.amount > 0 ? formatVnd(fee.amount) : ""}
                              {fee.ratePercent != null && fee.ratePercent > 0 ? ` ${fee.ratePercent}%` : ""}
                              {(!fee.amount && !fee.ratePercent) && "0 ₫"}
                            </td>
                            <td className="px-4 py-2.5 text-center text-slate-600">
                              {fee.graceDays != null && fee.graceDays > 0 ? `${fee.graceDays} ngày` : "Không"}
                            </td>
                            <td className="px-4 py-2.5 text-slate-500">
                              {fee.validFrom ? fee.validFrom.split("T")[0] : "Vô thời hạn"}
                              {fee.validTo ? ` → ${fee.validTo.split("T")[0]}` : " → Hiện hành"}
                            </td>
                            <td className="px-4 py-2.5 text-center">
                              {canEditPricing ? (
                                <button
                                  type="button"
                                  onClick={() => handleToggleFeeStatus(fee)}
                                  className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold transition ${fee.isActive
                                      ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                                    }`}
                                  title="Click to toggle status"
                                >
                                  {fee.isActive ? "Đang áp dụng" : "Ngừng áp dụng"}
                                </button>
                              ) : (
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold ${fee.isActive
                                      ? "bg-emerald-50 text-emerald-700"
                                      : "bg-slate-100 text-slate-600"
                                    }`}
                                >
                                  {fee.isActive ? "Đang áp dụng" : "Ngừng áp dụng"}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              {canEditPricing ? (
                                <button
                                  type="button"
                                  onClick={() => openEditFeeModal(fee)}
                                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
                                >
                                  Edit
                                </button>
                              ) : (
                                <span className="text-[11px] text-slate-400">Chỉ xem</span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination for Fees */}
              {feeData && (
                <div className="flex items-center justify-between text-xs text-slate-500 px-1">
                  <span>
                    {feeData.totalCount === 0 ? "0 chính sách" : `Hiển thị trang ${feeData.pageNumber} / ${Math.max(1, feeData.totalPages)} (Tổng ${feeData.totalCount} chính sách)`}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={!feeData.hasPreviousPage || feeQuery.PageNumber <= 1}
                      onClick={() => setFeeQuery({ ...feeQuery, PageNumber: feeQuery.PageNumber - 1 })}
                      className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 transition disabled:opacity-40"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={!feeData.hasNextPage}
                      onClick={() => setFeeQuery({ ...feeQuery, PageNumber: feeQuery.PageNumber + 1 })}
                      className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 transition disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Modal: Create / Edit Fee Policy */}
      {canEditPricing && showFeeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg rounded-lg border border-slate-200 bg-white p-5 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  {feeFormData.id ? "Chỉnh sửa chính sách biểu phí" : "Tạo mới chính sách biểu phí"}
                </h2>
                {!feeFormData.id && (
                  <p className="text-[11px] text-slate-500">
                    Chọn mẫu biểu phí nhanh hoặc thiết lập các thông số chi tiết bên dưới.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setShowFeeModal(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            {/* Quick Templates 1-Click Bar */}
            {!feeFormData.id && (
              <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50/80 p-3">
                <div className="text-[11px] font-bold text-slate-700 mb-1.5 flex items-center gap-1.5">
                  <span>Mẫu biểu phí nhanh:</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {FEE_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.name}
                      type="button"
                      onClick={() =>
                        setFeeFormData((prev) => ({
                          ...prev,
                          ...tpl,
                          facilityId: prev.facilityId || (facilityId ? String(facilityId) : ""),
                        }))
                      }
                      className="rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:border-[#2563eb] hover:bg-blue-50/60 hover:text-[#2563eb] transition shadow-xs cursor-pointer"
                    >
                      + {tpl.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <form onSubmit={handleSaveFee} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-slate-700">
                    Mã biểu phí <span className="text-red-500">*</span>
                  </span>
                  <input
                    type="text"
                    required
                    placeholder="e.g. LATE_FEE_STD"
                    value={feeFormData.code}
                    onChange={(e) => setFeeFormData({ ...feeFormData, code: e.target.value.toUpperCase() })}
                    className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-xs font-mono font-bold uppercase text-slate-800 focus:outline-none focus:border-slate-400"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-slate-700">
                    Phạm vi áp dụng (Cơ sở)
                  </span>
                  <SelectDropdown
                    value={feeFormData.facilityId}
                    onChange={(e) => setFeeFormData({ ...feeFormData, facilityId: e.target.value })}
                    className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-xs text-slate-700 focus:outline-none focus:border-slate-400"
                  >
                    <option value="">Toàn hệ thống (Tất cả cơ sở)</option>
                    {facilitiesList.map((fac) => (
                      <option key={fac.id} value={fac.id}>
                        {fac.name} ({fac.code})
                      </option>
                    ))}
                  </SelectDropdown>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-slate-700">Loại phí <span className="text-red-500">*</span></span>
                  <SelectDropdown
                    value={feeFormData.feeType}
                    onChange={(e) => {
                      const nextType = e.target.value;
                      setFeeFormData((prev) => ({
                        ...prev,
                        feeType: nextType,
                        code: prev.id ? prev.code : getStandardFeeCode(nextType),
                      }));
                    }}
                    className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-xs text-slate-700 focus:outline-none focus:border-slate-400"
                  >
                    {feeTypes.map(([val, label]) => (
                      <option key={val} value={val}>{label}</option>
                    ))}
                  </SelectDropdown>
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-slate-700">Phương thức tính <span className="text-red-500">*</span></span>
                  <SelectDropdown
                    value={feeFormData.calculationMethod}
                    onChange={(e) => setFeeFormData({ ...feeFormData, calculationMethod: e.target.value })}
                    className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-xs text-slate-700 focus:outline-none focus:border-slate-400"
                  >
                    {calculationMethods.map(([val, label]) => (
                      <option key={val} value={val}>{label}</option>
                    ))}
                  </SelectDropdown>
                </label>
              </div>

              {/* Conditional Amount vs Percentage Rendering */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {feeFormData.calculationMethod === "percentage" ? (
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold text-slate-700">
                      Tỷ lệ phần trăm (%) <span className="text-red-500">*</span>
                    </span>
                    <input
                      type="number"
                      step="0.1"
                      required
                      placeholder="e.g. 5"
                      value={feeFormData.ratePercent}
                      onChange={(e) => setFeeFormData({ ...feeFormData, ratePercent: e.target.value })}
                      className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-800 focus:outline-none focus:border-slate-400"
                    />
                  </label>
                ) : (
                  <label className="block">
                    <span className="mb-1 block text-xs font-semibold text-slate-700">
                      {feeFormData.calculationMethod === "daily_accrual" ? "Mức phí cộng dồn mỗi ngày (₫/ngày) *" : "Mức phí cố định (₫) *"}
                    </span>
                    <input
                      type="number"
                      step="1000"
                      required
                      placeholder="e.g. 50000"
                      value={feeFormData.amount}
                      onChange={(e) => setFeeFormData({ ...feeFormData, amount: e.target.value })}
                      className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-800 focus:outline-none focus:border-slate-400"
                    />
                  </label>
                )}

                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-slate-700">Thời gian ân hạn (Số ngày)</span>
                  <input
                    type="number"
                    min="0"
                    placeholder="0"
                    value={feeFormData.graceDays}
                    onChange={(e) => setFeeFormData({ ...feeFormData, graceDays: e.target.value })}
                    className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-slate-400"
                  />
                </label>
              </div>

              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-700">Điều kiện áp dụng / Ghi chú</span>
                <textarea
                  rows={2}
                  placeholder="Ví dụ: Áp dụng sau 3 ngày quá hạn, tính cộng dồn theo ngày"
                  value={feeFormData.conditions}
                  onChange={(e) => setFeeFormData({ ...feeFormData, conditions: e.target.value })}
                  className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-slate-400"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-slate-700">Hiệu lực từ ngày</span>
                  <DatePicker
                    value={feeFormData.validFrom}
                    onChange={(e) => setFeeFormData({ ...feeFormData, validFrom: e.target.value })}
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs font-semibold text-slate-700">Hiệu lực đến ngày (Tùy chọn)</span>
                  <DatePicker
                    value={feeFormData.validTo}
                    onChange={(e) => setFeeFormData({ ...feeFormData, validTo: e.target.value })}
                  />
                </label>
              </div>

              <label className="flex items-center gap-2 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={feeFormData.isActive}
                  onChange={(e) => setFeeFormData({ ...feeFormData, isActive: e.target.checked })}
                  className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span className="text-xs font-medium text-slate-700">Kích hoạt chính sách này ngay</span>
              </label>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowFeeModal(false)}
                  className="rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingFee}
                  className="rounded-md bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-700 transition disabled:opacity-50"
                >
                  {savingFee ? "Đang lưu..." : feeFormData.id ? "Lưu thay đổi" : "Tạo chính sách"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
