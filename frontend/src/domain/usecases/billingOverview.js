const settled = ["succeeded", "paid", "refunded", "partially_refunded", "approved"];
const pendingRefund = ["requested", "pending", "approved", "pending_counter_payout", "pending_manager_payout"];
export function billingType(p) {
  const prefix = p.invoiceNo?.split("-")[1];
  if (p.renewalId || ["RNW","MTH","RENEW","AUTO"].includes(prefix)) return "rent";
  return ({ PEN:"damage", CHG:"damage", TRF:"transfer", OVD:"late", INIT:"booking" })[prefix]
    || (p.reservationId ? "booking" : "service");
}

export function billingRows(data, now) {
  if (!data) return [];
  const rows = [];
  const expired = p => p.holdUntil && Date.parse(p.holdUntil) <= now;
  const reviewing = new Set(data.payments.filter(p => p.requiresReconciliation).map(p => p.invoiceId));
  const payable = new Set();
  for (const p of data.unpaid) {
    if (expired(p) || reviewing.has(p.invoiceId) || p.amountDue <= 0) continue;
    payable.add(p.invoiceId);
    rows.push({ ...p, key:"i"+p.invoiceId, type:billingType(p), group:"due", amount:p.amountDue, date:p.createdAt });
  }
  for (const p of data.payments) {
    const paid = settled.includes(p.status);
    const pending = ["pending","pending_payment"].includes(p.status);
    if (pending && !p.requiresReconciliation && payable.has(p.invoiceId)) continue;
    const group = p.requiresReconciliation ? "review" : paid ? (p.paymentId ? "paid" : "approved")
      : p.reservationStatus === "cancelled" || p.status === "cancelled" ? "cancelled"
      : p.status === "expired" || p.reservationStatus === "expired" || (pending && expired(p)) ? "expired"
      : pending ? (p.renewalId ? "due" : "processing") : "failed";
    rows.push({ ...p, key:p.paymentId ? "p"+p.paymentId : "r"+p.renewalId, type:billingType(p), group, date:p.paidAt || p.createdAt });
  }
  for (const r of data.refunds) {
    const group = pendingRefund.includes(r.status) ? "pending" : ["succeeded","completed"].includes(r.status) ? "refunded" : "failed";
    rows.push({ ...r, key:"f"+r.id, type:"refund", group, date:r.refundedAt || r.createdAt });
  }
  for (const d of data.deductions) {
    rows.push({ ...d, key:"d"+d.id, type:"settlement", group:"offset", amount:d.overdue+d.damage });
  }
  return rows.sort((a,b) => Date.parse(b.date)-Date.parse(a.date));
}

export const localDay = date => new Date(Date.parse(date)+7*3600000).toISOString().slice(0,10);
export function filterBilling(rows, f) {
  const matches = rows.filter(r => (!f.group || r.group === f.group) && (!f.type || r.type === f.type)
    && (f.failed || r.group !== "failed") && (!f.from || localDay(r.date) >= f.from)
    && (!f.to || localDay(r.date) <= f.to)
    && [r.invoiceNo,r.agreementNo,r.reservationCode,r.providerTransactionId,r.reference,r.title]
      .join(" ").toLowerCase().includes(f.query.trim().toLowerCase()));
  return f.asc ? matches.reverse() : matches;
}
