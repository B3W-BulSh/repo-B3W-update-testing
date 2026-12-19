import RentalContractDialog from "../components/RentalContractDialog";
import { GoodsSummary } from "../components/BookingGoods";
import { useLanguage } from "../context/LanguageContext";
import { useEffect, useState } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { ArrowLeft, Eye, RefreshCw, Clock, User, Building2, Boxes, Receipt } from "lucide-react";
import managerService from "../api/managerCoreService";
import { formatVnd } from "../lib/utils";
import { useStorageNames } from "../hooks/useStorageNames";

function formatDateTime(value, lang = "vi") {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const locale = lang === "en" ? "en-GB" : "vi-VN";
  const time = date.toLocaleTimeString(locale, {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZone: "Asia/Ho_Chi_Minh",
  });
  const d = date.toLocaleDateString(locale, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Ho_Chi_Minh",
  });
  return `${time} · ${d}`;
}

function formatDateOnly(value, lang = "vi") {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString(lang === "en" ? "en-GB" : "vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "Asia/Ho_Chi_Minh",
  });
}

function calculateDuration(start, end, lang) {
  if (!start || !end) return "";
  const s = new Date(start);
  const e = new Date(end);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return "";
  const diffTime = e.getTime() - s.getTime();
  const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  const months = (e.getFullYear() - s.getFullYear()) * 12 + (e.getMonth() - s.getMonth());
  if (lang === "en") return diffDays + " days";
  if (months > 0) return `${months} tháng (~${diffDays} ngày)`;
  return `${diffDays} ngày`;
}

function getStatusBadgeClass(status) {
  const s = String(status || "").toLowerCase();
  if (s === "active") return "bg-emerald-50 text-emerald-700 border-emerald-300 ring-1 ring-emerald-400/20";
  if (s === "overdue" || s === "delinquent") return "bg-rose-50 text-rose-700 border-rose-300 ring-1 ring-rose-400/20";
  if (s === "terminated" || s === "cancelled") return "bg-slate-100 text-slate-700 border-slate-300 ring-1 ring-slate-400/20";
  if (s === "pending") return "bg-amber-50 text-amber-700 border-amber-300 ring-1 ring-amber-400/20";
  return "bg-slate-50 text-slate-600 border-slate-300 ring-1 ring-slate-400/20";
}

export default function ManagerAgreementDetailPage() {
  const { t, translateStatus, lang } = useLanguage();
  const names = useStorageNames();
  const isEn = lang === "en";
  const hhmm = (value) => String(value || "").slice(0, 5);
  const { id } = useParams();
  const navigate = useNavigate();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);
  const [showContract, setShowContract] = useState(false);
  const loading = result?.id !== id || result?.attempt !== attempt;
  const agreement = result?.agreement;
  const error = result?.error;

  useEffect(() => {
    let active = true;
    managerService.getAgreementDetail(id).then(
      data => { if (active) setResult({ id, attempt, agreement: data }); },
      err => { if (active) setResult({ id, attempt, error: err?.message }); },
    );
    return () => { active = false; };
  }, [id, attempt]);

  if (loading) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3">
        <span className="material-symbols-outlined animate-spin text-[32px] text-blue-600">
          progress_activity
        </span>
        <span className="text-xs font-semibold text-slate-500">
          {t("common.loading", "Đang tải hồ sơ hợp đồng...")}
        </span>
      </div>
    );
  }

  if (error || !agreement) {
    return (
      <div className="space-y-4 max-w-4xl mx-auto">
        <button
          type="button"
          onClick={() => navigate("/manager/agreements")}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 transition cursor-pointer"
        >
          <ArrowLeft size={16} />
          <span>{t("common.back", "Quay lại danh sách hợp đồng")}</span>
        </button>
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-xs font-semibold text-rose-700">
          {error || t("fm.agreement_not_found")}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-16">

      {/* Top Action Bar (Screen Only) */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="flex items-center gap-3">
          <Link
            to="/manager/agreements"
            className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 transition cursor-pointer shadow-xs"
            title={t("common.back", "Quay lại danh sách")}
          >
            <ArrowLeft size={18} />
          </Link>
          <div>
            <div className="flex items-center gap-2.5">
              <h1 className="text-lg font-bold text-slate-900">
                {t("fm.agreement_details")}{agreement.agreementNo || agreement.id}
              </h1>
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold capitalize border ${getStatusBadgeClass(
                  agreement.status
                )}`}
              >
                {translateStatus(agreement.status)}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {t("fm.created_at")} {formatDateTime(agreement.createdAt, lang)} {t("fm.vietnam_time_utc_7")}
            </p>
          </div>
        </div>

        {/* Action Buttons: Refresh & Print (NO emergency reassignment button) */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setAttempt(n => n + 1)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer shadow-xs"
          >
            <RefreshCw size={14} />
            <span>{t("common.refresh", "Làm mới")}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowContract(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition cursor-pointer"
          >
            <Eye size={15} />
            <span>{lang === "vi" ? "Xem hợp đồng" : "View agreement"}</span>
          </button>
        </div>
      </div>

      {showContract && <RentalContractDialog rental={agreement} approved
        storedDetail={{ ...agreement, depositSnapshot: agreement.depositAmount }}
        onClose={() => setShowContract(false)} />}
      <div className="rounded-2xl border border-slate-200 bg-white p-6 space-y-8">
        <h2>{lang === "vi" ? "Thông tin vận hành hiện tại" : "Current operational details"}</h2>
        {/* 1. Mốc thời gian & Ngày giờ chi tiết (Milestones & Timestamps) */}
        <section>
          <h3 className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            <Clock size={16} className="text-blue-600" />
            <span>{t("fm.agreement_dates_and_term")}</span>
          </h3>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 bg-slate-50/70 p-3.5 rounded-xl border border-slate-100 text-xs">
            <div className="space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                {t("fm.created")}
              </span>
              <div className="font-semibold text-slate-800">
                {formatDateTime(agreement.createdAt, lang)}
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                {t("fm.signed")}
              </span>
              <div className="font-semibold text-slate-800">
                {formatDateTime(agreement.signedAt, lang)}
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                {t("fm.rental_start")}
              </span>
              <div className="font-bold text-blue-700">
                {formatDateOnly(agreement.startDate, lang)}
              </div>
              <div className="text-[10px] text-slate-400">
                Check-in: {agreement.checkedInAt ? formatDateTime(agreement.checkedInAt, lang) : "00:00"}
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                {t("fm.rental_end")}
              </span>
              <div className="font-bold text-slate-900">
                {formatDateOnly(agreement.endDate, lang)}
              </div>
              <div className="text-[10px] text-slate-400">
                {t("fm.term")} {calculateDuration(agreement.startDate, agreement.endDate, lang)}
              </div>
            </div>
          </div>
        </section>

        <GoodsSummary categories={agreement.goodsCategories} description={agreement.goodsDescription} />

        {/* 2. Điều I: Thông tin các bên ký kết (Hai bên tham gia hợp đồng) */}
        <section className="space-y-3">
          <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            <span className="flex h-5 w-5 items-center justify-center rounded-md bg-blue-100 text-blue-700 font-extrabold text-[11px]">
              01
            </span>
            <span>{lang === "vi" ? "Các bên" : "Parties"}</span>
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Bên A: Đơn vị cho thuê */}
            <div className="rounded-xl border border-slate-200 p-4 space-y-2.5 bg-white">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-blue-800 flex items-center gap-1.5">
                  <Building2 size={15} />
                  <span>{t("fm.party_a_storage_provider")}</span>
                </span>
                <span className="text-[10px] font-semibold text-slate-400">{t("fm.operator")}</span>
              </div>

              <div className="text-xs space-y-1.5 text-slate-700">
                <div>
                  <span className="text-slate-400 block text-[11px]">{t("fm.storage_facility")}</span>
                  <strong className="text-slate-900">
                    {names.facility(agreement.facilityName) || (agreement.facilityId ? agreement.facilityId : "—")}
                  </strong>
                  {agreement.facilityCode && <span className="ml-1.5 font-mono text-[10px] bg-slate-100 px-1.5 py-0.5 rounded text-slate-600">{agreement.facilityCode}</span>}
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">{t("fm.facility_address")}</span>
                  <span className="text-slate-800">
                    {names.address(agreement.facilityAddress, agreement.facilityWard, agreement.facilityDistrict, agreement.facilityCity) || "—"}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">{t("fm.opening_hours")}</span>
                  <span className="text-slate-800">
                    {agreement.facilityOpeningTime && agreement.facilityClosingTime ? `${hhmm(agreement.facilityOpeningTime)} – ${hhmm(agreement.facilityClosingTime)}` : "—"}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">{t("fm.representative")}</span>
                  <span className="font-semibold text-slate-800">{t("fm.facility_manager")}</span>
                </div>
              </div>
            </div>

            {/* Bên B: Khách hàng thuê */}
            <div className="rounded-xl border border-slate-200 p-4 space-y-2.5 bg-white">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800 flex items-center gap-1.5">
                  <User size={15} />
                  <span>{t("fm.party_b_customer")}</span>
                </span>
                <span className="text-[10px] font-semibold text-slate-400">{t("fm.tenant")}</span>
              </div>

              <div className="text-xs space-y-1.5 text-slate-700">
                <div>
                  <span className="text-slate-400 block text-[11px]">{t("fm.full_name")}</span>
                  <strong className="text-slate-900 text-sm">{agreement.customerName || "—"}</strong>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <span className="text-slate-400 block text-[11px]">{t("fm.phone")}</span>
                    <strong className="text-slate-800">{agreement.customerPhone || "—"}</strong>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">{t("fm.id_number")}</span>
                    <strong className="text-slate-800">{agreement.customerIdentityNumber || "—"}</strong>
                  </div>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">{t("fm.contact_email")}</span>
                  <span className="font-medium text-slate-800">{agreement.customerEmail || "—"}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">{t("fm.residential_or_contact_address")}</span>
                  <span className="text-slate-800">{names.place(agreement.customerAddress) || "—"}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">{t("fm.emergency_contact")}</span>
                  <span className="text-slate-700">
                    {agreement.emergencyContactName ? `${agreement.emergencyContactName} (${agreement.emergencyContactPhone || "—"})` : t("fm.not_registered")}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 3. Điều II: Quy cách Ô kho thuê & Thông số kỹ thuật */}
        <section className="space-y-3">
          <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            <span className="flex h-5 w-5 items-center justify-center rounded-md bg-blue-100 text-blue-700 font-extrabold text-[11px]">
              02
            </span>
            <span>{lang === "vi" ? "Ô kho" : "Unit"}</span>
          </h3>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 bg-slate-50/70 p-4 rounded-xl border border-slate-100 text-xs">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                {t("fm.unit_code")}
              </span>
              <div className="font-mono text-base font-black text-slate-900 mt-0.5">
                {agreement.unitCode ? agreement.unitCode : t("fm.no_unit_assigned")}
              </div>
            </div>

            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                {t("fm.unit_type")}
              </span>
              <div className="font-bold text-slate-800 mt-0.5">
                {names.unitType(agreement.unitTypeName) || "—"}
              </div>
              <div className="text-[10px] text-slate-500">
                {agreement.climateControlled
                  ? (isEn ? "Climate and humidity controlled 24/7" : "Có điều hòa & hút ẩm 24/7")
                  : (isEn ? "Naturally ventilated" : "Kho thoáng khí tự nhiên")}
              </div>
            </div>

            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                {t("fm.location_and_zone")}
              </span>
              <div className="font-semibold text-slate-800 mt-0.5">
                {agreement.floorLabel ? agreement.floorLabel : "—"} · {agreement.zoneLabel ? agreement.zoneLabel : "—"}
              </div>
            </div>

            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                {t("fm.area_and_volume")}
              </span>
              <div className="font-semibold text-slate-800 mt-0.5">
                {agreement.unitAreaM2 ? `${agreement.unitAreaM2} m²` : "—"} · {agreement.unitVolumeM3 ? `${agreement.unitVolumeM3} m³` : "—"}
              </div>
              <div className="text-[10px] text-slate-400">
                {agreement.unitLengthM && agreement.unitWidthM && agreement.unitHeightM ? `${agreement.unitLengthM}m × ${agreement.unitWidthM}m × ${agreement.unitHeightM}m` : t("fm.dimensions")}
              </div>
            </div>
          </div>
        </section>

        {/* 4. Điều III: Điều khoản tài chính, Tiền cọc & Lịch sử hóa đơn */}
        <section className="space-y-3">
          <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            <span className="flex h-5 w-5 items-center justify-center rounded-md bg-blue-100 text-blue-700 font-extrabold text-[11px]">
              03
            </span>
            <span>{lang === "vi" ? "Tài chính" : "Finances"}</span>
          </h3>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-200 p-3.5 bg-white space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                {t("fm.monthly_rent")}
              </span>
              <div className="text-base font-extrabold text-slate-900">
                {formatVnd(agreement.monthlyRent || 0)}
              </div>
              <div className="text-[10px] text-slate-500">{t("fm.monthly_billing")}</div>
            </div>

            <div className="rounded-xl border border-slate-200 p-3.5 bg-white space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                {t("fm.security_deposit")}
              </span>
              <div className="text-base font-extrabold text-emerald-700">
                {formatVnd(agreement.depositAmount || 0)}
              </div>
              <div className="text-[10px] text-slate-500">{t("fm.refundable_upon_settlement")}</div>
            </div>

            <div className="rounded-xl border border-slate-200 p-3.5 bg-white space-y-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                {t("fm.outstanding_balance")}
              </span>
              <div className={`text-base font-extrabold ${agreement.totalDebt > 0 ? "text-rose-600" : "text-slate-800"}`}>
                {formatVnd(agreement.totalDebt || 0)}
              </div>
              <div className="text-[10px] text-slate-500">
                {agreement.totalDebt > 0
                  ? (isEn ? "Overdue invoices need payment" : "Có hóa đơn quá hạn cần thanh toán")
                  : (isEn ? "All billing periods paid" : "Đã thanh toán đầy đủ các kỳ")}
              </div>
            </div>
          </div>

          {/* Lịch sử hóa đơn */}
          <div className="rounded-xl border border-slate-200 p-4 space-y-3 bg-white mt-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                <Receipt size={14} />
                <span>{t("fm.invoices")}</span>
              </span>
              <span className="text-[11px] text-slate-400">
                {(agreement.invoices ?? []).length} {t("fm.invoices_59")}
              </span>
            </div>

            {(agreement.invoices ?? []).length === 0 ? (
              <p className="text-xs text-slate-400 italic">{t("fm.no_invoices_have_been_issued_for_this_agreement")}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      <th className="px-3 py-2">{t("fm.invoice_number")}</th>
                      <th className="px-3 py-2">{t("fm.issued")}</th>
                      <th className="px-3 py-2">{t("fm.due_date")}</th>
                      <th className="px-3 py-2 text-right">{t("fm.paid")}</th>
                      <th className="px-3 py-2 text-right">{t("fm.total_amount")}</th>
                      <th className="px-3 py-2 text-center">{t("fm.status")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {agreement.invoices.map((inv) => (
                      <tr key={inv.id} className="hover:bg-slate-50/60">
                        <td className="px-3 py-2.5 font-mono font-bold text-slate-900">{inv.invoiceNo}</td>
                        <td className="px-3 py-2.5 text-slate-500">{formatDateOnly(inv.issueDate, lang)}</td>
                        <td className="px-3 py-2.5 text-slate-700 font-medium">{formatDateOnly(inv.dueDate, lang)}</td>
                        <td className="px-3 py-2.5 text-right font-medium text-emerald-700">{formatVnd(inv.paidAmount)}</td>
                        <td className="px-3 py-2.5 text-right font-bold text-slate-900">{formatVnd(inv.totalAmount)}</td>
                        <td className="px-3 py-2.5 text-center">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            String(inv.status).toLowerCase() === "paid" ? "bg-emerald-50 text-emerald-700 border border-emerald-200" :
                            String(inv.status).toLowerCase() === "overdue" ? "bg-rose-50 text-rose-700 border border-rose-200" :
                            "bg-amber-50 text-amber-700 border border-amber-200"
                          }`}>
                            {translateStatus(inv.status)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        {/* 5. Điều IV: Danh mục hàng hóa ký gửi & Tài sản lưu kho */}
        <section className="space-y-3">
          <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            <span className="flex h-5 w-5 items-center justify-center rounded-md bg-blue-100 text-blue-700 font-extrabold text-[11px]">
              04
            </span>
            <span>{lang === "vi" ? "Hàng hóa" : "Goods"}</span>
          </h3>

          <div className="rounded-xl border border-slate-200 p-4 space-y-3 bg-white">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                <Boxes size={14} />
                <span>{t("fm.declared_items")}</span>
              </span>
              <span className="text-[11px] text-slate-400">
                {(agreement.storedItems ?? []).length} {t("fm.items")}
              </span>
            </div>

            {(agreement.storedItems ?? []).length === 0 ? (
              <p className="text-xs text-slate-500 italic bg-slate-50 p-3 rounded-lg border border-slate-100">
                {t("fm.no_detailed_items_have_been_declared_party_b_remains")}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      <th className="px-3 py-2">#</th>
                      <th className="px-3 py-2">{t("fm.item_or_package")}</th>
                      <th className="px-3 py-2">{t("fm.quantity")}</th>
                      <th className="px-3 py-2">{t("fm.category")}</th>
                      <th className="px-3 py-2">{t("fm.risk_level")}</th>
                      <th className="px-3 py-2 text-right">{t("fm.estimated_value")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {agreement.storedItems.map((item, idx) => (
                      <tr key={item.id || idx} className="hover:bg-slate-50/60">
                        <td className="px-3 py-2 text-slate-400">{idx + 1}</td>
                        <td className="px-3 py-2 font-semibold text-slate-800">{item.itemName}</td>
                        <td className="px-3 py-2 font-bold text-slate-900">×{item.quantity}</td>
                        <td className="px-3 py-2 text-slate-600">{item.category || (lang === "en" ? "General" : "Chung")}</td>
                        <td className="px-3 py-2">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold ${
                            String(item.riskClassification || "").toLowerCase() === "high" ? "bg-rose-100 text-rose-800" :
                            String(item.riskClassification || "").toLowerCase() === "medium" ? "bg-amber-100 text-amber-800" :
                            "bg-slate-100 text-slate-700"
                          }`}>
                            {item.riskClassification || "None"}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right font-medium text-slate-800">
                          {item.estimatedValue ? formatVnd(item.estimatedValue) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
