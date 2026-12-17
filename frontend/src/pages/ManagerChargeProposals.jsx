import { useState } from "react";
import { ClipboardCheck } from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import { useManagerAlerts } from "../context/managerAlertData";
import ManagerPageHeader from "../components/ManagerPageHeader";
import managerService from "../api/managerCoreService";
import { DECISION_STATUS } from "../constants/managerConstants";
import "../styles/manager-charges.css";

const { PENDING, APPROVED, REJECTED } = DECISION_STATUS;
const filters = ["all", PENDING, APPROVED, REJECTED];

export default function ManagerChargeProposals() {
  const { t, lang, formatCurrency } = useLanguage();
  const { state, loading, updatedAt, load } = useManagerAlerts();
  const [filter, setFilter] = useState("all");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [notes, setNotes] = useState({});
  const en = lang === "en";
  const timestamp = new Intl.DateTimeFormat(en ? "en-GB" : "vi-VN", {
    dateStyle: "short", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh",
  });
  const rows = state.charges;
  const visible = filter === "all" ? rows : rows.filter(p => p.status === filter);

  async function decide(id, decision) {
    setBusy(true);
    setFeedback(null);
    try {
      const result = await managerService.decideChargeProposal(id, {
        decision, reason: notes[id]?.trim() || undefined,
      });
      setFeedback({ decision, invoice: result?.generatedInvoiceNo });
      await load();
    } catch {
      setFeedback({ error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fm-dashboard fm-layout fm-charges">
      <ManagerPageHeader title={t("fm.charges.title")} en={en} updatedAt={updatedAt}
        loading={loading || busy} refresh={() => { setFeedback(null); load(); }} />
      <section className="fm-attention" aria-busy={loading || busy}>
        <div className="fm-filters" role="group" aria-label={t("fm.charges.filter")}>
          {filters.map(key => (
            <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>
              {t("fm.action." + key)}
              <span>{key === "all" ? rows.length : rows.filter(p => p.status === key).length}</span>
            </button>
          ))}
        </div>
        {feedback && (
          <p role={feedback.error ? "alert" : "status"}>
            {feedback.error ? t("fm.charges.error") : t("fm.charges." + feedback.decision)}
            {feedback.invoice && " " + t("fm.charges.invoice") + " " + feedback.invoice}
          </p>
        )}
        {loading && !updatedAt ? <p role="status">{t("common.loading")}</p>
          : state.unavailable?.charges ? <p role="alert">{t("fm.charges.loadError")}</p>
          : !visible.length ? (
            <div className="charge-empty">
              <ClipboardCheck size={30} aria-hidden="true" />
              <strong>{t(rows.length ? "fm.charges.noMatch" : "fm.charges.empty")}</strong>
              {!rows.length && <p>{t("fm.charges.hint")}</p>}
            </div>
          ) : visible.map(p => (
            <article key={p.id}>
              <div className="charge-row">
                <strong>{p.customerName}</strong>
                <span className="charge-status" data-status={p.status}>{t("fm.action." + p.status)}</span>
                <b>{formatCurrency(p.amount)}</b>
              </div>
              <p>{p.description}</p>
              <div className="charge-meta">
                <span>{t("fm.charges.ticket")} · {p.ticketTitle}</span>
                {p.agreementNo && <span>{t("fm.action.agreement")} · {p.agreementNo}</span>}
                <span>{t("fm.charges.staff")} · {p.proposedByStaffName}</span>
                {p.createdAt && <time dateTime={p.createdAt}>{timestamp.format(new Date(p.createdAt))}</time>}
              </div>
              {p.status === PENDING ? (
                <fieldset disabled={busy || loading}>
                  <label>{t("fm.charges.reason")}
                    <input value={notes[p.id] ?? ""} onChange={e => setNotes({ ...notes, [p.id]: e.target.value })} />
                  </label>
                  <button type="button" className="charge-reject" onClick={() => decide(p.id, REJECTED)}>
                    {t("fm.action.reject")}
                  </button>
                  <button type="button" className="fm-assign" onClick={() => decide(p.id, APPROVED)}>
                    {t("fm.charges.approve")}
                  </button>
                </fieldset>
              ) : p.decisionReason && <p>{t("fm.charges.reason")} · {p.decisionReason}</p>}
            </article>
          ))}
      </section>
    </div>
  );
}
