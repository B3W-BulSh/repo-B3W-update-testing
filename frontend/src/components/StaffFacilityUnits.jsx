import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw, Search, X } from "lucide-react";
import { compactStorageType } from "../domain/usecases/storageSize.js";
import { useLanguage } from "../context/LanguageContext";
import { useStorageNames } from "../hooks/useStorageNames";
import staffFacilityService from "../api/staffFacilityService";
import SelectDropdown from "./ui/select-dropdown";
import StaffUnitStatus from "./StaffUnitStatus";

const STATUS_CONFIG = {
  available: {
    vi: "Sẵn sàng",
    en: "Available",
    badge: "border-[#b7e1cd] bg-[#e6f4ec] text-[#027a48]",
    dot: "bg-emerald-500",
  },
  occupied: {
    vi: "Đang thuê",
    en: "Occupied",
    badge: "border-blue-200 bg-blue-50 text-blue-700",
    dot: "bg-blue-500",
  },
  reserved: {
    vi: "Giữ chỗ",
    en: "Reserved",
    badge: "border-[#ecd6a3] bg-[#fffbf0] text-[#b54708]",
    dot: "bg-amber-500",
  },
  pending_inspection: {
    vi: "Chờ nghiệm thu",
    en: "Pending inspection",
    badge: "border-orange-200 bg-orange-50 text-orange-700",
    dot: "bg-orange-500",
  },
  cleaning: {
    vi: "Vệ sinh",
    en: "Cleaning",
    badge: "border-purple-200 bg-purple-50 text-purple-700",
    dot: "bg-purple-500",
  },
  maintenance: {
    vi: "Bảo trì",
    en: "Maintenance",
    badge: "border-rose-200 bg-rose-50 text-rose-700",
    dot: "bg-rose-500",
  },
  under_maintenance: {
    vi: "Đang sửa chữa",
    en: "Under maintenance",
    badge: "border-rose-200 bg-rose-50 text-rose-700",
    dot: "bg-rose-500",
  },
};

function getUnitStatus(unit) {
  return String(unit?.physicalStatus || unit?.status || "unknown").toLowerCase();
}

const WarehouseBuilder = lazy(() => import("../pages/WarehouseBuilder"));

export default function StaffFacilityUnits({ initialFacilityId = "1" }) {
  const { t, lang } = useLanguage();
  const names = useStorageNames();
  const L = (vi, en) => (lang === "en" ? en : vi);
  const facilityId = String(initialFacilityId || "1");
  const [showMap, setShowMap] = useState(false);
  const [units, setUnits] = useState([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState("");
  const [activeFilter, setActiveFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedUnitId, setExpandedUnitId] = useState(null);

  const requestId = useRef(0);

  const counts = useMemo(() => {
    return units.reduce((result, unit) => {
      const status = getUnitStatus(unit);
      result[status] = (result[status] || 0) + 1;
      return result;
    }, {});
  }, [units]);

  const loadUnits = useCallback(
    async (id = Number(facilityId), clear = true) => {
      if (!Number.isInteger(id) || id <= 0) {
        setError(lang === "en" ? "Invalid facility ID." : "Mã cơ sở không hợp lệ.");
        return;
      }

      const currentRequest = ++requestId.current;
      setLoading(true);
      setSearched(true);
      setError("");
      if (clear) setUnits([]);

      try {
        const data = await staffFacilityService.getUnits(id);
        if (currentRequest === requestId.current) setUnits(data || []);
      } catch (err) {
        if (currentRequest === requestId.current) {
          setError(
            err.message ||
              (lang === "en" ? "Unable to load facility units." : "Không thể tải danh sách ô kho của cơ sở.")
          );
        }
      } finally {
        if (currentRequest === requestId.current) setLoading(false);
      }
    },
    [facilityId, lang]
  );

  useEffect(() => {
    if (initialFacilityId) {
      loadUnits(Number(initialFacilityId));
    }
    return () => {
      requestId.current++;
    };
  }, [initialFacilityId, loadUnits]);

  useEffect(() => {
    if (!expandedUnitId) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape") setExpandedUnitId(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [expandedUnitId]);

  const filteredUnits = useMemo(() => {
    return units.filter((unit) => {
      const status = getUnitStatus(unit);
      const matchesFilter =
        activeFilter === "all" ||
        status === activeFilter ||
        (activeFilter === "maintenance" && (status === "maintenance" || status === "under_maintenance"));

      if (!matchesFilter) return false;

      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase().trim();
      return (
        unit.unitCode?.toLowerCase().includes(q) ||
        unit.unitTypeName?.toLowerCase().includes(q) ||
        unit.customerName?.toLowerCase().includes(q) ||
        unit.currentAgreementNo?.toLowerCase().includes(q)
      );
    });
  }, [units, activeFilter, searchQuery]);

  const selectedUnit = useMemo(
    () => units.find((u) => u.unitId === expandedUnitId) || null,
    [units, expandedUnitId]
  );

  const selectedStatus = selectedUnit
    ? STATUS_CONFIG[getUnitStatus(selectedUnit)] || STATUS_CONFIG.available
    : null;

  return (
    <div className="space-y-4">
      <details onToggle={event => setShowMap(event.currentTarget.open)}>
        <summary className="cursor-pointer font-bold">{lang === "vi" ? "Mặt bằng 3D" : "3D warehouse map"}</summary>
        {showMap && <Suspense fallback={null}><WarehouseBuilder readOnly staffFacility={facilityId} key={facilityId} /></Suspense>}
      </details>
      {/* Thanh lọc dropdown và tìm kiếm bo tròn khớp Nhận kho & Trả kho */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="w-full sm:w-56">
          <SelectDropdown
            value={activeFilter}
            onChange={(e) => setActiveFilter(e?.target?.value ?? e)}
            className="w-full"
          >
            <option value="all">{`${L("Tất cả trạng thái", "All statuses")} (${units.length})`}</option>
            <option value="available">{`${L("Sẵn sàng", "Available")} (${counts.available || 0})`}</option>
            <option value="occupied">{`${L("Đang thuê", "Occupied")} (${counts.occupied || 0})`}</option>
            <option value="reserved">{`${L("Giữ chỗ", "Reserved")} (${counts.reserved || 0})`}</option>
            <option value="pending_inspection">{`${L("Chờ nghiệm thu", "Pending inspection")} (${counts.pending_inspection || 0})`}</option>
            <option value="cleaning">{`${L("Vệ sinh", "Cleaning")} (${counts.cleaning || 0})`}</option>
            <option value="maintenance">
              {`${L("Bảo trì", "Maintenance")} (${(counts.maintenance || 0) + (counts.under_maintenance || 0)})`}
            </option>
          </SelectDropdown>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto sm:justify-end">
          <label className="group relative flex h-9 w-full items-center rounded-full border border-[#d6d1c6] bg-[#fffefa] pl-4 pr-2 shadow-[0_1px_2px_rgba(28,27,25,0.06)] transition focus-within:border-[#835132] focus-within:ring-2 focus-within:ring-[#835132]/15 sm:w-72">
            <span className="sr-only">{L("Tìm ô kho", "Search units")}</span>
            <input
              type="search"
              autoComplete="off"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t("staff.search_unit_placeholder", "Tìm mã kho, tên khách...")}
              className="h-full min-w-0 flex-1 bg-transparent text-[13px] text-[#1c1b19] outline-none focus:outline-none placeholder:text-[#8a8378] [&::-webkit-search-cancel-button]:hidden"
              style={{ outline: "none", boxShadow: "none" }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label={L("Xóa tìm kiếm", "Clear search")}
                className="mr-0.5 flex h-6 w-6 items-center justify-center rounded-full text-[#6f685e] transition hover:bg-[#f1f0ea] hover:text-[#1c1b19] cursor-pointer"
              >
                <X size={13} />
              </button>
            )}
            <Search size={16} strokeWidth={2.25} className="shrink-0 text-[#4e493f]" aria-hidden="true" />
          </label>

          <button
            type="button"
            disabled={loading}
            onClick={() => loadUnits(Number(facilityId), false)}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#d2cfc6] bg-[#fffefa] text-[#282828] hover:bg-[#f1f0ea] transition disabled:opacity-50 cursor-pointer"
            title={t("common.refresh", "Làm mới danh sách")}
            aria-label={t("common.refresh", "Làm mới danh sách")}
          >
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} aria-hidden="true" />
          </button>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
          {error}
        </div>
      )}

      {loading && units.length === 0 && (
        <div className="py-8 text-center text-xs text-[#655e54]">{t("common.loading", "Đang tải...")}</div>
      )}

      {!loading && !error && searched && filteredUnits.length === 0 && (
        <div className="rounded-xl border border-dashed border-[#d2cfc6] bg-[#faf9f5] p-8 text-center text-xs text-[#655e54]">
          {t("common.no_data", "Không tìm thấy ô kho nào phù hợp.")}
        </div>
      )}

      {filteredUnits.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-[#deddd7] bg-[#fffefa]">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#deddd7] bg-[#f1f0ea] text-[11px] font-bold uppercase tracking-wider text-[#4e493f]">
                <th className="px-3 py-2.5 whitespace-nowrap">{t("common.unit", "Ô kho")}</th>
                <th className="px-3 py-2.5 whitespace-nowrap">{t("table.type", "Phân loại")}</th>
                <th className="px-3 py-2.5 whitespace-nowrap">{t("common.status", "Trạng thái")}</th>
                <th className="px-3 py-2.5 whitespace-nowrap">{t("common.customer", "Khách hàng")}</th>
                <th className="px-3 py-2.5 whitespace-nowrap text-right">{t("common.manage_upper", "Thao tác")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#deddd7]">
              {filteredUnits.map((unit) => {
                const rawStatus = getUnitStatus(unit);
                const status = STATUS_CONFIG[rawStatus] || STATUS_CONFIG.available;
                const expanded = expandedUnitId === unit.unitId;
                return (
                  <tr
                    key={unit.unitId}
                    onClick={() => setExpandedUnitId(unit.unitId)}
                    className="cursor-pointer transition-colors hover:bg-[#f7f5ef]"
                  >
                    <td className="px-3 py-2.5 whitespace-nowrap font-mono font-bold text-[#1c1b19]">
                      {unit.unitCode || `#${unit.unitId}`}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-[#4e493f]" title={names.unitType(unit.unitTypeName)}>
                      {compactStorageType(unit, lang)}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${status.badge}`}
                      >
                        <span className={`h-2 w-2 rounded-full ${status.dot}`} />
                        {L(status.vi, status.en)}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-[#1c1b19]">
                      {unit.customerName || "—"}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setExpandedUnitId(expanded ? null : unit.unitId);
                        }}
                        className={`rounded-lg border px-3 py-1 text-[11px] font-semibold transition cursor-pointer ${
                          expanded
                            ? "border-[#282828] bg-[#282828] text-[#fffefa]"
                            : "border-[#d2cfc6] bg-[#fffefa] text-[#282828] hover:bg-[#f1f0ea]"
                        }`}
                      >
                        {t("common.detail", "Chi tiết")}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Bảng nhỏ chi tiết & điều phối trạng thái ô kho khi bấm vào 1 hàng */}
      {selectedUnit && selectedStatus && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-4"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setExpandedUnitId(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="unit-detail-modal-title"
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-[#d2cfc6] bg-[#fffefa] p-5 shadow-xl space-y-4 text-[#1c1b19]"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#e3e0d8] pb-3.5">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 id="unit-detail-modal-title" className="m-0 text-base font-bold font-mono text-[#1c1b19]">
                    {selectedUnit.unitCode || `#${selectedUnit.unitId}`}
                  </h2>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${selectedStatus.badge}`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${selectedStatus.dot}`} />
                    {L(selectedStatus.vi, selectedStatus.en)}
                  </span>
                </div>
                <p className="m-0 mt-1 text-xs text-[#655e54]">
                  {names.unitType(selectedUnit.unitTypeName) || L("Ô kho tiêu chuẩn", "Standard Unit")}
                  {selectedUnit.customerName ? ` · ${selectedUnit.customerName}` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExpandedUnitId(null)}
                aria-label={L("Đóng", "Close")}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[#655e54] hover:bg-[#f1f0ea] cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-[#e3e0d8] bg-[#faf9f5] p-3.5 text-xs sm:grid-cols-2">
              <div>
                <span className="text-[11px] text-[#655e54]">{L("Phân loại", "Type")}:</span>
                <div className="font-semibold text-[#1c1b19]">{compactStorageType(selectedUnit, lang)}</div>
              </div>
              <div>
                <span className="text-[11px] text-[#655e54]">{L("Khách hàng", "Customer")}:</span>
                <div className="font-semibold text-[#1c1b19]">{selectedUnit.customerName || "—"}</div>
              </div>
              {selectedUnit.currentAgreementNo && (
                <div>
                  <span className="text-[11px] text-[#655e54]">{L("Hợp đồng hiện tại", "Agreement")}:</span>
                  <div className="font-mono font-semibold text-[#1c1b19]">{selectedUnit.currentAgreementNo}</div>
                </div>
              )}
              {selectedUnit.currentRate != null && (
                <div>
                  <span className="text-[11px] text-[#655e54]">{L("Giá thuê/tháng", "Monthly rate")}:</span>
                  <div className="font-semibold text-[#835132]">
                    {lang === "en" ? `${new Intl.NumberFormat("en-US").format(Number(selectedUnit.currentRate))} VND` : `${new Intl.NumberFormat("vi-VN").format(Number(selectedUnit.currentRate))} đ`}
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-[#e3e0d8] bg-[#faf9f5] p-3.5">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#282828]">
                <span className="material-symbols-outlined text-[16px] text-[#835132]">tune</span>
                <span>{L("Điều phối trạng thái kho", "Manage Unit Physical Status")}</span>
              </div>
              <StaffUnitStatus
                unit={{ ...selectedUnit, facilityId: selectedUnit.facilityId || facilityId }}
                onUpdated={(updated) =>
                  setUnits((current) =>
                    current.map((entry) => (entry.unitId === updated.unitId ? updated : entry))
                  )
                }
              />
            </div>

            <div className="flex justify-end border-t border-[#e3e0d8] pt-3">
              <button
                type="button"
                onClick={() => setExpandedUnitId(null)}
                className="rounded-md border border-[#d2cfc6] bg-[#fffefa] px-3.5 py-2 text-xs font-semibold text-[#282828] hover:bg-[#f1f0ea] cursor-pointer"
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
