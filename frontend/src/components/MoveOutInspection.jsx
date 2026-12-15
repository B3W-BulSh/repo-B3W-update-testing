import { useLanguage } from "../context/LanguageContext";
import { useState, useEffect } from "react";
import InspectionFormModal from "./InspectionFormModal";
import { useAuth } from "../context/AuthContext";
import STORAGE_KEYS from "../constants/storageKeys";
import staffRentalApi from "../services/api/staffRentalApi";
import MediaUpload from "./MediaUpload";
import { openProtectedFile } from "./ProtectedImage";

export default function MoveOutInspection({ moveOut, onCompleted }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const [result, setResult] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [lockInfo, setLockInfo] = useState(null);
  const [cashPaying, setCashPaying] = useState(false);
  const [cashPaid, setCashPaid] = useState(false);
  const [confirmingCash, setConfirmingCash] = useState(false);
  const [cashError, setCashError] = useState("");
  // Optional photo of the signed cash receipt, stored with the payout audit log (#177).
  const [cashProof, setCashProof] = useState(null);
  const [cashProofUploading, setCashProofUploading] = useState(false);

  const lockKey = STORAGE_KEYS.getMoveOutLockKey(moveOut.id);
  const currentUserId = user?.id || user?.userId || user?.employeeId;
  const currentUserName = user?.fullName || user?.name || `Staff #${currentUserId || "Ops"}`;
  const isManager = Boolean(
    user?.role?.includes("manager") ||
    user?.role?.includes("admin") ||
    user?.roles?.some((r) => r.toLowerCase().includes("manager") || r.toLowerCase().includes("admin"))
  );

  useEffect(() => {
    try {
      const raw = localStorage.getItem(lockKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Date.now() - parsed.timestamp < 30 * 60 * 1000) {
          setLockInfo(parsed);
        } else {
          localStorage.removeItem(lockKey);
        }
      }
    } catch {
      // Ignore
    }
  }, [lockKey, modalOpen]);

  function handleOpenModal() {
    const lock = {
      userId: currentUserId,
      userName: currentUserName,
      timestamp: Date.now(),
    };
    try {
      localStorage.setItem(lockKey, JSON.stringify(lock));
      setLockInfo(lock);
    } catch {
      // Ignore
    }
    setModalOpen(true);
  }

  function handleCloseModal() {
    setModalOpen(false);
  }

  const handleConfirmCash = async () => {
    setCashPaying(true);
    setCashError("");
    try {
      const refundId = moveOut.refundId || moveOut.id;
      await staffRentalApi.counterCashPayout(refundId, {
        notes: "Nhân viên xác nhận chi trả tiền mặt tại quầy cho khách hàng.",
        ...(cashProof?.url ? { proofImageUrl: cashProof.url } : {}),
      });
      setCashPaid(true);
      setConfirmingCash(false);
      onCompleted?.(moveOut.id, { payoutStatus: "completed" });
    } catch (err) {
      setCashError(err?.message || "Không thể xác nhận chi trả tiền mặt tại quầy.");
    } finally {
      setCashPaying(false);
    }
  };

  const isLockedByOther = Boolean(
    lockInfo &&
    currentUserId &&
    String(lockInfo.userId) !== String(currentUserId) &&
    !isManager
  );

  // Khi vừa nghiệm thu xong trong phiên
  if (result) {
    const isCash = moveOut.refundMethod === "cash" || moveOut.payoutMethod === "cash";
    const refundAmt = Number(result.refundAmount || 0);
    const extraPenaltyAmt = Number(result.extraPenalty || 0);

    return (
      <div role="status" className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-950 space-y-2 shadow-2xs">
        <div className="flex items-center gap-1.5 font-bold text-emerald-800 text-xs">
          <span className="material-symbols-outlined text-emerald-600 text-[18px]">check_circle</span>
          <span>{t("staff_inspections.completed_notice", "Đã hoàn tất nghiệm thu trả kho")}</span>
        </div>
        {result.totalDamageCharges > 0 && (
          <p className="text-slate-600 text-[11px]">
            Khấu trừ hư hại: <strong className="text-slate-800">{Number(result.totalDamageCharges || 0).toLocaleString("vi-VN")} đ</strong>
          </p>
        )}
        {extraPenaltyAmt > 0 ? (
          <div className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 border border-amber-300 px-2.5 py-1.5 text-[11px] font-semibold text-amber-800">
            <span className="material-symbols-outlined text-[15px] text-amber-600">receipt_long</span>
            <span>Đã xuất hóa đơn phạt bổ sung ({extraPenaltyAmt.toLocaleString("vi-VN")} đ) — Chờ khách hàng thanh toán</span>
          </div>
        ) : refundAmt > 0 ? (
          isCash ? (
            cashPaid ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-100 border border-emerald-300 px-3 py-1.5 text-xs font-semibold text-emerald-800">
                <span className="material-symbols-outlined text-[16px] text-emerald-600">payments</span>
                <span>Đã chi trả tiền mặt tại quầy</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 border border-amber-300 px-3 py-1.5 text-xs font-semibold text-amber-800">
                <span className="material-symbols-outlined text-[16px] text-amber-600">hourglass_top</span>
                <span>Chờ FM duyệt hoàn tiền mặt</span>
              </span>
            )
          ) : (
            <div className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 border border-blue-200 px-2.5 py-1 text-[11px] font-semibold text-blue-700">
              <span className="material-symbols-outlined text-[14px] text-blue-600">schedule</span>
              <span>Đang chờ Quản lý chuyển khoản hoàn cọc{refundAmt ? ` (${Number(refundAmt).toLocaleString("vi-VN")} đ)` : ""}</span>
            </div>
          )
        ) : (
          <span className="text-[11px] text-slate-500 font-medium">Đã tất toán (Không hoàn cọc)</span>
        )}
      </div>
    );
  }

  // Đơn đã nghiệm thu nhưng phát sinh nợ vượt cọc -> chờ khách đóng phạt
  if (moveOut.status === "checkout_pending") {
    const penaltyAmt = Number(moveOut.extraPenaltyAmount || 0);
    return (
      <div className="mt-3">
        <div className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 border border-amber-300 px-3 py-1.5 text-xs font-semibold text-amber-800">
          <span className="material-symbols-outlined text-[16px] text-amber-600">receipt_long</span>
          <span>
            Đã nghiệm thu — Chờ khách hàng thanh toán hóa đơn phạt
            {penaltyAmt > 0 ? ` (${penaltyAmt.toLocaleString("vi-VN")} đ)` : ""}
          </span>
        </div>
      </div>
    );
  }

  // Đơn đã nghiệm thu hoàn tất từ trước
  if (moveOut.status === "completed") {
    const isCash = moveOut.refundMethod === "cash" || moveOut.payoutMethod === "cash";
    const refundAmt = Number(moveOut.refundAmount ?? moveOut.depositAmount ?? 0);
    const isAlreadyPaid = Boolean(cashPaid || moveOut.payoutStatus === "completed" || moveOut.refundedAt);
    const isApprovedForCashPayout =
      moveOut.payoutStatus === "approved" || moveOut.payoutStatus === "pending_counter_payout";

    if (refundAmt <= 0) {
      return (
        <div className="mt-3">
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-50 border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600">
            <span className="material-symbols-outlined text-[16px] text-slate-400">task_alt</span>
            <span>Đã hoàn tất nghiệm thu (Không hoàn cọc)</span>
          </span>
        </div>
      );
    }

    return (
      <div className="mt-3">
        {isCash ? (
          isAlreadyPaid ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-800">
              <span className="material-symbols-outlined text-[16px] text-emerald-600">payments</span>
              <span>Đã chi trả tiền mặt tại quầy</span>
            </span>
          ) : isApprovedForCashPayout ? (
            confirmingCash ? (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 space-y-2">
                <p className="font-semibold">
                  Xác nhận đã chi {refundAmt.toLocaleString("vi-VN")} đ tiền mặt cho khách?
                </p>
                <div className="space-y-1">
                  <p className="text-[11px] text-amber-900">Ảnh biên nhận chi tiền có chữ ký của khách (không bắt buộc)</p>
                  {cashProof ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openProtectedFile(cashProof.url)}
                        className="max-w-[220px] truncate font-semibold underline text-left"
                      >
                        {cashProof.name}
                      </button>
                      <button
                        type="button"
                        disabled={cashPaying}
                        onClick={() => setCashProof(null)}
                        className="text-[11px] font-semibold text-red-700 hover:underline disabled:opacity-50"
                      >
                        Xóa ảnh
                      </button>
                    </div>
                  ) : (
                    <MediaUpload
                      label="Tải ảnh biên nhận"
                      accept="image/*"
                      disabled={cashPaying}
                      onUploadingChange={setCashProofUploading}
                      onUploaded={(uploaded) => {
                        const url = uploaded?.url || (typeof uploaded === "string" ? uploaded : null);
                        if (url) setCashProof({ url, name: uploaded?.originalName || uploaded?.fileName || "Ảnh biên nhận" });
                      }}
                    />
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={cashPaying || cashProofUploading}
                    onClick={handleConfirmCash}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
                  >
                    <span className="material-symbols-outlined text-[15px]">payments</span>
                    <span>{cashPaying ? "Đang xử lý..." : "Xác nhận chi tiền"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={cashPaying}
                    onClick={() => { setConfirmingCash(false); setCashProof(null); }}
                    className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                  >
                    Hủy
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={cashPaying}
                onClick={() => setConfirmingCash(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-emerald-700 cursor-pointer disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-[16px]">payments</span>
                <span>Xác nhận trả tiền mặt tại quầy</span>
              </button>
            )
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-amber-50 border border-amber-300 px-3 py-1.5 text-xs font-semibold text-amber-800">
              <span className="material-symbols-outlined text-[16px] text-amber-600">hourglass_top</span>
              <span>Chờ FM duyệt hoàn tiền mặt</span>
            </span>
          )
        ) : isAlreadyPaid ? (
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-800">
            <span className="material-symbols-outlined text-[16px] text-emerald-600">check_circle</span>
            <span>
              Đã hoàn tất chuyển khoản hoàn cọc{refundAmt > 0 ? ` (${Number(refundAmt).toLocaleString("vi-VN")} đ)` : ""}
            </span>
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 rounded-lg bg-blue-50 border border-blue-200 px-3 py-1.5 text-xs font-semibold text-blue-800">
            <span className="material-symbols-outlined text-[16px] text-blue-600">schedule</span>
            <span>
              Đang chờ Quản lý chuyển khoản hoàn cọc{refundAmt > 0 ? ` (${Number(refundAmt).toLocaleString("vi-VN")} đ)` : ""}
            </span>
          </span>
        )}
        {cashError && (
          <p role="alert" className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs text-red-700">
            {cashError}
          </p>
        )}
      </div>
    );
  }

  if (moveOut.status === "cancelled") return null;

  return (
    <div className="mt-3 space-y-2">
      {isLockedByOther ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
          <div className="flex items-center gap-1.5 font-bold mb-0.5">
            <span className="material-symbols-outlined text-[15px] text-amber-700">lock</span>
            <span>Đang kiểm tra bởi: {lockInfo.userName}</span>
          </div>
          <p className="text-[11px] text-amber-800">
            {t("staff.already_claimed", "Đơn này đã được nhân viên khác nhận xử lý.")}
          </p>
        </div>
      ) : (
        <button
          type="button"
          onClick={handleOpenModal}
          className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-zinc-800 cursor-pointer"
        >
          <span className="material-symbols-outlined text-[16px]">fact_check</span>
          <span>{lockInfo ? "Tiếp tục kiểm tra trả kho" : "Kiểm tra & Nghiệm thu kho"}</span>
        </button>
      )}

      {modalOpen && (
        <InspectionFormModal
          inspection={moveOut}
          isOpen={modalOpen}
          onClose={handleCloseModal}
          onSuccess={(data) => {
            try {
              localStorage.removeItem(lockKey);
            } catch {
              // Ignore
            }
            setResult({
              inspectionId: data.id || "M-" + Date.now(),
              totalDamageCharges: data.damageCost || 0,
              refundAmount: data.refundAmount,
              extraPenalty: data.extraPenalty || 0,
              unitStatus: data.hasDamage ? "under_maintenance" : "available",
            });
            if (onCompleted) {
              const extraPen = Number(data.extraPenalty || 0);
              onCompleted(moveOut.id, {
                status: extraPen > 0 ? "checkout_pending" : "completed",
                payoutStatus: extraPen > 0 ? "pending_customer_payment" : "pending_manager_transfer",
                refundAmount: data.refundAmount,
                extraPenaltyAmount: extraPen,
              });
            }
          }}
        />
      )}
    </div>
  );
}
