import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Plus, X } from "lucide-react";
import managerService from "../api/managerCoreService";
import { useManagerFacility } from "../context/ManagerFacilityContext";
import { useLanguage } from "../context/LanguageContext";
import { USER_ROLES } from "../constants/roles";

/**
 * Lịch làm việc (giao việc theo buổi).
 * - Hàng ngang: các ngày trong tuần. Cột dọc: buổi Sáng / Chiều / Tối.
 * - Bấm "Giao việc" trong một ô → khung nhỏ hiện ra: chọn nhân viên, ngày, giờ, ô kho và loại việc.
 * - Lưu bằng API có sẵn: tạo ca (shift) theo khung giờ + phân công nhân viên, rồi tạo việc (staff task) cho nhân viên đó.
 *   Tên ca = "<Loại việc> · <mã ô kho>" để lịch tải lại được từ shift-roster.
 */

const SLOTS = [
  { key: "morning", label: "Sáng", start: "06:00", end: "12:00" },
  { key: "afternoon", label: "Chiều", start: "12:00", end: "18:00" },
  { key: "evening", label: "Tối", start: "18:00", end: "22:00" },
];

// Loại việc → mã task của backend (check_in, check_out, inspection, maintenance, support, other)
const TASK_TAGS = [
  { key: "checkin", label: "Nhận kho", taskType: "check_in", cls: "bg-[#e6f4ec] text-[#05603a] border-[#a6d9bd]" },
  { key: "checkout", label: "Trả kho", taskType: "check_out", cls: "bg-[#f3e9db] text-[#6b3f24] border-[#dcc3a3]" },
  { key: "cleaning", label: "Dọn dẹp", taskType: "other", cls: "bg-[#e7f0f8] text-[#0b4a7a] border-[#b3cfe6]" },
  { key: "inspection", label: "Kiểm tra", taskType: "inspection", cls: "bg-[#fdf1d6] text-[#7a2e0e] border-[#ecd6a3]" },
  { key: "maintenance", label: "Bảo trì", taskType: "maintenance", cls: "bg-[#ebe8e0] text-[#3d3a35] border-[#d6d1c6]" },
];
const tagOfShiftName = (name = "") => TASK_TAGS.find((t) => String(name).toLowerCase().startsWith(t.label.toLowerCase())) || null;

const DAY_NAMES = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"];
const pad = (n) => String(n).padStart(2, "0");
const dayKeyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hm = (value) => {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "--:--" : `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const toList = (v) => (Array.isArray(v) ? v : Array.isArray(v?.items) ? v.items : []);

function computeWeek(baseDate) {
  const d = new Date(baseDate);
  const diff = (d.getDay() === 0 ? -6 : 1) - d.getDay();
  const monday = new Date(d);
  monday.setDate(d.getDate() + diff);
  monday.setHours(0, 0, 0, 0);
  const todayKey = dayKeyOf(new Date());
  return DAY_NAMES.map((name, i) => {
    const cur = new Date(monday);
    cur.setDate(monday.getDate() + i);
    const key = dayKeyOf(cur);
    return { key, date: cur, name, label: `${pad(cur.getDate())}/${pad(cur.getMonth() + 1)}`, isToday: key === todayKey, isWeekend: i >= 5 };
  });
}

// Buổi của một mốc giờ (theo giờ bắt đầu)
function slotOf(value) {
  const d = new Date(value);
  const minutes = d.getHours() * 60 + d.getMinutes();
  const found = SLOTS.find((s) => {
    const [sh, sm] = s.start.split(":").map(Number);
    const [eh, em] = s.end.split(":").map(Number);
    return minutes >= sh * 60 + sm && minutes < eh * 60 + em;
  });
  return found?.key || (minutes < 6 * 60 ? "morning" : "evening");
}

/* ---------- Cửa sổ giao việc (nổi giữa màn hình, nền phía sau tối đi) ---------- */
function AssignModal({ week, initial, staff, units, onClose, onSubmit }) {
  const ref = useRef(null);
  const [form, setForm] = useState({ employeeId: "", date: initial.date, start: initial.start, end: initial.end, tag: "", units: [] });
  const [unitQuery, setUnitQuery] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    ref.current?.querySelector("select, input, button")?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [onClose]);

  const suggestions = useMemo(() => {
    const q = unitQuery.trim().toLowerCase();
    return units.filter((u) => !form.units.includes(u.code) && (!q || u.code.toLowerCase().includes(q) || u.name.toLowerCase().includes(q))).slice(0, 8);
  }, [units, unitQuery, form.units]);

  const set = (patch) => {
    setError("");
    setForm((f) => ({ ...f, ...patch }));
  };
  const addUnit = (code) => {
    set({ units: [...form.units, code] });
    setUnitQuery("");
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!form.employeeId) return setError("Chọn nhân viên nhận việc.");
    if (!form.tag) return setError("Chọn loại việc.");
    if (form.units.length === 0) return setError("Chọn ít nhất một ô kho.");
    if (!form.start || !form.end || form.end <= form.start) return setError("Giờ kết thúc phải sau giờ bắt đầu.");
    setSaving(true);
    try {
      await onSubmit(form);
      onClose();
    } catch (err) {
      setError(err?.message || "Không giao được việc. Thử lại.");
    } finally {
      setSaving(false);
    }
  };

  const field = "h-10 w-full rounded-lg border border-[#c8c1b6] bg-[#fffefa] px-3 text-[13.5px] text-[#1c1b19] focus:border-[#835132] focus:outline-none focus:ring-2 focus:ring-[#835132]/25";
  const label = "mb-1.5 block text-[12.5px] font-semibold text-[#1c1b19]";
  const slotOfTime = SLOTS.find((x) => x.start === form.start && x.end === form.end)?.key || "";

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#1c1b19]/50 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="assign-title" className="w-full max-w-[540px] rounded-xl bg-[#fffefa] p-6 text-left shadow-[0_24px_60px_rgba(0,0,0,0.3)]">
      <form onSubmit={submit} className="space-y-4">
        <div className="flex items-start gap-3 border-b border-[#e3e0d8] pb-4">
          <div className="min-w-0 flex-1">
            <h2 id="assign-title" className="text-[20px] font-bold text-[#1c1b19]">Giao việc cho nhân viên</h2>
            <p className="mt-1 text-[13px] text-[#4e493f]">Chỉ nhân viên được chọn mới nhận việc và thông báo.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Đóng" className="rounded-md p-1.5 text-[#4e493f] hover:bg-[#f1f0ea]">
            <X size={18} />
          </button>
        </div>

        <label className="block">
          <span className={label}>Nhân viên nhận việc *</span>
          <select className={field} value={form.employeeId} onChange={(e) => set({ employeeId: e.target.value })}>
            <option value="">— Chọn nhân viên —</option>
            {staff.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
                {s.code ? ` (${s.code})` : ""}
              </option>
            ))}
          </select>
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className={label}>Ngày làm *</span>
            <select className={field} value={form.date} onChange={(e) => set({ date: e.target.value })}>
              {!week.some((d) => d.key === form.date) && <option value={form.date}>{form.date}</option>}
              {week.map((d) => (
                <option key={d.key} value={d.key}>
                  {d.name} ({d.label})
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className={label}>Buổi *</span>
            <select
              className={field}
              value={slotOfTime}
              onChange={(e) => {
                const sl = SLOTS.find((x) => x.key === e.target.value);
                if (sl) set({ start: sl.start, end: sl.end });
              }}
            >
              {!slotOfTime && <option value="">Giờ tuỳ chọn</option>}
              {SLOTS.map((sl) => (
                <option key={sl.key} value={sl.key}>
                  {sl.label} ({sl.start} – {sl.end})
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className={label}>Từ giờ</span>
            <input type="time" className={field} value={form.start} onChange={(e) => set({ start: e.target.value })} />
          </label>
          <label className="block">
            <span className={label}>Đến giờ</span>
            <input type="time" className={field} value={form.end} onChange={(e) => set({ end: e.target.value })} />
          </label>
        </div>

        <div>
          <span className={label}>Ô kho cần giao *</span>
          {form.units.length > 0 && (
            <div className="mb-1.5 flex flex-wrap gap-1">
              {form.units.map((code) => (
                <span key={code} className="inline-flex items-center gap-1 rounded border border-[#d6d1c6] bg-[#f7f5ef] px-1.5 py-0.5 font-mono text-[11.5px] font-semibold text-[#3d3a35]">
                  {code}
                  <button type="button" aria-label={`Bỏ ${code}`} onClick={() => set({ units: form.units.filter((c) => c !== code) })} className="text-[#6f685e] hover:text-[#b42318]">
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}
          <div className="relative">
            <input
              className={field}
              value={unitQuery}
              onChange={(e) => setUnitQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && suggestions[0]) {
                  e.preventDefault();
                  addUnit(suggestions[0].code);
                }
              }}
              placeholder="Gõ mã ô kho, vd A-101"
              aria-label="Tìm ô kho"
            />
            {unitQuery && suggestions.length > 0 && (
              <ul className="absolute left-0 right-0 top-full z-10 mt-1 max-h-44 overflow-y-auto rounded-md border border-[#c8c1b6] bg-[#fffefa] py-1 shadow-lg">
                {suggestions.map((u) => (
                  <li key={u.code}>
                    <button type="button" onClick={() => addUnit(u.code)} className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-[12.5px] hover:bg-[#f1f0ea]">
                      <span className="font-mono font-semibold">{u.code}</span>
                      <span className="truncate text-[#4e493f]">{u.name}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div>
          <span className={label}>Loại việc *</span>
          <div className="flex flex-wrap gap-1.5">
            {TASK_TAGS.map((t) => (
              <button
                key={t.key}
                type="button"
                aria-pressed={form.tag === t.key}
                onClick={() => set({ tag: t.key })}
                className={`rounded-full border px-2.5 py-1 text-[11.5px] font-semibold transition ${
                  form.tag === t.key ? t.cls : "border-[#c8c1b6] bg-[#fffefa] text-[#4e493f] hover:border-[#835132]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {error && <p className="text-[12px] font-semibold text-[#b42318]">{error}</p>}

        <div className="flex justify-end gap-2.5 border-t border-[#e3e0d8] pt-4">
          <button type="button" onClick={onClose} className="h-10 rounded-lg border border-[#c8c1b6] px-4 text-[13px] font-semibold text-[#1c1b19] hover:bg-[#f1f0ea]">
            Huỷ
          </button>
          <button type="submit" disabled={saving} className="h-10 rounded-lg bg-[#1c1b19] px-5 text-[13px] font-semibold text-[#fffefa] hover:bg-[#3d3a35] disabled:opacity-60">
            {saving ? "Đang giao…" : "Xác nhận giao việc"}
          </button>
        </div>
      </form>
      </div>
    </div>
  );
}

/* ---------- Trang Lịch làm việc ---------- */
export default function ManagerShifts() {
  const { t } = useLanguage();
  const { facilityId } = useManagerFacility();
  const [baseDate, setBaseDate] = useState(() => new Date());
  const week = useMemo(() => computeWeek(baseDate), [baseDate]);
  const [staff, setStaff] = useState([]);
  const [units, setUnits] = useState([]);
  const [roster, setRoster] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [assignFor, setAssignFor] = useState(null); // { date, start, end } → mở cửa sổ giao việc

  const load = useCallback(async () => {
    if (!facilityId) return;
    setLoading(true);
    setError("");
    const from = week[0].date;
    const to = new Date(week[6].date.getTime() + 86399999);
    const [staffRes, unitsRes, rosterRes] = await Promise.allSettled([
      managerService.getFacilityStaff(facilityId),
      managerService.getUnits(facilityId, { pageSize: 500 }),
      managerService.getShiftRoster(facilityId, { fromDate: from.toISOString(), toDate: to.toISOString() }),
    ]);
    if (staffRes.status === "fulfilled") {
      setStaff(
        toList(staffRes.value)
          .filter((s) => {
            const role = String(s.assignmentRole || s.role || "").toLowerCase();
            const active = !s.employmentStatus || String(s.employmentStatus).toLowerCase() === "active";
            return active && role !== "facility_manager" && role !== "manager" && s.assignmentRole !== USER_ROLES.FACILITY_MANAGER;
          })
          .map((s) => ({ id: s.employeeId || s.userId, name: s.fullName, code: s.employeeCode }))
          .sort((a, b) => String(a.name).localeCompare(String(b.name), "vi"))
      );
    }
    if (unitsRes.status === "fulfilled") {
      setUnits(
        toList(unitsRes.value)
          .map((u) => ({ code: u.unitCode, name: u.unitTypeName || u.categoryName || "" }))
          .filter((u) => u.code)
          .sort((a, b) => a.code.localeCompare(b.code, "vi", { numeric: true }))
      );
    }
    if (rosterRes.status === "fulfilled") setRoster(toList(rosterRes.value));
    else setError(rosterRes.reason?.message || "Không tải được lịch làm việc.");
    setLoading(false);
  }, [facilityId, week]);

  useEffect(() => {
    load();
  }, [load]);

  // Việc của từng ô (ngày × buổi)
  const cells = useMemo(() => {
    const map = new Map();
    roster.forEach((r) => {
      const key = `${dayKeyOf(new Date(r.startsAt))}|${slotOf(r.startsAt)}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(r);
    });
    map.forEach((list) => list.sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt)));
    return map;
  }, [roster]);

  const assign = async (form) => {
    const tag = TASK_TAGS.find((x) => x.key === form.tag);
    const unitText = form.units.length > 3 ? `${form.units.slice(0, 3).join(", ")} +${form.units.length - 3}` : form.units.join(", ");
    const title = `${tag.label} · ${unitText}`;
    const startsAt = new Date(`${form.date}T${form.start}:00`);
    const endsAt = new Date(`${form.date}T${form.end}:00`);
    const shift = await managerService.createShift(facilityId, {
      shiftName: title,
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      status: "open",
      allowPast: true,
    });
    if (!shift?.id) throw new Error("Không tạo được khung giờ làm việc.");
    await managerService.createShiftAssignment(facilityId, { shiftId: shift.id, employeeId: Number(form.employeeId), dutyRole: "staff", allowPast: true });
    // Tạo việc để nhân viên thấy trong cổng Staff (không chặn nếu backend từ chối)
    try {
      await managerService.createStaffTask(facilityId, {
        assignedEmployeeId: Number(form.employeeId),
        shiftId: shift.id,
        taskType: tag.taskType,
        title: `${title} (${form.start}–${form.end})`,
        dueAt: startsAt.toISOString(),
      });
    } catch {
      /* lịch vẫn có phân công; việc có thể giao lại sau */
    }
    const who = staff.find((s) => String(s.id) === String(form.employeeId))?.name || "nhân viên";
    setNotice(`Đã giao "${title}" cho ${who}.`);
    await load();
  };

  const remove = async (item) => {
    try {
      await managerService.deleteShiftAssignment(facilityId, item.shiftId, item.employeeId);
      setNotice(`Đã bỏ việc của ${item.employeeName || "nhân viên"}.`);
      await load();
    } catch (err) {
      setError(err?.message || "Không bỏ được việc này.");
    }
  };

  const closeAssign = useCallback(() => setAssignFor(null), []);

  const moveWeek = (n) =>
    setBaseDate((d) => {
      const next = new Date(d);
      next.setDate(d.getDate() + n * 7);
      return next;
    });
  const weekLabel = `${week[0].label} – ${week[6].label}/${week[6].date.getFullYear()}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-[22px] font-bold text-[#1c1b19]">{t("nav.shifts", "Lịch làm việc")}</h1>
        <div className="ml-auto flex items-center gap-1.5">
          <button type="button" onClick={() => moveWeek(-1)} aria-label="Tuần trước" className="flex h-8 w-8 items-center justify-center rounded-md border border-[#c8c1b6] bg-[#fffefa] hover:bg-[#f1f0ea]">
            <ChevronLeft size={16} />
          </button>
          <span className="min-w-[150px] text-center text-[13px] font-semibold text-[#1c1b19]">{weekLabel}</span>
          <button type="button" onClick={() => moveWeek(1)} aria-label="Tuần sau" className="flex h-8 w-8 items-center justify-center rounded-md border border-[#c8c1b6] bg-[#fffefa] hover:bg-[#f1f0ea]">
            <ChevronRight size={16} />
          </button>
          <button type="button" onClick={() => setBaseDate(new Date())} className="h-8 rounded-md border border-[#c8c1b6] bg-[#fffefa] px-3 text-xs font-semibold hover:bg-[#f1f0ea]">
            Hôm nay
          </button>
          <button
            type="button"
            onClick={() => {
              const today = week.find((d) => d.isToday) || week[0];
              setAssignFor({ date: today.key, start: SLOTS[0].start, end: SLOTS[0].end });
            }}
            className="ml-1 inline-flex h-8 items-center gap-1.5 rounded-md bg-[#1c1b19] px-3.5 text-xs font-semibold text-[#fffefa] hover:bg-[#3d3a35]"
          >
            <Plus size={14} /> Giao việc
          </button>
        </div>
      </div>

      {notice && (
        <div role="status" className="flex items-center rounded-md border border-[#a6d9bd] bg-[#e6f4ec] px-3 py-2 text-xs font-semibold text-[#05603a]">
          {notice}
          <button type="button" onClick={() => setNotice("")} aria-label="Đóng thông báo" className="ml-auto">
            <X size={14} />
          </button>
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-md border border-[#f3b4ae] bg-[#fff6f5] px-3 py-2 text-xs font-semibold text-[#b42318]">
          {error}
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border border-[#c8c1b6] bg-[#fffefa]">
        <table className="w-full min-w-[980px] table-fixed border-collapse">
          <thead>
            <tr className="bg-[#f7f5ef]">
              <th className="w-[92px] border-b border-r border-[#e3e0d8] px-3 py-2.5 text-left text-[11px] font-bold uppercase tracking-wide text-[#3d3a35]">Buổi</th>
              {week.map((d) => (
                <th key={d.key} className={`border-b border-r border-[#e3e0d8] px-2 py-2 text-center last:border-r-0 ${d.isToday ? "bg-[#f3e9db]" : ""}`}>
                  <span className={`block text-[11px] font-bold uppercase tracking-wide ${d.isWeekend ? "text-[#835132]" : "text-[#3d3a35]"}`}>{d.name}</span>
                  <span className={`block text-[15px] font-bold ${d.isToday ? "text-[#835132]" : "text-[#1c1b19]"}`}>{d.label}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {SLOTS.map((slot) => (
              <tr key={slot.key}>
                <th scope="row" className="border-b border-r border-[#e3e0d8] bg-[#f7f5ef] px-3 py-3 text-left align-top">
                  <span className="block text-[13px] font-bold text-[#1c1b19]">{slot.label}</span>
                  <span className="block text-[11px] text-[#4e493f]">
                    {slot.start} – {slot.end}
                  </span>
                </th>
                {week.map((d) => {
                  const items = cells.get(`${d.key}|${slot.key}`) || [];
                  return (
                    <td key={d.key} className={`relative h-[110px] border-b border-r border-[#e3e0d8] p-1.5 align-top last:border-r-0 ${d.isToday ? "bg-[#fbf6ee]" : ""}`}>
                      <div className="flex flex-col gap-1">
                        {items.map((it) => {
                          const tag = tagOfShiftName(it.shiftName);
                          return (
                            <div key={`${it.shiftId}-${it.employeeId}`} title={it.shiftName} className={`group rounded-md border px-2 py-1 ${tag?.cls || "border-[#d6d1c6] bg-[#f7f5ef] text-[#3d3a35]"}`}>
                              <div className="flex items-start gap-1">
                                <span className="min-w-0 flex-1 truncate text-[11.5px] font-bold">{it.employeeName || it.employeeCode}</span>
                                <button
                                  type="button"
                                  onClick={() => remove(it)}
                                  aria-label={`Bỏ việc của ${it.employeeName || "nhân viên"}`}
                                  className="opacity-0 transition group-hover:opacity-100 focus:opacity-100"
                                >
                                  <X size={12} />
                                </button>
                              </div>
                              <span className="block text-[10.5px] opacity-80">
                                {hm(it.startsAt)}–{hm(it.endsAt)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {loading && <p className="border-t border-[#e3e0d8] px-3 py-2 text-xs text-[#4e493f]">Đang tải lịch…</p>}
      </div>

      {assignFor && (
        <AssignModal week={week} initial={assignFor} staff={staff} units={units} onClose={closeAssign} onSubmit={assign} />
      )}

    </div>
  );
}
