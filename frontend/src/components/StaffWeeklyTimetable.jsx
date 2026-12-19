import MaintenanceDetails from "./MaintenanceDetails";
import { useEffect, useMemo, useState } from "react";
import { Clock, Package, Ticket, X } from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import { useStorageNames } from "../hooks/useStorageNames";
import SelectDropdown from "./ui/select-dropdown";
import {
  JOB_TYPES,
  addDays,
  buildCalendarEvents,
  dayKey,
  isoWeekNumber,
  parseMoveOutNote,
  startOfWeek,
  weekDays,
} from "../domain/usecases/staffWeekTimetable";

const HOUR_HEIGHT = 56;
const HOURS = Array.from({ length: 24 }, (_, i) => i);

const JOB_META = {
  handover: {
    vi: "Bàn giao kho",
    en: "Handover",
    shortVi: "Bàn giao",
    shortEn: "Handover",
    dot: "bg-[#027a48]",
    bar: "bg-[#027a48]",
    block: "bg-[#ecfdf3] border-[#6ce9a6] border-l-[#027a48] text-[#065f46] hover:bg-[#d1fadf]",
    badge: "bg-[#ecfdf3] text-[#027a48] border-[#6ce9a6]",
  },
  cleaning: {
    vi: "Dọn dẹp / Vệ sinh",
    en: "Cleaning",
    shortVi: "Dọn dẹp",
    shortEn: "Cleaning",
    dot: "bg-[#0284c7]",
    bar: "bg-[#0284c7]",
    block: "bg-[#e0f2fe] border-[#7dd3fc] border-l-[#0284c7] text-[#0c4a6e] hover:bg-[#bae6fd]",
    badge: "bg-[#e0f2fe] text-[#0284c7] border-[#7dd3fc]",
  },
  moveout: {
    vi: "Trả kho & Nghiệm thu",
    en: "Move-out",
    shortVi: "Trả kho",
    shortEn: "Move-out",
    dot: "bg-[#d97706]",
    bar: "bg-[#d97706]",
    block: "bg-[#fef3c7] border-[#fcd34d] border-l-[#d97706] text-[#78350f] hover:bg-[#fde68a]",
    badge: "bg-[#fef3c7] text-[#b45309] border-[#fcd34d]",
  },
  maintenance: {
    vi: "Bảo trì / Sự cố",
    en: "Maintenance",
    shortVi: "Bảo trì",
    shortEn: "Maintenance",
    dot: "bg-[#dc2626]",
    bar: "bg-[#dc2626]",
    block: "bg-[#fef2f2] border-[#fca5a5] border-l-[#dc2626] text-[#7f1d1d] hover:bg-[#fee2e2]",
    badge: "bg-[#fef2f2] text-[#b91c1c] border-[#fca5a5]",
  },
  support: {
    vi: "Hỗ trợ",
    en: "Support",
    shortVi: "Hỗ trợ",
    shortEn: "Support",
    dot: "bg-[#7c3aed]",
    bar: "bg-[#7c3aed]",
    block: "bg-[#f5f3ff] border-[#c4b5fd] border-l-[#7c3aed] text-[#4c1d95] hover:bg-[#ede9fe]",
    badge: "bg-[#f5f3ff] text-[#6d28d9] border-[#c4b5fd]",
  },
};

const fmtDM = (d) => `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;

function fmtIsoDate(raw) {
  if (!raw) return "—";
  const parts = String(raw).slice(0, 10).split("-");
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : String(raw);
}

function fmtMoney(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return "0 đ";
  return `${new Intl.NumberFormat("vi-VN").format(num)} đ`;
}

function InfoRow({ label, value, mono = false }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-[#efede7] py-1.5 last:border-b-0">
      <span className="shrink-0 text-xs text-[#655e54]">{label}</span>
      <span className={`text-right text-xs font-semibold text-[#1c1b19] ${mono ? "font-mono" : ""}`}>
        {value || "—"}
      </span>
    </div>
  );
}

export default function StaffWeeklyTimetable({
  tasks = [],
  reservations = [],
  moveOuts = [],
  tickets = [],
  error = "",
  onNavigateTab,
  onOpenTicket,
}) {
  const { lang } = useLanguage();
  const names = useStorageNames();
  const L = (vi, en) => (lang === "en" ? en : vi);
  const thisWeek = useMemo(() => startOfWeek(new Date()), []);
  const [weekStart, setWeekStart] = useState(thisWeek);
  const [jobTypeFilter, setJobTypeFilter] = useState("all");
  const [selectedItem, setSelectedItem] = useState(null);
  const [nowMinutes, setNowMinutes] = useState(() => {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  });

  useEffect(() => {
    const timer = setInterval(() => {
      const now = new Date();
      setNowMinutes(now.getHours() * 60 + now.getMinutes());
    }, 60000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!selectedItem) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape") setSelectedItem(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedItem]);

  const weekOptions = useMemo(() => {
    const weekWord = lang === "en" ? "Week" : "Tuần";
    return Array.from({ length: 17 }, (_, i) => {
      const start = addDays(thisWeek, (i - 8) * 7);
      const end = addDays(start, 6);
      return {
        value: dayKey(start),
        start,
        label: `${weekWord} ${isoWeekNumber(start)} · ${fmtDM(start)} – ${fmtDM(end)}/${end.getFullYear()}`,
      };
    });
  }, [thisWeek, lang]);

  const days = useMemo(() => weekDays(weekStart), [weekStart]);
  const todayKey = dayKey(new Date());

  const { eventsByDay, totalEvents } = useMemo(
    () =>
      buildCalendarEvents({
        weekStart,
        tasks,
        reservations,
        moveOuts,
        tickets,
      }),
    [weekStart, tasks, reservations, moveOuts, tickets]
  );

  const dayHeaders = lang === "en"
    ? ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"]
    : ["TH 2", "TH 3", "TH 4", "TH 5", "TH 6", "TH 7", "CN"];

  const weekEnd = days[6];
  const btn = "h-10 rounded-lg border border-[#d2cfc6] bg-[#fffefa] px-4 text-sm font-semibold text-[#282828] hover:bg-[#f1f0ea] transition-colors cursor-pointer";

  const selectedMeta = selectedItem?.event
    ? JOB_META[selectedItem.event.jobType] || JOB_META.support
    : null;

  return (
    <div className="space-y-5">
      {/* Ô trên gọn 1 hàng: dropdown Tuần ngắn hơn + 3 nút song song, bỏ Làm mới */}
      <section className="rounded-xl border border-[#d2cfc6] bg-[#fffefa] p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <label className="flex w-full flex-col gap-1.5 text-[13px] font-semibold text-[#4e493f] sm:w-72">
            {L("Tuần", "Week")}
            <select
              value={dayKey(weekStart)}
              onChange={(e) => {
                const opt = weekOptions.find((o) => o.value === e.target.value);
                if (opt) setWeekStart(opt.start);
              }}
              className="h-10 w-full rounded-lg border border-[#d2cfc6] bg-[#fffefa] px-3 text-sm font-medium text-[#1c1b19] focus:border-[#835132] focus:outline-none"
            >
              {weekOptions.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={btn} onClick={() => setWeekStart(addDays(weekStart, -7))}>
              ← {L("Tuần trước", "Previous week")}
            </button>
            <button
              type="button"
              className="h-10 rounded-lg bg-[#282828] px-4 text-sm font-semibold text-[#fffefa] hover:bg-[#4e493f] transition-colors cursor-pointer"
              onClick={() => setWeekStart(thisWeek)}
            >
              {L("Tuần hiện tại", "This week")}
            </button>
            <button type="button" className={btn} onClick={() => setWeekStart(addDays(weekStart, 7))}>
              {L("Tuần sau", "Next week")} →
            </button>
          </div>
        </div>
      </section>

      {/* Ô dưới: Lịch tuần phong cách Google Calendar đồng bộ GoBox Home Core */}
      <section className="rounded-xl border border-[#d2cfc6] bg-[#fffefa] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="m-0 text-[18px] font-bold tracking-tight text-[#1c1b19]">
            {L("Lịch làm việc tuần", "Weekly work schedule")} ({fmtDM(days[0])} – {fmtDM(weekEnd)})
          </h2>

          <div className="w-full sm:w-56">
            <SelectDropdown
              value={jobTypeFilter}
              onChange={(e) => setJobTypeFilter(e?.target?.value ?? e)}
              className="w-full"
            >
              <option value="all">{L(`Bộ lọc: Tất cả (${totalEvents})`, `Filter: All (${totalEvents})`)}</option>
              {JOB_TYPES.map((type) => (
                <option key={type} value={type}>
                  {L(JOB_META[type].vi, JOB_META[type].en)}
                </option>
              ))}
            </SelectDropdown>
          </div>
        </div>

        {error && (
          <p role="alert" className="rounded-lg border border-[#f3b4ae] bg-[#fff6f5] p-3 text-sm text-[#b42318]">
            {error}
          </p>
        )}

        <div className="overflow-x-auto rounded-lg border border-[#deddd7] bg-white">
          <div className="min-w-[860px]">
            {/* Header ngày kiểu Google Calendar (nổi bật cột thứ & ngày) */}
            <div className="grid grid-cols-[64px_repeat(7,minmax(0,1fr))] border-b border-[#d2cfc6] bg-[#ebe6dc]">
              <div className="flex items-end justify-center border-r border-[#d2cfc6] bg-[#e6e0d4] pb-2 text-[10px] font-bold uppercase tracking-wide text-[#4e493f]">
                GMT+7
              </div>
              {days.map((d, i) => {
                const k = dayKey(d);
                const isToday = k === todayKey;
                return (
                  <div
                    key={k}
                    className={`flex flex-col items-center justify-center py-2.5 ${
                      i > 0 ? "border-l border-[#d2cfc6]" : ""
                    } ${isToday ? "bg-[#e3dacb]" : ""}`}
                  >
                    <span
                      className={`text-[11px] font-bold tracking-wider ${
                        isToday ? "text-[#835132]" : "text-[#4e493f]"
                      }`}
                    >
                      {dayHeaders[i]}
                    </span>
                    <span
                      className={`mt-1 flex h-8 w-8 items-center justify-center rounded-full text-[16px] font-bold tabular-nums ${
                        isToday ? "bg-[#835132] text-[#fffefa]" : "text-[#1c1b19]"
                      }`}
                    >
                      {d.getDate()}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Lưới 24 giờ trải dài tự nhiên (không cuộn bên trong), nền trắng, nổi bật cột giờ */}
            <div className="relative bg-white">
              <div
                className="grid grid-cols-[64px_repeat(7,minmax(0,1fr))]"
                style={{ height: `${HOURS.length * HOUR_HEIGHT}px` }}
              >
                {/* Cột giờ nổi bật bên trái */}
                <div className="relative select-none border-r border-[#d2cfc6] bg-[#f1ede4]">
                  {HOURS.map((hour) => (
                    <div
                      key={hour}
                      className="relative"
                      style={{ height: `${HOUR_HEIGHT}px` }}
                    >
                      {hour > 0 && (
                        <span className="absolute -top-2 right-2 text-[11px] font-bold text-[#282828] tabular-nums">
                          {`${String(hour).padStart(2, "0")}:00`}
                        </span>
                      )}
                    </div>
                  ))}
                </div>

                {/* 7 cột ngày nền trắng sạch */}
                {days.map((d, i) => {
                  const k = dayKey(d);
                  const isToday = k === todayKey;
                  const dayEvents = (eventsByDay[k] || []).filter(
                    (ev) => jobTypeFilter === "all" || ev.jobType === jobTypeFilter
                  );

                  return (
                    <div
                      key={k}
                      className={`relative bg-white ${
                        i > 0 ? "border-l border-[#deddd7]" : ""
                      }`}
                    >
                      {/* Đường kẻ giờ và nửa giờ */}
                      {HOURS.map((hour) => (
                        <div
                          key={hour}
                          className="relative border-t border-[#e8e5dd] first:border-t-0"
                          style={{ height: `${HOUR_HEIGHT}px` }}
                        >
                          <div
                            className="pointer-events-none absolute inset-x-0 border-t border-dashed border-[#f2efe8]"
                            style={{ top: `${HOUR_HEIGHT / 2}px` }}
                          />
                        </div>
                      ))}

                      {/* Vạch thời gian hiện tại (hôm nay) */}
                      {isToday && (
                        <div
                          className="pointer-events-none absolute inset-x-0 z-20 flex items-center"
                          style={{ top: `${(nowMinutes / 60) * HOUR_HEIGHT}px` }}
                        >
                          <span className="-ml-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-[#c9372c]" />
                          <div className="h-[2px] flex-1 bg-[#c9372c]" />
                        </div>
                      )}

                      {/* Các khối công việc được giao */}
                      {dayEvents.map((ev) => {
                        const meta = JOB_META[ev.jobType] || JOB_META.support;
                        const top = (ev.startMinutes / 60) * HOUR_HEIGHT;
                        const height = Math.max(44, ((ev.endMinutes - ev.startMinutes) / 60) * HOUR_HEIGHT - 2);
                        const colCount = ev.colCount || 1;
                        const widthPct = 100 / colCount;
                        const leftPct = (ev.col || 0) * widthPct;
                        const heading = ev.unitCode || L(meta.shortVi, meta.shortEn);

                        return (
                          <button
                            key={ev.id}
                            type="button"
                            onClick={() => setSelectedItem({ kind: "event", event: ev })}
                            style={{
                              top: `${top + 1}px`,
                              height: `${height}px`,
                              left: `calc(${leftPct}% + 2px)`,
                              width: `calc(${widthPct}% - 4px)`,
                            }}
                            className={`absolute z-10 flex flex-col justify-start overflow-hidden rounded-md border border-l-4 px-2 py-1 text-left shadow-[0_1px_2px_rgba(28,27,25,0.06)] transition-colors cursor-pointer ${meta.block}`}
                          >
                            <span className="w-full truncate text-[12px] font-bold leading-tight">
                              {heading}
                            </span>
                            <span className="w-full truncate text-[11px] font-medium opacity-90 tabular-nums leading-tight">
                              {ev.timeLabel}
                            </span>
                            {height >= 52 && (
                              <span className="mt-0.5 w-full truncate text-[10px] font-semibold opacity-80 leading-tight">
                                {L(meta.shortVi, meta.shortEn)}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <p className="m-0 text-[12.5px] text-[#655e54]">
          {L(
            "Lịch công việc đồng bộ từ nhiệm vụ được giao, nhận kho, trả kho và sự cố. Nhân viên làm theo giờ mở quầy của cơ sở.",
            "The job calendar syncs from your assigned tasks, check-ins, move-outs and tickets. Staff work during the facility's desk hours."
          )}
        </p>
      </section>

      {/* Modal chi tiết công việc ở giữa màn hình */}
      {selectedItem?.event && selectedMeta && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setSelectedItem(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md overflow-hidden rounded-xl border border-[#d2cfc6] bg-[#fffefa] shadow-xl"
          >
            <div className={`h-1.5 w-full ${selectedMeta.bar}`} />
                <div className="space-y-4 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${selectedMeta.badge}`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${selectedMeta.dot}`} aria-hidden="true" />
                        {L(selectedMeta.vi, selectedMeta.en)}
                      </span>
                      <h3 className="m-0 text-base font-bold text-[#1c1b19]">
                        {selectedItem.event.unitCode
                          ? `${L("Ô kho", "Unit")} ${selectedItem.event.unitCode}`
                          : selectedItem.event.title}
                      </h3>
                      <p className="m-0 flex items-center gap-1.5 text-xs font-medium text-[#655e54]">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {fmtIsoDate(selectedItem.event.dayKey)} · {selectedItem.event.timeLabel}
                          {selectedItem.event.isEstimatedTime
                            ? ` (${L("khung giờ gợi ý", "suggested slot")})`
                            : ""}
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedItem(null)}
                      aria-label={L("Đóng", "Close")}
                      className="rounded-lg p-1.5 text-[#655e54] hover:bg-[#f1f0ea] hover:text-[#1c1b19] cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Chi tiết riêng theo từng loại công việc */}
                  {selectedItem.event.jobType === "handover" && selectedItem.event.reservation && (
                    <div className="rounded-lg border border-[#e3e0d8] bg-[#faf9f5] px-3.5 py-2.5">
                      <InfoRow
                        label={L("Mã đặt chỗ", "Reservation")}
                        value={selectedItem.event.reservation.reservationCode}
                        mono
                      />
                      <InfoRow
                        label={L("Loại kho", "Unit type")}
                        value={names.unitType(selectedItem.event.reservation.unitTypeName)}
                      />
                      <InfoRow
                        label={L("Khách hàng", "Customer")}
                        value={selectedItem.event.reservation.customerName}
                      />
                      <InfoRow
                        label={L("Số điện thoại", "Phone")}
                        value={selectedItem.event.reservation.customerPhone}
                        mono
                      />
                      <InfoRow
                        label={L("CCCD", "ID number")}
                        value={selectedItem.event.reservation.customerIdentityNumberMasked}
                        mono
                      />
                      <InfoRow
                        label={L("Thời gian thuê", "Rental period")}
                        value={`${fmtIsoDate(selectedItem.event.reservation.startDate)} → ${fmtIsoDate(
                          selectedItem.event.reservation.endDate
                        )}`}
                      />
                      <InfoRow
                        label={L("Hàng dự kiến gửi", "Planned goods")}
                        value={selectedItem.event.reservation.goodsDescription}
                      />
                      <InfoRow
                        label={L("Trạng thái", "Status")}
                        value={selectedItem.event.reservation.status}
                      />
                    </div>
                  )}

                  {selectedItem.event.jobType === "handover" && !selectedItem.event.reservation && (
                    <div className="rounded-lg border border-[#e3e0d8] bg-[#faf9f5] px-3.5 py-2.5">
                      <InfoRow label={L("Đầu việc", "Task")} value={selectedItem.event.title} />
                      <InfoRow label={L("Trạng thái", "Status")} value={selectedItem.event.status} />
                    </div>
                  )}

                  {selectedItem.event.jobType === "cleaning" && (
                    <div className="space-y-2.5">
                      <div className="rounded-lg border border-[#e3e0d8] bg-[#faf9f5] px-3.5 py-2.5">
                        <InfoRow label={L("Nội dung", "Description")} value={selectedItem.event.title} />
                        <InfoRow label={L("Trạng thái", "Status")} value={selectedItem.event.status} />
                        {selectedItem.event.task?.progressPercent != null && (
                          <InfoRow
                            label={L("Tiến độ", "Progress")}
                            value={`${selectedItem.event.task.progressPercent}%`}
                          />
                        )}
                      </div>
                      <div className="rounded-lg border border-[#bae6fd] bg-[#f0f9ff] px-3.5 py-2.5 text-xs text-[#0c4a6e]">
                        <div className="mb-1 flex items-center gap-1.5 font-semibold">
                          <Package className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{L("Hạng mục kiểm tra dọn dẹp", "Cleaning checklist")}</span>
                        </div>
                        <ul className="m-0 list-disc space-y-0.5 pl-4">
                          <li>{L("Vệ sinh sàn, tường và kiểm tra mùi/ẩm trong ô kho.", "Clean floor/walls and check moisture.")}</li>
                          <li>{L("Kiểm tra đèn cảm biến và tình trạng khóa cửa.", "Check sensor lighting and door lock.")}</li>
                          <li>{L("Cập nhật trạng thái ô kho sẵn sàng sau khi hoàn tất.", "Mark unit available once finished.")}</li>
                        </ul>
                      </div>
                    </div>
                  )}

                  {selectedItem.event.jobType === "moveout" && selectedItem.event.moveOut && (
                    <div className="rounded-lg border border-[#e3e0d8] bg-[#faf9f5] px-3.5 py-2.5">
                      <InfoRow
                        label={L("Hợp đồng", "Agreement")}
                        value={selectedItem.event.moveOut.agreementNo}
                        mono
                      />
                      <InfoRow
                        label={L("Khách hàng", "Customer")}
                        value={selectedItem.event.moveOut.customerName}
                      />
                      <InfoRow
                        label={L("Ngày trả kho", "Move-out date")}
                        value={fmtIsoDate(selectedItem.event.moveOut.requestedMoveOutDate)}
                      />
                      <InfoRow
                        label={L("Tiền cọc", "Deposit")}
                        value={fmtMoney(selectedItem.event.moveOut.depositAmount)}
                      />
                      <InfoRow
                        label={L("Khấu trừ hư hỏng", "Damage deduction")}
                        value={fmtMoney(selectedItem.event.moveOut.damageDeductionAmount)}
                      />
                      <InfoRow
                        label={L("Hoàn cọc dự kiến", "Expected refund")}
                        value={fmtMoney(selectedItem.event.moveOut.refundAmount)}
                      />
                      <InfoRow
                        label={L("Ghi chú", "Note")}
                        value={parseMoveOutNote(selectedItem.event.moveOut.reason)}
                      />
                      <InfoRow
                        label={L("Trạng thái", "Status")}
                        value={selectedItem.event.moveOut.status}
                      />
                    </div>
                  )}

                  {(selectedItem.event.jobType === "maintenance" ||
                    selectedItem.event.jobType === "support" ||
                    (selectedItem.event.jobType === "moveout" && !selectedItem.event.moveOut)) && (
                    <div className="rounded-lg border border-[#e3e0d8] bg-[#faf9f5] px-3.5 py-2.5">
                      <MaintenanceDetails task={selectedItem.event.task}/>
                      {selectedItem.event.ticket && (
                        <InfoRow
                          label={L("Mã Ticket", "Ticket no")}
                          value={`#${selectedItem.event.ticket.ticketNo}`}
                          mono
                        />
                      )}
                      {selectedItem.event.ticket?.priority && (
                        <InfoRow
                          label={L("Mức độ", "Priority")}
                          value={selectedItem.event.ticket.priority}
                        />
                      )}
                      {selectedItem.event.ticket?.customerName && (
                        <InfoRow
                          label={L("Khách hàng", "Customer")}
                          value={selectedItem.event.ticket.customerName}
                        />
                      )}
                      <InfoRow
                        label={L("Mô tả công việc", "Details")}
                        value={selectedItem.event.ticket?.description || selectedItem.event.title}
                      />
                      {selectedItem.event.task?.progressPercent != null && (
                        <InfoRow
                          label={L("Tiến độ", "Progress")}
                          value={`${selectedItem.event.task.progressPercent}%`}
                        />
                      )}
                      <InfoRow label={L("Trạng thái", "Status")} value={selectedItem.event.status} />
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setSelectedItem(null)}
                      className="rounded-md border border-[#d2cfc6] bg-[#fffefa] px-3.5 py-2 text-xs font-semibold text-[#282828] hover:bg-[#f1f0ea] cursor-pointer"
                    >
                      {L("Đóng", "Close")}
                    </button>

                    {selectedItem.event.jobType === "handover" && onNavigateTab && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedItem(null);
                          onNavigateTab("checkin");
                        }}
                        className="rounded-md bg-[#282828] px-3.5 py-2 text-xs font-semibold text-[#fffefa] hover:bg-[#4e493f] cursor-pointer"
                      >
                        {L("Mở Nhận kho & Bàn giao", "Open Check-in")}
                      </button>
                    )}

                    {selectedItem.event.jobType === "cleaning" && onNavigateTab && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedItem(null);
                          onNavigateTab("units");
                        }}
                        className="rounded-md bg-[#282828] px-3.5 py-2 text-xs font-semibold text-[#fffefa] hover:bg-[#4e493f] cursor-pointer"
                      >
                        {L("Mở Ô kho & Mặt bằng", "Open Units")}
                      </button>
                    )}

                    {selectedItem.event.jobType === "moveout" && onNavigateTab && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedItem(null);
                          onNavigateTab("moveout");
                        }}
                        className="rounded-md bg-[#282828] px-3.5 py-2 text-xs font-semibold text-[#fffefa] hover:bg-[#4e493f] cursor-pointer"
                      >
                        {L("Mở Trả kho & Nghiệm thu", "Open Move-out")}
                      </button>
                    )}

                    {(selectedItem.event.jobType === "maintenance" || selectedItem.event.jobType === "support") &&
                      selectedItem.event.ticket &&
                      onOpenTicket && (
                        <button
                          type="button"
                          onClick={() => {
                            const tk = selectedItem.event.ticket;
                            setSelectedItem(null);
                            onOpenTicket(tk);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-md bg-[#282828] px-3.5 py-2 text-xs font-semibold text-[#fffefa] hover:bg-[#4e493f] cursor-pointer"
                        >
                          <Ticket className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{L("Xử lý Ticket", "Handle ticket")}</span>
                        </button>
                      )}

                    {(selectedItem.event.jobType === "maintenance" || selectedItem.event.jobType === "support") &&
                      !selectedItem.event.ticket &&
                      onNavigateTab && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedItem(null);
                            onNavigateTab("overview");
                          }}
                          className="rounded-md bg-[#282828] px-3.5 py-2 text-xs font-semibold text-[#fffefa] hover:bg-[#4e493f] cursor-pointer"
                        >
                          {L("Xem trong Tổng quan", "View in Overview")}
                        </button>
                      )}
                  </div>
                </div>
          </div>
        </div>
      )}
    </div>
  );
}
