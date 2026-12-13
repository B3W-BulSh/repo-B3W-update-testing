import { useNavigate } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { useCustomerText } from "../hooks/useCustomerText";
import { BOOKING_DRAFT_STORAGE_KEY, readScopedStorage, writeScopedStorage } from "../domain/usecases/pricingBookingFlow";
import "../styles/vouchers.css";

export default function VoucherList({ wallet, compact = false }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { lang } = useCustomerText();
  const en = lang === "en";
  const labels = {
    expired: en ? "Expired" : "Hết hạn",
    reserved: en ? "Reserved" : "Đang giữ chỗ",
    used: en ? "Used" : "Đã dùng",
    exhausted: en ? "Fully claimed" : "Hết lượt",
  };
  const apply = code => {
    const draft = readScopedStorage(BOOKING_DRAFT_STORAGE_KEY, user.id);
    writeScopedStorage(BOOKING_DRAFT_STORAGE_KEY, user.id, { ...draft, promoCode: code });
    navigate("/storage");
  };

  if (wallet.failed) return <p role="alert">{en ? "Could not load vouchers." : "Chưa tải được voucher."} <button type="button" className="underline" onClick={wallet.retry}>{en ? "Retry" : "Thử lại"}</button></p>;
  if (!wallet.items) return <p role="status">{en ? "Loading…" : "Đang tải…"}</p>;
  const items = compact ? wallet.available.slice(0, 1) : wallet.items;
  if (!items.length) return <p>{en ? "No vouchers available." : "Bạn chưa có voucher khả dụng."}</p>;
  return <ul className="voucher-list">
    {items.map(({ code, status, validTo, discountValue }) => (
      <li key={code} className="voucher-ticket" data-status={status}>
        <strong>−{discountValue}%</strong>
        <div>
          <b>{code}</b>
          <span>{en ? "Off your first payment" : "Giảm trên tổng thanh toán lần đầu"}</span>
          <small>{en ? "Valid through" : "Hạn dùng"} · {new Date(validTo).toLocaleDateString(en ? "en-GB" : "vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</small>
        </div>
        {status === "available"
          ? <button type="button" onClick={() => apply(code)}>{en ? "Apply now" : "Áp dụng ngay"}</button>
          : <span>{labels[status]}</span>}
      </li>
    ))}
  </ul>;
}
