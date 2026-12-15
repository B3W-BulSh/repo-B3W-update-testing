import BookingCostBreakdown from "./BookingCostBreakdown";
import { ReceiptText } from "lucide-react";
import { plans } from "../domain/usecases/bookingProtection";

// Live order summary beside the step 1 form. `quote` is the backend quote mapped by
// getLiveBookingQuote; without it (no date or plan yet) only the rent/protection estimate is shown.
export default function BookingInvoicePreview({
  isEn,
  money,
  facilityName,
  unitLabel,
  date,
  months,
  insurancePlan,
  declaredValue,
  quote,
  loading,
  error,
  estimate,
}) {
  const text = (vi, en) => (isEn ? en : vi);
  const plan = plans.find((p) => p.code === insurancePlan);
  const monthsLabel = isEn ? `${months} ${months === 1 ? "month" : "months"}` : `${months} tháng`;
  const value = Number(declaredValue) || 0;

  return (
    <aside className="booking-invoice" aria-labelledby="booking-invoice-title">
      <h2 id="booking-invoice-title">
        <ReceiptText size={18} aria-hidden="true" />
        {text("Hóa đơn tạm tính", "Order summary")}
      </h2>

      <dl className="booking-invoice-facts">
        <div><dt>{text("Kho", "Unit")}</dt><dd>{unitLabel}</dd></div>
        <div><dt>{text("Cơ sở", "Facility")}</dt><dd>{facilityName}</dd></div>
        <div>
          <dt>{text("Ngày bắt đầu", "Start date")}</dt>
          <dd>{date ? date.toLocaleDateString(isEn ? "en-GB" : "vi-VN") : text("Chưa chọn", "Not selected")}</dd>
        </div>
        <div><dt>{text("Thời hạn", "Term")}</dt><dd>{monthsLabel}</dd></div>
        <div>
          <dt>{text("Bảo hiểm", "Protection")}</dt>
          <dd>{plan ? text(plan.vi, plan.en) : text("Chưa chọn", "Not selected")}</dd>
        </div>
        <div><dt>{text("Giá trị hàng", "Declared value")}</dt><dd>{value > 0 ? money(value) : "—"}</dd></div>
      </dl>

      <div className="booking-invoice-lines" aria-live="polite" aria-busy={loading || undefined}>
        {quote ? (
          <>
            <BookingCostBreakdown isEn={isEn} total={money(quote.total)}>
              <div><dt>{text("Tiền thuê", "Rent")} · {monthsLabel}</dt><dd>{money(quote.storage)}</dd></div>
              {quote.termDiscount > 0 && (
                <div className="is-saving"><dt>{text("Ưu đãi kỳ thuê", "Term savings")}</dt><dd>−{money(quote.termDiscount)}</dd></div>
              )}
              {quote.discount > 0 && (
                <div className="is-saving"><dt>{text("Giảm giá", "Discount")}</dt><dd>−{money(quote.discount)}</dd></div>
              )}
              <div><dt>{text("Bảo hiểm", "Protection")}</dt><dd>{money(quote.insurance)}</dd></div>
              {quote.bookingFee > 0 && (
                <div><dt>{text("Phí đặt chỗ", "Booking fee")}</dt><dd>{money(quote.bookingFee)}</dd></div>
              )}
              <div><dt>{text("Tiền cọc (hoàn lại)", "Deposit (refundable)")}</dt><dd>{money(quote.deposit)}</dd></div>
              <div>
                <dt>VAT{quote.vatRatePercent > 0 ? ` (${quote.vatRatePercent}%)` : ""}</dt>
                <dd>{money(quote.tax)}</dd>
              </div>
            </BookingCostBreakdown>
            <p className="booking-invoice-due">
              <span>{text("Cần thanh toán lần đầu", "Due now")}</span>
              <strong>{money(quote.firstPayment)}</strong>
            </p>
          </>
        ) : (
          <>
            <dl className="booking-estimate">
              <div>
                <dt>{text("Tiền thuê (ước tính)", "Rent (estimate)")} · {monthsLabel}</dt>
                <dd>{estimate.rent > 0 ? money(estimate.rent) : "—"}</dd>
              </div>
              <div>
                <dt>{text("Bảo hiểm (ước tính)", "Protection (estimate)")}</dt>
                <dd>{plan ? money(estimate.insurance) : "—"}</dd>
              </div>
            </dl>
            <p className="booking-invoice-note">
              {loading
                ? text("Đang cập nhật giá…", "Updating price…")
                : error || text(
                  "Chọn ngày bắt đầu, nhập giá trị hàng và chọn gói bảo hiểm để xem số tiền chính xác, gồm tiền cọc và phí.",
                  "Pick a start date, enter the goods value and choose a protection plan to see the exact amount, including deposit and fees."
                )}
            </p>
          </>
        )}
      </div>
    </aside>
  );
}
