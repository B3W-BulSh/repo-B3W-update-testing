import { useEffect, useState } from "react";
import { useManagerAlerts } from "../context/managerAlertData";
import tickets from "../api/managerTicketService";
import core from "../api/managerCoreService";
export default function Charges({
  ticketId,
  t,
  en,
  locked,
  updated,
  setCount,
}) {
  const { load: refreshAlerts } = useManagerAlerts();
  const [items, set] = useState(null),
    [error, fail] = useState(""),
    [busy, wait] = useState(false),
    [revision, reload] = useState(0);
  useEffect(() => {
    let active = true;
    fail("");
    tickets
      .getTicketChargeProposals(ticketId)
      .then((rows) => {
        if (active) {
          set(rows);
          setCount(rows.length);
        }
      })
      .catch((e) => {
        if (active) {
          fail(e.message);
          set(null);
          setCount(null);
        }
      });
    return () => {
      active = false;
    };
  }, [updated, ticketId, setCount, revision]);
  async function decide(id, decision) {
    wait(true);
    fail("");
    try {
      await core.decideChargeProposal(id, {
        decision,
        reason:
          decision === "approved"
            ? (en ? "Manager approved staff charge proposal" : "Manager phê duyệt thu phụ phí theo đề xuất của Staff")
            : (en ? "Manager rejected charge proposal" : "Manager từ chối đề xuất phụ phí"),
      });
      void refreshAlerts();
      set(null);
      reload((n) => n + 1);
    } catch (e) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  return (
    <div>
      {error && <p role="alert">{error}</p>}
      {!error && !items?.length && (
        <p className="ib-empty">
          {items
            ? t("fm.action.no_charges_proposed")
            : t("fm.action.loading_ticketchargesection")}
        </p>
      )}
      {items?.map((item) => {
        const status = (item.status || "pending").toLowerCase();
        return (
          <section key={item.id} className="ib-charge">
            <div className="ib-line">
              <strong>{Number(item.amount).toLocaleString(en ? "en-GB" : "vi-VN")} ₫</strong>
              <span>
                {{
                  pending: t("fm.action.pending"),
                  approved: t("fm.action.approved"),
                  rejected: t("fm.action.rejected"),
                }[status] || status}
              </span>
            </div>
            <p>{item.description || item.reason}</p>
            <small>
              {item.proposedByStaffName || item.proposedBy} ·{" "}
              {new Date(item.createdAt).toLocaleString(en ? "en-GB" : "vi-VN")}
            </small>
            {item.decidedAt && (
              <small>
                {new Date(item.decidedAt).toLocaleString(
                  en ? "en-GB" : "vi-VN",
                )}{" "}
                · {item.decisionReason}
              </small>
            )}
            {!locked && status === "pending" && (
              <div className="ib-line">
                <button
                  disabled={busy}
                  onClick={() => decide(item.id, "rejected")}
                >
                  {t("fm.action.reject")}
                </button>
                <button
                  className="ib-main"
                  disabled={busy}
                  onClick={() => decide(item.id, "approved")}
                >
                  {t("fm.action.approve_charge")}
                </button>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}
