import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { AlertTriangle, CheckCircle2, Clock, Copy, Check, RefreshCw, XCircle } from "lucide-react";
import { useSignalR } from "../context/SignalRContext";
import { useAuth } from "../context/AuthContext";
import { subscribePaymentRefresh } from "../domain/usecases/paymentRealtime.js";
import {
  PENDING_BOOKING_STORAGE_KEY,
  buildBookingSelectionPath,
  classifyPaymentOutcome,
  clearBookingSessionData,
  readScopedStorage,
} from "../domain/usecases/pricingBookingFlow";
import { apiErrorText } from "../domain/usecases/apiErrorText";
import { useCustomerText } from "../hooks/useCustomerText";
import Header from "../components/Header";
import PaidAgreement from "../components/PaidAgreement";
import BookingStepper from "../components/BookingStepper";
import paymentApi from "../services/api/paymentApi";
import reservationApi from "../services/api/reservationApi";
import { SEPAY_ORDER_STORAGE_KEY, resolveOrderQrCandidates } from "../constants/sepayConfig";
import "../styles/booking.css";
import "../styles/booking-printer.css";

const HOLD_SECONDS = 15 * 60;

function readInitialOrder(stateOrder, userId) {
  const matchesOwner = (ord) => !ord?.ownerUserId || !userId || String(ord.ownerUserId) === String(userId);
  if (stateOrder?.isLiveOrder && matchesOwner(stateOrder)) return stateOrder;
  try {
    const raw = sessionStorage.getItem(SEPAY_ORDER_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.isLiveOrder && matchesOwner(parsed)) return parsed;
    }
  } catch { /* ignore */ }
  const pending = readScopedStorage(PENDING_BOOKING_STORAGE_KEY, userId);
  if (pending?.order?.isLiveOrder) return pending.order;
  return null;
}

export default function CustomerQrPayment() {
  const { tx, lang, money: localizedMoney } = useCustomerText();
  const isEn = lang === "en";
  const { user } = useAuth();
  const { state } = useLocation();
  const { subscribe } = useSignalR();

  const [order, setOrder] = useState(() => readInitialOrder(state?.order, user?.id));
  // #66: show the bank (VietQR/SePay) image built from the receiving account, never a QR of the memo text alone.
  const qrCandidates = useMemo(() => resolveOrderQrCandidates(order), [order]);
  const [qrAttempt, setQrAttempt] = useState({ list: null, index: 0, failed: false });
  const attempt = qrAttempt.list === qrCandidates ? qrAttempt : { list: qrCandidates, index: 0, failed: false };
  const qrSrc = !attempt.failed && attempt.index < qrCandidates.length ? qrCandidates[attempt.index] : "";
  const [left, setLeft] = useState(() =>
    order?.expiresAt ? Math.max(0, Math.floor((order.expiresAt - Date.now()) / 1000)) : HOLD_SECONDS
  );
  const [copied, setCopied] = useState(false);
  const [slipReturned, setSlipReturned] = useState(false);
  const [outcome, setOutcome] = useState("pending"); // pending | succeeded | reconciliation | failed | cancelled | expired
  const [simulating, setSimulating] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [retryingCheckout, setRetryingCheckout] = useState(false);
  const [statusError, setStatusError] = useState("");
  const cancelLockRef = useRef(false);

  const holdElapsed = left <= 0;
  const paid = outcome === "succeeded";
  useEffect(() => {
    if (!paid) return;
    const timer = window.setTimeout(() => setSlipReturned(true), 950);
    return () => window.clearTimeout(timer);
  }, [paid]);

  const applyBackendStatus = (result) => {
    const nextOutcome = classifyPaymentOutcome(result, left);
    setOutcome(nextOutcome);
    if (nextOutcome === "succeeded" || nextOutcome === "cancelled" || nextOutcome === "expired") {
      clearBookingSessionData();
    }
    return nextOutcome;
  };

  // Poll + SignalR refresh strictly against backend authoritative status
  useEffect(() => {
    if (!order?.paymentId || ["succeeded", "cancelled", "expired", "failed", "reconciliation"].includes(outcome)) {
      return undefined;
    }
    let active = true;
    const check = () =>
      paymentApi
        .getPaymentStatus(order.paymentId)
        .then((result) => {
          if (active && result) applyBackendStatus(result);
        })
        .catch(() => { /* transient network failure; next poll retries */ });

    const unsubscribe = subscribePaymentRefresh(subscribe, order, check);
    check();
    const timer = setInterval(check, 5000);
    return () => {
      active = false;
      unsubscribe();
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [order?.paymentId, outcome, subscribe, holdElapsed]);

  // Scroll to top when payment outcome transitions (e.g. pending -> succeeded/failed/cancelled) so Step 3 & status banner are visible.
  useEffect(() => {
    window.__goboxLenis?.scrollTo(0, { immediate: true });
    window.scrollTo({ top: 0 });
  }, [outcome]);

  // Countdown timer for reservation hold
  useEffect(() => {
    if (!order || outcome !== "pending") return undefined;
    if (left <= 0) {
      // Let the final status check settle before discarding a paid reservation.
      if (order.paymentId) return undefined;
      setOutcome("expired");
      clearBookingSessionData();
      return undefined;
    }
    const timer = setTimeout(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(timer);
  }, [order, outcome, left]);

  const handleQrError = () => {
    setQrAttempt(attempt.index + 1 < qrCandidates.length ? { ...attempt, index: attempt.index + 1 } : { ...attempt, failed: true });
  };
  const retryQrImage = () => setQrAttempt({ list: qrCandidates, index: 0, failed: false });

  // Development only: simulate the SePay webhook, kept apart from the customer's status check.
  const simulateDevPayment = async () => {
    if (!import.meta.env.DEV || simulating || !order?.paymentId || !order?.invoiceId) return;
    setSimulating(true);
    setStatusError("");
    try {
      await paymentApi.simulateDevSePay(order.invoiceId);
      applyBackendStatus(await paymentApi.getPaymentStatus(order.paymentId));
    } catch (err) {
      setStatusError(apiErrorText(err, lang, err?.message || (isEn ? "Could not simulate the SePay payment." : "Không thể giả lập thanh toán SePay.")));
    } finally {
      setSimulating(false);
    }
  };

  const handleRetryCheckout = async () => {
    if (retryingCheckout || !order?.reservationId) return;
    setRetryingCheckout(true);
    setStatusError("");
    try {
      const checkout = await paymentApi.createCheckout({
        reservationId: order.reservationId,
        paymentMethod: "bank_transfer",
      });
      const updated = {
        ...order,
        paymentId: checkout.paymentId,
        invoiceId: checkout.invoiceId || order.invoiceId,
        invoiceNo: checkout.invoiceNo || order.invoiceNo,
        amount: checkout.amount ?? order.amount,
        transferContent: checkout.vietQr?.transferContent || order.transferContent,
        qrImageUrl: checkout.vietQr?.qrImageUrl || order.qrImageUrl,
        expiresAt: checkout.expiresInSeconds ? Date.now() + checkout.expiresInSeconds * 1000 : order.expiresAt,
      };
      setOrder(updated);
      setOutcome("pending");
      if (updated.expiresAt) {
        setLeft(Math.max(0, Math.floor((updated.expiresAt - Date.now()) / 1000)));
      }
      try {
        sessionStorage.setItem(SEPAY_ORDER_STORAGE_KEY, JSON.stringify(updated));
      } catch { /* ignore */ }
    } catch (err) {
      setStatusError(
        apiErrorText(
          err,
          lang,
          err?.message || (isEn ? "Could not re-initialize QR checkout." : "Không khởi tạo lại được mã QR thanh toán.")
        )
      );
    } finally {
      setRetryingCheckout(false);
    }
  };

  const handleCancelReservation = async () => {
    if (cancelLockRef.current || cancelling || !order?.reservationId) return;
    cancelLockRef.current = true;
    setCancelling(true);
    setStatusError("");
    try {
      await reservationApi.cancelReservation(order.reservationId, "Customer cancelled on QR payment screen");
      clearBookingSessionData();
      setOutcome("cancelled");
    } catch (err) {
      setStatusError(
        apiErrorText(
          err,
          lang,
          err?.message || (isEn ? "Could not cancel reservation." : "Không hủy được đơn giữ chỗ.")
        )
      );
    } finally {
      cancelLockRef.current = false;
      setCancelling(false);
    }
  };

  const copyContent = async () => {
    const value = paid ? order.code : order?.transferContent || order?.code || "";
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(value);
      setTimeout(() => setCopied(false), 1500);
    } catch { /* clipboard blocked */ }
  };

  const rebookPath = order?.selection
    ? buildBookingSelectionPath({ ...order.selection, step: "details" }) || "/storage"
    : "/storage";

  const backToReviewPath = order?.selection
    ? buildBookingSelectionPath({ ...order.selection, step: "quote" }) || "/storage"
    : "/storage";

  const stepperStep = outcome === "succeeded" ? 3 : 2;

  let body;

  if (!order) {
    body = (
      <section className="qr-card">
        <h1>{isEn ? "No active payment found" : "Chưa có giao dịch cần thanh toán"}</h1>
        <p className="qr-muted">
          {isEn
            ? "Please select a storage unit from Pricing to begin your booking."
            : "Vui lòng chọn kho từ Bảng giá để bắt đầu đặt chỗ và thanh toán."}
        </p>
        <div className="qr-actions">
          <Link to="/storage" className="qr-primary-btn">
            {isEn ? "Go to Pricing" : "Chọn kho tại Bảng giá"}
          </Link>
        </div>
      </section>
    );
  } else if (holdElapsed && outcome === "pending" && order.paymentId) {
    body = (
      <section className="qr-card" role="status">
        <h1>{isEn ? "Checking payment status" : "Đang kiểm tra trạng thái thanh toán"}</h1>
        <p>{isEn ? "The hold timer has ended. Please do not pay again." : "Đã hết thời gian giữ chỗ. Vui lòng không chuyển khoản thêm."}</p>
        <Link className="receipt-billing" to="/customer/billing">{isEn ? "View transactions" : "Xem giao dịch"}</Link>
      </section>
    );
  } else if (outcome === "reconciliation") {
    body = (
      <section className="qr-card" role="alert">
        <span className="qr-status-icon is-warn" aria-hidden="true">
          <AlertTriangle size={34} />
        </span>
        <h1>{isEn ? "Payment requires reconciliation" : "Giao dịch cần đối soát thêm"}</h1>
        <p className="qr-muted">
          {isEn
            ? `Payment for booking ${order.code} was received after hold expiry or requires manual verification. Please contact GoBox support with your booking code.`
            : `Khoản chuyển cho đơn ${order.code} cần nhân viên đối soát bổ sung (ví dụ chuyển sau khi hết hạn giữ chỗ). Vui lòng liên hệ hỗ trợ GoBox kèm mã đơn.`}
        </p>
        <div className="qr-actions">
          <Link to="/customer/support" className="qr-primary-btn">
            {isEn ? "Contact support" : "Liên hệ hỗ trợ"}
          </Link>
          <Link to="/customer/billing" className="qr-secondary-btn">
            {isEn ? "View billing" : "Xem hóa đơn"}
          </Link>
        </div>
      </section>
    );
  } else if (outcome === "cancelled") {
    body = (
      <section className="qr-card" role="status">
        <span className="qr-status-icon is-muted" aria-hidden="true">
          <XCircle size={34} />
        </span>
        <h1>{isEn ? "Reservation cancelled" : "Đơn giữ chỗ đã được hủy"}</h1>
        <p className="qr-muted">
          {isEn
            ? `Reservation ${order.code} has been cancelled and the held unit has been released.`
            : `Đơn giữ chỗ ${order.code} đã được hủy và ô kho đã được giải phóng.`}
        </p>
        <div className="qr-actions">
          <Link to={rebookPath} className="qr-primary-btn">
            {isEn ? "Book this unit again" : "Đặt lại kho này"}
          </Link>
          <Link to="/storage" className="qr-secondary-btn">
            {isEn ? "Choose another unit" : "Chọn kho khác"}
          </Link>
        </div>
      </section>
    );
  } else if (outcome === "expired") {
    body = (
      <section className="qr-card" role="alert">
        <span className="qr-status-icon is-error" aria-hidden="true">
          <Clock size={34} />
        </span>
        <h1>{tx("Hết thời gian giữ chỗ")}</h1>
        <p className="qr-muted">
          {isEn
            ? `The payment window for booking ${order.code} has expired. Please return to re-check availability and latest pricing.`
            : `Mã QR của đơn ${order.code} đã hết hạn giữ chỗ. Vui lòng quay lại để kiểm tra lại chỗ trống và báo giá mới nhất.`}
        </p>
        <div className="qr-actions">
          <Link to={rebookPath} className="qr-primary-btn">
            {isEn ? "Re-check & book again" : "Kiểm tra & đặt lại"}
          </Link>
          <Link to="/storage" className="qr-secondary-btn">
            {isEn ? "Back to Pricing" : "Về Bảng giá"}
          </Link>
        </div>
      </section>
    );
  } else if (outcome === "failed") {
    body = (
      <section className="qr-card" role="alert">
        <span className="qr-status-icon is-error" aria-hidden="true">
          <XCircle size={34} />
        </span>
        <h1>{isEn ? "Payment failed" : "Thanh toán không thành công"}</h1>
        <p className="qr-muted">
          {isEn
            ? `The payment attempt for ${order.code} did not succeed. You can retry generating a QR code while your hold is still active.`
            : `Giao dịch thanh toán cho đơn ${order.code} không thành công. Bạn có thể thử tạo lại mã QR nếu thời hạn giữ chỗ vẫn còn hiệu lực.`}
        </p>
        {statusError && <p role="alert" className="qr-error-text">{statusError}</p>}
        <div className="qr-actions">
          <button type="button" disabled={retryingCheckout} onClick={handleRetryCheckout} className="qr-primary-btn">
            <RefreshCw size={16} aria-hidden="true" />
            {retryingCheckout ? (isEn ? "Retrying…" : "Đang thử lại…") : (isEn ? "Retry QR payment" : "Thử lại thanh toán QR")}
          </button>
          <Link to="/storage" className="qr-secondary-btn">
            {isEn ? "Back to Pricing" : "Về Bảng giá"}
          </Link>
        </div>
      </section>
    );
  } else {
    const mm = String(Math.floor(left / 60)).padStart(2, "0");
    const ss = String(left % 60).padStart(2, "0");
    const transferRef = order.transferContent || order.code;
    const rows = [
      [tx("Cơ sở"), order.facility],
      [tx("Loại kho"), order.size],
      [tx("Thời gian thuê"), order.duration],
      [tx("Ngày bắt đầu"), order.date],
    ].filter(([, v]) => v);

    body = (
      <div className={paid ? "qr-layout is-paid" : "qr-layout"}>
        <div className="slip-printer">
          <div className="slip-roll" aria-hidden="true" />
          <div className="slip-housing">
            <div className="slip-controls">
              <span className="slip-brand" aria-hidden="true">GoBox</span>
              {paid ? (
                <div className="printer-confirmed"><Check size={16} aria-hidden="true" /> {isEn ? "Paid" : "Đã thanh toán"}</div>
              ) : <div className="qr-timer-bar">
                <div className="qr-timer-row">
                  <span>
                    <Clock size={17} aria-hidden="true" />
                    {tx("Hạn thanh toán:")}
                  </span>
                  <strong className="qr-timer-digits" aria-live="off">
                    {mm}:{ss}
                  </strong>
                </div>
                <div className="qr-timer-track">
                  <div className="qr-timer-fill" style={{ width: `${Math.min(100, (left / HOLD_SECONDS) * 100)}%` }} />
                </div>
              </div>}
              <span className="slip-light" aria-hidden="true" />
            </div>
            <div className="slip-slot" aria-hidden="true" />
          </div>
          <div className="slip-feed">
            {paid && (
              <section className="payment-slip confirmed-slip" role="status">
                <CheckCircle2 className="slip-check" size={38} aria-hidden="true" />
                <h1>{isEn ? "Payment successful" : "Thanh toán thành công"}</h1>
                <div className="qr-amount">{localizedMoney(order.amount)}</div>
                <div className="slip-reference">
                  <code>{order.code}</code>
                  <button type="button" onClick={copyContent} className="qr-copy-btn">
                    {copied === order.code ? <Check size={14} /> : <Copy size={14} />}
                    {copied === order.code ? tx("Đã chép") : tx("Sao chép")}
                  </button>
                </div>
                <dl className="qr-summary-list">
                  {rows.map(([label, value]) => (
                    <div key={label}><dt>{label}</dt><dd>{tx(value)}</dd></div>
                  ))}
                </dl>
                <PaidAgreement key={order.reservationId || order.code} order={order} />
                <div className="slip-seals">
                  <span className="handover-label">{isEn ? "Awaiting handover" : "Chờ bàn giao kho"}</span>
                  <strong className="paid-stamp" aria-hidden="true">{isEn ? "PAID" : "ĐÃ THANH TOÁN"}</strong>
                </div>
              </section>
            )}
            {(!paid || !slipReturned) && <section className="payment-slip transfer-slip" inert={paid} aria-hidden={paid}>
              <h1>{isEn ? "SePay QR payment" : "Thanh toán QR SePay"}</h1>
              <p className="qr-code-line">
                {tx("Mã đặt chỗ:")} <strong>{order.code}</strong>
              </p>

              <div className="qr-box">
                {qrSrc ? (
                  <img
                    key={qrSrc}
                    src={qrSrc}
                    onError={handleQrError}
                    alt={`${isEn ? "Payment QR code for booking" : "Mã QR thanh toán đơn"} ${order.code}`}
                    className="qr-image"
                  />
                ) : (
                  <div role="alert" className="qr-error-text">
                    <p>
                      {qrCandidates.length === 0
                        ? (isEn
                          ? "Bank QR is unavailable because the receiving bank account is not configured."
                          : "Không thể hiển thị mã QR do hệ thống chưa cấu hình tài khoản ngân hàng nhận tiền.")
                        : (isEn
                          ? "Could not load the bank QR image. Please try again or transfer manually."
                          : "Không tải được ảnh mã QR chuyển khoản. Vui lòng thử lại hoặc chuyển khoản thủ công.")}
                    </p>
                    {qrCandidates.length > 0 && (
                      <button type="button" onClick={retryQrImage} className="qr-secondary-btn">
                        {isEn ? "Retry QR" : "Tải lại QR"}
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="qr-amount">{localizedMoney(order.amount)}</div>

              <dl className="qr-summary-list">
                <div>
                  <dt>{tx("Nội dung chuyển khoản")}</dt>
                  <dd className="qr-copy-cell">
                    <code>{transferRef}</code>
                    <button type="button" onClick={copyContent} className="qr-copy-btn">
                      {copied === transferRef ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                      {copied === transferRef ? tx("Đã chép") : tx("Sao chép")}
                    </button>
                  </dd>
                </div>
                {order.bankName && (
                  <div>
                    <dt>{isEn ? "Bank" : "Ngân hàng"}</dt>
                    <dd>{order.bankName}</dd>
                  </div>
                )}
                {order.accountNo && (
                  <div>
                    <dt>{isEn ? "Account number" : "Số tài khoản"}</dt>
                    <dd><code>{order.accountNo}</code></dd>
                  </div>
                )}
                {order.accountName && (
                  <div>
                    <dt>{isEn ? "Account holder" : "Chủ tài khoản"}</dt>
                    <dd>{order.accountName}</dd>
                  </div>
                )}
                {rows.map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{tx(v)}</dd>
                  </div>
                ))}
              </dl>
            </section>}
          </div>
        </div>

        {paid ? (
          <section className="receipt-next">
            <p>{isEn
              ? "Bring your ID and confirmation email to the facility. Staff will hand over your unit and activate your PIN."
              : "Mang CCCD và email xác nhận đến cơ sở để nhân viên bàn giao kho và kích hoạt mã PIN."}</p>
            <Link className="receipt-billing" to="/customer/billing">{isEn ? "View invoices" : "Xem hóa đơn"}</Link>
            <div className="qr-sub-actions">
              <Link to="/customer/dashboard" className="qr-secondary-btn">{tx("Về trang chủ")}</Link>
              <Link to="/customer/my-units" className="qr-primary-btn">{tx("Kho của tôi")} →</Link>
            </div>
          </section>
        ) : <section className="qr-card slip-actions" aria-label={isEn ? "Payment actions" : "Thao tác thanh toán"}>
          <p className="qr-instruction">
            {tx("Mở ứng dụng ngân hàng hoặc MoMo, quét mã QR và giữ nguyên nội dung chuyển khoản để hệ thống đối soát tự động.")}
          </p>

          {statusError && (
            <p role="alert" className="qr-error-text">
              {statusError}
            </p>
          )}

          <div className="qr-actions">
            {/* The page polls the payment status every 5 s, so no manual "I have transferred" button is needed. */}
            <p role="status" className="qr-waiting">
              {isEn
                ? "Waiting for the bank transfer. This page updates automatically once the payment is received."
                : "Đang chờ chuyển khoản. Trang sẽ tự cập nhật khi hệ thống nhận được tiền."}
            </p>
            <div className="qr-sub-actions">
              <Link to={backToReviewPath} className="qr-secondary-btn">
                {isEn ? "Back to review" : "Quay lại kiểm tra"}
              </Link>
              <button
                type="button"
                disabled={cancelling || !order.reservationId}
                onClick={handleCancelReservation}
                className="qr-danger-btn"
              >
                {cancelling ? (isEn ? "Cancelling…" : "Đang hủy…") : (isEn ? "Cancel hold" : "Hủy giữ chỗ")}
              </button>
            </div>
          </div>

          {import.meta.env.DEV && order.invoiceId && (
            <div className="qr-dev-note">
              <p>
                {isEn
                  ? "Local test only: simulate the SePay webhook without a real bank transfer."
                  : "Chỉ dùng test local: giả lập webhook SePay, không chuyển tiền ngân hàng."}
              </p>
              <button type="button" disabled={simulating} onClick={simulateDevPayment} className="qr-secondary-btn">
                {simulating ? (isEn ? "Simulating…" : "Đang giả lập…") : (isEn ? "Simulate SePay (Dev)" : "Giả lập SePay (Dev)")}
              </button>
            </div>
          )}
        </section>}
      </div>
    );
  }

  return (
    <div className="booking-page booking-page-qr">
      <Header active="rent" />
      <BookingStepper completed={paid} currentStep={stepperStep} lang={lang} />
      <main className="booking-main qr-page-main">
        <div key={paid ? "pending" : outcome} className="booking-step-stage">
          {body}
        </div>
      </main>
    </div>
  );
}
