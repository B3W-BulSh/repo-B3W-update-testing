import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import audit from "../api/adminAuditLogService";

const initial = { pageNumber: 1, pageSize: 20 };
const input = "mt-1 block w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm";
const button = "rounded-lg border border-stone-300 px-3 py-2 text-sm font-semibold disabled:opacity-40";

export default function AdminLoginHistory() {
  const { lang } = useLanguage();
  const l = (vi, en) => lang === "vi" ? vi : en;
  const [query, setQuery] = useState(initial);
  const [report, setReport] = useState(null);
  const [failed, setFailed] = useState(false);
  const [from, setFrom] = useState("");
  const results = {
    succeeded: l("Thành công", "Successful"), failed: l("Thất bại", "Failed"),
    locked: l("Bị khóa", "Locked"), blocked: l("Bị chặn", "Blocked"),
  };
  const format = new Intl.DateTimeFormat(lang === "vi" ? "vi-VN" : "en-GB", {
    dateStyle: "short", timeStyle: "medium", timeZone: "Asia/Ho_Chi_Minh",
  });

  useEffect(() => {
    const controller = new AbortController();
    audit.getLoginHistory(query, controller.signal)
      .then(data => { if (!controller.signal.aborted) setReport(data); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [query]);

  function load(params) {
    setReport(null);
    setFailed(false);
    setQuery({ ...params });
  }

  function apply(event) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const filters = { ...initial };
    for (const [key, value] of values) if (value.trim()) filters[key] = value.trim();
    if (filters.fromDate) filters.fromDate += "T00:00:00+07:00";
    if (filters.toDate) filters.toDate += "T23:59:59.9999999+07:00";
    load(filters);
  }

  const { histories, summary } = report ?? {};
  const title = l("Lịch sử đăng nhập", "Login history");
  return <div className="reference-dashboard mx-auto max-w-7xl space-y-5">
    <div className="reference-toolbar">
      <h1 className="text-2xl font-bold">{title}</h1>
      <button className={button} onClick={() => load(query)}><RefreshCw size={16} className="mr-2 inline" />{l("Làm mới", "Refresh")}</button>
    </div>
    <form onSubmit={apply} onReset={() => { setFrom(""); load(initial); }}
      className="reference-card grid items-end gap-3 p-4 text-sm sm:grid-cols-2 lg:grid-cols-5">
      <label>Email<input className={input} name="attemptedEmail" type="search" /></label>
      <label>{l("ID tài khoản", "User ID")}<input className={input} name="userId" type="number" min="1" /></label>
      <label>{l("Kết quả", "Result")}<select className={input} name="result">
        <option value="">{l("Tất cả", "All")}</option>
        {Object.entries(results).map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select></label>
      <label>{l("Từ ngày", "From")}<input className={input} type="date" name="fromDate" onChange={event => setFrom(event.target.value)} /></label>
      <label>{l("Đến ngày", "To")}<input className={input} type="date" name="toDate" min={from} /></label>
      <label className="flex items-center gap-2 self-center sm:col-span-2">
        <input name="isSuspiciousOnly" type="checkbox" value="true" />{l("Chỉ hiện lượt đáng ngờ", "Suspicious only")}
      </label>
      <div className="flex justify-end gap-2 sm:col-span-2 lg:col-span-3">
        <button type="reset" className={button}>{l("Xóa bộ lọc", "Clear filters")}</button>
        <button className="rounded-lg bg-[#295F56] px-5 py-2 font-semibold text-white">{l("Lọc", "Filter")}</button>
      </div>
    </form>
    {failed ? <p role="alert">{l("Không tải được lịch sử đăng nhập. Hãy thử làm mới.", "Could not load login history. Try refreshing.")}</p>
      : !report ? <p role="status">{l("Đang tải…", "Loading…")}</p> : <>
      <div className="grid grid-cols-2 gap-2 text-sm lg:grid-cols-6">
        {[[l("Tổng lượt", "Attempts"), summary.totalAttempts], [results.succeeded, summary.succeededAttempts],
          [results.failed, summary.failedAttempts], [results.locked, summary.lockedAttempts],
          [results.blocked, summary.blockedAttempts], [l("Đáng ngờ", "Suspicious"), summary.suspiciousAttemptsCount]]
          .map(([text, value]) => <div className="reference-card p-3" key={text}>{text}<strong className="mt-1 block text-xl">{value}</strong></div>)}
      </div>
      <section className="reference-card overflow-x-auto p-4">
        <table aria-label={title} className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-stone-100"><tr>
            {[l("Tài khoản", "Account"), l("Thời gian (UTC+7)", "Time (UTC+7)"), "IP", l("Thiết bị / Trình duyệt", "Device / Browser"), l("Kết quả", "Result")]
              .map(text => <th className="p-3" key={text}>{text}</th>)}
          </tr></thead>
          <tbody>{histories.items.map(row => <tr key={row.id} className="border-b border-stone-200 align-top">
            <td className="max-w-60 break-words p-3">{row.userId
              ? <Link className="underline" to={"/admin/users/" + row.userId}>{row.attemptedEmail || "—"} · #{row.userId}</Link>
              : row.attemptedEmail || "—"}</td>
            <td className="p-3">{format.format(new Date(row.occurredAt))}</td>
            <td className="max-w-40 break-all p-3">{row.ipAddress || "—"}</td>
            <td className="max-w-xs break-words p-3">{row.userAgent || "—"}</td>
            <td className="p-3"><span className={row.result === "succeeded" ? "text-emerald-800" : "text-red-800"}>{results[row.result] || row.result}</span>
              {row.isSuspicious && <p className="text-amber-800">{l("Đáng ngờ", "Suspicious")} · {row.suspiciousReason}</p>}</td>
          </tr>)}</tbody>
        </table>
        {!histories.items.length && <p className="py-8 text-center">{l("Không có lượt đăng nhập phù hợp.", "No matching sign-ins.")}</p>}
        {histories.totalPages > 1 && <div className="mt-4 flex items-center justify-end gap-3">
          <button className={button} disabled={query.pageNumber <= 1} onClick={() => load({ ...query, pageNumber: query.pageNumber - 1 })}>{l("Trang trước", "Previous")}</button>
          {query.pageNumber} / {histories.totalPages}
          <button className={button} disabled={query.pageNumber >= histories.totalPages} onClick={() => load({ ...query, pageNumber: query.pageNumber + 1 })}>{l("Trang sau", "Next")}</button>
        </div>}
      </section>
    </>}
  </div>;
}
