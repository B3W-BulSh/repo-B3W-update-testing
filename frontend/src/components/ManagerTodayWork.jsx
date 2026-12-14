import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Brush, ChevronDown, ClipboardCheck, LogIn, LogOut, Wrench, UserX } from "lucide-react";

/**
 * Khối "Việc cần làm hôm nay" + "Nhân sự hôm nay" cho trang Tổng quan Manager.
 * Mô hình làm việc: KHÔNG chia ca — nhân viên chỉ được giao việc khi khung giờ đó có việc.
 * Một khung giờ có thể có nhiều khách nhận/trả kho cùng lúc và việc dọn dẹp ô khác.
 *
 * task:  { id, start, end, type, title, unit (mã ô hoặc khu), staff: [{ id, name }], status?: "late" }
 * staff: { id, name, code? }
 */

const card =
  "rounded-lg border border-[#d2cfc6] bg-[#fffefa] shadow-[0_1px_3px_rgba(40,40,40,0.06)] dark:border-zinc-800 dark:bg-zinc-900";

export const TASK_TYPES = {
  checkin: { label: "Nhận kho", icon: LogIn, color: "#027a48", pill: "bg-[#e6f4ec] text-[#027a48]" },
  checkout: { label: "Trả kho", icon: LogOut, color: "#835132", pill: "bg-[#f3e9db] text-[#835132]" },
  cleaning: { label: "Dọn dẹp", icon: Brush, color: "#12629f", pill: "bg-[#e7f4fc] text-[#12629f]" },
  inspection: { label: "Kiểm tra", icon: ClipboardCheck, color: "#b54708", pill: "bg-[#fef0c7] text-[#b54708]" },
  maintenance: { label: "Bảo trì", icon: Wrench, color: "#4e493f", pill: "bg-[#eeeae2] text-[#4e493f]" },
};

const FILTERS = [
  { key: "checkin", label: "Nhận kho", types: ["checkin"] },
  { key: "checkout", label: "Trả kho", types: ["checkout"] },
  { key: "cleaning", label: "Dọn dẹp", types: ["cleaning"] },
  { key: "inspection", label: "Kiểm tra & bảo trì", types: ["inspection", "maintenance"] },
  { key: "unassigned", label: "Chưa phân công" },
];

const hm = (value) => {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "--:--";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
const initials = (name = "?") => name.trim().split(/\s+/).pop()?.charAt(0)?.toUpperCase() || "?";

/** "HH:mm" hoặc ISO → mốc thời gian hôm nay */
function toTodayTime(v, now) {
  if (!v) return null;
  if (/^\d{1,2}:\d{2}$/.test(v)) {
    const [h, m] = v.split(":").map(Number);
    const d = new Date(now);
    d.setHours(h, m, 0, 0);
    return d.getTime();
  }
  const t = new Date(v).getTime();
  return Number.isNaN(t) ? null : t;
}

/** Online = backend báo isOnline, hoặc đang trong giờ làm việc */
export function staffPresence(s, now = Date.now()) {
  const start = toTodayTime(s?.workStart, now);
  const end = toTodayTime(s?.workEnd, now);
  const online = typeof s?.isOnline === "boolean" ? s.isOnline : start != null && end != null && start <= now && now < end;
  return { online, start, end, hours: start != null && end != null ? `${hm(start)} – ${hm(end)}` : "" };
}

function OnlineBadge({ online }) {
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${
        online ? "bg-[#e6f4ec] text-[#027a48]" : "bg-[#f1f0ea] text-[#9a9389]"
      }`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${online ? "bg-[#12b76a]" : "bg-[#c8c1b6]"}`} />
      {online ? "Online" : "Offline"}
    </span>
  );
}

/** Trạng thái của 1 việc theo giờ hiện tại */
export function taskState(task, now = Date.now()) {
  const s = new Date(task.start).getTime();
  const e = new Date(task.end || task.start).getTime();
  if (task.status === "late") return "late";
  if (task.status === "done") return "done";
  if (e <= now) return "done";
  if (s <= now && now < e) return "doing";
  return "upcoming";
}


/* ---------- Vùng cuộn có mũi tên báo "còn bên dưới" ----------
   Quy tắc con lăn:
   1. Chuột đang ở trong khung → con lăn cuộn khung. Cuộn tới đầu/cuối khung thì trang vẫn đứng yên
      trong CÙNG lượt lăn đó. Dừng tay rồi lăn LƯỢT THỨ 2 cùng chiều → trang mới cuộn tiếp.
   2. Ngoại lệ: đang lướt cả trang (các cú lăn liên tục, cách nhau < 350 ms) mà khung trôi ngang qua con trỏ
      thì vẫn cho trang lướt tiếp, để không bị "vướng" khi lướt từ đầu tới cuối trang.
      Chỉ cần dừng tay một nhịp (≥ 350 ms) hoặc nhích chuột là lần lăn sau sẽ cuộn khung.
   3. Đưa chuột ra khỏi khung → con lăn lại cuộn trang.
   Khi khung đang giữ con lăn: viền khung đậm lên. */
const PAGE_GESTURE_GAP_MS = 350;
const ARM_MOVE_PX = 4;
let lastPageWheelAt = 0; // thời điểm cú lăn gần nhất dành cho trang (dùng chung mọi khung)
if (typeof window !== "undefined" && !window.__gbPageWheelWatch) {
  window.__gbPageWheelWatch = true;
  window.addEventListener(
    "wheel",
    (e) => {
      if (!e.__gbHandledByBox) lastPageWheelAt = performance.now();
    },
    { passive: true }
  );
}

// maxHeight (px): khung co giãn theo nội dung, chỉ cuộn khi vượt quá chiều cao này (ít dữ liệu thì không chừa khoảng trống)
export function ScrollArea({ className = "", children, itemLabel = "mục", scrollToSelector, maxHeight }) {
  const ref = useRef(null);
  const [hint, setHint] = useState({ below: 0, atTop: true });
  const [armed, setArmed] = useState(false);
  const armedRef = useRef(false);
  const lastPosRef = useRef(null);
  const lastBoxWheelRef = useRef(0); // cú lăn gần nhất khi chuột trong khung
  const passDirRef = useRef(0); // ≠ 0: đang chuyển cú lăn cho trang theo chiều này

  const setArm = (v) => {
    if (armedRef.current === v) return;
    armedRef.current = v;
    setArmed(v);
  };

  // Quyết định từng cú lăn: khung cuộn hay trang cuộn
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      const now = performance.now();
      if (!armedRef.current) {
        const pageGestureOngoing = now - lastPageWheelAt < PAGE_GESTURE_GAP_MS;
        if (pageGestureOngoing) {
          // Đang lướt trang: cho trang chạy tiếp
          el.removeAttribute("data-lenis-prevent");
          if (!window.__goboxLenis) {
            e.preventDefault();
            window.scrollBy({ top: e.deltaY, left: 0 });
          }
          return; // để listener của window ghi nhận đây là cú lăn của trang
        }
        setArm(true); // chuột đứng trong khung và bắt đầu lăn → khoá vào khung
      }
      const dy = e.deltaY;
      const dir = Math.sign(dy);
      const gap = now - lastBoxWheelRef.current;
      lastBoxWheelRef.current = now;
      const atEdge = dy < 0 ? el.scrollTop <= 0 : el.scrollTop + el.clientHeight >= el.scrollHeight - 1;

      if (!atEdge) {
        // Khung còn cuộn được: khung cuộn
        passDirRef.current = 0;
        e.__gbHandledByBox = true;
        el.setAttribute("data-lenis-prevent", "");
        return;
      }
      // Đã tới đầu/cuối khung
      const newGesture = gap >= PAGE_GESTURE_GAP_MS;
      if (passDirRef.current === dir || (newGesture && dir !== 0)) {
        // Lượt lăn thứ 2 (hoặc đang tiếp tục lượt đó): trả cho trang cuộn tiếp
        passDirRef.current = dir;
        el.removeAttribute("data-lenis-prevent");
        if (!window.__goboxLenis) {
          e.preventDefault();
          window.scrollBy({ top: dy, left: 0 });
        }
        return;
      }
      // Cùng lượt lăn vừa chạm đáy/đỉnh khung: trang đứng yên
      e.__gbHandledByBox = true;
      el.setAttribute("data-lenis-prevent", "");
      e.preventDefault();
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  const onPointerEnter = (e) => {
    lastPosRef.current = { x: e.clientX, y: e.clientY };
  };
  const onPointerMove = (e) => {
    if (armedRef.current) return;
    const p = lastPosRef.current;
    if (!p) {
      lastPosRef.current = { x: e.clientX, y: e.clientY };
      return;
    }
    if (Math.abs(e.clientX - p.x) + Math.abs(e.clientY - p.y) >= ARM_MOVE_PX) setArm(true);
  };
  const onPointerLeave = () => {
    lastPosRef.current = null;
    passDirRef.current = 0;
    setArm(false);
  };

  const measure = () => {
    const el = ref.current;
    if (!el) return;
    const bottomEdge = el.scrollTop + el.clientHeight;
    const items = el.querySelectorAll("[data-scroll-item]");
    let below = 0;
    items.forEach((it) => {
      if (it.offsetTop + it.offsetHeight / 2 > bottomEdge) below += 1;
    });
    setHint({ below, atTop: el.scrollTop < 4 });
  };

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    if (scrollToSelector) {
      const target = el.querySelector(scrollToSelector);
      if (target) el.scrollTop = Math.max(0, target.offsetTop - 8);
    }
    measure();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [children, scrollToSelector]);

  return (
    <div
      className={`relative rounded-[inherit] transition-shadow duration-200 ${armed ? "shadow-[0_0_0_1.5px_#b8ad9c]" : ""} ${className}`}
      onPointerEnter={onPointerEnter}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      onPointerDown={() => setArm(true)}
    >
      <div
        ref={ref}
        onScroll={measure}
        style={maxHeight ? { maxHeight } : undefined}
        className={`gb-scroll overflow-y-auto overscroll-contain ${maxHeight ? "relative" : "absolute inset-0"}`}
      >
        {children}
      </div>
      {!hint.atTop && (
        <div className="pointer-events-none absolute inset-x-0 top-0 h-6 bg-gradient-to-b from-[#fffefa] to-transparent dark:from-zinc-900" aria-hidden="true" />
      )}
      {hint.below > 0 && (
        <>
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#fffefa] via-[#fffefa]/90 to-transparent dark:from-zinc-900" aria-hidden="true" />
          <button
            type="button"
            onClick={() => ref.current?.scrollBy({ top: ref.current.clientHeight * 0.7, behavior: "smooth" })}
            className="absolute bottom-1.5 left-1/2 inline-flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full border border-[#d2cfc6] bg-[#fffefa] px-3 py-1 text-[11px] font-semibold text-[#4e493f] shadow-[0_2px_6px_rgba(40,40,40,0.12)] transition hover:bg-[#f1f0ea]"
          >
            <ChevronDown size={14} className="animate-bounce" aria-hidden="true" />
            Còn {hint.below} {itemLabel} bên dưới
          </button>
        </>
      )}
    </div>
  );
}

/* ---------- Việc cần làm hôm nay ---------- */
// bare: dùng bên trong khung tab của trang Tổng quan (không viền card, không tiêu đề riêng)
export function TodayTasksCard({ tasks, staff = [], now = Date.now(), title = "Việc cần làm hôm nay", allLink = "/manager/expiring-contracts", bare = false }) {
  const [filter, setFilter] = useState(null);

  const counts = useMemo(() => {
    const c = { unassigned: 0 };
    FILTERS.forEach((f) => {
      if (f.types) c[f.key] = tasks.filter((t) => f.types.includes(t.type)).length;
    });
    c.unassigned = tasks.filter((t) => !t.staff?.length).length;
    return c;
  }, [tasks]);

  const visible = useMemo(() => {
    const f = FILTERS.find((x) => x.key === filter);
    if (!f) return tasks;
    if (f.key === "unassigned") return tasks.filter((t) => !t.staff?.length);
    return tasks.filter((t) => f.types.includes(t.type));
  }, [tasks, filter]);

  // Bảng theo nhân viên: mỗi người 1 dòng — ô kho phụ trách, loại việc, online/offline
  const rows = useMemo(() => {
    const byKey = new Map();
    const staffInfo = new Map(staff.map((x) => [x.id ?? x.name, x]));
    const ensure = (key, base) => {
      if (!byKey.has(key)) byKey.set(key, { key, ...base, units: [], types: [], tasks: [] });
      return byKey.get(key);
    };
    [...visible]
      .sort((a, b) => new Date(a.start) - new Date(b.start))
      .forEach((t) => {
        const owners = t.staff?.length ? t.staff : [null];
        owners.forEach((o) => {
          const row = o
            ? ensure(o.id ?? o.name, { person: staffInfo.get(o.id ?? o.name) || o, unassigned: false })
            : ensure("__unassigned__", { person: { name: "Chưa phân công" }, unassigned: true });
          row.tasks.push(t);
          if (t.unit) t.unit.split(",").map((u) => u.trim()).filter(Boolean).forEach((u) => !row.units.includes(u) && row.units.push(u));
          if (!row.types.includes(t.type)) row.types.push(t.type);
        });
      });
    return [...byKey.values()]
      .filter((r) => !r.unassigned) // không hiện dòng "Chưa phân công" trong bảng
      .map((r) => ({ ...r, presence: r.unassigned ? null : staffPresence(r.person, now) }))
      .sort(
        (a, b) =>
          Number(a.unassigned) - Number(b.unassigned) ||
          Number(b.presence?.online) - Number(a.presence?.online) ||
          a.person.name.localeCompare(b.person.name, "vi")
      );
  }, [visible, staff, now]);


  // Trong khung tab: bảng hiện đủ, cuộn theo cả trang (không cuộn riêng)
  const TableBox = bare ? "div" : ScrollArea;

  return (
    <section className={bare ? "flex flex-col" : `${card} flex flex-col p-5 xl:col-span-2`}>
      <div className="mb-3.5 flex flex-wrap items-center gap-2">
        {!bare && <h2 className="text-[17px] font-bold text-[#282828] dark:text-zinc-100">{title}</h2>}
        <Link to={allLink} className="ml-auto text-xs font-semibold text-[#835132] hover:underline">
          Xem tất cả →
        </Link>
      </div>

      {/* Bộ lọc theo loại việc — bấm để lọc danh sách */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        {FILTERS.map((f) => {
          const meta = f.key === "unassigned" ? { icon: UserX, color: "#655e54" } : TASK_TYPES[f.types[0]];
          const Icon = meta.icon;
          const active = filter === f.key;
          return (
            <button
              key={f.key}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(active ? null : f.key)}
              className={`rounded-md border p-2.5 text-left transition ${
                active
                  ? "border-[#282828] bg-[#282828] text-[#fffefa]"
                  : "border-[#d2cfc6] bg-[#f7f5ef] hover:border-[#9a9389]"
              }`}
            >
              <div className="flex items-center justify-between">
                <Icon size={16} style={{ color: active ? "#fffefa" : meta.color }} aria-hidden="true" />
                <span className={`text-[20px] font-bold leading-none ${active ? "" : "text-[#282828]"}`}>{counts[f.key]}</span>
              </div>
              <div className={`mt-1.5 text-[12px] font-bold ${active ? "" : "text-[#282828]"}`}>{f.label}</div>
            </button>
          );
        })}
      </div>

      {/* Bảng phân công: nhân viên · ô kho phụ trách · loại việc · trạng thái */}
      {rows.length === 0 ? (
        <p className="mt-4 rounded-md border border-dashed border-[#d2cfc6] px-3 py-8 text-center text-xs text-[#655e54]">
          {filter ? "Không có việc nào thuộc nhóm này hôm nay." : "Hôm nay chưa có việc nào được giao."}
        </p>
      ) : (
        <TableBox className="mt-4 overflow-hidden rounded-lg border border-[#deddd7]" {...(bare ? {} : { maxHeight: 430, itemLabel: "người" })}>
          <table className="w-full border-collapse text-[13px]">
            <thead>
              <tr>
                <th className="sticky top-0 z-[1] whitespace-nowrap border-b border-[#deddd7] bg-[#f7f5ef] px-3 py-2.5 text-left text-[11px] font-semibold text-[#655e54]">Nhân viên</th>
                <th className="sticky top-0 z-[1] whitespace-nowrap border-b border-[#deddd7] bg-[#f7f5ef] px-3 py-2.5 text-left text-[11px] font-semibold text-[#655e54]">Việc &amp; ô kho phụ trách</th>
                <th className="sticky top-0 z-[1] whitespace-nowrap border-b border-[#deddd7] bg-[#f7f5ef] px-3 py-2.5 text-left text-[11px] font-semibold text-[#655e54] text-right">Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.key} data-scroll-item className="border-b border-[#ebe9e3] last:border-0 hover:bg-[#fbfaf6]">
                  {/* Avatar + tên */}
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-2.5">
                      {r.unassigned ? (
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-dashed border-[#b8ad9c] text-[#9a9389]">
                          <UserX size={15} aria-hidden="true" />
                        </span>
                      ) : (
                        <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#deddd7] bg-[#f1f0ea] text-[13px] font-bold text-[#835132]">
                          {initials(r.person.name)}
                          <span className={`absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#fffefa] ${r.presence?.online ? "bg-[#12b76a]" : "bg-[#c8c1b6]"}`} />
                        </span>
                      )}
                      <span className="min-w-0">
                        <span className={`block truncate font-semibold ${r.unassigned ? "text-[#655e54]" : "text-[#282828]"}`}>{r.person.name}</span>
                        <span className="block text-[11px] text-[#9a9389]">{r.tasks.length} việc hôm nay</span>
                      </span>
                    </div>
                  </td>
                  {/* Mỗi việc 1 dòng: loại việc → giờ → các ô kho của việc đó */}
                  <td className="px-3 py-2">
                    <ul className="flex flex-col gap-1.5">
                      {r.tasks.map((t) => {
                        const meta = TASK_TYPES[t.type] || TASK_TYPES.checkin;
                        const codes = String(t.unit || "").split(",").map((u) => u.trim()).filter(Boolean);
                        const from = new Date(t.start);
                        const to = new Date(t.end);
                        const hm = (d) => (Number.isNaN(d.getTime()) ? "" : d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }));
                        return (
                          <li key={t.id} className="flex flex-wrap items-center gap-1.5">
                            <span className={`w-[76px] shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-center text-[11px] font-semibold ${meta.pill}`}>
                              {meta.label}
                            </span>
                            <span className="w-[78px] shrink-0 whitespace-nowrap text-[11px] tabular-nums text-[#655e54]">
                              {hm(from)}{hm(to) ? `–${hm(to)}` : ""}
                            </span>
                            {codes.length ? (
                              codes.map((u) => (
                                <span key={u} className="whitespace-nowrap rounded border border-[#deddd7] bg-[#fffefa] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#4e493f]">
                                  {u}
                                </span>
                              ))
                            ) : (
                              <span className="text-[11px] text-[#9a9389]">{t.title}</span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </td>
                  {/* Online / Offline */}
                  <td className="px-3 py-2.5 text-right">
                    {r.unassigned ? (
                      <Link to="/manager/shifts" className="whitespace-nowrap text-[11px] font-semibold text-[#835132] hover:underline">
                        Giao việc →
                      </Link>
                    ) : (
                      <OnlineBadge online={r.presence?.online} />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableBox>
      )}
    </section>
  );
}

/* ---------- Nhân sự hôm nay (theo việc được giao, không theo ca) ---------- */
export function StaffTodayCard({ staff, now = Date.now(), link = "/manager/shifts", bare = false }) {
  const rows = useMemo(() => {
    return staff
      .map((s) => {
        const p = staffPresence(s, now);
        return { ...s, online: p.online, hours: p.hours || "Chưa có giờ làm", start: p.start ?? Infinity };
      })
      .sort((a, b) => Number(b.online) - Number(a.online) || a.start - b.start || a.name.localeCompare(b.name, "vi"));
  }, [staff, now]);

  const onlineCount = rows.filter((r) => r.online).length;

  return (
    <section className={bare ? "flex flex-col" : `${card} flex flex-col p-5`}>
      <div className="mb-1 flex flex-wrap items-center gap-2">
        {!bare && <h2 className="text-[17px] font-bold text-[#282828] dark:text-zinc-100">Nhân sự hôm nay</h2>}
        <Link to={link} className="ml-auto text-xs font-semibold text-[#835132] hover:underline">
          Giao việc →
        </Link>
      </div>
      <p className="mb-3 text-[11px] text-[#655e54]">
        {rows.length} nhân viên · <span className="font-semibold text-[#027a48]">{onlineCount} online</span> · {rows.length - onlineCount} offline
      </p>
      {rows.length === 0 ? (
        <p className="rounded-md border border-dashed border-[#d2cfc6] px-3 py-6 text-center text-xs text-[#655e54]">
          Hôm nay chưa có nhân viên nào làm việc.
        </p>
      ) : bare ? (
        // Trong khung tab: mỗi nhân viên là một thẻ riêng, 4 thẻ một hàng
        <ul className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
          {rows.map((r) => (
            <li key={r.id ?? r.name} data-row-id={r.id ?? r.name} className="flex cursor-pointer flex-col gap-2 rounded-lg border border-[#d6d1c6] bg-[#fffefa] p-3">
              <span className="flex items-center gap-2.5">
                <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[#deddd7] bg-[#eeeae2] text-xs font-bold text-[#6b3f24]">
                  {initials(r.name)}
                  <span className={`absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#fffefa] ${r.online ? "bg-[#12b76a]" : "bg-[#c8c1b6]"}`} />
                </span>
                <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-[#1c1b19]">{r.name}</span>
              </span>
              <span className="flex items-center justify-between border-t border-[#efece5] pt-2">
                <span className="text-[11.5px] text-[#4e493f]">{r.hours}</span>
                <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${r.online ? "bg-[#e6f4ec] text-[#05603a]" : "bg-[#ebe8e0] text-[#3d3a35]"}`}>
                  {r.online ? "Online" : "Offline"}
                </span>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <ScrollArea maxHeight={490} itemLabel="nhân viên">
          <ul>
            {rows.map((r) => (
              <li key={r.id ?? r.name} data-scroll-item className="flex items-center gap-2.5 border-b border-[#deddd7] py-2.5 last:border-0 dark:border-zinc-800">
                <span className="relative flex h-[32px] w-[32px] shrink-0 items-center justify-center rounded-full border border-[#deddd7] bg-[#f1f0ea] text-xs font-bold text-[#835132]">
                  {initials(r.name)}
                  <span className={`absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#fffefa] ${r.online ? "bg-[#12b76a]" : "bg-[#c8c1b6]"}`} />
                </span>
                <span className={`min-w-0 flex-1 truncate text-[13px] font-semibold ${r.online ? "text-[#282828]" : "text-[#9a9389]"} dark:text-zinc-100`}>
                  {r.name}
                </span>
                <span className="flex shrink-0 flex-col items-end gap-0.5">
                  <span
                    className={`inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[10px] font-bold ${
                      r.online ? "bg-[#e6f4ec] text-[#027a48]" : "bg-[#f1f0ea] text-[#9a9389]"
                    }`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${r.online ? "bg-[#12b76a]" : "bg-[#c8c1b6]"}`} />
                    {r.online ? "Online" : "Offline"}
                  </span>
                  <span className="whitespace-nowrap text-[10px] text-[#655e54]">{r.hours}</span>
                </span>
              </li>
            ))}
          </ul>
        </ScrollArea>
      )}
    </section>
  );
}
