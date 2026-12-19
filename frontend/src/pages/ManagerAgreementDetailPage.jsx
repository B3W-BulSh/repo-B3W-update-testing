import { GoodsSummary } from "../components/BookingGoods";
import { useLanguage } from "../context/LanguageContext";
import { useEffect, useState, useCallback } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import {
  ArrowLeft,
  Printer,
  RefreshCw,
  Calendar,
  Clock,
  User,
  Phone,
  Mail,
  MapPin,
  Building2,
  ShieldCheck,
  AlertTriangle,
  FileText,
  Boxes,
  Receipt,
  CheckCircle2,
  AlertCircle,
  FileCheck,
  Scale,
  Flame,
  Lock,
  Warehouse,
} from "lucide-react";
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
  const [agreement, setAgreement] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadDetail = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError("");
    try {
      const data = await managerService.getAgreementDetail(id);
      setAgreement(data);
    } catch (err) {
      setError(err?.message || t("fm.could_not_load_the_rental_agreement"));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handlePrint = () => {
    window.print();
  };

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
      {/* Print Specific CSS */}
      <style>{`
        @media print {
          body {
            background: #ffffff !important;
            color: #0f172a !important;
            font-size: 11pt !important;
          }
          nav, aside, header, footer, .screen-only {
            display: none !important;
          }
          .contract-document-wrapper {
            border: none !important;
            box-shadow: none !important;
            padding: 0 !important;
            margin: 0 !important;
            width: 100% !important;
            max-width: 100% !important;
          }
          .page-break-inside-avoid {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
        }
      `}</style>

      {/* Top Action Bar (Screen Only) */}
      <div className="screen-only flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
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
            onClick={loadDetail}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer shadow-xs"
          >
            <RefreshCw size={14} />
            <span>{t("common.refresh", "Làm mới")}</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition cursor-pointer"
          >
            <Printer size={15} />
            <span>{t("fm.print_agreement_export_pdf")}</span>
          </button>
        </div>
      </div>

      {/* Official Paper Contract Layout */}
      <div className="contract-document-wrapper rounded-2xl border border-slate-200 bg-white p-6 sm:p-10 shadow-sm text-slate-900 space-y-8">
        {/* Formal Header: Nation Motto & Storage System Header */}
        <header className="border-b-2 border-slate-900 pb-6 page-break-inside-avoid">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs">
            <div>
              <div className="flex items-center gap-2 font-black tracking-wider text-slate-900 text-sm">
                <Warehouse className="text-blue-600" size={20} />
                <span>GOBOX SELF STORAGE SYSTEM</span>
              </div>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {t("fm.smart_storage_and_automated_management_24_7")}
              </p>
              <p className="text-[11px] text-slate-500">
              </p>
            </div>

            <div className="text-left sm:text-right">
              <p className="font-bold uppercase tracking-wider text-slate-800 text-[11px]">
                {t("fm.socialist_republic_of_vietnam")}
              </p>
              <p className="text-[11px] font-semibold italic text-slate-600">
                {t("fm.independence_freedom_happiness")}
              </p>
              <div className="mt-1 font-mono text-[11px] text-slate-500">
                {t("fm.agreement_id")} <strong className="text-slate-900 font-bold">{agreement.agreementNo || agreement.id}</strong>
              </div>
            </div>
          </div>

          <div className="mt-6 text-center">
            <h2 className="text-xl sm:text-2xl font-black uppercase tracking-tight text-slate-900">
              {t("fm.personal_storage_unit_rental_agreement")}
            </h2>
            <p className="text-xs text-slate-500 mt-1 italic">
              {t("fm.no")} <span className="font-mono font-bold text-slate-700">{agreement.agreementNo || agreement.id}</span> {t("fm.under_the_civil_code_and_gobox_self_storage_operati")}
            </p>
          </div>
        </header>

        {/* 1. Mốc thời gian & Ngày giờ chi tiết (Milestones & Timestamps) */}
        <section className="page-break-inside-avoid">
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
        <section className="page-break-inside-avoid space-y-3">
          <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            <span className="flex h-5 w-5 items-center justify-center rounded-md bg-blue-100 text-blue-700 font-extrabold text-[11px]">
              01
            </span>
            <span>{t("fm.article_1_parties_to_the_agreement")}</span>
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
        <section className="page-break-inside-avoid space-y-3">
          <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            <span className="flex h-5 w-5 items-center justify-center rounded-md bg-blue-100 text-blue-700 font-extrabold text-[11px]">
              02
            </span>
            <span>{t("fm.article_2_unit_specifications_and_location")}</span>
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
        <section className="page-break-inside-avoid space-y-3">
          <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            <span className="flex h-5 w-5 items-center justify-center rounded-md bg-blue-100 text-blue-700 font-extrabold text-[11px]">
              03
            </span>
            <span>{t("fm.article_3_rent_security_deposit_and_payment_obligati")}</span>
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
        <section className="page-break-inside-avoid space-y-3">
          <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            <span className="flex h-5 w-5 items-center justify-center rounded-md bg-blue-100 text-blue-700 font-extrabold text-[11px]">
              04
            </span>
            <span>{t("fm.article_4_declared_property_and_stored_goods")}</span>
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

        {/* 6. Điều V: Nội quy cơ sở kho & Quy định an toàn PCCC (CRITICAL REQUIREMENTS) */}
        <section className="page-break-inside-avoid space-y-3">
          <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
            <span className="flex h-5 w-5 items-center justify-center rounded-md bg-blue-100 text-blue-700 font-extrabold text-[11px]">
              05
            </span>
            <span>{t("fm.article_5_facility_rules_and_fire_safety")}</span>
          </h3>

          <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-4 space-y-3 text-xs leading-relaxed">
            <div className="flex items-center gap-2 font-bold text-rose-900 text-xs">
              <Flame size={16} className="text-rose-600" />
              <span>{t("fm.5_1_the_following_items_are_strictly_prohibited_in_s")}</span>
            </div>

            <ul className="list-disc pl-5 space-y-1 text-slate-700 text-[11px]">
              <li>
                <strong className="text-rose-800">{t("fm.flammable_or_explosive_materials")}</strong> {t("fm.petrol_oil_gas_cylinders_industrial_alcohol_corrosiv")}
              </li>
              <li>
                <strong className="text-rose-800">{t("fm.weapons_and_prohibited_materials")}</strong> {t("fm.firearms_ammunition_military_weapons_and_restricted")}
              </li>
              <li>
                <strong className="text-rose-800">{t("fm.living_organisms_and_perishable_food")}</strong> {t("fm.live_animals_insects_and_perishable_food_that_may_ha")}
              </li>
              <li>
                <strong className="text-rose-800">{t("fm.illegal_goods")}</strong> {t("fm.smuggled_counterfeit_or_banned_goods_narcotics_stimu")}
              </li>
              <li>
                <strong className="text-rose-800">{t("fm.special_assets")}</strong> {t("fm.large_amounts_of_cash_gold_silver_or_precious_metals")}
              </li>
            </ul>

            <div className="border-t border-rose-200/70 pt-2.5 flex items-center gap-2 font-bold text-slate-900 text-xs">
              <ShieldCheck size={16} className="text-blue-600" />
              <span>{t("fm.5_2_security_and_fire_safety_rules")}</span>
            </div>

            <ul className="list-disc pl-5 space-y-1 text-slate-700 text-[11px]">
              <li>{t("fm.smoking_heat_sources_open_flames_and_unauthorised_el")}</li>
              <li>{t("fm.party_b_must_safeguard_their_pin_access_card_and_key")}</li>
              <li>{t("fm.keep_shared_aisles_unit_entrances_and_emergency_exit")}</li>
              <li>{t("fm.do_not_use_the_unit_as_a_residence_overnight_accommo")}</li>
            </ul>
          </div>
        </section>

        {/* 7. Điều VI, VII, VIII: Quyền & Nghĩa vụ, Xử lý vi phạm */}
        <section className="page-break-inside-avoid space-y-4 text-xs leading-relaxed text-slate-700">
          <div className="space-y-2">
            <h4 className="font-bold text-slate-900 uppercase text-xs flex items-center gap-1.5">
              <Scale size={15} className="text-blue-600" />
              <span>{t("fm.article_6_rights_and_obligations")}</span>
            </h4>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-xl border border-slate-200 p-3.5 bg-white space-y-1.5">
                <span className="font-bold text-blue-800 text-[11px] block">{t("fm.6_1_party_a_gobox_self_storage")}</span>
                <p className="text-[11px] text-slate-600">
                  {t("fm.maintain_the_premises_lighting_round_the_clock_surv")}<br />
                  {t("fm.provide_access_during_posted_operating_hours")}<br />
                  {t("fm.may_open_and_inspect_the_unit_in_emergencies_includ")}
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 p-3.5 bg-white space-y-1.5">
                <span className="font-bold text-emerald-800 text-[11px] block">{t("fm.6_2_party_b_customer")}</span>
                <p className="text-[11px] text-slate-600">
                  {t("fm.use_the_unit_for_its_intended_purpose_and_comply_wi")}<br />
                  {t("fm.pay_rent_by_the_due_date_on_each_monthly_invoice")}<br />
                  {t("fm.safeguard_stored_property_and_compensate_party_a_fo")}
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 p-3.5 bg-slate-50/50 space-y-1.5">
            <h4 className="font-bold text-slate-900 uppercase text-xs flex items-center gap-1.5">
              <AlertTriangle size={15} className="text-amber-600" />
              <span>{t("fm.article_7_overdue_payments_and_disposal_of_property")}</span>
            </h4>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              {t("fm.if_rent_remains_unpaid")} <strong>{t("fm.one_day")}</strong> {t("fm.after_the_due_date_access_will_be_suspended_until_th")}<br />
              {t("fm.if_payment_is_overdue_by_more_than")} <strong>{t("fm.30_days")}</strong>{t("fm.party_a_may_terminate_the_agreement_apply_the_full")}<br />
              {t("fm.after_at_least_15_days_notice_by_letter_email_or_ph")}
            </p>
          </div>
        </section>

        {/* 8. Xác nhận ký kết điện tử hai bên (Digital Signatures) */}
        <section className="page-break-inside-avoid border-t-2 border-slate-900 pt-6">
          <div className="grid grid-cols-2 gap-8 text-center text-xs">
            {/* Bên A */}
            <div className="space-y-12">
              <div>
                <p className="font-bold uppercase tracking-wider text-slate-900">
                  {t("fm.storage_provider_party_a")}
                </p>
                <p className="text-[11px] text-slate-500 italic">
                  {t("fm.signature_electronic_seal_and_system_confirmation")}
                </p>
              </div>

              {agreement.signedAt && <div className="inline-block rounded-xl border border-blue-200 bg-blue-50/50 px-4 py-2.5 text-blue-900">
                <div className="flex items-center justify-center gap-1.5 font-bold text-xs text-blue-800">
                  <CheckCircle2 size={16} className="text-blue-600" />
                  <span>{t("fm.signed_electronically_by_gobox")}</span>
                </div>
                <div className="text-[10px] text-slate-500 mt-1">
                  {t("fm.time")} {formatDateTime(agreement.createdAt)}
                </div>
              </div>}

              <p className="font-bold text-slate-800">
                {t("fm.gobox_facility_management")}
              </p>
            </div>

            {/* Bên B */}
            <div className="space-y-12">
              <div>
                <p className="font-bold uppercase tracking-wider text-slate-900">
                  {t("fm.tenant_party_b")}
                </p>
                <p className="text-[11px] text-slate-500 italic">
                  {t("fm.customer_signature_or_electronic_verification")}
                </p>
              </div>

              {agreement.signedAt && <div className="inline-block rounded-xl border border-emerald-200 bg-emerald-50/50 px-4 py-2.5 text-emerald-900">
                <div className="flex items-center justify-center gap-1.5 font-bold text-xs text-emerald-800">
                  <CheckCircle2 size={16} className="text-emerald-600" />
                  <span>{t("fm.electronic_account_verification")}</span>
                </div>
                <div className="text-[10px] text-slate-500 mt-1">
                  {t("fm.time")} {formatDateTime(agreement.signedAt)}
                </div>
              </div>}

              <p className="font-bold text-slate-800">
                {agreement.customerName || t("fm.customer")}
              </p>
            </div>
          </div>

          <div className="mt-8 border-t border-slate-100 pt-3 text-center text-[10px] text-slate-400 italic">
            {t("fm.this_agreement_is_stored_electronically_in_gobox_sel")}
          </div>
        </section>
      </div>
    </div>
  );
}
