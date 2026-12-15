import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Search, X } from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import { useSignalR } from "../context/SignalRContext";
import staffMoveOutService from "../api/staffMoveOutService";
import SelectDropdown from "./ui/select-dropdown";
import MoveOutInspection from "./MoveOutInspection";

// Hàm làm sạch mã kho (cắt bỏ tiền tố rác và hậu tố trạng thái như -PENDING-INSPECT, -OCCUPIED, v.v.)
function cleanUnitCode(code) {
  if (!code || code === "N/A") return "—";
  let s = String(code).trim();
  s = s.replace(/^(Unit|Ô kho|Kho)\s*/i, "");
  s = s.replace(/[-_](PENDING|INSPECT|INSPECTION|OCCUPIED|AVAILABLE|CLEANING|MAINTENANCE|RESERVED|RENTED|VACANT).*$/i, "");
  return s.trim() || "—";
}

function parseReasonAndBank(rawReason) {
  if (!rawReason || typeof rawReason !== "string") {
    return { note: "", bank: null };
  }
  let str = rawReason.trim();
  while ((str.startsWith('"') && str.endsWith('"')) || (str.startsWith("'") && str.endsWith("'"))) {
    str = str.slice(1, -1).trim();
  }
  if (str.includes('\\"')) {
    str = str.replace(/\\"/g, '"');
  }

  if (str.startsWith("{") && str.endsWith("}")) {
    try {
      const parsed = JSON.parse(str);
      const note = (parsed.note || parsed.reason || "").trim();
      const hasBank = parsed.bank || parsed.acc || parsed.holder;
      const bank = hasBank
        ? {
            bankName: parsed.bank || "",
            accountNo: parsed.acc || "",
            accountHolder: parsed.holder || "",
          }
        : null;
      return { note, bank };
    } catch {
      // ignore
    }
  }

  if (str.includes("BANK:") || str.includes("ACC:")) {
    const parts = str.split("|");
    const bankName = parts.find((p) => p.startsWith("BANK:"))?.replace("BANK:", "").trim() || "";
    const accountNo = parts.find((p) => p.startsWith("ACC:"))?.replace("ACC:", "").trim() || "";
    const accountHolder = parts.find((p) => p.startsWith("NAME:"))?.replace("NAME:", "").trim() || "";
    const note = parts.find((p) => p.startsWith("NOTE:"))?.replace("NOTE:", "").trim() || "";
    return {
      note,
      bank: { bankName, accountNo, accountHolder },
    };
  }

  return { note: str, bank: null };
}

function formatDateDMY(raw) {
  if (!raw) return "—";
  const parts = String(raw).slice(0, 10).split("-");
  return parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : String(raw);
}

function formatMoney(val) {
  const num = Number(val);
  if (!Number.isFinite(num)) return "0 đ";
  return `${new Intl.NumberFormat("vi-VN").format(num)} đ`;
}

function getMoveOutStatusMeta(status, L) {
  switch (status) {
    case "completed":
      return {
        label: L("Đã nghiệm thu", "Completed"),
        pill: "border-[#b7e1cd] bg-[#e6f4ec] text-[#027a48]",
        dot: "bg-emerald-500",
      };
    case "checkout_pending":
      return {
        label: L("Chờ khách đóng phạt", "Awaiting penalty payment"),
        pill: "border-[#ecd6a3] bg-[#fffbf0] text-[#b54708]",
        dot: "bg-amber-500",
      };
    case "settlement_pending":
      return {
        label: L("Chờ quyết toán", "Pending settlement"),
        pill: "border-[#c4b5fd] bg-[#f5f3ff] text-[#6d28d9]",
        dot: "bg-violet-500",
      };
    default:
      return {
        label: L("Chờ kiểm tra", "Pending inspection"),
        pill: "border-[#bfdbfe] bg-[#eff6ff] text-[#1d4ed8]",
        dot: "bg-blue-500",
      };
  }
}

function matchesStatusFilter(status, filter) {
  if (!filter) return true;
  if (filter === "pending") {
    return status !== "completed" && status !== "checkout_pending" && status !== "settlement_pending";
  }
  return status === filter;
}

export default function StaffMoveOutTab({ facilityId = "1" }) {
  const { t, lang } = useLanguage();
  const L = (vi, en) => (lang === "en" ? en : vi);
  const { recentEvent } = useSignalR();
  const [statusFilter, setStatusFilter] = useState("");
  const [query, setQuery] = useState("");
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [detailId, setDetailId] = useState(null);
  const requestId = useRef(0);

  const loadMoveOuts = useCallback(async () => {
    const currentRequest = ++requestId.current;
    setLoading(true);
    setError("");
    try {
      const data = await staffMoveOutService.getMoveOuts({
        facilityId: facilityId ? Number(facilityId) : undefined,
      });
      if (currentRequest === requestId.current) {
        setItems(data || []);
      }
    } catch (err) {
      if (currentRequest === requestId.current) {
        setError(
          err.status === 403
            ? L("Bạn không có quyền xem danh sách đơn trả kho.", "You do not have permission to view move-out requests.")
            : err.message || L("Không thể tải danh sách đơn trả kho.", "Unable to load move-out requests.")
        );
      }
    } finally {
      if (currentRequest === requestId.current) {
        setLoading(false);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facilityId]);

  useEffect(() => {
    const req = requestId;
    loadMoveOuts();
    return () => {
      req.current++;
    };
  }, [loadMoveOuts]);

  useEffect(() => {
    if (!recentEvent) return;
    if (["notification", "unit", "refund", "ticket", "task"].includes(recentEvent.type)) {
      loadMoveOuts();
    }
  }, [recentEvent, loadMoveOuts]);

  useEffect(() => {
    if (detailId == null) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape") setDetailId(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [detailId]);

  const displayedItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (items || [])
      .filter((item) => matchesStatusFilter(item.status, statusFilter))
      .filter((item) => {
        if (!q) return true;
        const rawCode = item.unitCode && item.unitCode !== "N/A" ? item.unitCode : item.storageUnitCode;
        const unitLabel = cleanUnitCode(rawCode).toLowerCase();
        const agreement = String(item.agreementNo || `#${item.agreementId || ""}`).toLowerCase();
        const customer = String(item.customerName || "").toLowerCase();
        const dateStr = formatDateDMY(item.requestedMoveOutDate).toLowerCase();
        const rawDate = String(item.requestedMoveOutDate || "").toLowerCase();
        const { note } = parseReasonAndBank(item.reason);
        return (
          unitLabel.includes(q) ||
          agreement.includes(q) ||
          customer.includes(q) ||
          dateStr.includes(q) ||
          rawDate.includes(q) ||
          String(note || "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const aDone = a.status === "completed";
        const bDone = b.status === "completed";
        if (aDone !== bDone) return aDone ? 1 : -1;
        return String(a.requestedMoveOutDate || "").localeCompare(String(b.requestedMoveOutDate || ""));
      });
  }, [items, statusFilter, query]);

  const detailTarget = useMemo(
    () => items.find((entry) => entry.id === detailId) || null,
    [items, detailId]
  );

  const detailMeta = detailTarget ? getMoveOutStatusMeta(detailTarget.status, L) : null;
  const detailParsed = detailTarget ? parseReasonAndBank(detailTarget.reason) : { note: "", bank: null };

  return (
    <div className="space-y-4">
      {/* Thanh lọc trạng thái, tìm kiếm và liên kết trang kiểm tra */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="w-full sm:w-52">
          <SelectDropdown
            value={statusFilter}
            onChange={(e) => setStatusFilter(e?.target?.value ?? e)}
            className="w-full"
          >
            <option value="">{L("Tất cả trạng thái", "All statuses")}</option>
            <option value="pending">{L("Chờ kiểm tra", "Pending inspection")}</option>
            <option value="settlement_pending">{L("Chờ quyết toán", "Pending settlement")}</option>
            <option value="checkout_pending">{L("Chờ khách đóng phạt", "Awaiting penalty payment")}</option>
            <option value="completed">{L("Đã nghiệm thu", "Completed")}</option>
          </SelectDropdown>
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto sm:justify-end">
          <Link
            to="/staff/inspections"
            className="text-xs font-semibold text-[#835132] hover:underline whitespace-nowrap"
          >
            {L("Mở trang kiểm tra đầy đủ →", "Open full inspections page →")}
          </Link>

          <label className="group relative flex h-9 w-full items-center rounded-full border border-[#d6d1c6] bg-[#fffefa] pl-4 pr-2 shadow-[0_1px_2px_rgba(28,27,25,0.06)] transition focus-within:border-[#835132] focus-within:ring-2 focus-within:ring-[#835132]/15 sm:w-80">
            <span className="sr-only">{L("Tìm đơn trả kho", "Search move-out requests")}</span>
            <input
              type="search"
              autoComplete="off"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={L("Tìm mã kho, hợp đồng, tên khách...", "Search unit, agreement, customer...")}
              className="h-full min-w-0 flex-1 bg-transparent text-[13px] text-[#1c1b19] outline-none focus:outline-none placeholder:text-[#8a8378] [&::-webkit-search-cancel-button]:hidden"
              style={{ outline: "none", boxShadow: "none" }}
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label={L("Xóa tìm kiếm", "Clear search")}
                className="mr-0.5 flex h-6 w-6 items-center justify-center rounded-full text-[#6f685e] transition hover:bg-[#f1f0ea] hover:text-[#1c1b19]"
              >
                <X size={13} />
              </button>
            )}
            <Search size={16} strokeWidth={2.25} className="shrink-0 text-[#4e493f]" aria-hidden="true" />
          </label>
        </div>
      </div>

      {loading && (
        <div className="py-8 text-center text-xs text-[#655e54]">
          {t("common.loading", "Đang tải...")}
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
          {error}
        </div>
      )}

      {!loading && !error && displayedItems.length === 0 && (
        <div className="rounded-xl border border-dashed border-[#d2cfc6] bg-[#faf9f5] p-8 text-center">
          <p className="m-0 text-xs text-[#655e54]">
            {items.length === 0
              ? L("Chưa có yêu cầu trả kho nào được Quản lý cơ sở giao cho bạn.", "No move-out requests have been assigned to you yet.")
              : L("Không tìm thấy yêu cầu trả kho phù hợp.", "No matching move-out requests found.")}
          </p>
        </div>
      )}

      {!loading && !error && displayedItems.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-[#deddd7] bg-[#fffefa]">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#deddd7] bg-[#f1f0ea] text-[11px] font-bold uppercase tracking-wider text-[#4e493f]">
                <th className="px-3 py-2.5 whitespace-nowrap">{L("Mã kho", "Unit code")}</th>
                <th className="px-3 py-2.5 whitespace-nowrap">{L("Hợp đồng", "Agreement")}</th>
                <th className="px-3 py-2.5 whitespace-nowrap">{L("Tên khách hàng", "Customer name")}</th>
                <th className="px-3 py-2.5 whitespace-nowrap">{L("Ngày hẹn trả", "Move-out date")}</th>
                <th className="px-3 py-2.5 whitespace-nowrap">{L("Tiền cọc", "Deposit")}</th>
                <th className="px-3 py-2.5 whitespace-nowrap">{L("Trạng thái", "Status")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#deddd7]">
              {displayedItems.map((item) => {
                const rawCode = item.unitCode && item.unitCode !== "N/A" ? item.unitCode : item.storageUnitCode;
                const unitLabel = cleanUnitCode(rawCode);
                const statusMeta = getMoveOutStatusMeta(item.status, L);
                return (
                  <tr
                    key={item.id}
                    onClick={() => setDetailId(item.id)}
                    className="cursor-pointer transition-colors hover:bg-[#f7f5ef]"
                  >
                    <td className="px-3 py-2.5 whitespace-nowrap font-mono font-semibold text-[#1c1b19]">
                      {unitLabel}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap font-mono text-[#4e493f]">
                      {item.agreementNo || `#${item.agreementId}`}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap font-medium text-[#1c1b19]">
                      {item.customerName || `ID ${item.customerId}`}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-[#1c1b19]">
                      {formatDateDMY(item.requestedMoveOutDate)}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap font-semibold text-[#835132] tabular-nums">
                      {formatMoney(item.depositAmount)}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${statusMeta.pill}`}
                      >
                        <span className={`h-2 w-2 rounded-full ${statusMeta.dot}`} />
                        {statusMeta.label}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Bảng nhỏ chi tiết trả kho & nghiệm thu khi bấm vào một hàng */}
      {detailTarget && detailMeta && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setDetailId(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="moveout-detail-title"
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-[#d2cfc6] bg-[#fffefa] p-5 shadow-xl space-y-4 text-[#1c1b19]"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#e3e0d8] pb-3.5">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 id="moveout-detail-title" className="m-0 text-base font-bold text-[#1c1b19]">
                    {L("Chi tiết trả kho & nghiệm thu", "Move-out & inspection details")}
                  </h2>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${detailMeta.pill}`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${detailMeta.dot}`} />
                    {detailMeta.label}
                  </span>
                </div>
                <p className="m-0 mt-1 text-xs text-[#655e54]">
                  {detailTarget.customerName || `ID ${detailTarget.customerId}`} ·{" "}
                  <strong className="font-mono text-[#1c1b19]">
                    {cleanUnitCode(
                      detailTarget.unitCode && detailTarget.unitCode !== "N/A"
                        ? detailTarget.unitCode
                        : detailTarget.storageUnitCode
                    )}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailId(null)}
                aria-label={L("Đóng", "Close")}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#655e54] hover:bg-[#f1f0ea] cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-[#e3e0d8] bg-[#faf9f5] p-3.5 text-xs sm:grid-cols-2">
              <div>
                <span className="text-[11px] text-[#655e54]">{L("Mã kho", "Unit code")}:</span>
                <div className="font-mono font-bold text-[#1c1b19]">
                  {cleanUnitCode(
                    detailTarget.unitCode && detailTarget.unitCode !== "N/A"
                      ? detailTarget.unitCode
                      : detailTarget.storageUnitCode
                  )}
                </div>
              </div>
              <div>
                <span className="text-[11px] text-[#655e54]">{L("Hợp đồng", "Agreement")}:</span>
                <div className="font-mono font-semibold text-[#1c1b19]">
                  {detailTarget.agreementNo || `#${detailTarget.agreementId}`}
                </div>
              </div>
              <div>
                <span className="text-[11px] text-[#655e54]">{L("Khách hàng", "Customer")}:</span>
                <div className="font-semibold text-[#1c1b19]">
                  {detailTarget.customerName || `ID ${detailTarget.customerId}`}
                </div>
              </div>
              <div>
                <span className="text-[11px] text-[#655e54]">{L("Ngày hẹn trả", "Move-out date")}:</span>
                <div className="font-semibold text-[#1c1b19]">
                  {formatDateDMY(detailTarget.requestedMoveOutDate)}
                </div>
              </div>
              <div>
                <span className="text-[11px] text-[#655e54]">{L("Tiền cọc", "Deposit")}:</span>
                <div className="font-semibold text-[#1c1b19]">{formatMoney(detailTarget.depositAmount)}</div>
              </div>
              <div>
                <span className="text-[11px] text-[#655e54]">{L("Khấu trừ hư hại", "Damage deduction")}:</span>
                <div className="font-semibold text-[#1c1b19]">{formatMoney(detailTarget.damageDeductionAmount)}</div>
              </div>
              <div>
                <span className="text-[11px] text-[#655e54]">{L("Hoàn cọc dự kiến", "Expected refund")}:</span>
                <div className="font-bold text-[#027a48]">{formatMoney(detailTarget.refundAmount)}</div>
              </div>
              {Number(detailTarget.extraPenaltyAmount || 0) > 0 && (
                <div>
                  <span className="text-[11px] text-[#655e54]">{L("Phạt bổ sung", "Extra penalty")}:</span>
                  <div className="font-bold text-[#b54708]">{formatMoney(detailTarget.extraPenaltyAmount)}</div>
                </div>
              )}
            </div>

            {(detailParsed.note || detailParsed.bank) && (
              <div className="rounded-xl border border-[#e3e0d8] bg-[#faf9f5] p-3.5 text-xs space-y-2">
                {detailParsed.note && (
                  <div className="flex items-start gap-2">
                    <span className="material-symbols-outlined text-[16px] text-[#655e54] shrink-0 mt-0.5">
                      chat
                    </span>
                    <div className="min-w-0">
                      <span className="font-semibold text-[#4e493f] mr-1.5">
                        {t("common.reason", "Lý do / Ghi chú")}:
                      </span>
                      <span className="text-[#1c1b19] break-words">{detailParsed.note}</span>
                    </div>
                  </div>
                )}
                {detailParsed.bank && (
                  <div className={`flex items-start gap-2 ${detailParsed.note ? "border-t border-[#e3e0d8] pt-2" : ""}`}>
                    <span className="material-symbols-outlined text-[16px] text-emerald-700 shrink-0 mt-0.5">
                      account_balance
                    </span>
                    <div className="min-w-0 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#3d3a35]">
                      {detailParsed.bank.bankName && (
                        <span>
                          <strong className="text-[#655e54] font-medium">{t("common.bank", "Ngân hàng")}:</strong>{" "}
                          <span className="font-semibold text-[#1c1b19]">{detailParsed.bank.bankName}</span>
                        </span>
                      )}
                      {detailParsed.bank.accountNo && (
                        <span>
                          <strong className="text-[#655e54] font-medium">{t("common.account_no", "STK")}:</strong>{" "}
                          <span className="font-mono font-bold text-[#1c1b19] bg-white px-1.5 py-0.5 rounded border border-[#d2cfc6]">
                            {detailParsed.bank.accountNo}
                          </span>
                        </span>
                      )}
                      {detailParsed.bank.accountHolder && (
                        <span>
                          <strong className="text-[#655e54] font-medium">{t("common.holder", "Chủ TK")}:</strong>{" "}
                          <span className="font-bold text-[#1c1b19]">{detailParsed.bank.accountHolder}</span>
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e3e0d8] pt-3">
              <div className="flex-1">
                <MoveOutInspection
                  moveOut={detailTarget}
                  onCompleted={(id, extra) =>
                    setItems((current) =>
                      current.map((entry) =>
                        entry.id === id ? { ...entry, status: extra?.status || "completed", ...extra } : entry
                      )
                    )
                  }
                />
              </div>
              <button
                type="button"
                onClick={() => setDetailId(null)}
                className="shrink-0 rounded-md border border-[#d2cfc6] bg-[#fffefa] px-3.5 py-2 text-xs font-semibold text-[#282828] hover:bg-[#f1f0ea] cursor-pointer"
              >
                {L("Đóng", "Close")}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
