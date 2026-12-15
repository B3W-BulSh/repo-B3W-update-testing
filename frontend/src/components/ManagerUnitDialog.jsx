import { Link } from "react-router-dom";
import { useEffect, useRef, useState } from "react";
import { Pencil, Upload, Wrench, X, UserRoundCog, LockKeyhole } from "lucide-react";
import { useModalDialog } from "../hooks/useModalDialog";
import managerService from "../api/managerCoreService";
import mediaService from "../api/mediaService";
import { formatVnd } from "../lib/utils";
import { rentalModelCode } from "../domain/usecases/rentalModelCode";
import { models } from "./rentalModels";

const date = (value) => value?.slice(0, 10).split("-").reverse().join("/");

function UnitLinks({ unit, t }) {
  const [match, setMatch] = useState(null);
  const agreement = unit.currentRental?.agreementNo;
  const reserved = unit.physicalStatus === "reserved";
  const maintenance = unit.physicalStatus === "maintenance";
  useEffect(() => {
    let current = true;
    async function resolve() {
      if (agreement) {
        const page = await managerService.getAgreements(unit.facilityId, { search: agreement });
        const row = page?.items?.find(a => a.agreementNo === agreement && a.storageUnitId === unit.id);
        if (current && row?.id) setMatch({ agreementId: row.id });
      } else if (reserved) {
        const data = await managerService.getFacilityCheckIns(unit.facilityId, { status: "confirmed" });
        const rows = (Array.isArray(data) ? data : data?.items || []).filter(r =>
          r.assignedUnitId === unit.id && (!unit.nextReservation || r.startDate === unit.nextReservation));
        if (current && rows.length === 1) setMatch(rows[0]);
      }
    }
    resolve().catch(() => { if (current) setMatch({ failed: true }); });
    return () => { current = false; };
  }, [unit.id, unit.facilityId, unit.nextReservation, agreement, reserved]);
  if (!agreement && !reserved && !maintenance) return null;
  const q = encodeURIComponent(unit.unitCode);
  return <div className="unit-links">
    {match?.reservationCode && <Link to={"/manager/reservations?q=" + encodeURIComponent(match.reservationCode)}>{t("Xem đơn đặt kho","View reservation")}</Link>}
    {match?.reservationId && <Link to={"/manager/dashboard/handovers?reservation=" + match.reservationId}>{t("Xem bàn giao","View handover")}</Link>}
    {match?.agreementId && <Link to={"/manager/agreements/" + match.agreementId}>{t("Xem hợp đồng","View agreement")}</Link>}
    {agreement && <Link to={"/manager/agreements?q=" + q}>{t("Lịch sử thuê","Rental history")}</Link>}
    {maintenance && <Link to={"/manager/tickets?q=" + q}>{t("Tìm sự cố theo mã ô","Find unit tickets")}</Link>}
    {match?.failed && <small role="status">{t("Chưa tải được hồ sơ liên quan.","Related records unavailable.")}</small>}
  </div>;
}

export default function ManagerUnitDialog({ unit, lang, status, close, saved }) {
  const t = (vi, en) => (lang === "vi" ? vi : en);
  const dialog = useRef(null);
  const upload = useRef(null);
  useModalDialog(dialog);
  const rental = unit.currentRental;
  const initialOwner = String(rental?.responsibleEmployeeId ?? "");
  const [owner, setOwner] = useState(initialOwner);
  const [staff, setStaff] = useState(null);
  const [mode, setMode] = useState("info");
  const [notes, setNotes] = useState(unit.notes || "");
  const [image, setImage] = useState(unit.imageUrl || "");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const editing = mode === "edit";
  const assigning = mode === "owner";
  const maintenance = unit.physicalStatus === "maintenance";
  const action = maintenance
    ? t("Kết thúc bảo trì", "Finish maintenance")
    : t("Đưa vào bảo trì", "Start maintenance");
  const canChange = !unit.hasAllocation && (maintenance || unit.physicalStatus === "available");
  const sample = models[rentalModelCode(unit)].image;

  useEffect(() => {
    if (!assigning || !rental) return;
    let active = true;
    managerService
      .getStaff(unit.facilityId)
      .then((result) => {
        if (active)
          setStaff(
            (result?.items ?? result ?? []).filter(
              (person) => person.employmentStatus === "active" && person.assignmentRole === "facility_staff",
            ),
          );
      })
      .catch((err) => {
        if (active)
          setError(err.message || (lang === "vi" ? "Không tải được nhân viên." : "Unable to load staff."));
      });
    return () => {
      active = false;
    };
  }, [assigning, rental, unit.facilityId, lang]);

  useEffect(() => {
    dialog.current.scrollTop = 0;
  }, [mode]);

  async function uploadImage(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = "";
    setBusy(true);
    setError("");
    try {
      const result = await mediaService.uploadImage(file);
      if (!result?.url) throw new Error(t("Ảnh chưa được tải lên.", "Upload failed."));
      setImage(result.url);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function save(event) {
    event.preventDefault();
    if (busy || mode === "info") return;
    let changes;
    if (assigning) {
      if (!rental || !staff || owner === initialOwner) return;
      changes = { allocationId: rental.allocationId, responsibleEmployeeId: owner ? Number(owner) : null };
    } else if (editing) {
      changes = { notes: notes.trim(), imageUrl: image.trim() };
    } else {
      if (!canChange || (!maintenance && reason.trim().length < 10)) return;
      changes = maintenance
        ? { physicalStatus: "available" }
        : { physicalStatus: "maintenance", maintenanceReason: reason.trim() };
    }
    setBusy(true);
    setError("");
    try {
      await managerService.updateUnit(unit.id, changes);
      saved();
    } catch (err) {
      setError(err.message || t("Không lưu được thay đổi.", "Unable to save changes."));
      setBusy(false);
    }
  }

  return (
    <dialog
      ref={dialog}
      className="unit-info"
      data-lenis-prevent
      aria-labelledby="unit-code"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
      onClick={(e) => {
        if (e.target === dialog.current && !busy) close();
      }}
    >
      <div>
        <header>
          <div>
            <small>{unit.unitTypeName}</small>
            <h2 id="unit-code">{unit.unitCode}</h2>
          </div>
          <button type="button" disabled={busy} aria-label={t("Đóng", "Close")} onClick={close}>
            <X size={19} />
          </button>
        </header>
        {mode === "info" ? (
          <>
            <div className="unit-overview">
              <img
                src={unit.imageUrl || sample}
                alt={unit.unitCode}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  if (e.target.getAttribute("src") !== sample) e.target.src = sample;
                }}
              />
              <div className="unit-operations">
                <div>
                  <small>{t("Trạng thái", "Status")}</small>
                  <strong className="unit-current-status">{status}</strong>
                  {canChange ? (
                    <button type="button" onClick={() => setMode("status")}>
                      <Wrench size={15} />
                      {action}
                    </button>
                  ) : (
                    <small className="unit-lock">
                      <LockKeyhole size={13} />
                      {unit.hasAllocation && unit.physicalStatus === "available"
                        ? t("Ô đã được phân bổ", "Unit already allocated")
                        : t("Hệ thống quản lý trạng thái này", "Managed by the system")}
                    </small>
                  )}
                </div>
                <div>
                  <small>{t("Người phụ trách", "Assigned staff")}</small>
                  {rental ? (
                    <>
                      <strong>{rental.ownerName || t("Chưa phân công", "Unassigned")}</strong>
                      <button type="button" onClick={() => setMode("owner")}>
                        <UserRoundCog size={16} />
                        {t("Đổi người phụ trách", "Change assignee")}
                      </button>
                    </>
                  ) : (
                    <strong>{t("Cập nhật sau khi nhận kho", "Available after check-in")}</strong>
                  )}
                </div>
              </div>
            </div>
            <dl>
              {[
                [
                  t("Giá / tháng", "Monthly rate"),
                  unit.monthlyRate == null ? "—" : formatVnd(unit.monthlyRate),
                ],
                [t("Diện tích", "Area"), unit.areaM2 != null && unit.areaM2 + " m²"],
                [t("Người thuê", "Tenant"), rental?.customerName],
                [t("Điện thoại", "Phone"), rental?.customerPhone],
                [
                  t("Thời gian thuê", "Rental period"),
                  rental && date(rental.startDate) + " – " + date(rental.endDate),
                ],
                [t("Hợp đồng", "Agreement"), rental?.agreementNo],
                [t("Đặt tiếp theo", "Next booking"), date(unit.nextReservation)],
                [t("Ghi chú", "Notes"), unit.notes],
              ].map(([name, value]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{value || "—"}</dd>
                </div>
              ))}
            </dl>
            <UnitLinks unit={unit} t={t} />
            {maintenance && unit.maintenanceReason && <p>{unit.maintenanceReason}</p>}
            <footer>
              <button type="button" className="unit-primary" onClick={() => setMode("edit")}>
                <Pencil size={15} />
                {t("Sửa ảnh và ghi chú", "Edit image and notes")}
              </button>
            </footer>
          </>
        ) : (
          <form onSubmit={save}>
            {editing ? (
              <>
                <img src={image || sample} alt={unit.unitCode} referrerPolicy="no-referrer" />
                <label>
                  {t("Hình ảnh ô kho", "Unit image")}
                  <input
                    value={image}
                    maxLength={1000}
                    placeholder="https://…"
                    onChange={(e) => setImage(e.target.value)}
                  />
                </label>
                <input type="file" hidden accept="image/*" ref={upload} onChange={uploadImage} />
                <div className="unit-tools">
                  <button type="button" disabled={busy} onClick={() => upload.current.click()}>
                    <Upload size={15} />
                    {t("Tải ảnh", "Upload")}
                  </button>
                  {image && (
                    <button type="button" disabled={busy} onClick={() => setImage("")}>
                      {t("Gỡ ảnh", "Remove")}
                    </button>
                  )}
                </div>
                <label>
                  {t("Ghi chú", "Notes")}
                  <textarea
                    rows={3}
                    maxLength={255}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </label>
              </>
            ) : assigning && rental ? (
              <>
                <p>
                  {t(
                    "Thay đổi chỉ áp dụng cho lượt thuê này. Biên bản bàn giao được giữ nguyên.",
                    "Changes apply only to this rental. The handover record stays unchanged.",
                  )}
                </p>
                <label>
                  {t("Người phụ trách", "Assigned staff")}
                  <select value={owner} disabled={!staff || busy} onChange={(e) => setOwner(e.target.value)}>
                    <option value="">
                      {t("Theo người nhận check-in", "Use check-in staff")}
                      {!initialOwner && rental.ownerName ? " · " + rental.ownerName : ""}
                    </option>
                    {initialOwner && !staff?.some((s) => String(s.employeeId) === initialOwner) && (
                      <option disabled value={initialOwner}>
                        {rental.ownerName || initialOwner}
                      </option>
                    )}
                    {staff?.map((s) => (
                      <option key={s.employeeId} value={s.employeeId}>
                        {s.fullName} · {s.employeeCode}
                      </option>
                    ))}
                  </select>
                </label>
              </>
            ) : (
              <>
                <h3>{action}</h3>
                {!maintenance && (
                  <label>
                    {t("Lý do bảo trì (10–500 ký tự)", "Reason (10–500 characters)")}
                    <textarea
                      required
                      minLength={10}
                      maxLength={500}
                      rows={4}
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                    />
                  </label>
                )}
              </>
            )}
            {error && <p role="alert">{error}</p>}
            <footer>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setMode("info");
                  setError("");
                  setImage(unit.imageUrl || "");
                  setNotes(unit.notes || "");
                  setOwner(initialOwner);
                  setReason("");
                  setStaff(null);
                }}
              >
                {t("Hủy", "Cancel")}
              </button>
              <button
                className="unit-primary"
                type="submit"
                disabled={
                  busy ||
                  (assigning && (!staff || owner === initialOwner)) ||
                  (mode === "status" && !maintenance && reason.trim().length < 10)
                }
              >
                {editing ? t("Lưu thay đổi", "Save changes") : t("Xác nhận", "Confirm")}
              </button>
            </footer>
          </form>
        )}
      </div>
    </dialog>
  );
}
