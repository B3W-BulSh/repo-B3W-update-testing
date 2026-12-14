import { Link } from "react-router-dom";
import { useLanguage } from "../context/LanguageContext";
import { useCustomerActivity } from "../context/CustomerActivityContext";
import PendingRefundBankInfo from "../components/PendingRefundBankInfo";
import Footer from "../components/Footer";
import "../styles/customer-portal.css";
import "../styles/customer-warehouse-dashboard.css";
import "../styles/customer-returns.css";

export default function CustomerReturns() {
  const { lang, formatCurrency } = useLanguage();
  const text = (vi, en) => lang === "vi" ? vi : en;
  const { rentals, refunds, returning, caseCount, rentalError, refundError, refresh } = useCustomerActivity();
  const openRefunds = refunds || [];
  const needBank = openRefunds.filter(r => r.status === "pending");
  const groups = [
    ["pending_manager_payout", text("Chờ chuyển khoản hoàn cọc", "Awaiting refund transfer")],
    ["pending_counter_payout", text("Chờ nhận tiền tại quầy", "Awaiting collection at the counter")],
    ["other", text("Đang xử lý hoàn cọc", "Refund in progress")],
  ].map(([status, title]) => ({ status, title, items: [] }));
  for (const refund of openRefunds) {
    if (refund.status === "pending") continue;
    const group = groups.find(g => g.status === refund.status) ?? groups.at(-1);
    group.items.push(refund);
  }
  const rows = returning.filter(r => r.penaltyAmount > 0 || !openRefunds.some(f => f.agreementId === r.agreementId));
  const history = (rentals || []).filter(r => ["completed", "ended", "terminated"].includes(r.status) && !returning.includes(r) && !openRefunds.some(f => f.agreementId === r.agreementId));
  return <div className="night-dashboard customer-returns">
    <main className="mx-auto max-w-5xl space-y-5">
      <h1 className="text-3xl font-semibold">{text("Hoàn cọc và trả kho", "Refunds and returns")}</h1>
      {(rentalError || refundError) && <div className="customer-error" role="alert">{text("Chưa tải được đầy đủ hồ sơ.", "Some cases could not be loaded.")} <button onClick={refresh}>{text("Thử lại", "Retry")}</button></div>}
      {caseCount == null && !rentalError && !refundError && <p role="status">{text("Đang tải hồ sơ…", "Loading cases…")}</p>}
      <PendingRefundBankInfo refunds={needBank} onSubmitted={refresh} />
      {groups.filter(g => g.items.length).map(({ status, title, items }) => (
        <section key={status} className="refund-group">
          <h2>{title} <span>({items.length})</span></h2>
          <ul>
            {items.map(r => <li key={r.refundId}>
              <div>
                <strong>{r.unitCode || r.agreementNo || "#" + r.refundId}</strong>
                <p>{r.facilityName}</p>
              </div>
              <strong>{formatCurrency(r.amount)}</strong>
            </li>)}
          </ul>
        </section>
      ))}
      {rows.map(r => <article key={r.agreementId} className="space-y-2 rounded-lg border p-4">
        <h2 className="font-semibold">{r.unitCode || r.agreementNo} · {r.facilityName}</h2>
        {r.penaltyAmount > 0 ? <>
          <p>{text("Phí bồi thường còn phải thanh toán", "Outstanding damage charge")} · {formatCurrency(r.penaltyAmount)}</p>
          <p>{r.latestInspectionSummary}</p>
          <Link className="underline" to="/customer/checkout" state={{ invoiceId: r.penaltyInvoiceId }}>{text("Thanh toán bằng VietQR", "Pay with VietQR")}</Link>
        </> : <p>{r.status === "move_out_scheduled" ? text("Đã lên lịch trả kho", "Move-out scheduled") : text("Đang xử lý trả kho và đối soát cọc", "Processing move-out and deposit settlement")}</p>}
      </article>)}
      {caseCount === 0 && <p>{text("Bạn chưa có hồ sơ trả kho hoặc hoàn cọc đang xử lý.", "You have no open move-out or refund cases.")}</p>}
      {history.length > 0 && <details className="rounded-lg border p-4">
        <summary className="cursor-pointer font-semibold">{text("Hợp đồng đã kết thúc", "Ended agreements")} ({history.length})</summary>
        <ul className="mt-3 space-y-2">{history.map(r => <li key={r.agreementId}>{r.unitCode || r.agreementNo} · {r.facilityName}</li>)}</ul>
      </details>}
    </main>
    <Footer />
  </div>;
}
