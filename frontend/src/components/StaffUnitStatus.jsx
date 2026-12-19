import { useLanguage } from "../context/LanguageContext";
import { useState } from "react";
import staffFacilityService from "../api/staffFacilityService";
import { useAuth } from "../context/AuthContext";

export default function StaffUnitStatus({ unit, onUpdated }) {
  const { t, lang } = useLanguage();
  const L = (vi, en) => (lang === "en" ? en : vi);
  const statusName = (status) => ({
    available: L("Trống", "Available"), cleaning: L("Dọn dẹp", "Cleaning"), maintenance: L("Bảo trì", "Maintenance"),
  })[status] ?? String(status).toUpperCase();
  const { user } = useAuth();
  const currentStatus = String(unit.physicalStatus || unit.status || "").toLowerCase();
  const isOccupiedOrReserved = currentStatus === "occupied" || currentStatus === "reserved";
  const isCleaning = currentStatus === "cleaning";
  const isMaintenance = currentStatus === "maintenance" || currentStatus === "under_maintenance" || currentStatus === "damaged";
  const isAvailable = currentStatus === "available" || (!isOccupiedOrReserved && !isCleaning && !isMaintenance);

  const [loadingAction, setLoadingAction] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Input state for transitions that require reasons
  const [promptTargetStatus, setPromptTargetStatus] = useState(null);
  const [reasonInput, setReasonInput] = useState("");

  // Parse task ownership lock info from unit.notes
  // Note format: [LOCKED_BY:{userId}:{userName}] {reason}
  const rawNotes = String(unit.notes || "").trim();
  let lockOwnerId = null;
  let lockOwnerName = "";
  let lockReason = rawNotes;

  if (rawNotes.startsWith("[LOCKED_BY:")) {
    const endBracket = rawNotes.indexOf("]");
    if (endBracket > 11) {
      const inner = rawNotes.slice(11, endBracket);
      const colonIdx = inner.indexOf(":");
      if (colonIdx >= 0) {
        lockOwnerId = inner.slice(0, colonIdx);
        lockOwnerName = inner.slice(colonIdx + 1);
      } else {
        lockOwnerId = inner;
      }
      lockReason = rawNotes.slice(endBracket + 1).trim();
    }
  }

  const currentUserId = user?.id || user?.userId || user?.employeeId;
  const isManager = Boolean(
    user?.role?.includes("manager") ||
    user?.role?.includes("admin") ||
    user?.roles?.some((r) => r.toLowerCase().includes("manager") || r.toLowerCase().includes("admin"))
  );

  const isOwner = Boolean(
    !lockOwnerId ||
    String(lockOwnerId) === String(currentUserId) ||
    isManager
  );

  async function executeStatusChange(nextStatus, reasonText = "") {
    const targetUnitId = unit.unitId || unit.id;
    const targetFacilityId = unit.facilityId;
    if (!targetFacilityId || !targetUnitId) {
      setError("Facility ID and Unit ID are required.");
      return;
    }

    setLoadingAction(nextStatus);
    setError("");
    setNotice("");

    try {
      await staffFacilityService.updatePhysicalStatus(targetFacilityId, targetUnitId, {
        physicalStatus: nextStatus,
        notes: reasonText,
        reason: reasonText,
      });

      const updatedNotes =
        nextStatus === "available"
          ? null
          : `[LOCKED_BY:${currentUserId}:${user?.fullName || "Staff"}] ${reasonText}`.trim();

      onUpdated?.({
        ...unit,
        status: nextStatus,
        physicalStatus: nextStatus,
        notes: updatedNotes,
      });

      setPromptTargetStatus(null);
      setReasonInput("");
      setNotice(lang === "en" ? `Unit status changed to ${statusName(nextStatus)}.` : `Đã chuyển trạng thái kho sang ${statusName(nextStatus)} thành công.`);
      setTimeout(() => setNotice(""), 4000);
    } catch (err) {
      setError(err?.message || L("Không thể cập nhật trạng thái kho.", "Could not update the unit status."));
    } finally {
      setLoadingAction(null);
    }
  }

  function handleInitiateTransition(targetStatus) {
    setError("");
    if (targetStatus === "available") {
      executeStatusChange("available", "");
    } else {
      setPromptTargetStatus(targetStatus);
      setReasonInput("");
    }
  }

  function handleConfirmPrompt(e) {
    e.preventDefault();
    if (!reasonInput.trim()) {
      setError(L("Vui lòng nhập lý do/ghi chú (bắt buộc).", "Please enter a reason (required)."));
      return;
    }
    executeStatusChange(promptTargetStatus, reasonInput.trim());
  }

  return (
    <div className="text-xs space-y-3">
      {/* Cảnh báo khi kho đang có khách thuê / giữ chỗ */}
      {isOccupiedOrReserved && (
        <div className="rounded-xl border border-amber-300 bg-amber-50/90 p-3.5 text-xs text-amber-950 space-y-1.5 shadow-2xs">
          <div className="flex items-center gap-1.5 font-bold text-amber-900">
            <span className="material-symbols-outlined text-[18px] text-amber-700">lock</span>
            <span>{currentStatus === "occupied" ? L("Kho đang được thuê", "This unit is occupied") : L("Kho đang được giữ chỗ", "This unit is reserved")}</span>
          </div>
          <p className="text-amber-800 leading-relaxed">
            {t("staff.unit_locked_flow", "Kho đang được thuê/giữ chỗ. Vui lòng xử lý qua luồng")} <strong>Check-in</strong> {L("hoặc", "or")} <strong>Move-out</strong>.
          </p>
        </div>
      )}

      {/* Hiển thị Task Ownership Lock khi kho đang Cleaning hoặc Maintenance */}
      {(isCleaning || isMaintenance) && (
        <div className={`rounded-xl border p-3.5 text-xs shadow-2xs space-y-1.5 ${
          isCleaning ? "border-amber-300 bg-amber-50/70" : "border-rose-300 bg-rose-50/70"
        }`}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-bold">
              <span className={`material-symbols-outlined text-[17px] ${isCleaning ? "text-amber-700" : "text-rose-700"}`}>
                lock
              </span>
              <span className={isCleaning ? "text-amber-950" : "text-rose-950"}>
                🔒 {L("Đang xử lý bởi", "Handled by")}: <strong>{lockOwnerName || L("Nhân viên vận hành", "Operations staff")}</strong>
              </span>
            </div>
            <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase ${
              isCleaning ? "bg-amber-200 text-amber-900" : "bg-rose-200 text-rose-900"
            }`}>
              {isCleaning ? L("Dọn dẹp", "Cleaning") : L("Bảo trì", "Maintenance")}
            </span>
          </div>

          <div className="text-slate-700 text-[11px] pt-1 border-t border-slate-200/60">
            <span className="font-semibold text-slate-800">{L("Lý do", "Reason")}:</span>{" "}
            <span>{lockReason || L("Đang bảo trì/vệ sinh theo phân công", "Assigned maintenance or cleaning in progress")}</span>
          </div>

          {/* Nếu người đang đăng nhập KHÔNG PHẢI là người giữ khóa */}
          {!isOwner && (
            <div className="mt-2 rounded-lg bg-rose-100/80 p-2 text-[11px] font-semibold text-rose-900 border border-rose-200">
              ⛔ {lang === "en"
                ? `You are not handling this unit and are not a manager. Only the staff member holding it (${lockOwnerName}) or the facility manager can update its status.`
                : `Bạn không phải là người đang phụ trách kho này (và không phải Quản lý). Chỉ người đang giữ khóa (${lockOwnerName}) hoặc Quản lý cơ sở mới có quyền cập nhật trạng thái.`}
            </div>
          )}
        </div>
      )}

      {/* Các nút chuyển tiếp trạng thái hợp lệ */}
      {!isOccupiedOrReserved && (
        <div>
          {/* TRƯỜNG HỢP 1: Kho đang Available -> Có thể chọn Cleaning hoặc Maintenance (bắt buộc nhập lý do) */}
          {isAvailable && (
            <div className="space-y-2">
              <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                {L("Thao tác chuyển trạng thái (Cần nhập lý do)", "Change status (reason required)")}
              </span>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={loadingAction != null}
                  onClick={() => handleInitiateTransition("cleaning")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 px-3.5 py-2 text-xs font-bold transition shadow-2xs cursor-pointer disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[16px] text-amber-700">cleaning_services</span>
                  <span>🧹 {L("Dọn dẹp ngắn hạn", "Short cleaning")}</span>
                </button>

                <button
                  type="button"
                  disabled={loadingAction != null}
                  onClick={() => handleInitiateTransition("maintenance")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-900 px-3.5 py-2 text-xs font-bold transition shadow-2xs cursor-pointer disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[16px] text-rose-700">build</span>
                  <span>🔧 {L("Sửa chữa/Bảo trì", "Repair / maintenance")}</span>
                </button>
              </div>
            </div>
          )}

          {/* TRƯỜNG HỢP 2: Kho đang Cleaning -> Người giữ khóa có thể: Hoàn tất dọn dẹp (Về Available) HOẶC Phát hiện hư hỏng (Chuyển sang Maintenance) */}
          {isCleaning && isOwner && (
            <div className="space-y-2">
              <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                {L("Bước tiếp theo của người phụ trách", "Next step for the assignee")}:
              </span>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={loadingAction != null}
                  onClick={() => handleInitiateTransition("available")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 text-xs font-bold transition shadow-2xs cursor-pointer disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[16px]">check_circle</span>
                  <span>✅ {L("Hoàn tất dọn dẹp (về Trống)", "Cleaning done (back to Available)")}</span>
                </button>

                <button
                  type="button"
                  disabled={loadingAction != null}
                  onClick={() => handleInitiateTransition("maintenance")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-900 px-3.5 py-2 text-xs font-bold transition shadow-2xs cursor-pointer disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[16px] text-rose-700">build</span>
                  <span>🔧 {L("Phát hiện hư hỏng (chuyển sang Bảo trì)", "Damage found (move to Maintenance)")}</span>
                </button>
              </div>
            </div>
          )}

          {/* TRƯỜNG HỢP 3: Kho đang Maintenance -> Người giữ khóa có thể: Hoàn tất bảo trì (Về Available) HOẶC Chuyển sang Dọn dẹp (Cleaning) */}
          {isMaintenance && isOwner && (
            <div className="space-y-2">
              <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                {L("Bước tiếp theo của người phụ trách", "Next step for the assignee")}:
              </span>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={loadingAction != null}
                  onClick={() => handleInitiateTransition("available")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 text-xs font-bold transition shadow-2xs cursor-pointer disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[16px]">check_circle</span>
                  <span>✅ {L("Hoàn tất bảo trì (về Trống)", "Maintenance done (back to Available)")}</span>
                </button>

                <button
                  type="button"
                  disabled={loadingAction != null}
                  onClick={() => handleInitiateTransition("cleaning")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 px-3.5 py-2 text-xs font-bold transition shadow-2xs cursor-pointer disabled:opacity-50"
                >
                  <span className="material-symbols-outlined text-[16px] text-amber-700">cleaning_services</span>
                  <span>🧹 {L("Chuyển sang Dọn dẹp", "Move to Cleaning")}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Form nhập lý do / ghi chú bắt buộc trước khi chuyển trạng thái */}
      {promptTargetStatus && (
        <form onSubmit={handleConfirmPrompt} className="mt-3 rounded-xl border border-blue-200 bg-blue-50/50 p-3.5 space-y-2.5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="font-bold text-blue-950 text-xs flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[16px] text-blue-600">edit_note</span>
              <span>
                {lang === "en" ? `Reason for moving to ${statusName(promptTargetStatus)} (required):` : `Nhập lý do chuyển sang ${statusName(promptTargetStatus)} (bắt buộc):`}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setPromptTargetStatus(null)}
              className="text-slate-400 hover:text-slate-600 text-xs cursor-pointer"
            >
              ✕ {L("Hủy", "Cancel")}
            </button>
          </div>

          <textarea
            required
            rows={2}
            value={reasonInput}
            onChange={(e) => setReasonInput(e.target.value)}
            placeholder={
              promptTargetStatus === "cleaning"
                ? L("VD: Sàn nhà bị bụi bẩn, có rác thải cần quét dọn...", "e.g. Dusty floor and rubbish to clear...")
                : L("VD: Cửa cuốn bị kẹt, đèn chiếu sáng bị cháy cần thay...", "e.g. Roller door stuck, light bulb needs replacing...")
            }
            className="w-full rounded-lg border border-slate-300 bg-white p-2 text-xs text-slate-800 outline-none focus:border-blue-500 shadow-2xs"
          />

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setPromptTargetStatus(null)}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
            >
              {L("Hủy bỏ", "Cancel")}
            </button>
            <button
              type="submit"
              disabled={loadingAction != null || !reasonInput.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 text-white hover:bg-zinc-800 px-4 py-1.5 text-xs font-bold text-white shadow-2xs transition cursor-pointer disabled:opacity-50"
            >
              <span>{loadingAction ? L("Đang lưu...", "Saving...") : L("Xác nhận & Giữ khóa", "Confirm and keep the unit")}</span>
            </button>
          </div>
        </form>
      )}

      {error && (
        <p role="alert" className="rounded-lg bg-rose-50 p-2.5 text-[11px] font-semibold text-rose-800 border border-rose-200">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-lg bg-emerald-50 p-2.5 text-[11px] font-semibold text-emerald-800 border border-emerald-200">
          {notice}
        </p>
      )}
    </div>
  );
}
