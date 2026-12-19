import { useCallback, useEffect, useState } from "react";
import adminOpsExtrasService from "../api/adminOpsExtrasService";
import { useLanguage } from "../context/LanguageContext";
import { operationsLabel } from "../locales/operations";
import { useStorageNames } from "../hooks/useStorageNames";

const money = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 });

export default function AdminDelinquentAndClaimsPage({ initialTab = "delinquent" }) {
  const names = useStorageNames();
  const { lang, translateStatus } = useLanguage();
  const L = operationsLabel(lang);
  const [tab, setTab] = useState(initialTab);
  const [delinquentCases, setDelinquentCases] = useState([]);
  const [claims, setClaims] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [waiveTarget, setWaiveTarget] = useState(null);
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [dc, cl] = await Promise.all([
        adminOpsExtrasService.getDelinquentCases(),
        adminOpsExtrasService.getCompensationClaims(),
      ]);
      setDelinquentCases(dc);
      setClaims(cl);
    } catch (err) {
      setError(err.message || L("Lỗi tải dữ liệu.", "Unable to load data."));
    } finally {
      setLoading(false);
    }
  }, [L]);

  useEffect(() => {
    load();
  }, [load]);

  const handleWaive = async (e) => {
    e.preventDefault();
    if (!waiveTarget) return;
    const trimmed = reason.trim();
    if (trimmed.length < 5 || trimmed.length > 400) {
      setError(L("Lý do miễn phí trễ hạn phải từ 5 đến 400 ký tự.", "The waiver reason must be 5 to 400 characters."));
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      await adminOpsExtrasService.waiveLateFee(waiveTarget.agreementId, trimmed);
      setWaiveTarget(null);
      setReason("");
      await load();
    } catch (err) {
      setError(err.message || L("Không thể miễn phí trễ hạn.", "Unable to waive the late fee."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">{L("Quá hạn & Khiếu nại bồi thường toàn hệ thống", "System-wide overdue agreements & compensation claims")}</h1>
          <p className="text-sm text-zinc-500">{L("Miễn phí trễ hạn (FR-4-12) và theo dõi danh sách bồi thường (FR-4-16).", "Waive late fees (FR-4-12) and track compensation claims (FR-4-16).")}</p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab("delinquent")}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${tab === "delinquent" ? "bg-blue-600 text-white" : "border border-zinc-300"}`}
          >
            {L("Hợp đồng quá hạn", "Overdue agreements")} ({delinquentCases.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("claims")}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${tab === "claims" ? "bg-blue-600 text-white" : "border border-zinc-300"}`}
          >
            {L("Bồi thường hàng hóa", "Goods compensation")} ({claims.length})
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {waiveTarget && (
        <form onSubmit={handleWaive} className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-3">
          <div className="text-sm font-semibold">
            {L("Miễn phí trễ hạn cho hợp đồng", "Waive late fee for agreement")} {waiveTarget.agreementNumber} ({names.facility(waiveTarget.facilityName)})
          </div>
          <textarea
            rows={2}
            required
            minLength={5}
            maxLength={400}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={L("Nhập lý do miễn phí trễ hạn (5–400 ký tự)...", "Enter the waiver reason (5–400 characters)...")}
            className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm"
          />
          <div className="flex gap-2">
            <button type="submit" disabled={submitting} className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50">
              {submitting ? L("Đang xử lý...", "Processing...") : L("Xác nhận miễn phí", "Confirm waiver")}
            </button>
            <button type="button" onClick={() => { setWaiveTarget(null); setReason(""); }} className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs">
              {L("Huỷ", "Cancel")}
            </button>
          </div>
        </form>
      )}

      {tab === "delinquent" ? (
        <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-xs uppercase dark:border-zinc-800 dark:bg-zinc-950">
              <tr>
                <th className="px-4 py-3">{L("Cơ sở", "Facility")}</th>
                <th className="px-4 py-3">{L("Hợp đồng", "Agreement")}</th>
                <th className="px-4 py-3">{L("Khách hàng", "Customer")}</th>
                <th className="px-4 py-3">{L("Số ngày", "Days")}</th>
                <th className="px-4 py-3">{L("Nợ quá hạn", "Overdue amount")}</th>
                <th className="px-4 py-3">{L("Trạng thái", "Status")}</th>
                <th className="px-4 py-3 text-right">{L("Thao tác", "Actions")}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={7} className="px-4 py-6 text-center text-zinc-500">{L("Đang tải...", "Loading...")}</td></tr>
              ) : delinquentCases.length === 0 ? (
                <tr><td colSpan={7} className="px-4 py-6 text-center text-zinc-500">{L("Không có hợp đồng quá hạn.", "No overdue agreements.")}</td></tr>
              ) : delinquentCases.map((c) => (
                <tr key={c.delinquencyCaseId} className="border-b border-zinc-100 dark:border-zinc-800">
                  <td className="px-4 py-3">{names.facility(c.facilityName)}</td>
                  <td className="px-4 py-3 font-mono">{c.agreementNumber}</td>
                  <td className="px-4 py-3">{c.customerName}</td>
                  <td className="px-4 py-3">{c.overdueDays} {L("ngày", "days")}</td>
                  <td className="px-4 py-3">{money.format(c.overdueAmount || 0)}</td>
                  <td className="px-4 py-3">{translateStatus(c.status)}</td>
                  <td className="px-4 py-3 text-right">
                    {!c.isWaived ? (
                      <button type="button" onClick={() => setWaiveTarget(c)} className="rounded bg-amber-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-amber-700">
                        {L("Miễn phí trễ hạn", "Waive late fee")}
                      </button>
                    ) : (
                      <span className="text-xs text-emerald-700">{L("Đã miễn phí", "Waived")}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-xs uppercase dark:border-zinc-800 dark:bg-zinc-950">
              <tr>
                <th className="px-4 py-3">{L("Mã ticket", "Ticket code")}</th>
                <th className="px-4 py-3">{L("Cơ sở", "Facility")}</th>
                <th className="px-4 py-3">{L("Hợp đồng", "Agreement")}</th>
                <th className="px-4 py-3">{L("Khách hàng", "Customer")}</th>
                <th className="px-4 py-3">{L("Nội dung", "Subject")}</th>
                <th className="px-4 py-3">{L("Trạng thái", "Status")}</th>
                <th className="px-4 py-3">{L("Đã chi", "Paid out")}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={7} className="px-4 py-6 text-center text-zinc-500">{L("Đang tải...", "Loading...")}</td></tr>
              ) : claims.length === 0 ? (
                <tr><td colSpan={7} className="px-4 py-6 text-center text-zinc-500">{L("Chưa có khiếu nại bồi thường.", "No compensation claims yet.")}</td></tr>
              ) : claims.map((cl) => (
                <tr key={cl.ticketId} className="border-b border-zinc-100 dark:border-zinc-800">
                  <td className="px-4 py-3 font-mono">{cl.ticketCode}</td>
                  <td className="px-4 py-3">{names.facility(cl.facilityName)}</td>
                  <td className="px-4 py-3 font-mono">{cl.agreementNumber || "—"}</td>
                  <td className="px-4 py-3">{cl.customerName}</td>
                  <td className="px-4 py-3">{cl.subject}</td>
                  <td className="px-4 py-3">{translateStatus(cl.status)}</td>
                  <td className="px-4 py-3">{cl.paidAmount != null ? money.format(cl.paidAmount) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
