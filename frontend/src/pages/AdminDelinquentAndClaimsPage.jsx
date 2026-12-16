import { useCallback, useEffect, useState } from "react";
import adminOpsExtrasService from "../api/adminOpsExtrasService";

const money = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 });

export default function AdminDelinquentAndClaimsPage({ initialTab = "delinquent" }) {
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
      setError(err.message || "Lỗi tải dữ liệu.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleWaive = async (e) => {
    e.preventDefault();
    if (!waiveTarget) return;
    const trimmed = reason.trim();
    if (trimmed.length < 5 || trimmed.length > 400) {
      setError("Lý do miễn phí trễ hạn phải từ 5 đến 400 ký tự.");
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
      setError(err.message || "Không thể miễn phí trễ hạn.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Quá hạn & Khiếu nại bồi thường toàn hệ thống</h1>
          <p className="text-sm text-zinc-500">Miễn phí trễ hạn (FR-4-12) và theo dõi danh sách bồi thường (FR-4-16).</p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab("delinquent")}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${tab === "delinquent" ? "bg-blue-600 text-white" : "border border-zinc-300"}`}
          >
            Hợp đồng quá hạn ({delinquentCases.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("claims")}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${tab === "claims" ? "bg-blue-600 text-white" : "border border-zinc-300"}`}
          >
            Bồi thường hàng hóa ({claims.length})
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
            Miễn phí trễ hạn cho hợp đồng {waiveTarget.agreementNumber} ({waiveTarget.facilityName})
          </div>
          <textarea
            rows={2}
            required
            minLength={5}
            maxLength={400}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Nhập lý do miễn phí trễ hạn (5–400 ký tự)..."
            className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm"
          />
          <div className="flex gap-2">
            <button type="submit" disabled={submitting} className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50">
              {submitting ? "Đang xử lý..." : "Xác nhận miễn phí"}
            </button>
            <button type="button" onClick={() => { setWaiveTarget(null); setReason(""); }} className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs">
              Huỷ
            </button>
          </div>
        </form>
      )}

      {tab === "delinquent" ? (
        <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-xs uppercase dark:border-zinc-800 dark:bg-zinc-950">
              <tr>
                <th className="px-4 py-3">Cơ sở</th>
                <th className="px-4 py-3">Hợp đồng</th>
                <th className="px-4 py-3">Khách hàng</th>
                <th className="px-4 py-3">Số ngày</th>
                <th className="px-4 py-3">Nợ quá hạn</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={7} className="px-4 py-6 text-center text-zinc-500">Đang tải...</td></tr>
              ) : delinquentCases.length === 0 ? (
                <tr><td colSpan={7} className="px-4 py-6 text-center text-zinc-500">Không có hợp đồng quá hạn.</td></tr>
              ) : delinquentCases.map((c) => (
                <tr key={c.delinquencyCaseId} className="border-b border-zinc-100 dark:border-zinc-800">
                  <td className="px-4 py-3">{c.facilityName}</td>
                  <td className="px-4 py-3 font-mono">{c.agreementNumber}</td>
                  <td className="px-4 py-3">{c.customerName}</td>
                  <td className="px-4 py-3">{c.overdueDays} ngày</td>
                  <td className="px-4 py-3">{money.format(c.overdueAmount || 0)}</td>
                  <td className="px-4 py-3">{c.status}</td>
                  <td className="px-4 py-3 text-right">
                    {!c.isWaived ? (
                      <button type="button" onClick={() => setWaiveTarget(c)} className="rounded bg-amber-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-amber-700">
                        Miễn phí trễ hạn
                      </button>
                    ) : (
                      <span className="text-xs text-emerald-700">Đã miễn phí</span>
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
                <th className="px-4 py-3">Mã ticket</th>
                <th className="px-4 py-3">Cơ sở</th>
                <th className="px-4 py-3">Hợp đồng</th>
                <th className="px-4 py-3">Khách hàng</th>
                <th className="px-4 py-3">Nội dung</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3">Đã chi</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={7} className="px-4 py-6 text-center text-zinc-500">Đang tải...</td></tr>
              ) : claims.length === 0 ? (
                <tr><td colSpan={7} className="px-4 py-6 text-center text-zinc-500">Chưa có khiếu nại bồi thường.</td></tr>
              ) : claims.map((cl) => (
                <tr key={cl.ticketId} className="border-b border-zinc-100 dark:border-zinc-800">
                  <td className="px-4 py-3 font-mono">{cl.ticketCode}</td>
                  <td className="px-4 py-3">{cl.facilityName}</td>
                  <td className="px-4 py-3 font-mono">{cl.agreementNumber || "—"}</td>
                  <td className="px-4 py-3">{cl.customerName}</td>
                  <td className="px-4 py-3">{cl.subject}</td>
                  <td className="px-4 py-3">{cl.status}</td>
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
