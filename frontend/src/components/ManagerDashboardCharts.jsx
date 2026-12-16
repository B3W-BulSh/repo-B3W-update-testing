import { useLanguage } from "../context/LanguageContext";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { BarChart3, ChevronDown, ChevronLeft, ChevronRight, X } from "lucide-react";

/**
 * Biểu đồ của trang Tổng quan Manager + bảng thống kê chi tiết (popup).
 * - Chuyển động chỉ chạy MỘT LẦN khi người dùng cuộn tới biểu đồ lần đầu sau khi vào trang;
 *   cuộn lên/xuống sau đó biểu đồ giữ nguyên.
 * - "Xem chi tiết" mở popup (nền trang phía sau tối đi) có thống kê năm nay và các năm trước.
 */

const MONTHS = ["T1", "T2", "T3", "T4", "T5", "T6", "T7", "T8", "T9", "T10", "T11", "T12"];
const fmtTr = (v) => (v == null ? "—" : `${(v / 1e6).toLocaleString("vi-VN", { maximumFractionDigits: v >= 1e9 ? 1 : 0 })} tr`);
const fmtTy = (v) =>
  v >= 1e9 ? `${(v / 1e9).toLocaleString("vi-VN", { maximumFractionDigits: 2 })} tỷ ₫` : `${(v / 1e6).toLocaleString("vi-VN", { maximumFractionDigits: 0 })} tr ₫`;
const sum = (arr) => arr.reduce((a, b) => a + (b || 0), 0);
const avg = (arr) => {
  const xs = arr.filter((v) => v != null);
  return xs.length ? sum(xs) / xs.length : null;
};

/** Trả về true một lần duy nhất khi phần tử lọt vào màn hình (không reset khi cuộn đi).
    Dùng callback ref để vẫn bắt được phần tử render muộn (sau khi tải dữ liệu). */
/* Thanh cuộn mảnh tông ấm cho các vùng cuộn trong dashboard (vẫn hiện thanh bên phải) */
if (typeof document !== "undefined" && !document.getElementById("gb-scroll-style")) {
  const st = document.createElement("style");
  st.id = "gb-scroll-style";
  st.textContent =
    ".gb-scroll{scrollbar-width:thin;scrollbar-color:#c8c1b6 transparent}" +
    ".gb-scroll::-webkit-scrollbar{width:8px}" +
    ".gb-scroll::-webkit-scrollbar-track{background:transparent}" +
    ".gb-scroll::-webkit-scrollbar-thumb{background:#c8c1b6;border-radius:8px;border:2px solid #fffefa}" +
    ".gb-scroll::-webkit-scrollbar-thumb:hover{background:#9a9389}";
  document.head.appendChild(st);
}

export function useInViewOnce(threshold = 0.25) {
  const [el, setEl] = useState(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (seen || !el) return undefined;
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce || typeof IntersectionObserver === "undefined") {
      setSeen(true);
      return undefined;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setSeen(true);
          io.disconnect();
        }
      },
      { threshold }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [el, seen, threshold]);
  return [setEl, seen];
}

/* Số chạy từ 0 lên giá trị khi `run` bật */
function CountUp({ value, run, duration = 900, delay = 0, format = (v) => Math.round(v) }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (!run) return undefined;
    let raf;
    const t0 = performance.now() + delay;
    const tick = (t) => {
      const p = Math.min(1, Math.max(0, (t - t0) / duration));
      setShown(value * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [run, value, duration, delay]);
  return <>{format(run ? shown : 0)}</>;
}

/* ---------- Cột doanh thu 12 tháng: các cột mọc từ thấp lên cao ---------- */
export function RevenueBars({ values, compare, animate = true, height = 190, highlight }) {
  const { t } = useLanguage();
  const max = Math.max(...values.map((v) => v || 0), ...(compare || []).map((v) => v || 0), 1);
  return (
    <div>
      <div className="flex items-end gap-[6px] border-b border-[#deddd7] px-0.5" style={{ height: height + 22 }}>
        {values.map((v, i) => {
          const h = v ? (v / max) * height : 0;
          const ch = compare?.[i] ? (compare[i] / max) * height : 0;
          const isHi = i === highlight;
          return (
            <div key={i} className="relative flex h-full flex-1 flex-col items-center justify-end" title={`${MONTHS[i]}: ${v ? fmtTy(v) : t("fm.missing")}`}>
              <span
                className="mb-1 whitespace-nowrap text-[10px] font-semibold text-[#655e54] transition-opacity duration-500"
                style={{ opacity: animate && v ? 1 : 0, transitionDelay: `${350 + i * 60}ms` }}
              >
                {v ? Math.round(v / 1e6) : ""}
              </span>
              <div className="relative flex w-full items-end justify-center" style={{ height }}>
                {ch > 0 && (
                  <div
                    className="absolute bottom-0 w-full rounded-t border border-dashed border-[#b8ad9c] transition-[height] duration-700 ease-out"
                    style={{ height: animate ? ch : 0, transitionDelay: `${i * 60}ms` }}
                    aria-hidden="true"
                  />
                )}
                <div
                  className="relative w-[70%] rounded-t transition-[height] duration-700 ease-out motion-reduce:transition-none"
                  style={{
                    height: animate ? h : 0,
                    transitionDelay: `${i * 60}ms`,
                    background: v == null ? "transparent" : isHi ? "#835132" : "#282828",
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-1.5 flex gap-[6px] px-0.5">
        {MONTHS.map((m, i) => (
          <span key={m} className={`flex-1 text-center text-[11px] ${i === highlight ? "font-bold text-[#835132]" : "text-[#655e54]"}`}>
            {m}
          </span>
        ))}
      </div>
    </div>
  );
}

/* ---------- Thanh lấp đầy theo loại kho: quét từ trái sang + số chạy ---------- */
export function TypeFillBars({ groups, animate = true, alertRate = 90, onClick }) {
  const { t } = useLanguage();
  return (
    <div className="space-y-3 pt-1">
      {groups.map((g, i) => (
        <button
          key={g.key}
          type="button"
          data-scroll-item
          onClick={onClick}
          className="flex w-full items-center gap-2.5 text-left text-xs"
          title={t("fm.fill_detail")}
        >
          <span
            className="w-28 truncate text-[#282828] transition-[opacity,transform] duration-500"
            style={{ opacity: animate ? 1 : 0, transform: animate ? "none" : "translateX(-8px)", transitionDelay: `${i * 90}ms` }}
          >
            {g.name}
            {g.area ? ` ${g.area} m²` : ""}
          </span>
          <span className="relative h-3.5 flex-1 overflow-hidden rounded bg-[#f1f0ea]">
            <span
              className="absolute inset-y-0 left-0 rounded transition-[width] duration-[900ms] ease-out motion-reduce:transition-none"
              style={{ width: animate ? `${g.rate}%` : "0%", transitionDelay: `${150 + i * 90}ms`, background: g.cold ? "#1769aa" : "#835132" }}
            />
            {/* vạch ngưỡng cảnh báo */}
            <span className="absolute inset-y-0 w-px bg-[#c70036]/40" style={{ left: `${alertRate}%` }} aria-hidden="true" />
          </span>
          <span className={`w-10 text-right font-bold tabular-nums ${g.rate >= alertRate ? "text-[#c70036]" : "text-[#282828]"}`}>
            <CountUp value={g.rate} run={animate} delay={150 + i * 90} format={(v) => `${Math.round(v)}%`} />
          </span>
        </button>
      ))}
    </div>
  );
}

/* ---------- Chọn năm: ‹  Năm 2026 ⌄  › ---------- */
function YearPicker({ years, year, onYear }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const sorted = [...years].sort((a, b) => a - b); // cũ → mới
  const idx = sorted.indexOf(year);
  const newest = sorted[sorted.length - 1];
  const go = (d) => {
    const next = sorted[idx + d];
    if (next != null) onYear(next);
  };
  const arrow =
    "flex h-8 w-8 items-center justify-center rounded-md border border-[#d2cfc6] bg-[#fffefa] text-[#4e493f] transition hover:bg-[#f1f0ea] disabled:cursor-not-allowed disabled:opacity-40";
  return (
    <div className="relative ml-auto flex items-center gap-1.5 rounded-lg border border-[#deddd7] bg-[#f7f5ef] p-1">
      <button type="button" className={arrow} onClick={() => go(-1)} disabled={idx <= 0} aria-label={t("fm.prev_year")}>
        <ChevronLeft size={16} />
      </button>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="flex min-w-[132px] items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-semibold text-[#282828] hover:bg-[#eeeae2]"
      >
        {t("fm.year")} {year}
        {year === newest && <span className="text-[11px] font-normal text-[#835132]">({t("fm.current_year")})</span>}
        <ChevronDown size={14} className={`text-[#655e54] transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      <button type="button" className={arrow} onClick={() => go(1)} disabled={idx >= sorted.length - 1} aria-label={t("fm.next_year")}>
        <ChevronRight size={16} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-[1]" onClick={() => setOpen(false)} aria-hidden="true" />
          <ul role="listbox" className="absolute left-1/2 top-[calc(100%+6px)] z-[2] w-[170px] -translate-x-1/2 overflow-hidden rounded-lg border border-[#d2cfc6] bg-[#fffefa] py-1 shadow-[0_10px_24px_rgba(40,40,40,0.15)]">
            {[...sorted].reverse().map((y) => (
              <li key={y}>
                <button
                  type="button"
                  role="option"
                  aria-selected={y === year}
                  onClick={() => {
                    onYear(y);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between px-3 py-2 text-left text-[13px] ${
                    y === year ? "bg-[#f1f0ea] font-bold text-[#282828]" : "text-[#4e493f] hover:bg-[#f7f5ef]"
                  }`}
                >
                  {t("fm.year")} {y}
                  {y === newest && <span className="text-[11px] font-normal text-[#835132]">{t("fm.current_year")}</span>}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/* ---------- Popup thống kê (nền tối phía sau) ---------- */
export function StatsModal({ open, onClose, title, subtitle, years, year, onYear, children }) {
  const { t } = useLanguage();
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.__goboxLenis?.stop?.(); // dừng cuộn trang phía sau
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      window.__goboxLenis?.start?.();
    };
  }, [open, onClose]);

  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-[#1f1d1a]/55 backdrop-blur-[2px] animate-[gbFade_.2s_ease-out]" onClick={onClose} aria-hidden="true" />
      <div className="relative flex max-h-[90vh] w-full max-w-[880px] flex-col overflow-hidden rounded-xl border border-[#d2cfc6] bg-[#fffefa] shadow-[0_24px_60px_rgba(31,29,26,0.35)] animate-[gbPop_.22s_ease-out]">
        <style>{`@keyframes gbFade{from{opacity:0}to{opacity:1}}@keyframes gbPop{from{opacity:0;transform:translateY(10px) scale(.98)}to{opacity:1;transform:none}}`}</style>
        <div className="flex flex-wrap items-center gap-3 border-b border-[#deddd7] px-5 py-4">
          <BarChart3 size={20} className="text-[#835132]" aria-hidden="true" />
          <div className="min-w-0">
            <h3 className="text-[17px] font-bold text-[#282828]">{title}</h3>
            {subtitle && <p className="text-xs text-[#655e54]">{subtitle}</p>}
          </div>
          <YearPicker years={years} year={year} onYear={onYear} />
          <button type="button" onClick={onClose} className="rounded-md p-1.5 text-[#655e54] hover:bg-[#f1f0ea]" aria-label={t("fm.close")}>
            <X size={18} />
          </button>
        </div>
        <div data-lenis-prevent className="gb-scroll overflow-y-auto overscroll-contain px-5 py-5">{children}</div>
      </div>
    </div>,
    document.body
  );
}

function StatTile({ label, value, sub, tone = "" }) {
  return (
    <div className="rounded-lg border border-[#d2cfc6] bg-[#f7f5ef] p-3">
      <div className="text-[11px] font-semibold uppercase tracking-wide text-[#655e54]">{label}</div>
      <div className={`mt-1 text-[20px] font-bold text-[#282828] ${tone}`}>{value}</div>
      {sub && <div className="mt-0.5 text-[11px] text-[#655e54]">{sub}</div>}
    </div>
  );
}

function Delta({ pct }) {
  if (pct == null || !Number.isFinite(pct)) return <span className="text-[#9a9389]">—</span>;
  const up = pct >= 0;
  return (
    <span className={up ? "text-[#027a48]" : "text-[#c70036]"}>
      {up ? "▲" : "▼"} {Math.abs(pct).toFixed(1)}%
    </span>
  );
}

/* Chạy lại chuyển động mỗi khi đổi năm trong popup */
function useReplay(dep) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    setOn(false);
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setOn(true)));
    return () => cancelAnimationFrame(id);
  }, [dep]);
  return on;
}

/* ---------- Chi tiết doanh thu theo năm ---------- */
export function RevenueDetail({ byYear, year }) {
  const { t } = useLanguage();
  const values = byYear?.[year];
  const prev = byYear?.[year - 1];
  const run = useReplay(year);
  if (!values) return <p className="py-10 text-center text-sm text-[#655e54]">{t("fm.no_revenue")} {year}.</p>;

  const total = sum(values);
  const months = values.filter((v) => v != null).length;
  const prevSame = prev ? sum(prev.slice(0, months)) : null;
  let best = 0;
  values.forEach((v, i) => {
    if ((v || 0) > (values[best] || 0)) best = i;
  });
  const quarters = [0, 1, 2, 3].map((q) => sum(values.slice(q * 3, q * 3 + 3)));
  const prevQuarters = prev ? [0, 1, 2, 3].map((q) => sum(prev.slice(q * 3, q * 3 + 3))) : null;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label={t("fm.total")} value={fmtTy(total)} sub={months < 12 ? `${months} ${t("fm.months")}` : t("fm.whole")} tone="!text-[#91452f]" />
        <StatTile label={t("fm.average")} value={fmtTr(total / Math.max(months, 1))} />
        <StatTile label={t("fm.best_month")} value={MONTHS[best]} sub={fmtTr(values[best])} />
        <StatTile label={`${t("fm.compare")} ${year - 1}`} value={<Delta pct={prevSame ? ((total - prevSame) / prevSame) * 100 : null} />} sub={prevSame ? `${year - 1}: ${fmtTy(prevSame)}` : t("fm.no_data")} />
      </div>

      <div>
        <div className="mb-2 flex flex-wrap items-center gap-3 text-[11px] text-[#655e54]">
          <span className="font-bold text-[#282828]">{t("fm.by_month")} · {year}</span>
          <span className="ml-auto inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-[#282828]" /> {year}
          </span>
          {prev && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm border border-dashed border-[#b8ad9c]" /> {year - 1}
            </span>
          )}
          <span>{t("fm.scale")}</span>
        </div>
        <RevenueBars values={values} compare={prev} animate={run} height={200} highlight={best} />
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-[#f1f0ea] text-left text-[#4e493f]">
              <th className="px-3 py-2 font-bold">{t("fm.quarter")}</th>
              <th className="px-3 py-2 text-right font-bold">Doanh thu {year}</th>
              <th className="px-3 py-2 text-right font-bold">{year - 1}</th>
              <th className="px-3 py-2 text-right font-bold">{t("fm.change")}</th>
            </tr>
          </thead>
          <tbody>
            {quarters.map((q, i) => (
              <tr key={i} className="border-b border-[#deddd7]">
                <td className="px-3 py-2 font-semibold text-[#282828]">{t("fm.quarter")} {i + 1}</td>
                <td className="px-3 py-2 text-right font-semibold text-[#282828]">{q ? fmtTr(q) : "—"}</td>
                <td className="px-3 py-2 text-right text-[#655e54]">{prevQuarters ? fmtTr(prevQuarters[i]) : "—"}</td>
                <td className="px-3 py-2 text-right">
                  <Delta pct={q && prevQuarters?.[i] ? ((q - prevQuarters[i]) / prevQuarters[i]) * 100 : null} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ---------- Chi tiết lấp đầy theo loại kho theo năm ---------- */
export function OccupancyDetail({ byYear, year, alertRate = 90 }) {
  const { t } = useLanguage();
  const types = byYear?.[year];
  const prevTypes = byYear?.[year - 1];
  const run = useReplay(year);
  const rows = useMemo(
    () =>
      (types || []).map((t) => {
        const a = avg(t.months);
        const p = prevTypes?.find((x) => x.key === t.key);
        const pa = p ? avg(p.months) : null;
        return { ...t, avg: a, prevAvg: pa };
      }),
    [types, prevTypes]
  );
  if (!types) return <p className="py-10 text-center text-sm text-[#655e54]">{t("fm.no_fill")} {year}.</p>;

  const overall = avg(rows.map((r) => r.avg));
  const prevOverall = prevTypes ? avg(rows.map((r) => r.prevAvg)) : null;
  const hi = rows.reduce((a, b) => (b.avg > a.avg ? b : a), rows[0]);
  const lo = rows.reduce((a, b) => (b.avg < a.avg ? b : a), rows[0]);
  const label = (r) => `${r.name} ${r.area} m²`;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <StatTile label={t("fm.average_occupancy")} value={`${overall.toFixed(1)}%`} sub={t("fm.average_across_unit_types")} tone="!text-[#835132]" />
        <StatTile label={t("fm.highest")} value={`${hi.avg.toFixed(0)}%`} sub={label(hi)} />
        <StatTile label={t("fm.lowest")} value={`${lo.avg.toFixed(0)}%`} sub={label(lo)} />
        <StatTile
          label={`So với ${year - 1}`}
          value={prevOverall != null ? <Delta pct={overall - prevOverall} /> : "—"}
          sub={prevOverall != null ? `${year - 1}: ${prevOverall.toFixed(1)}% (điểm %)` : t("fm.no_data")}
        />
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="bg-[#f1f0ea] text-left text-[#4e493f]">
              <th className="px-3 py-2 font-bold">{t("fm.kind")}</th>
              <th className="px-3 py-2 font-bold">{t("fm.average_occupancy")}</th>
              <th className="px-3 py-2 font-bold">{t("fm.monthly_jan_dec")}</th>
              <th className="px-3 py-2 text-right font-bold">{t("fm.compared_with")} {year - 1}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.key} className="border-b border-[#deddd7]">
                <td className="whitespace-nowrap px-3 py-2.5 font-semibold text-[#282828]">
                  <span className={`mr-1.5 inline-block h-2 w-2 rounded-full ${r.cold ? "bg-[#1769aa]" : "bg-[#835132]"}`} />
                  {label(r)}
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="relative h-2.5 w-32 overflow-hidden rounded bg-[#f1f0ea]">
                      <span
                        className="absolute inset-y-0 left-0 rounded transition-[width] duration-700 ease-out"
                        style={{ width: run ? `${r.avg}%` : "0%", transitionDelay: `${i * 80}ms`, background: r.cold ? "#1769aa" : "#835132" }}
                      />
                    </span>
                    <span className={`font-bold tabular-nums ${r.avg >= alertRate ? "text-[#c70036]" : "text-[#282828]"}`}>{r.avg.toFixed(0)}%</span>
                  </div>
                </td>
                <td className="px-3 py-2.5">
                  <div className="flex h-7 items-end gap-[3px]" aria-label={`Lấp đầy theo tháng của ${label(r)}`}>
                    {r.months.map((v, m) => (
                      <span
                        key={m}
                        title={`${MONTHS[m]}: ${v == null ? t("fm.missing") : `${v}%`}`}
                        className="w-2 rounded-t-sm transition-[height] duration-500 ease-out"
                        style={{
                          height: run && v != null ? `${Math.max(8, v)}%` : "0%",
                          transitionDelay: `${i * 80 + m * 25}ms`,
                          background: v == null ? "transparent" : r.cold ? "#1769aa" : "#835132",
                          opacity: v != null && v >= alertRate ? 1 : 0.55,
                        }}
                      />
                    ))}
                  </div>
                </td>
                <td className="px-3 py-2.5 text-right">{r.prevAvg != null ? <Delta pct={r.avg - r.prevAvg} /> : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-[11px] text-[#9a9389]">{t("fm.bold_bars_indicate_months_with_occupancy_of")} {alertRate}{t("fm.or_higher_year_over_year_changes_are_in_percentage")}</p>
      </div>
    </div>
  );
}
