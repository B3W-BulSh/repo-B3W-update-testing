import { refundBank, hasRefundBank, requireRefundPayout, uploadRefundProof, resolveRefundDisplay } from "../domain/usecases/refundPayout";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  Building2,
  Phone,
  User,
  DollarSign,
  Copy,
  Check,
  CheckCircle2,
  RefreshCw,
  Search,
  UploadCloud,
  FileText,
  Trash2,
  QrCode,
  Eye,
  ExternalLink,
  X,
} from "lucide-react";
import managerService from "../api/managerCoreService";
import mediaService from "../api/mediaService";
import { useManagerFacility } from "../context/ManagerFacilityContext";
import { useLanguage } from "../context/LanguageContext";
import { useSignalR } from "../context/SignalRContext";
import { DECISION_STATUS } from "../constants/managerConstants";
import ProcessRefundPayoutModal from "../components/ProcessRefundPayoutModal";
import ProtectedImage, { openProtectedFile } from "../components/ProtectedImage";
import { RowHighlight, useRowHighlight } from "../components/RowHighlight";

const STATUS_BADGE = {
  [DECISION_STATUS.PENDING]: "bg-amber-50 text-amber-700 border border-amber-200",
  [DECISION_STATUS.APPROVED]: "bg-emerald-50 text-emerald-700 border border-emerald-200",
  [DECISION_STATUS.REJECTED]: "bg-rose-50 text-rose-700 border border-rose-200",
  pending_manager_payout: "bg-blue-50 text-blue-700 border border-blue-200",
  pending_counter_payout: "bg-amber-50 text-amber-700 border border-amber-200",
  completed: "bg-emerald-50 text-emerald-700 border border-emerald-200",
  processing: "bg-sky-50 text-sky-700 border border-sky-200",
};

const CP1252_REVERSE_MAP = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85,
  0x2020: 0x86, 0x2021: 0x87, 0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a,
  0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91, 0x2019: 0x92,
  0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97,
  0x02dc: 0x98, 0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c,
  0x017e: 0x9e, 0x0178: 0x9f,
};

function fixMojibake(text) {
  if (!text || typeof text !== "string") return text;
  if (!/(?:Ã.|Â.|Ä.|Æ.|á»|áº)/.test(text)) return text;
  try {
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      if (code <= 0xff) {
        bytes[i] = code;
      } else if (CP1252_REVERSE_MAP[code] !== undefined) {
        bytes[i] = CP1252_REVERSE_MAP[code];
      } else {
        return text;
      }
    }
    const decoded = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
    return decoded.includes("\ufffd") ? text : decoded;
  } catch {
    return text;
  }
}

const PENDING_STATUSES = [
  DECISION_STATUS.PENDING,
  "pending",
  "pending_manager_payout",
  "pending_counter_payout",
  "requested",
  "approved",
  "processing",
];
function isRefundPending(refund) {
  return PENDING_STATUSES.includes((refund?.status || "").toLowerCase());
}

export default function ManagerRefundApprovals() {
  const { facilityId, loading: facilityLoading } = useManagerFacility();
  const { t, formatCurrency, formatDate, translateStatus } = useLanguage();
  const { subscribe } = useSignalR();
  const [refunds, setRefunds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [decidingId, setDecidingId] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [searchTerm, setSearchTerm] = useState("");
  const [copiedId, setCopiedId] = useState("");
  const [attachedFiles, setAttachedFiles] = useState({});
  const [submittingPayoutId, setSubmittingPayoutId] = useState(null);
  const [previewImageModal, setPreviewImageModal] = useState(null);

  // Modal State for ProcessRefundPayoutModal
  const [payoutModalOpen, setPayoutModalOpen] = useState(false);
  const [selectedRefundForPayout, setSelectedRefundForPayout] = useState(null);

  async function load() {
    if (!facilityId) {
      if (!facilityLoading) setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const data = await managerService.getRefundApprovals(facilityId);
      setRefunds(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err?.message || t("common.no_data", "Không thể tải danh sách yêu cầu hoàn cọc."));
    } finally {
      setLoading(false);
    }
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!facilityLoading && !facilityId) {
      setLoading(false);
    } else if (facilityId) {
      load();
    }
  }, [facilityId, facilityLoading]);

  // Real-time SignalR listening
  useEffect(() => {
    const unsub = subscribe("RefundUpdated", () => {
      load();
    });
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facilityId]);

  function updateDraft(id, field, value) {
    setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], [field]: value } }));
  }

  async function handleReject(id) {
    const draft = drafts[id] || {};
    const confirmReject = window.confirm(t("fm.reject_this_deposit_refund_request"));
    if (!confirmReject) return;

    setDecidingId(id);
    setError("");
    try {
      await managerService.decideRefundApproval(id, {
        decision: DECISION_STATUS.REJECTED,
        reason: draft.reason || t("fm.deposit_refund_rejected_by_the_facility_manager"),
      });
      setNotice(t("fm.deposit_refund_rejected"));
      await load();
      setTimeout(() => setNotice(""), 4000);
    } catch (err) {
      setError(err?.message || t("fm.could_not_reject_the_refund"));
    } finally {
      setDecidingId(null);
    }
  }

  const handleCardFileSelect = (refundId, e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 10 * 1024 * 1024) {
      setError(t("common.file_too_large", "Dung lượng file tối đa là 10MB."));
      return;
    }

    if (file.type.startsWith("image/")) {
      const reader = new FileReader();
      reader.onload = () => {
        setAttachedFiles((prev) => ({
          ...prev,
          [refundId]: { file, previewUrl: reader.result },
        }));
      };
      reader.readAsDataURL(file);
    } else {
      setAttachedFiles((prev) => ({
        ...prev,
        [refundId]: { file, previewUrl: "" },
      }));
    }
  };

  const handleCardFileRemove = (refundId) => {
    setAttachedFiles((prev) => {
      const next = { ...prev };
      delete next[refundId];
      return next;
    });
  };

  async function handleConfirmPayout(refund) {
    const draft = drafts[refund.refundId] || {};
    const attached = attachedFiles[refund.refundId];

    const refundAmount = draft.overrideAmount
      ? Number(draft.overrideAmount)
      : resolveRefundDisplay(refund).netRefund;

    setSubmittingPayoutId(refund.refundId);
    setError("");

    try {
      requireRefundPayout(refund, draft.txRef);
      const finalProofUrl = await uploadRefundProof(attached?.file, file => mediaService.upload(file));
      const txRef = draft.txRef.trim();
      const finalNote = (draft.reason || "").trim();
      const { bankName, accountNumber, accountHolder } = refundBank(refund);

      const payload = {
        amount: refundAmount,
        transactionRef: txRef,
        transactionReference: txRef,
        proofUrl: finalProofUrl,
        proofImageUrl: finalProofUrl,
        notes: finalNote,
        note: finalNote,
        bankName,
        accountNumber,
        accountHolder,
      };

      await managerService.processRefundPayout(refund.refundId, payload);


      setNotice(t("fm.refundPaid") + " " + (refund.agreementNo || ""));
      await load();
      setTimeout(() => setNotice(""), 5000);
    } catch (err) {
      setError(err?.message || t("fm.could_not_complete_the_refund_please_try_again"));
    } finally {
      setSubmittingPayoutId(null);
    }
  }

  function handleOpenPayoutModal(refund) {
    setDetailId(null); // đóng bảng chi tiết trước khi mở mã VietQR
    setSelectedRefundForPayout(refund);
    setPayoutModalOpen(true);
  }

  function handlePayoutSuccess(updatedRefund) {
    setPayoutModalOpen(false);
    setSelectedRefundForPayout(null);
    setNotice(t("fm.refundPaid") + " " + (updatedRefund?.agreementNo || ""));
    load();
    setTimeout(() => setNotice(""), 5000);
  }

  function handleCopyAccount(text, id) {
    if (!text) return;
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(""), 2000);
  }

  // Lọc + sắp xếp: yêu cầu cần xử lý lên trước, mới tạo lên trước
  const filteredRefunds = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    const list = refunds.filter((r) => {
      if (!term) return true;
      return [r.customerName, r.agreementNo, r.customerPhone, r.unitCode, r.refundId]
        .filter((v) => v != null)
        .some((v) => String(v).toLowerCase().includes(term));
    });
    return list.sort((a, b) => {
      const pa = isRefundPending(a) ? 0 : 1;
      const pb = isRefundPending(b) ? 0 : 1;
      if (pa !== pb) return pa - pb;
      return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
    });
  }, [refunds, searchTerm]);
  const pendingCount = refunds.filter(isRefundPending).length;
  const refundRows = useRowHighlight([filteredRefunds]);

  // ---- Bảng chi tiết (bấm vào một dòng) ----
  const [detailId, setDetailId] = useState(null);
  const detailRefund = detailId == null ? null : refunds.find((r) => r.refundId === detailId) || null;
  useEffect(() => {
    if (detailId == null) return undefined;
    const onKey = (e) => e.key === "Escape" && setDetailId(null);
    window.addEventListener("keydown", onKey);
    // Khóa cuộn trang phía sau khi đang mở bảng chi tiết
    const lenis = window.__goboxLenis;
    lenis?.stop?.();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      lenis?.start?.();
      document.body.style.overflow = prevOverflow;
    };
  }, [detailId]);

  // Nội dung đầy đủ của một yêu cầu hoàn cọc (hiện trong bảng chi tiết)
  function renderRefundDetail(refund) {
    const draft = drafts[refund.refundId] || {};
    const normalizedStatus = (refund.status || "").toLowerCase();
    const isPending = [
      DECISION_STATUS.PENDING,
      "pending",
      "pending_manager_payout",
      "pending_counter_payout",
      "requested",
      "approved",
      "processing",
    ].includes(normalizedStatus);
    const isCompleted = normalizedStatus === "completed" || normalizedStatus === "paid";

    const bank = refundBank(refund);
    const bankReady = hasRefundBank(refund);
    const bankName = bank.bankName || t("fm.bank_details_not_provided");
    const accountNumber = bank.accountNumber || "—";
    const accountHolder = bank.accountHolder || "—";
    const cleanCustomerName = fixMojibake(refund.customerName);
    let displayReason = fixMojibake(refund.reason);
    try {
      const reason = JSON.parse(refund.reason);
      if (reason && typeof reason === "object") displayReason = reason.note || t("fm.customer_requested_a_bank_transfer");
    } catch { /* Legacy free-text reason. */ }

    const refundDisplay = resolveRefundDisplay(refund);
    const cleanOriginalDeposit = refundDisplay.baseAmount;
    const cleanRecommendedRefund = refundDisplay.netRefund;
    const cleanEstimatedDeductions = refundDisplay.deductions;

    const refundAmount = draft.overrideAmount
      ? Number(draft.overrideAmount)
      : cleanRecommendedRefund;

    return (
      <>
            {/* Header Row: Customer & Agreement & Status */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <User size={16} className="text-slate-400" />
                <span>{cleanCustomerName}</span>
                {refund.agreementNo && (
                  <span className="font-medium text-xs text-slate-600 bg-slate-100 px-2 py-0.5 rounded font-sans">
                    #{refund.agreementNo}
                  </span>
                )}
                {refund.customerPhone && (
                  <span className="text-xs font-medium text-slate-500">{refund.customerPhone}</span>
                )}
              </div>
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold capitalize ${
                  STATUS_BADGE[refund.status] || "bg-slate-50 text-slate-600 border border-slate-200"
                }`}
              >
                {translateStatus(refund.status)}
              </span>
            </div>

            {/* Reason description / Customer Note */}
            <div className="mt-3 flex items-start gap-2.5 rounded-lg border border-slate-200/80 bg-slate-50/80 px-3 py-2 text-xs text-slate-700">
              <span className="material-symbols-outlined text-[16px] text-slate-400 shrink-0 mt-0.5">
                chat
              </span>
              <div className="min-w-0">
                <span className="font-semibold text-slate-600 mr-1.5">
                  {t("common.reason", "Lý do / Ghi chú")}:
                </span>
                <span className="text-slate-800">
                  {displayReason || "—"}
                </span>
              </div>
            </div>

            {/* Financial Summary Calculation Breakdown */}
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-center">
              <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  {refundDisplay.isDepositSettlement
                    ? t("common.deposit", "Tiền cọc ban đầu (Deposit)")
                    : t("refunds.cancellation_refund_base", "Số tiền hoàn theo chính sách hủy")}
                </div>
                <div className="mt-0.5 text-xs font-bold text-slate-800">
                  {formatCurrency(cleanOriginalDeposit)}
                </div>
              </div>

              <div className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  {t("common.deductions", "Khấu trừ hư hại / Công nợ")}
                </div>
                <div className="mt-0.5 text-xs font-bold text-rose-600">
                  -{formatCurrency(cleanEstimatedDeductions)}
                </div>
              </div>

              <div className="rounded-lg border border-emerald-100 bg-emerald-50/60 p-2.5">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-800">
                  {t("common.net_refund", "Số tiền thực nhận (Net Refund)")}
                </div>
                <div className="mt-0.5 text-sm font-extrabold text-emerald-700">
                  {formatCurrency(cleanRecommendedRefund)}
                </div>
              </div>
            </div>

            {/* Customer Bank Information Block */}
            <div className="mt-3.5 rounded-xl border border-emerald-200/90 bg-gradient-to-r from-emerald-50/80 via-emerald-50/30 to-white p-3.5">
              <div className="flex items-center justify-between border-b border-emerald-200/60 pb-2 mb-2.5">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-900 flex items-center gap-1.5">
                  <Building2 size={15} className="text-emerald-700" />
                  {t("common.bank_info", "Thông tin tài khoản nhận hoàn cọc của khách hàng")}
                </span>
                <span className="text-[11px] font-bold text-emerald-800 bg-emerald-100/70 px-2 py-0.5 rounded">
                  {t("common.refund", "Cần hoàn")}: {formatCurrency(refundAmount)}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <span className="text-[11px] text-slate-500 block mb-0.5">{t("common.bank_name", "Ngân hàng")}:</span>
                  <span className="font-bold text-slate-800 flex items-center gap-1">
                    <Building2 size={13} className="text-emerald-600" />
                    {bankName}
                  </span>
                </div>

                <div>
                  <span className="text-[11px] text-slate-500 block mb-0.5">{t("common.account_number", "Số tài khoản")}:</span>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono font-extrabold text-slate-900 text-sm">
                      {accountNumber}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyAccount(accountNumber, refund.refundId)}
                      className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition cursor-pointer"
                      title={t("fm.copy_account_number")}
                    >
                      {copiedId === refund.refundId ? (
                        <Check size={13} className="text-emerald-600" />
                      ) : (
                        <Copy size={13} />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <span className="text-[11px] text-slate-500 block mb-0.5">{t("common.account_holder", "Chủ tài khoản")}:</span>
                  <span className="font-bold text-slate-800 flex items-center gap-1">
                    <User size={13} className="text-slate-400" />
                    {accountHolder}
                  </span>
                </div>

                <div>
                  <span className="text-[11px] text-slate-500 block mb-0.5">{t("common.amount", "Số tiền cần hoàn")}:</span>
                  <span className="font-extrabold text-emerald-700 text-sm flex items-center gap-0.5">
                    <DollarSign size={13} className="text-emerald-600" />
                    {formatCurrency(refundAmount)}
                  </span>
                </div>
              </div>
            </div>

            {/* Timestamp */}
            <div className="mt-2.5 text-[11px] text-slate-400">
              {t("tickets.created_at", "Thời gian gửi yêu cầu")}: {formatDate(refund.createdAt)}
            </div>

            {/* Action Section for Pending Refund */}
            {isPending ? (
              <div className="mt-4 rounded-xl border border-slate-200/90 bg-slate-50/60 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 pb-2">
                  <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <CheckCircle2 size={15} className="text-emerald-600" />
                    {t("refunds.payout_action_title", "Xác nhận chuyển khoản & Nộp chứng từ hoàn cọc")}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    {t("refunds.payout_action_subtitle", "Tải ảnh biên lai UNC hoặc mở mã VietQR để quét thanh toán")}
                  </span>
                </div>

                {/* Form inputs row */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                  {/* Upload button & Attached file preview */}
                  <div className="md:col-span-5 space-y-1">
                    <span className="block text-[11px] font-semibold text-slate-700">
                      {t("common.proof_receipt_label", "Ảnh biên lai / Chứng từ UNC đã chuyển khoản *")}
                    </span>

                    {attachedFiles[refund.refundId] ? (
                      <div className="flex items-center justify-between rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          {attachedFiles[refund.refundId].previewUrl ? (
                            <img
                              src={attachedFiles[refund.refundId].previewUrl}
                              alt="UNC Preview"
                              className="h-8 w-8 object-cover rounded border border-emerald-300 cursor-pointer hover:opacity-80 shrink-0"
                              onClick={() => setPreviewImageModal(attachedFiles[refund.refundId].previewUrl)}
                              title={t("fm.view_larger_image")}
                            />
                          ) : (
                            <FileText size={18} className="text-emerald-600 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <span className="font-semibold text-emerald-950 block truncate max-w-[150px]">
                              {attachedFiles[refund.refundId].file.name}
                            </span>
                            <span className="text-[10px] text-emerald-700">
                              {(attachedFiles[refund.refundId].file.size / 1024).toFixed(1)} KB • {t("common.ready_to_submit", "Đã chọn")}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {attachedFiles[refund.refundId].previewUrl && (
                            <button
                              type="button"
                              onClick={() => setPreviewImageModal(attachedFiles[refund.refundId].previewUrl)}
                              className="rounded p-1 text-emerald-700 hover:bg-emerald-200/60 transition cursor-pointer"
                              title={t("fm.preview_image")}
                            >
                              <Eye size={14} />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleCardFileRemove(refund.refundId)}
                            className="rounded p-1 text-slate-400 hover:bg-rose-100 hover:text-rose-600 transition cursor-pointer"
                            title={t("fm.remove_file")}
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    ) : (
                      <label className="flex items-center justify-center gap-2 rounded-lg border-2 border-dashed border-blue-300 bg-blue-50/70 hover:bg-blue-100/60 hover:border-blue-500 px-3 py-2 text-xs font-semibold text-blue-700 cursor-pointer transition shadow-xs">
                        <UploadCloud size={16} className="text-blue-600 shrink-0" />
                        <span>{t("common.upload_receipt_btn", "Tải ảnh chuyển khoản (UNC / Bill)")}</span>
                        <input
                          type="file"
                          accept="image/*,application/pdf"
                          className="hidden"
                          onChange={(e) => handleCardFileSelect(refund.refundId, e)}
                        />
                      </label>
                    )}
                  </div>

                  {/* Tx Ref */}
                  <div className="md:col-span-3">
                    <label className="flex flex-col gap-1 text-[11px] font-semibold text-slate-700">
                      <span>{t("common.tx_ref_label", "Mã GD ngân hàng (Tx Ref)")}</span>
                      <input
                        placeholder="VD: FT2411030912..."
                        value={draft.txRef || ""}
                        onChange={(e) => updateDraft(refund.refundId, "txRef", e.target.value)}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 placeholder-slate-400 focus:border-blue-500 focus:outline-none"
                      />
                    </label>
                  </div>

                  {/* Notes */}
                  <div className="md:col-span-4">
                    <label className="flex flex-col gap-1 text-[11px] font-semibold text-slate-700">
                      <span>{t("common.notes", "Ghi chú phê duyệt")}</span>
                      <input
                        placeholder={t("fm.enter_transfer_confirmation_notes")}
                        value={draft.reason || ""}
                        onChange={(e) => updateDraft(refund.refundId, "reason", e.target.value)}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-800 placeholder-slate-400 focus:border-blue-500 focus:outline-none"
                      />
                    </label>
                  </div>
                </div>

                {/* Buttons Action Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/60">
                  <div className="flex items-center gap-2">
                    <label className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
                      <span>{t("common.adjust_amount_short", "Số tiền điều chỉnh (nếu có)")}:</span>
                      <input
                        type="number"
                        min="0"
                        placeholder={t("fm.recommended_amount")}
                        value={draft.overrideAmount || ""}
                        onChange={(e) => updateDraft(refund.refundId, "overrideAmount", e.target.value)}
                        className="w-32 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                      />
                    </label>
                  </div>

                  <div className="flex items-center gap-2">
                    {/* VietQR modal button */}
                    <button
                      type="button"
                      disabled={!bankReady}
                      onClick={() => handleOpenPayoutModal(refund)}
                      className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition shadow-xs cursor-pointer"
                    >
                      <QrCode size={14} className="text-emerald-600" />
                      <span>{t("common.view_vietqr", "Mã VietQR")}</span>
                    </button>

                    {/* Direct Confirm Payout Button */}
                    <button
                      type="button"
                      disabled={!bankReady || !(draft.txRef || "").trim() || submittingPayoutId === refund.refundId}
                      onClick={() => handleConfirmPayout(refund)}
                      className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition shadow-sm cursor-pointer disabled:opacity-50"
                    >
                      {submittingPayoutId === refund.refundId ? (
                        <>
                          <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                          <span>{t("common.processing", "Đang xử lý...")}</span>
                        </>
                      ) : (
                        <>
                          <CheckCircle2 size={15} />
                          <span>{t("common.payout_transfer", "Xác nhận đã chuyển khoản")}</span>
                        </>
                      )}
                    </button>

                    {/* Reject button */}
                    <button
                      type="button"
                      disabled={decidingId === refund.refundId || submittingPayoutId === refund.refundId}
                      onClick={() => handleReject(refund.refundId)}
                      className="rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50 transition disabled:opacity-50 cursor-pointer"
                    >
                      {t("common.cancel", "Từ chối")}
                    </button>
                  </div>
                </div>
              </div>
            ) : isCompleted ? (
              <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3.5 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="flex items-center gap-1.5 font-semibold text-emerald-700">
                    <CheckCircle2 size={16} className="text-emerald-600" />
                    {t("common.refund_success", "Đã hoàn tất thanh toán chuyển khoản ngân hàng")}
                  </span>
                  {refund.transactionReference && (
                    <span className="font-mono bg-emerald-50 border border-emerald-200 text-emerald-800 px-2 py-0.5 rounded text-[11px]">
                      {t("fm.transaction_id")} {refund.transactionReference}
                    </span>
                  )}
                </div>
                {refund.proofImageUrl && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPreviewImageModal(refund.proofImageUrl)}
                      className="text-xs font-semibold text-blue-600 hover:text-blue-800 flex items-center gap-1 bg-blue-50 px-2.5 py-1 rounded-lg border border-blue-200 cursor-pointer"
                    >
                      <Eye size={13} />
                      {t("common.view_proof", "Xem ảnh UNC / Biên lai")}
                    </button>
                    <button
                      type="button"
                      onClick={() => openProtectedFile(refund.proofImageUrl)}
                      className="text-xs text-slate-500 hover:text-slate-800 flex items-center gap-0.5 cursor-pointer"
                      title={t("fm.open_in_new_tab")}
                    >
                      <ExternalLink size={13} />
                    </button>
                  </div>
                )}
              </div>
            ) : null}
      </>
    );
  }

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900">
          <span className="material-symbols-outlined text-[24px] text-zinc-900 dark:text-zinc-100">assignment_return</span>
          {t("refunds.title", "Quản lý trả kho & hoàn cọc")}
        </h1>

        <button
          type="button"
          onClick={load}
          disabled={loading}
          className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 transition cursor-pointer"
        >
          <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
          {t("common.refresh", "Làm mới")}
        </button>
      </div>

      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-bold text-emerald-900 shadow-xs">
          <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-bold text-rose-800">
          <span className="material-symbols-outlined text-rose-600 text-[18px]">error</span>
          <span>{error}</span>
        </div>
      )}

      {/* Một khung chung: thanh tìm kiếm ở trên, danh sách gọn bên dưới (giống trang Yêu cầu hỗ trợ) */}
      <div className="overflow-hidden rounded-2xl border border-[#c8c1b6] bg-[#fffefa] shadow-[0_1px_2px_rgba(28,27,25,0.06),0_8px_24px_rgba(28,27,25,0.07)]">
        <div className="flex items-center justify-between gap-3 border-b border-[#d6d1c6] bg-[#ebe8e0] px-4 py-3">
          <div className="flex min-w-0 items-center gap-2 text-[13px] font-bold text-[#1c1b19]">
            <span>{t("fm.deposit_refunds")}{refunds.length})</span>
            {pendingCount > 0 && (
              <span className="rounded-full border border-[#fedf89] bg-[#fef0c7] px-2 py-0.5 text-[11px] font-bold text-[#93370d]">
                {pendingCount} {t("fm.pending")}
              </span>
            )}
          </div>
          <div className="relative w-[260px] min-w-[240px] shrink-0">
            <Search size={15} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              placeholder={t("fm.search_by_agreement_id_name_or_phone")}
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full rounded-lg border border-[#d6d1c6] bg-[#fffefa] py-2 pl-8 pr-3 text-xs text-slate-800 placeholder-slate-400 focus:border-[#835132] focus:outline-none"
            />
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center p-12">
            <RefreshCw size={24} className="animate-spin text-slate-400" />
          </div>
        ) : filteredRefunds.length === 0 ? (
          <div className="p-12 text-center text-xs text-slate-400">
            {searchTerm ? t("fm.no_matching_refunds") : t("fm.no_refund_requests_at_this_facility")}
          </div>
        ) : (
          <div ref={refundRows.wrapRef} onClick={refundRows.onClick} className="relative divide-y divide-[#e3e0d8]">
            <RowHighlight rect={refundRows.rect} />
            {filteredRefunds.map((refund) => {
              const pending = isRefundPending(refund);
              return (
                <div
                  key={refund.refundId}
                  data-row-id={refund.refundId}
                  onClick={() => setDetailId(refund.refundId)}
                  title={t("fm.view_details")}
                  className={`flex cursor-pointer select-none items-center gap-x-6 gap-y-2 px-5 py-4 transition-colors hover:bg-[#f7f5ef] ${
                    pending ? "shadow-[inset_4px_0_0_#f59e0b]" : ""
                  }`}
                >
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-6 gap-y-1 text-[13px]">
                    <span className="min-w-[92px] shrink-0 whitespace-nowrap font-mono font-bold text-slate-900">{refund.agreementNo || `#${refund.refundId}`}</span>
                    <span className="min-w-[150px] truncate font-semibold text-[#1c1b19]">{fixMojibake(refund.customerName) || "—"}</span>
                    <span className="flex w-[130px] shrink-0 items-center gap-1 whitespace-nowrap text-slate-600">
                      {refund.customerPhone ? (
                        <>
                          <Phone size={12} className="opacity-60" />
                          {refund.customerPhone}
                        </>
                      ) : (
                        <span className="italic text-slate-400">{t("fm.no_phone_number")}</span>
                      )}
                    </span>
                    <span className="w-[150px] shrink-0 whitespace-nowrap text-slate-600">{t("fm.created_249")} {refund.createdAt ? new Date(refund.createdAt).toLocaleDateString("vi-VN") : "—"}</span>
                  </div>
                  <div className="ml-auto flex shrink-0 items-center gap-2">
                    {pending && (
                      <span className="rounded-full border border-[#fedf89] bg-[#fef0c7] px-2.5 py-0.5 text-[11px] font-bold text-[#93370d]">{t("fm.needs_attention")}</span>
                    )}
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                        STATUS_BADGE[refund.status] || "bg-slate-50 text-slate-600 border border-slate-200"
                      }`}
                    >
                      {translateStatus(refund.status)}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setDetailId(refund.refundId);
                      }}
                      className="rounded-lg border border-[#d6d1c6] bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-[#f1f0ea]"
                    >
                      {t("fm.view_details_250")}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* BẢNG CHI TIẾT HOÀN CỌC (bấm vào một dòng) — gắn vào <body> để phủ cả màn hình */}
      {detailRefund &&
        createPortal(
          <div
            className="fixed inset-0 z-[1000] flex items-center justify-center bg-[#1c1b19]/55 p-4"
            onClick={(e) => e.target === e.currentTarget && setDetailId(null)}
            role="dialog"
            aria-modal="true"
            aria-label={`${t("fm.refundDetails")} ${detailRefund.agreementNo || detailRefund.refundId}`}
          >
            <div data-lenis-prevent className="relative max-h-[88vh] w-full max-w-3xl overflow-y-auto overscroll-contain rounded-2xl border border-[#d6d1c6] bg-[#fffefa] p-5 pt-12 shadow-2xl">
              <button
                type="button"
                onClick={() => setDetailId(null)}
                aria-label={t("fm.close")}
                className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full text-slate-500 transition hover:bg-[#f1f0ea] hover:text-slate-900"
              >
                <X size={18} />
              </button>
              {renderRefundDetail(detailRefund)}
            </div>
          </div>,
          document.body
        )}

      {/* Process Refund Payout Modal */}
      <ProcessRefundPayoutModal
        isOpen={payoutModalOpen}
        onClose={() => {
          setPayoutModalOpen(false);
          setSelectedRefundForPayout(null);
        }}
        refund={selectedRefundForPayout}
        onSuccess={handlePayoutSuccess}
        initialFile={selectedRefundForPayout ? attachedFiles[selectedRefundForPayout.refundId]?.file : null}
        initialPreviewUrl={selectedRefundForPayout ? attachedFiles[selectedRefundForPayout.refundId]?.previewUrl : ""}
        initialTxRef={selectedRefundForPayout ? drafts[selectedRefundForPayout.refundId]?.txRef || "" : ""}
        initialNotes={selectedRefundForPayout ? drafts[selectedRefundForPayout.refundId]?.reason || "" : ""}
      />

      {/* Image Preview Modal (nằm trên cả bảng chi tiết) */}
      {previewImageModal &&
        createPortal(
            <div
              className="fixed inset-0 z-[1100] flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs animate-in fade-in duration-150"
              onClick={() => setPreviewImageModal(null)}
            >
              <div
                className="relative max-w-2xl max-h-[85vh] bg-white rounded-xl p-3 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
                  <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <FileText size={15} className="text-blue-600" />
                    {t("common.proof_receipt_view", "Chứng từ chuyển khoản / Ủy nhiệm chi (UNC)")}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPreviewImageModal(null)}
                    className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
                  >
                    <X size={18} />
                  </button>
                </div>
                <div className="overflow-auto max-h-[70vh] flex justify-center">
                  <ProtectedImage
                    src={previewImageModal}
                    alt={t("fm.transfer_receipt")}
                    className="object-contain max-h-[70vh] w-auto rounded-lg"
                  />
                </div>
              </div>
            </div>,
          document.body
        )}
    </div>
  );
}
