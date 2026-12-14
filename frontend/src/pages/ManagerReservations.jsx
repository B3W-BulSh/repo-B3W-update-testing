import SelectDropdown from "@/components/ui/select-dropdown";
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import { useManagerFacility } from "../context/ManagerFacilityContext";
import { TableSkeleton } from "../components/SkeletonLoader";
import EmptyState from "../components/EmptyState";
import managerService from "../api/managerCoreService";
import {
  RESERVATION_STATUS_OPTIONS,
  buildReservationQuery,
  holdMinutesLeft,
  reservationPaymentSummary,
  reservationStatusLabel,
  reservationStatusTone,
} from "../domain/usecases/managerReservations";

const PAGE_SIZE = 20;

const TONE_CLASSES = {
  amber: "bg-amber-50 text-amber-700 border border-amber-200",
  blue: "bg-blue-50 text-blue-700 border border-blue-200",
  emerald: "bg-emerald-50 text-emerald-700 border border-emerald-200",
  rose: "bg-rose-50 text-rose-700 border border-rose-200",
  slate: "bg-slate-100 text-slate-600 border border-slate-200",
};

const TEXT_TONES = {
  amber: "text-amber-700",
  emerald: "text-emerald-700",
  rose: "text-rose-700",
  slate: "text-slate-500",
};

function formatDate(value) {
  if (!value) return "—";
  const [y, m, d] = String(value).slice(0, 10).split("-");
  return y && m && d ? `${d}/${m}/${y}` : value;
}

function formatDateTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour12: false,
    timeZone: "Asia/Ho_Chi_Minh",
  });
}

// #62: every reservation of the facility, from the moment the customer creates it (before payment).
function ManagerReservations() {
  const { t } = useLanguage();
  const { facilityId, loading: facilityLoading } = useManagerFacility();
  const [items, setItems] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [startFrom, setStartFrom] = useState("");
  const [startTo, setStartTo] = useState("");
  const [pageNumber, setPageNumber] = useState(1);
  const [now, setNow] = useState(() => new Date());

  const load = useCallback(async () => {
    if (!facilityId) {
      if (!facilityLoading) setLoading(false);
      return;
    }
    const query = buildReservationQuery({ status, search: appliedSearch, startFrom, startTo, pageNumber, pageSize: PAGE_SIZE });
    if (query.error) {
      setError(query.error);
      setItems([]);
      setTotalCount(0);
      setTotalPages(0);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const page = await managerService.getReservations(facilityId, query.params);
      setItems(page?.items ?? []);
      setTotalCount(page?.totalCount ?? 0);
      setTotalPages(page?.totalPages ?? 0);
      setNow(new Date());
    } catch (err) {
      setError(err?.message || "Không tải được danh sách đơn đặt kho.");
    } finally {
      setLoading(false);
    }
  }, [facilityId, facilityLoading, status, appliedSearch, startFrom, startTo, pageNumber]);

  useEffect(() => {
    load();
  }, [load]);

  // The hold countdown of pending reservations moves without a reload.
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(timer);
  }, []);

  function changeFilter(setter) {
    return (e) => {
      setter(e.target.value);
      setPageNumber(1);
    };
  }

  function applySearch() {
    setPageNumber(1);
    setAppliedSearch(search);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900">{t("nav.reservations", "Đơn đặt kho")}</h1>
          <p className="text-xs text-slate-500">
            Mọi đơn đặt kho tại cơ sở, kể cả đơn đang chờ khách thanh toán. Đơn đã thanh toán có hợp đồng ở trang Hợp đồng.
          </p>
        </div>
        <button
          type="button"
          onClick={load}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          <RefreshCw size={14} /> Làm mới
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-md border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700">
          {error}
        </div>
      )}

      <div className="rounded-lg border border-slate-200 bg-white shadow-none">
        <div className="flex flex-wrap items-end gap-2.5 border-b border-slate-100 p-3 text-xs">
          <div className="flex items-center gap-1.5">
            <input
              aria-label="Tìm đơn đặt kho"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") applySearch();
              }}
              placeholder="Mã đơn, tên, SĐT hoặc email khách..."
              className="w-64 rounded-md border border-slate-200 px-3 py-1.5 text-xs text-slate-700 placeholder-slate-400 focus:border-blue-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={applySearch}
              className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
            >
              Tìm
            </button>
          </div>
          <SelectDropdown
            aria-label="Lọc trạng thái"
            value={status}
            onChange={changeFilter(setStatus)}
            className="rounded-md border border-slate-200 px-3 py-1.5 text-xs text-slate-700 focus:border-blue-500 focus:outline-none"
          >
            {RESERVATION_STATUS_OPTIONS.map((option) => (
              <option key={option.value || "all"} value={option.value}>
                {option.label}
              </option>
            ))}
          </SelectDropdown>
          <label className="flex flex-col gap-0.5 text-[11px] text-slate-500">
            Nhận kho từ
            <input
              type="date"
              value={startFrom}
              onChange={changeFilter(setStartFrom)}
              className="rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-700 focus:border-blue-500 focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-0.5 text-[11px] text-slate-500">
            đến
            <input
              type="date"
              value={startTo}
              onChange={changeFilter(setStartTo)}
              className="rounded-md border border-slate-200 px-2 py-1 text-xs text-slate-700 focus:border-blue-500 focus:outline-none"
            />
          </label>
          <span className="ml-auto text-[11px] text-slate-500" data-testid="reservation-total">
            {totalCount} đơn
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="px-4 py-3">Mã đơn</th>
                <th className="px-4 py-3">{t("common.customer", "Khách hàng")}</th>
                <th className="px-4 py-3">Loại kho / Ô kho</th>
                <th className="px-4 py-3">Ngày nhận kho</th>
                <th className="px-4 py-3">Trạng thái</th>
                <th className="px-4 py-3">Thanh toán</th>
                <th className="px-4 py-3">Hợp đồng</th>
                <th className="px-4 py-3">Nhân viên nhận kho</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={8} className="p-0">
                    <TableSkeleton rows={5} columns={8} />
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-4">
                    <EmptyState
                      icon="event_note"
                      title="Không có đơn đặt kho nào"
                      description="Chưa có đơn đặt kho nào phù hợp với bộ lọc tại cơ sở này."
                    />
                  </td>
                </tr>
              ) : (
                items.map((item) => {
                  const payment = reservationPaymentSummary(item);
                  const minutesLeft = holdMinutesLeft(item, now);
                  return (
                    <tr key={item.reservationId} className="align-top text-slate-700 hover:bg-slate-50/60" data-testid="reservation-row">
                      <td className="px-4 py-3">
                        <div className="font-mono font-semibold text-slate-900">{item.reservationCode}</div>
                        <div className="text-[11px] text-slate-400">Tạo {formatDateTime(item.createdAt)}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{item.customerName}</div>
                        <div className="text-[11px] text-slate-500">{item.customerPhone || item.customerEmail || "—"}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div>{item.unitTypeName}</div>
                        <div className="font-mono text-[11px] text-slate-500">{item.unitCode || "Chưa gán ô"}</div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {formatDate(item.startDate)}
                        <div className="text-[11px] text-slate-400">đến {formatDate(item.endDate)}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex items-center rounded px-2 py-0.5 text-[11px] font-medium ${TONE_CLASSES[reservationStatusTone(item.status)]}`}>
                          {reservationStatusLabel(item.status)}
                        </span>
                        {minutesLeft > 0 && (
                          <div className="mt-1 text-[11px] font-medium text-amber-700">Giữ chỗ còn {minutesLeft} phút</div>
                        )}
                        {item.cancellationReason && (
                          <div className="mt-1 max-w-[180px] text-[11px] text-slate-400">{item.cancellationReason}</div>
                        )}
                      </td>
                      <td className={`px-4 py-3 text-[11px] font-medium ${TEXT_TONES[payment.tone] || TEXT_TONES.slate}`}>
                        {payment.label}
                        {item.invoiceNo && <div className="font-mono font-normal text-slate-400">{item.invoiceNo}</div>}
                      </td>
                      <td className="px-4 py-3">
                        {item.agreementId ? (
                          <Link to={`/manager/agreements/${item.agreementId}`} className="font-mono text-blue-700 hover:underline">
                            {item.agreementNo}
                          </Link>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{item.assignedStaffName || <span className="text-slate-400">Chưa giao</span>}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-end gap-2 border-t border-slate-100 p-3 text-xs">
            <button
              type="button"
              disabled={pageNumber <= 1 || loading}
              onClick={() => setPageNumber((p) => Math.max(p - 1, 1))}
              className="rounded-md border border-slate-200 px-2.5 py-1 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              Trước
            </button>
            <span className="text-slate-500">
              Trang {pageNumber} / {totalPages}
            </span>
            <button
              type="button"
              disabled={pageNumber >= totalPages || loading}
              onClick={() => setPageNumber((p) => p + 1)}
              className="rounded-md border border-slate-200 px-2.5 py-1 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
            >
              Sau
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default ManagerReservations;
