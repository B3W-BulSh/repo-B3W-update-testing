import { useCustomerText } from "../hooks/useCustomerText";
import { useCustomerActivity } from "../context/CustomerActivityContext";
import { Link, useSearchParams } from "react-router-dom";
import { CalendarClock, Receipt } from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { useBilling } from "../hooks/useBilling";
import { summarizeRentals } from "../domain/usecases/customerSummary";
import DashboardAvatar from "../components/DashboardAvatar";
import StorageCards from "../components/StorageCards";
import WeightWave from "../components/WeightWave";
import CustomerWarehouseScene from "../components/CustomerWarehouseScene";
import "../styles/customer-warehouse-dashboard.css";
import Header from "../components/Header";
import Footer from "../components/Footer";
import "../styles/customer-portal.css";

export default function CustomerDashboard() {
  const { tx, money, lang } = useCustomerText();
  const greeting = lang === "en" ? "Welcome" : "Chào khách quý";
  const { user, updateAvatar } = useAuth();
  const [searchParams] = useSearchParams();
  const previewEmpty = import.meta.env.DEV && searchParams.get("preview") === "empty";
  const { rentals, rentalError: error, refresh } = useCustomerActivity();
  const loading = rentals == null && !error;
  const billing = useBilling();
  const { current, expiring } = summarizeRentals(previewEmpty ? [] : rentals || []);
  const due = billing.due;
  const hasUnits = current.length > 0;
  const ready = previewEmpty || (!loading && !error);
  return <div className="customer-portal warehouse-page night-dashboard">
    <Header active="dashboard" />
    <main className="unit-home">
      <CustomerWarehouseScene occupied={hasUnits || !ready} />
      <div className="unit-home-welcome">
        <div className="unit-home-summary">
          <div className="depot-profile">
            <DashboardAvatar src={user?.avatarUrl} onSelect={updateAvatar} en={lang === "en"} />
            <h1>
              <span className="depot-greeting">{greeting}</span>
              {user?.fullName && <WeightWave text={user.fullName.trim()} />}
            </h1>
          </div>
          {ready && <StorageCards units={current} previewEmpty={previewEmpty} />}
        </div>
      </div>
      {previewEmpty && <p>{tx("Xem thử: chưa thuê kho")} · <Link to="/customer/dashboard">{tx("Về dữ liệu thật")}</Link></p>}
      {!previewEmpty && loading && <div className="warehouse-loading" role="status">{tx("Đang tải kho của bạn…")}</div>}
      {!previewEmpty && error && <div role="alert" className="customer-error">{tx("Chưa tải được thông tin kho đang thuê.")}<button onClick={refresh}>{tx("Thử lại")}</button></div>}
      {!previewEmpty && billing.error && <div role="alert" className="customer-error">{tx("Chưa tải được thông tin thanh toán.")}<button onClick={billing.reloadInvoices}>{tx("Thử lại")}</button></div>}
      <div className="unit-home-tasks">
        {!previewEmpty && (rentals || []).filter(r => r.rentalNotice).map(r => (
          <details key={r.agreementId} className="rounded-xl bg-white p-4 text-slate-900 shadow-sm">
            <summary className="cursor-pointer font-semibold">
              {r.status === "terminated"
                ? (lang === "en" ? "Agreement liquidated" : "Thông báo thanh lý hợp đồng")
                : (lang === "en" ? "Overdue rent" : "Thông báo quá hạn")} · {r.agreementNo}
            </summary>
            <p className="mt-2 text-sm">{r.rentalNotice}</p>
          </details>
        ))}
        {!previewEmpty && !billing.loading && !billing.error && due > 0 && <Link className="warehouse-notice" to="/customer/billing"><Receipt size={20} aria-hidden="true" /><span>{tx("Chờ thanh toán")}: <b>{money(due)}</b></span><strong>{tx("Xem hóa đơn")} →</strong></Link>}
        {ready && expiring.length > 0 && <Link className="warehouse-notice" to="/customer/my-units"><CalendarClock size={20} aria-hidden="true" /><span>{expiring.length} {tx("hợp đồng hết hạn trong 7 ngày tới")}</span><strong>{tx("Xem kho của tôi")} →</strong></Link>}
      </div>
    </main>
    <Footer />
  </div>;
}
