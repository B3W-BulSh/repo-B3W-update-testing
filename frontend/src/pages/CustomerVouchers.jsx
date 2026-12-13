import { Link } from "react-router-dom";
import { useCustomerText } from "../hooks/useCustomerText";
import { useVouchers } from "../hooks/useVouchers";
import VoucherList from "../components/VoucherList";
import "../styles/customer-warehouse-dashboard.css";

export default function CustomerVouchers() {
  const wallet = useVouchers();
  const en = useCustomerText().lang === "en";
  return <main className="customer-portal night-dashboard customer-vouchers">
    <div className="voucher-wallet">
      <Link to="/customer/dashboard">← {en ? "Dashboard" : "Về trang chủ"}</Link>
      <h1>{en ? "My vouchers" : "Voucher của tôi"}</h1>
      <p>{en ? "Choose a voucher before selecting a unit. We’ll apply it automatically when you review the price." : "Chọn voucher rồi chọn ô kho. GoBox sẽ tự áp mã khi bạn kiểm tra báo giá."}</p>
      <VoucherList wallet={wallet} />
    </div>
  </main>;
}
