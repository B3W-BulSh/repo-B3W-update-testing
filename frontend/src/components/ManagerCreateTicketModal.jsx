import { useRef, useEffect, useState } from "react";
import { X } from "lucide-react";
import { useModalDialog } from "../hooks/useModalDialog";
import { collectPages } from "../domain/usecases/managerInbox";
import core from "../api/managerCoreService";
import tickets from "../api/managerTicketService";

export default function CreateTicket({ facilityId, staff, t, close, done }) {
  const ref = useRef(null);
  useModalDialog(ref);
  const [list, set] = useState(null),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  useEffect(() => {
    collectPages((page) => core.getAgreements(facilityId, page))
      .then(set)
      .catch((e) => fail(e.message));
  }, [facilityId]);
  async function submit(e) {
    e.preventDefault();
    const { agreement, subject, description, category, priority, employee } =
      Object.fromEntries(new FormData(e.currentTarget));
    const a = list.find((x) => String(x.id) === agreement);
    if (!a || busy) return;
    fail("");
    wait(true);
    try {
      const result = await tickets.createTicket({
        facilityId: Number(facilityId),
        customerId: a.customerId,
        agreementId: a.id,
        storageUnitId: a.storageUnitId || null,
        subject: subject.trim(),
        description: description.trim(),
        category,
        priority,
        assignToEmployeeId: Number(employee) || null,
      });
      done(result);
    } catch (e) {
      fail(e.message);
      wait(false);
    }
  }
  return (
    <dialog
      ref={ref}
      data-lenis-prevent
      className="fm-handover-dialog ib-create"
      aria-labelledby="new-request"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div>
        <div className="fm-heading">
          <h2 id="new-request">
            {t("fm.action.new_support_ticket")}
          </h2>
          <button
            disabled={busy}
            aria-label={t("fm.action.close")}
            onClick={close}
          >
            <X size={19} />
          </button>
        </div>
        <form onSubmit={submit}>
          <label>
            {t("fm.action.agreement_and_customer")}
            <select name="agreement" required>
              <option value="">
                {!list
                  ? t("fm.action.loading_createticketmodal")
                  : list.length
                    ? t("fm.action.choose_agreement")
                    : t("fm.action.no_agreements")}
              </option>
              {list
                ?.filter((a) => a.customerId)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {[a.unitCode, a.customerName, a.agreementNo]
                      .filter(Boolean)
                      .join(" · ")}
                  </option>
                ))}
            </select>
          </label>
          <label>
            {t("fm.action.subject")}
            <input required name="subject" />
          </label>
          <div className="ib-pair">
            <label>
              {t("fm.action.category_createticketmodal")}
              <select name="category" defaultValue="unit">
                <option value="unit">
                  {t("fm.action.unit_or_facility_issue")}
                </option>
                <option value="access">
                  {t("fm.action.lock_access_or_security")}
                </option>
                <option value="stored_item">
                  {t("fm.action.stored_goods_damage_loss")}
                </option>
                <option value="payment">{t("fm.action.payment")}</option>
                <option value="maintenance">
                  {t("fm.action.maintenance_or_cleaning")}
                </option>
                <option value="other">{t("fm.action.other")}</option>
              </select>
            </label>
            <label>
              {t("fm.action.priority_createticketmodal")}
              <select name="priority">
                <option value="normal">{t("fm.action.normal")}</option>
                <option value="high">{t("fm.action.high_createticketmodal")}</option>
                <option value="urgent">{t("fm.action.urgent")}</option>
              </select>
            </label>
          </div>
          <label>
            {t("fm.action.description")}
            <textarea required name="description" rows={4} />
          </label>
          <label>
            {t("fm.action.assigned_to")}
            <select name="employee">
              <option value="">{t("fm.action.assign_later")}</option>
              {staff.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName}
                </option>
              ))}
            </select>
          </label>
          {error && <p role="alert">{error}</p>}
          <button className="ib-main" disabled={!list?.length || busy}>
            {t("fm.action.create_ticket")}
          </button>
        </form>
      </div>
    </dialog>
  );
}
