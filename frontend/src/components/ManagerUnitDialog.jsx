import { useLanguage } from "../context/LanguageContext";
import { useStorageNames } from "../hooks/useStorageNames";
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
    {match?.reservationCode && <Link to={"/manager/reservations?q=" + encodeURIComponent(match.reservationCode)}>{t("fm.action.view_reservation")}</Link>}
    {match?.reservationId && <Link to={"/manager/reservations?reservation=" + match.reservationId}>{t("fm.action.view_handover")}</Link>}
    {match?.agreementId && <Link to={"/manager/agreements/" + match.agreementId}>{t("fm.action.view_agreement")}</Link>}
    {agreement && <Link to={"/manager/agreements?q=" + q}>{t("fm.action.rental_history")}</Link>}
    {maintenance && <Link to={"/manager/tickets?q=" + q}>{t("fm.action.find_unit_tickets")}</Link>}
    {match?.failed && <small role="status">{t("fm.action.related_records_unavailable")}</small>}
  </div>;
}

export default function ManagerUnitDialog({ unit, lang, status, close, saved }) {
  const { t } = useLanguage();
  const names = useStorageNames();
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
    ? t("fm.action.finish_maintenance")
    : t("fm.action.start_maintenance");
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
      if (!result?.url) throw new Error(t("fm.action.upload_failed"));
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
      setError(err.message || t("fm.action.unable_to_save_changes"));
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
            <small>{names.unitType(unit.unitTypeName)}</small>
            <h2 id="unit-code">{unit.unitCode}</h2>
          </div>
          <button type="button" disabled={busy} aria-label={t("fm.action.close")} onClick={close}>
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
                  <small>{t("fm.action.status")}</small>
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
                        ? t("fm.action.unit_already_allocated")
                        : t("fm.action.managed_by_the_system")}
                    </small>
                  )}
                </div>
                <div>
                  <small>{t("fm.action.assigned_staff")}</small>
                  {rental ? (
                    <>
                      <strong>{rental.ownerName || t("fm.action.unassigned")}</strong>
                      <button type="button" onClick={() => setMode("owner")}>
                        <UserRoundCog size={16} />
                        {t("fm.action.change_assignee")}
                      </button>
                    </>
                  ) : (
                    <strong>{t("fm.action.available_after_check_in")}</strong>
                  )}
                </div>
              </div>
            </div>
            <dl>
              {[
                [
                  t("fm.action.monthly_rate"),
                  unit.monthlyRate == null ? "—" : formatVnd(unit.monthlyRate),
                ],
                [t("fm.action.area"), unit.areaM2 != null && unit.areaM2 + " m²"],
                [t("fm.action.tenant"), rental?.customerName],
                [t("fm.action.phone"), rental?.customerPhone],
                [
                  t("fm.action.rental_period"),
                  rental && date(rental.startDate) + " – " + date(rental.endDate),
                ],
                [t("fm.action.agreement"), rental?.agreementNo],
                [t("fm.action.next_booking"), date(unit.nextReservation)],
                [t("fm.action.notes"), unit.notes],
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
                {t("fm.action.edit_image_and_notes")}
              </button>
            </footer>
          </>
        ) : (
          <form onSubmit={save}>
            {editing ? (
              <>
                <img src={image || sample} alt={unit.unitCode} referrerPolicy="no-referrer" />
                <label>
                  {t("fm.action.unit_image")}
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
                    {t("fm.action.upload")}
                  </button>
                  {image && (
                    <button type="button" disabled={busy} onClick={() => setImage("")}>
                      {t("fm.action.remove")}
                    </button>
                  )}
                </div>
                <label>
                  {t("fm.action.notes")}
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
                  {t("fm.action.changes_apply_only_to_this_rental_the_handover_record")}
                </p>
                <label>
                  {t("fm.action.assigned_staff")}
                  <select value={owner} disabled={!staff || busy} onChange={(e) => setOwner(e.target.value)}>
                    <option value="">
                      {t("fm.action.use_check_in_staff")}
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
                    {t("fm.action.reason_10_500_characters")}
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
                {t("fm.action.cancel")}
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
                {editing ? t("fm.action.save_changes") : t("fm.action.confirm")}
              </button>
            </footer>
          </form>
        )}
      </div>
    </dialog>
  );
}
