import { useEffect, useLayoutEffect, useRef, useState } from "react";
import "../styles/booking-terminal.css";
import { useCustomerText } from "../hooks/useCustomerText";
import { GoodsSummary } from "./BookingGoods";
import { EARLY_MOVE_OUT_NOTICE } from "../domain/usecases/earlyMoveOut";
import { QrCode, ShieldCheck, Tag } from "lucide-react";
import { apiErrorText } from "../domain/usecases/apiErrorText";

// Mask the untyped text without changing line breaks or screen-reader content.
function useTerminalTyping(stage, lang, setStage) {
  const typingRoot = useRef(null);
  const played = useRef(false);
  useLayoutEffect(() => {
    const root = typingRoot.current;
    if (!root || (stage === "details" && played.current)) return;
    const typingPrices = stage === "prices";
    if (!CSS.highlights || !Intl.Segmenter ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      if (!typingPrices) return;
      const frame = requestAnimationFrame(() => setStage("offer"));
      return () => cancelAnimationFrame(frame);
    }

    const segments = new Intl.Segmenter(lang, { granularity: "grapheme" });
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const pending = new Highlight();
    const letters = [];
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (node.parentElement.closest("button, svg") || !node.data.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      pending.add(range);
      for (const { index } of segments.segment(node.data)) {
        letters.push({ range, node, index });
      }
    }
    CSS.highlights.set("booking-untyped", pending);
    const started = performance.now();
    const interval = typingPrices ? Math.min(18, 1800 / letters.length) : Math.min(24, 3600 / letters.length);
    let cursor = 0;
    let frame;
    function clear() {
      CSS.highlights.delete("booking-untyped");
      root.classList.remove("is-typing");
      cancelAnimationFrame(frame);
    }
    function type(now) {
      const count = Math.min(letters.length, Math.floor((now - started) / interval));
      while (cursor < count) {
        const { range, node } = letters[cursor++];
        const next = letters[cursor];
        range.setStart(node, next?.node === node ? next.index : node.length);
      }
      if (cursor === letters.length) {
        clear();
        if (typingPrices) setStage("offer");
        else played.current = true;
        return;
      }
      const rect = letters[cursor].range.getClientRects()[0];
      if (rect) {
        const bounds = root.getBoundingClientRect();
        root.style.setProperty("--caret-x", (rect.left - bounds.left) + "px");
        root.style.setProperty("--caret-y", (rect.top - bounds.top) + "px");
        root.style.setProperty("--caret-height", rect.height + "px");
        root.classList.add("is-typing");
      }
      frame = requestAnimationFrame(type);
    }
    frame = requestAnimationFrame(type);
    return clear;
  }, [stage, lang, setStage]);
  return typingRoot;
}

function Card({ title, children }) {
  return (
    <section className="booking-panel quote-card">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

export default function BookingQuote({
  paymentAction,
  submitting,
  onEditDetails,
  onEditGoods,
  draft,
  patch,
  facility,
  size,
  quote,
  initialVoucherError = "",
  onChangePromotion,
}) {
  const { tx, lang, money: localizedMoney } = useCustomerText();
  const isEn = lang === "en";
  const planName = draft.insurancePlan === "PREMIUM" ? (isEn?"Premium":"Cao cấp") : draft.insurancePlan === "ADVANCED" ? (isEn?"Advanced":"Nâng cao") : (isEn?"Basic":"Cơ bản");
  const editHandler = onEditGoods || onEditDetails;
  const [entry, setEntry] = useState("");
  const [checking, setChecking] = useState(false);
  const [message, setMessage] = useState(initialVoucherError);
  const applied = quote.appliedPromotionCode;
  async function updateCode(code) {
    if (checking) return;
    setMessage("");
    setChecking(true);
    try {
      await onChangePromotion(code);
      setEntry("");
    } catch (err) {
      setMessage(apiErrorText(err, lang, isEn
        ? "Could not update the discount. Try again."
        : "Chưa thể cập nhật mã giảm giá. Vui lòng thử lại."));
    } finally {
      setChecking(false);
    }
  }

  const [stage, setStage] = useState("details");
  const screen = useRef(null);
  const reviewNavigation = useRef(false);
  function showReview(page) {
    reviewNavigation.current = true;
    setStage(page);
  }
  useLayoutEffect(() => {
    if (stage === "offer") return;
    screen.current.scrollTop = 0;
    if (reviewNavigation.current) {
      screen.current.querySelector("h2")?.focus({ preventScroll: true });
      reviewNavigation.current = false;
    }
  }, [stage]);
  const [finish, setFinish] = useState("idle");
  const busy = checking || finish !== "idle";
  useEffect(() => {
    if (finish === "idle") return;
    const timer = window.setTimeout(() => {
      if (finish === "loading") {
        setFinish("done");
      } else {
        setFinish("idle");
        setStage("method");
      }
    }, finish === "loading" ? 1600 : 850);
    return () => window.clearTimeout(timer);
  }, [finish]);

  const typingRoot = useTerminalTyping(stage, lang, setStage);
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    if (stage !== "loading") return;
    const start = performance.now();
    const interval = window.setInterval(() => {
      const elapsed = performance.now() - start;
      setProgress(Math.min(100, Math.floor(elapsed / 23)));
      if (elapsed >= 2450) setStage("prices");
    }, 50);
    return () => window.clearInterval(interval);
  }, [stage]);
  return (
    <div className="pc-station">
      <div className="pc-case">
        <div className="pc-rim" aria-hidden="true"><b>GoBox</b><i /></div>
        <div className="pc-screen" ref={screen}>
        {stage === "details" && <section key="details" ref={typingRoot} className="pc-manifest pc-storage-review">
          <div className="pc-review-title">
            <h2 tabIndex={-1}>{facility?.name}</h2>
            <span>{isEn ? "Storage" : "Kho đã chọn"} · 1/2</span>
          </div>
          <dl className="pc-facts">
            <div><dt>{isEn ? "Unit type" : "Loại kho"}</dt><dd>{size?.name ? tx(size.name) : null}</dd></div>
            <div><dt>{isEn ? "Address" : "Địa chỉ"}</dt><dd>{[facility?.address, facility?.city].filter(Boolean).join(", ")}</dd></div>
            <div><dt>{isEn ? "Specifications" : "Quy cách"}</dt><dd><span className="pc-tag">{tx(draft.storageMode === "frozen" ? "Kho đông lạnh" : "Kho thường")}</span> {size?.dimensions} {size?.area != null && ` · ${size.area}\u00a0m²`}</dd></div>
            <div><dt>{isEn ? "Rental period" : "Thời gian thuê"}</dt><dd>{draft.date?.toLocaleDateString(isEn ? "en-US" : "vi-VN")}{draft.arrivalTime ? ` (${draft.arrivalTime})` : ""} · {tx(draft.duration)}</dd></div>
            <div><dt>{isEn ? "Declared value" : "Giá trị hàng"}</dt><dd>{localizedMoney(Number(draft.declaredValue))}</dd></div>
            <div><dt>{isEn ? "Protection" : "Bảo hiểm"}</dt><dd>{planName}</dd></div>
            <div><dt>{isEn ? "Delivery" : "Cách gửi đồ"}</dt><dd>{draft.deliveryMethod === "pickup"
              ? (isEn ? "GoBox home pickup" : "GoBox lấy tận nhà")
              : (isEn ? "Self drop-off" : "Tự mang đến kho")}</dd></div>
          </dl>
          <GoodsSummary
            embedded
            categories={draft.goodsCategories}
            description={draft.goodsDescription}
            onEdit={editHandler}
          />
          <div className="pc-manifest-actions">
            <button className="pc-action" type="button" onClick={() => showReview("contact")}>
              {isEn ? "Continue" : "Tiếp tục"} →
            </button>
          </div>
        </section>}
        {stage === "contact" && <section key="contact" className="pc-manifest pc-customer-review">
          <div className="pc-review-title">
            <h2 tabIndex={-1}>{isEn ? "Customer information" : "Thông tin khách hàng"}</h2>
            <span>{isEn ? "Customer" : "Khách hàng"} · 2/2</span>
          </div>
          <dl className="pc-facts booking-review-contact">
            <div><dt>{isEn ? "Full name" : "Họ và tên"}</dt><dd>{draft.contact.fullName}</dd></div>
            <div><dt>{isEn ? "Phone" : "Số điện thoại"}</dt><dd>{draft.contact.phoneNumber}</dd></div>
            <div><dt>Email</dt><dd>{draft.contact.email}</dd></div>
            <div><dt>{isEn ? "ID / Passport" : "CCCD / Hộ chiếu"}</dt><dd>{draft.contact.identityNumber}</dd></div>
            <div><dt>{isEn ? "Address" : "Địa chỉ"}</dt><dd>{draft.contact.address}</dd></div>
          </dl>
          <div className="pc-manifest-actions">
            <button className="pc-back" type="button" onClick={() => showReview("details")}>← {isEn ? "Back" : "Quay lại"}</button>
            <button className="pc-action" type="button" onClick={() => { setProgress(0); setStage("loading"); }}>
              {isEn ? "Confirm details" : "Thông tin chính xác"} →
            </button>
          </div>
        </section>}
        {stage === "loading" && <section className="pc-loading" role="status"><span>{isEn ? "Preparing your quote" : "Đang lập báo giá"}</span><strong>{progress}%</strong><progress value={progress} max="100" /></section>}
        {(stage === "prices" || stage === "offer") && quote && (
          <section className="pc-prices" aria-label={isEn ? "Quote" : "Báo giá"}>
            <dl ref={stage === "prices" ? typingRoot : null} className="pc-costs">
              <div><dt>{isEn ? "Storage rent" : "Tiền thuê kho"} · {quote.months} {isEn ? (quote.months === 1 ? "month" : "months") : "tháng"}</dt><dd>{localizedMoney(quote.storage)}</dd></div>
              {quote.termDiscount > 0 && <div className="pc-saving"><dt>{isEn ? "Term savings" : "Ưu đãi kỳ thuê"} · {quote.months} {isEn ? "months" : "tháng"}</dt><dd>−{localizedMoney(quote.termDiscount)}</dd></div>}
              <div><dt>{isEn ? "Protection" : "Bảo hiểm"} · {planName}</dt><dd>{localizedMoney(quote.insurance)}</dd></div>
              {quote.bookingFee > 0 && <div><dt>{isEn ? "Booking fee" : "Phí đặt chỗ"}</dt><dd>{localizedMoney(quote.bookingFee)}</dd></div>}
              <div><dt>{isEn ? "Refundable deposit" : "Tiền cọc"}</dt><dd>{localizedMoney(quote.deposit)}</dd></div>
              <div><dt>VAT{quote.vatRatePercent > 0 && ` (${quote.vatRatePercent}%)`}</dt><dd>{localizedMoney(quote.tax)}</dd></div>
              {quote.discount > 0 && <div className="pc-saving"><dt>{isEn ? "First-period discount" : "Giảm giá kỳ đầu"}</dt><dd>−{localizedMoney(quote.discount)}</dd></div>}
              <div className="pc-sum"><dt>{isEn ? "Contract total" : "Tổng hợp đồng"}</dt><dd>{localizedMoney(quote.total)}</dd></div>
            </dl>
            {stage === "offer" && <>
              <section className="pc-deal">
                <div className="pc-due">
                  <strong>{isEn ? "FIRST PAYMENT ONLY" : "THANH TOÁN LẦN ĐẦU CHỈ"}</strong>
                  <output>{localizedMoney(quote.firstPayment)}</output>
                </div>
                {quote.monthlyDiscount > 0 && <p>{isEn ? "Rent after discount" : "Tiền thuê sau ưu đãi"} · {localizedMoney(quote.baseMonthlyRate - quote.monthlyDiscount)}/{isEn ? "month" : "tháng"}</p>}
                {quote.insurance > 0 && <p>{isEn ? "Includes full-term protection" : "Đã gồm phí bảo hiểm cả kỳ"} · {localizedMoney(quote.insurance)}</p>}
                {quote.months > 1 && <p>{isEn ? "Remaining months are billed 7 days before each due date." : "Các tháng sau xuất hóa đơn trước hạn 7 ngày."}</p>}
                <div className="pc-code">
                  <label htmlFor="booking-discount"><Tag size={14} aria-hidden="true" />{isEn ? "Discount code" : "Mã giảm giá"}</label>
                  <input id="booking-discount" maxLength={40} autoComplete="off"
                    value={applied || entry} disabled={busy} readOnly={Boolean(applied)}
                    placeholder={isEn ? "Enter code" : "Nhập mã"}
                    aria-describedby={message ? "code-feedback" : undefined}
                    onChange={(e) => { setEntry(e.target.value); setMessage(""); }}
                    onKeyDown={(e) => {
                      if (e.key !== "Enter") return;
                      e.preventDefault();
                      if (!applied && entry.trim()) updateCode(entry.trim().toUpperCase());
                    }}
                  />
                  <button type="button" disabled={busy || (!applied && !entry.trim())}
                    onClick={() => updateCode(applied ? "" : entry.trim().toUpperCase())}>
                    {checking ? "…" : applied ? (isEn ? "Remove" : "Xóa mã") : (isEn ? "Apply" : "Áp dụng")}
                  </button>
                </div>
                {message && <p id="code-feedback" role="alert">{message}</p>}
              </section>
              <p className="pc-policy">{isEn ? EARLY_MOVE_OUT_NOTICE.en : EARLY_MOVE_OUT_NOTICE.vi}</p>
              <div className="pc-review-actions">
                <button type="button" className="pc-return" disabled={busy} onClick={() => setStage("details")}>
                  ← {isEn ? "Review storage details" : "Xem lại thông tin kho"}
                </button>
                <div className="pc-finish-slot">
                  <button type="button" className="pc-finish" data-phase={finish}
                    disabled={busy} aria-busy={finish === "loading"}
                    onClick={() => setFinish(window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "done" : "loading")}>
                    <span className="pc-finish-label">{isEn ? "Finish" : "Hoàn tất"}</span>
                    <span className="pc-spinner" aria-hidden="true" />
                    <span className="pc-finish-done" aria-hidden="true">
                      <svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                      {isEn ? "Confirmed" : "Đã xác nhận"}
                    </span>
                  </button>
                </div>
              </div>
            </>}
          </section>
        )}
        {stage === "method" && <Card title={isEn ? "Payment method" : "Phương thức thanh toán"}>
          <div className="quote-method-fixed" role="group" aria-label={isEn ? "Supported payment method" : "Phương thức thanh toán hỗ trợ"}>
            <label className="is-selected quote-method-option">
              <input
                type="radio"
                name="paymentMethod"
                checked={draft.paymentMethod === "qr"}
                onChange={() => patch({ paymentTiming: "now", paymentMethod: "qr" })}
              />
              <QrCode size={26} aria-hidden="true" />
              <span>
                <strong>{isEn ? "SePay / VietQR bank transfer" : "Chuyển khoản QR (SePay / VietQR)"}</strong>
                <small>
                  {isEn
                    ? "Reservation is held for 15 minutes while you complete the QR transfer."
                    : "Hệ thống giữ chỗ 15 phút để bạn quét mã QR và đối soát tự động."}
                </small>
              </span>
            </label>
          </div>

          <p className="mt-3 text-right text-sm">
            <strong>{isEn ? "Due now" : "Cần thanh toán"} · {localizedMoney(quote.firstPayment)}</strong>
          </p>
          <div className="quote-checkin-reminder" role="note">
            <ShieldCheck size={18} aria-hidden="true" />
            <p>
              {isEn
                ? "Payment confirms your reservation. Your PIN is activated after staff verify your ID and complete unit handover at the facility."
                : "Thanh toán thành công xác nhận đặt chỗ, chưa phải bàn giao kho. Mã PIN sẽ được kích hoạt sau khi nhân viên kiểm tra CCCD và bàn giao kho tại cơ sở."}
            </p>
          </div>
          <div className="pc-payment-actions">
            <button type="button" className="pc-return" disabled={submitting} onClick={() => setStage("offer")}>
              ← {isEn ? "Back" : "Quay lại"}
            </button>
            {paymentAction}
          </div>
        </Card>}
        </div>
      </div>
      <div className="pc-keyboard" aria-hidden="true"><i /><i /><i /></div>
    </div>
  );
}
