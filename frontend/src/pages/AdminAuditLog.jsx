import DatePicker from "@/components/ui/date-picker";
import SelectDropdown from "@/components/ui/select-dropdown";
import { useLanguage } from "../context/LanguageContext";
import { Fragment, useEffect, useState } from "react";
import { History, RefreshCw, ChevronLeft, ChevronRight, AlertTriangle, ChevronDown, ChevronUp, Search, Filter } from "lucide-react";
import AuditChangeDetails from "../components/AuditChangeDetails";
import adminAuditLogService from "../api/adminAuditLogService";
import { isValidPositiveInteger, isValidDateRange } from "../lib/validators";
import PAGINATION from "../constants/pagination";
import { operationsLabel } from "../locales/operations";

const ENTITY_OPTIONS = [
  { value: "", vi: "Tất cả đối tượng", en: "All entities" },
  { value: "Facility", vi: "Cơ sở kho", en: "Facility" },
  { value: "StorageUnit", vi: "Ô kho lưu trữ", en: "Storage unit" },
  { value: "User", vi: "Tài khoản người dùng", en: "User account" },
  { value: "RentalAgreement", vi: "Hợp đồng thuê", en: "Rental agreement" },
  { value: "Reservation", vi: "Đơn đặt chỗ", en: "Reservation" },
  { value: "SupportTicket", vi: "Yêu cầu hỗ trợ", en: "Support ticket" },
  { value: "StaffFacilityAssignment", vi: "Phân công nhân sự", en: "Staff assignment" },
  { value: "Invoice", vi: "Hóa đơn", en: "Invoice" },
  { value: "Payment", vi: "Giao dịch thanh toán", en: "Payment" },
];

const ACTION_OPTIONS = [
  { value: "", vi: "Tất cả hành động", en: "All actions" },
  { value: "Create", vi: "Tạo mới", en: "Create" },
  { value: "Update", vi: "Cập nhật", en: "Update" },
  { value: "Update_Status", vi: "Đổi trạng thái", en: "Change status" },
  { value: "Update_Roles", vi: "Phân quyền / Đổi vai trò", en: "Change roles" },
  { value: "Assign_Staff", vi: "Phân công nhân viên", en: "Assign staff" },
  { value: "Revoke_Staff_Assignment", vi: "Thu hồi phân công", en: "Revoke assignment" },
  { value: "Delete", vi: "Xóa dữ liệu", en: "Delete" },
];

const ACTION_LABELS = {
  ASSIGN_STAFF: ["Phân công NV", "Assign staff"],
  REVOKE_STAFF_ASSIGNMENT: ["Thu hồi phân công", "Revoke assignment"],
  UPDATE_ROLES: ["Đổi vai trò", "Change roles"],
  UPDATE_STATUS: ["Đổi trạng thái", "Change status"],
  CREATE: ["Tạo mới", "Create"],
  UPDATE: ["Cập nhật", "Update"],
  DELETE: ["Xóa", "Delete"],
};

const defaults = {
  EntityType: "",
  EntityId: "",
  Action: "",
  ActorUserId: "",
  SearchKeyword: "",
  FromDate: "",
  ToDate: "",
  PageSize: PAGINATION.TABLE_PAGE_SIZE,
};

function formatDate(value, lang) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(lang === "en" ? "en-GB" : "vi-VN", { dateStyle: "short", timeStyle: "medium" }).format(date);
}

function formatActorRole(role, lang) {
  const en = lang === "en";
  switch (String(role || "").toLowerCase()) {
    case "system_administrator":
    case "admin":
      return en ? "System Admin" : "Quản trị viên (Admin)";
    case "business_operations_manager":
      return en ? "Business Operations (BOM)" : "Quản lý vận hành (BOM)";
    case "facility_manager":
    case "manager":
      return en ? "Facility Manager (FM)" : "Quản lý cơ sở (FM)";
    case "facility_staff":
      return en ? "Facility Staff" : "Nhân viên cơ sở";
    case "storage_customer":
    case "customer":
      return en ? "Customer" : "Khách hàng";
    default:
      return role || "—";
  }
}

export default function AdminAuditLog() {
  const { t, lang } = useLanguage();
  const L = operationsLabel(lang);
  const [filters, setFilters] = useState(defaults);
  const [query, setQuery] = useState({ ...defaults, PageNumber: 1 });
  const [result, setResult] = useState(null);
  const [validation, setValidation] = useState("");
  const [expanded, setExpanded] = useState(null);
  const [showDates, setShowDates] = useState(false);

  const loading = result?.query !== query;
  const error = loading ? "" : result?.error;
  const data = loading || error ? null : result?.data;

  useEffect(() => {
    let active = true;
    adminAuditLogService.getLogs(query).then(
      (data) => {
        if (active) setResult({ query, data });
      },
      (err) => {
        if (active) setResult({ query, error: err.message || L("Không tải được nhật ký.", "Failed to load audit logs.") });
      }
    );
    return () => {
      active = false;
    };
  }, [query, L]);

  function apply(event) {
    if (event) event.preventDefault();
    setValidation("");
    const next = { ...filters, PageNumber: 1 };

    // Intelligent unified search field handling:
    const kw = (next.SearchKeyword || "").trim();
    if (kw) {
      next.SearchKeyword = kw;
      if (/^\d+$/.test(kw)) {
        next.EntityId = kw;
        next.ActorUserId = kw;
      } else {
        next.EntityId = kw;
        next.ActorUserId = "";
      }
    } else {
      next.SearchKeyword = "";
      next.EntityId = "";
      next.ActorUserId = "";
    }

    for (const key of ["FromDate", "ToDate"]) {
      if (!next[key]) continue;
      const date = new Date(next[key]);
      if (Number.isNaN(date.getTime())) {
        setValidation(L("Ngày giờ không hợp lệ.", "Invalid date and time entered."));
        return;
      }
      next[key] = date.toISOString();
    }
    if (!isValidDateRange(next.FromDate, next.ToDate)) {
      setValidation(L("Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.", "End date must be later than or equal to start date."));
      return;
    }

    setExpanded(null);
    setQuery(next);
  }

  function changePage(page) {
    setExpanded(null);
    setQuery({ ...query, PageNumber: page });
  }

  return (
    <div className="reference-dashboard max-w-7xl mx-auto">
      {/* Top Toolbar */}
      <div className="reference-toolbar mb-4">
        <div>
          <div className="flex items-center gap-3">
            <h1>{t("admin.audit_logs_title", "Audit Logs")}</h1>
            {data && <span className="reference-pill">{data.totalCount} {L("sự kiện đã ghi", "events recorded")}</span>}
          </div>
          <p className="reference-muted mt-0.5">
            {L("Nhật ký toàn hệ thống về thay đổi dữ liệu, sự kiện bảo mật và thao tác quản trị.", "System-wide audit trail for data mutations, security events, and administrative changes.")}
          </p>
        </div>
        <div className="reference-toolbar-actions">
          <button
            className="reference-refresh"
            type="button"
            disabled={loading}
            onClick={() => {
              setExpanded(null);
              setQuery({ ...query });
            }}
            aria-label={L("Làm mới nhật ký", "Refresh audit logs")}
            title={L("Làm mới nhật ký", "Refresh audit logs")}
          >
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {/* Streamlined 1-Row Horizontal Filter Bar */}
      <form onSubmit={apply} className="reference-card mb-5 p-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Smart Search ID / Actor */}
          <div className="relative min-w-[200px] flex-1">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={filters.SearchKeyword}
              onChange={(e) => setFilters({ ...filters, SearchKeyword: e.target.value })}
              placeholder={L("Tìm theo ID, người thực hiện hoặc từ khóa...", "Search ID, Actor, or keyword...")}
              className="reference-input !pl-9 text-xs"
            />
          </div>

          {/* Entity Type Dropdown */}
          <div className="w-52">
            <SelectDropdown
              value={filters.EntityType}
              onChange={(e) => setFilters({ ...filters, EntityType: e.target.value })}
              className="reference-select text-xs"
            >
              {ENTITY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {L(opt.vi, opt.en)}
                </option>
              ))}
            </SelectDropdown>
          </div>

          {/* Action Dropdown */}
          <div className="w-52">
            <SelectDropdown
              value={filters.Action}
              onChange={(e) => setFilters({ ...filters, Action: e.target.value })}
              className="reference-select text-xs"
            >
              {ACTION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {L(opt.vi, opt.en)}
                </option>
              ))}
            </SelectDropdown>
          </div>

          {/* Date Toggle */}
          <button
            type="button"
            onClick={() => setShowDates((p) => !p)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
              showDates || filters.FromDate || filters.ToDate
                ? "border-blue-500 bg-blue-50 text-blue-700"
                : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            <Filter size={13} />
            <span>{L("Thời gian", "Time")}</span>
          </button>

          {/* Action Buttons */}
          <div className="flex items-center gap-1.5 ml-auto">
            <button
              type="button"
              onClick={() => {
                setFilters(defaults);
                setValidation("");
                setExpanded(null);
                setQuery({ ...defaults, PageNumber: 1 });
              }}
              className="reference-button-secondary !py-1.5 !px-3 !text-xs"
            >
              {L("Đặt lại", "Reset")}
            </button>
            <button type="submit" className="reference-button-primary !py-1.5 !px-3.5 !text-xs">
              {L("Áp dụng", "Apply")}
            </button>
          </div>
        </div>

        {/* Expandable Date Filters */}
        {showDates && (
          <div className="mt-3 grid gap-3 sm:grid-cols-2 border-t border-slate-100 pt-3">
            <div>
              <span className="mb-1 block text-xs font-semibold text-slate-600">{L("Từ ngày", "From")}</span>
              <DatePicker
                value={filters.FromDate}
                onChange={(e) => setFilters({ ...filters, FromDate: e.target.value })}
              />
            </div>
            <div>
              <span className="mb-1 block text-xs font-semibold text-slate-600">{L("Đến ngày", "To")}</span>
              <DatePicker
                value={filters.ToDate}
                onChange={(e) => setFilters({ ...filters, ToDate: e.target.value })}
              />
            </div>
          </div>
        )}

        {validation && (
          <p role="alert" className="mt-2 text-xs font-semibold text-rose-600">
            {validation}
          </p>
        )}
      </form>

      {/* Audit Log Table Card */}
      <section aria-busy={loading} className="reference-card reference-table-card">
        <div className="reference-card-heading">
          <div>
            <h2>{L("Nhật ký hoạt động hệ thống", "System activity log")}</h2>
            <p className="reference-muted">
              {data ? L(`Hiển thị trang ${data.pageNumber} / ${data.totalPages} (Tổng số ${data.totalCount} sự kiện)`, `Page ${data.pageNumber} / ${data.totalPages} (${data.totalCount} events in total)`) : L("Đang tải dữ liệu nhật ký...", "Loading audit log...")}
            </p>
          </div>
        </div>

        {error && (
          <div role="alert" className="reference-error mx-5 my-4">
            <AlertTriangle size={20} />
            <div>
              <strong>{L("Không tải được nhật ký", "Error loading audit events")}</strong>
              <p>{error}</p>
            </div>
          </div>
        )}

        <div className="reference-table-scroll">
          <table className="reference-table">
            <thead>
              <tr>
                <th scope="col">{L("Mã sự kiện", "Event ID")}</th>
                <th scope="col">{L("Thời gian", "Time")}</th>
                <th scope="col">{L("Người thực hiện", "Actor")}</th>
                <th scope="col">{L("Vai trò", "Role")}</th>
                <th scope="col">{L("Đối tượng", "Entity")}</th>
                <th scope="col">{L("Mã ĐT", "Entity ID")}</th>
                <th scope="col">{L("Hành động", "Action")}</th>
                <th scope="col">{L("Địa chỉ IP", "IP address")}</th>
                <th scope="col" className="text-right pr-6">{L("Chi tiết", "Details")}</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-xs text-slate-400">
                    {L("Đang tải danh sách nhật ký...", "Loading audit events...")}
                  </td>
                </tr>
              ) : !data || data.items.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center">
                    <div className="admin-empty py-4">
                      <History size={32} className="mx-auto text-slate-400 mb-2" />
                      <strong className="block text-sm text-slate-900">{L("Không tìm thấy sự kiện nhật ký nào", "No audit events found")}</strong>
                      <p className="text-xs text-slate-500 mt-1">{L("Không có hoạt động nào phù hợp với điều kiện lọc đã chọn.", "No activity matches the selected filters.")}</p>
                    </div>
                  </td>
                </tr>
              ) : (
                data.items.map((entry) => {
                  const actLower = String(entry.action || "").toLowerCase();
                  const actionStyle = actLower.includes("create")
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : actLower.includes("delete")
                    ? "bg-rose-50 text-rose-700 border-rose-200"
                    : "bg-blue-50 text-blue-700 border-blue-200";

                  return (
                    <Fragment key={entry.id}>
                      <tr>
                        <td>
                          <span className="font-mono text-xs text-slate-500">#{entry.id}</span>
                        </td>
                        <td className="text-xs text-slate-600 whitespace-nowrap">
                          {formatDate(entry.occurredAt, lang)}
                        </td>
                        <td>
                          <div className="font-semibold text-slate-900">{entry.actorEmail || L("Hệ thống", "System")}</div>
                          <div className="text-[10px] text-slate-400 font-mono">ID: {entry.actorUserId ?? "—"}</div>
                        </td>
                        <td>
                          <span className="reference-pill !py-0.5 !px-2 !text-[10px]">
                            {formatActorRole(entry.actorRole, lang)}
                          </span>
                        </td>
                        <td>
                          <span className="font-semibold text-slate-800">{(() => { const o = ENTITY_OPTIONS.find((x) => x.value && x.value === entry.entityType); return o ? L(o.vi, o.en) : entry.entityType || "—"; })()}</span>
                        </td>
                        <td>
                          <span className="font-mono text-xs text-slate-600">{entry.entityId || "—"}</span>
                        </td>
                        <td>
                          <span className={`inline-flex items-center px-2 py-0.5 rounded border text-[11px] font-semibold ${actionStyle}`}>
                            {ACTION_LABELS[entry.action] ? L(...ACTION_LABELS[entry.action]) : (entry.action ?? "—")}
                          </span>
                        </td>
                        <td>
                          <span className="font-mono text-xs text-slate-500">{entry.ipAddress === "::1" || entry.ipAddress === "127.0.0.1" ? L("Nội bộ (Local)", "Local") : (entry.ipAddress || "—")}</span>
                        </td>
                        <td className="text-right pr-6">
                          <button
                            type="button"
                            aria-expanded={expanded === entry.id}
                            aria-controls={`audit-detail-${entry.id}`}
                            onClick={() => setExpanded(expanded === entry.id ? null : entry.id)}
                            className="reference-button-secondary !py-1 !px-2.5 !text-[11px]"
                          >
                            {expanded === entry.id ? (
                              <>
                                {L("Thu gọn", "Collapse")} <ChevronUp size={12} />
                              </>
                            ) : (
                              <>
                                {L("Chi tiết", "Details")} <ChevronDown size={12} />
                              </>
                            )}
                          </button>
                        </td>
                      </tr>
                      {expanded === entry.id && (
                        <tr id={`audit-detail-${entry.id}`}>
                          <td colSpan={9} className="!p-0 border-b border-slate-200 bg-slate-50/70">
                            <AuditChangeDetails entry={entry} />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        {data && data.totalPages > 1 && (
          <div className="reference-pagination">
            <span>
              {L("Trang", "Page")} <strong>{data.pageNumber}</strong> / <strong>{data.totalPages}</strong> ({data.totalCount} {L("sự kiện", "events")})
            </span>
            <div className="reference-pagination-buttons">
              <button
                type="button"
                disabled={data.pageNumber <= 1 || loading}
                onClick={() => changePage(data.pageNumber - 1)}
                className="reference-button-secondary !py-1 !px-2 text-xs"
              >
                <ChevronLeft size={14} /> {L("Trước", "Previous")}
              </button>
              <button
                type="button"
                disabled={data.pageNumber >= data.totalPages || loading}
                onClick={() => changePage(data.pageNumber + 1)}
                className="reference-button-secondary !py-1 !px-2 text-xs"
              >
                {L("Sau", "Next")} <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
