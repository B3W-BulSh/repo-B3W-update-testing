import SelectDropdown from "@/components/ui/select-dropdown";
import { useLanguage } from "../context/LanguageContext";
import { useState, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "react-router-dom";
import { useManagerFacility } from "../context/ManagerFacilityContext";
import managerUserService from "../api/managerUserService";
import { TabMark, useSmoothTabSwitch, useTabMark } from "../components/SmoothTabs";
import StaffAvatar from "../components/StaffAvatar";
import { RowHighlight, useRowHighlight } from "../components/RowHighlight";

const POSITION_KEYS = ["fm.facility_staff_261", "fm.maintenance_staff", "fm.cleaning_staff", "fm.security_staff", "fm.technical_staff"];
const STAFF_POSITIONS = [
  "Nhân viên cơ sở (Facility Staff)",
  "Nhân viên bảo trì (Maintenance Staff)",
  "Nhân viên vệ sinh (Cleaning Staff)",
  "Nhân viên an ninh (Security Staff)",
  "Nhân viên kỹ thuật (Technical Staff)",
];

// Mã nhân viên dạng SE123456 (dùng mã có sẵn nếu đúng dạng, không thì tạo từ ID)
const staffCode = (s) => {
  const raw = String(s?.employeeCode || s?.staffCode || "").trim();
  if (/^SE\d{6}$/i.test(raw)) return raw.toUpperCase();
  const id = s?.userId ?? s?.id ?? s?.employeeId ?? 0;
  return `SE${String(id).replace(/\D/g, "").padStart(6, "0").slice(-6)}`;
};

export default function ManagerFacilityUsersPage() {
  const { t, translateStatus } = useLanguage();
  const { facilityId } = useManagerFacility();
  // Nhận tab & từ khoá từ ô tìm kiếm chung trên header (?tab=customers&q=...)
  const [searchParams] = useSearchParams();
  const urlTab = searchParams.get("tab") === "customers" ? "customers" : null;
  const urlQuery = searchParams.get("q") || "";
  const [activeTab, setActiveTab] = useState(urlTab || "staff"); // 'staff' | 'customers'

  // Tab 1: Staff State
  const [staffList, setStaffList] = useState([]);
  const [staffLoading, setStaffLoading] = useState(true);
  const [staffSearch, setStaffSearch] = useState("");
  const [staffModalMode, setStaffModalMode] = useState(null); // 'create' | 'edit' | null
  const [selectedStaff, setSelectedStaff] = useState(null);
  const [staffFormData, setStaffFormData] = useState({
    fullName: "",
    email: "",
    phoneNumber: "",
    password: "",
    position: STAFF_POSITIONS[0],
    isActive: true,
  });
  const [staffSubmitting, setStaffSubmitting] = useState(false);
  const [statusUpdatingId, setStatusUpdatingId] = useState(null);

  // Tab 2: Customers State
  const [customers, setCustomers] = useState([]);
  const [customersLoading, setCustomersLoading] = useState(false);
  const [customerSearch, setCustomerSearch] = useState(urlTab ? urlQuery : "");
  useEffect(() => {
    if (urlTab) {
      setActiveTab(urlTab);
      if (urlQuery) setCustomerSearch(urlQuery);
    }
  }, [urlTab, urlQuery]);

  const [toastMsg, setToastMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const requestId = useRef(0);
  const customerReqId = useRef(0);

  const isManagerRole = (role) => {
    const r = (role || "").toLowerCase();
    return r === "facility_manager" || r === "manager" || r.includes("quản lý") || r.includes("manager");
  };

  // Load Staff List (strictly staff only, excludes managers and self)
  const loadStaffs = async () => {
    const cur = ++requestId.current;
    setStaffLoading(true);
    setErrorMsg("");
    try {
      const data = await managerUserService.getStaffs(facilityId);
      if (cur === requestId.current) {
        const raw = Array.isArray(data) ? data : [];
        const staffOnly = raw.filter((s) => !isManagerRole(s.role) && !isManagerRole(s.assignmentRole) && !isManagerRole(s.position));
        setStaffList(staffOnly);
      }
    } catch (err) {
      if (cur === requestId.current) {
        setErrorMsg(err.message || t("fm.could_not_load_staff"));
      }
    } finally {
      if (cur === requestId.current) setStaffLoading(false);
    }
  };

  // Load Customers List
  const loadCustomers = async () => {
    const cur = ++customerReqId.current;
    setCustomersLoading(true);
    setErrorMsg("");
    try {
      const data = await managerUserService.getFacilityCustomers(facilityId);
      if (cur === customerReqId.current) {
        setCustomers(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      if (cur === customerReqId.current) {
        setErrorMsg(err.message || t("fm.could_not_load_facility_customers"));
      }
    } finally {
      if (cur === customerReqId.current) setCustomersLoading(false);
    }
  };

  // Tải cả nhân viên và khách hàng một lần; đổi tab không tải lại
  useEffect(() => {
    loadStaffs();
    loadCustomers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facilityId]);

  // Tab: khối trắng trượt + cuộn mượt lên đầu trang khi đổi tab
  const [tabsRef, tabMark] = useTabMark(activeTab, [staffList.length, customers.length]);
  const { holdRef, holdStyle, switchTab } = useSmoothTabSwitch();

  // Tab 1: Filtered Staff
  const filteredStaffList = useMemo(() => {
    const q = staffSearch.trim().toLowerCase();
    if (!q) return staffList;
    return staffList.filter(
      (s) =>
        staffCode(s).toLowerCase().includes(q) ||
        String(s.identityNumber || s.citizenId || "").toLowerCase().includes(q) ||
        (s.fullName || s.name || "").toLowerCase().includes(q) ||
        (s.email || "").toLowerCase().includes(q) ||
        (s.phoneNumber || "").toLowerCase().includes(q) ||
        (s.position || s.role || "").toLowerCase().includes(q)
    );
  }, [staffList, staffSearch]);

  // Tab 2: Filtered Customers
  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        (c.fullName || "").toLowerCase().includes(q) ||
        String(c.identityNumber || "").toLowerCase().includes(q) ||
        String(c.customerCode || "").toLowerCase().includes(q) ||
        (c.phoneNumber || "").toLowerCase().includes(q) ||
        (c.email || "").toLowerCase().includes(q) ||
        (c.unitCode || "").toLowerCase().includes(q) ||
        (c.agreementNo || "").toLowerCase().includes(q)
    );
  }, [customers, customerSearch]);
  // Bấm vào dòng để làm nổi bật (khối màu trượt theo dòng được chọn)
  const staffRows = useRowHighlight([filteredStaffList, activeTab]);
  const custRows = useRowHighlight([filteredCustomers, activeTab]);
  // Khóa cuộn trang phía sau khi khung đang mở
  useEffect(() => {
    if (!staffModalMode) return undefined;
    const lenis = window.__goboxLenis;
    lenis?.stop?.();
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      lenis?.start?.();
      document.body.style.overflow = prevOverflow;
    };
  }, [staffModalMode]);

  // Handlers for Staff Modals
  function openCreateStaffModal() {
    setSelectedStaff(null);
    setStaffFormData({
      fullName: "",
      email: "",
      phoneNumber: "",
      password: "",
      position: STAFF_POSITIONS[0],
      isActive: true,
    });
    setStaffModalMode("create");
    setErrorMsg("");
  }

  function openEditStaffModal(staff) {
    setSelectedStaff(staff);
    setStaffFormData({
      fullName: staff.fullName || staff.name || "",
      email: staff.email || "",
      phoneNumber: staff.phoneNumber || staff.phone || "",
      position: t(POSITION_KEYS[STAFF_POSITIONS.indexOf(staff.position)]) || staff.position || (staff.role !== 'facility_staff' && staff.role) || STAFF_POSITIONS[0],
      isActive: staff.isActive ?? true,
    });
    setStaffModalMode("edit");
    setErrorMsg("");
  }

  function closeStaffModal() {
    setStaffModalMode(null);
    setSelectedStaff(null);
    setErrorMsg("");
  }

  async function handleSaveStaff(e) {
    e.preventDefault();

    if (staffModalMode === "create" && (!staffFormData.password || staffFormData.password.trim().length < 6)) {
      setErrorMsg(t("fm.the_initial_password_must_contain_at_least_6_charact"));
      return;
    }

    if (!facilityId || Number(facilityId) <= 0) {
      setErrorMsg(t("fm.select_a_valid_facility_first"));
      return;
    }

    setStaffSubmitting(true);
    setErrorMsg("");

    try {
      if (staffModalMode === "create") {
        const payload = {
          ...staffFormData,
          facilityId: Number(facilityId),
          assignmentRole: staffFormData.position || "facility_staff",
        };
        await managerUserService.createStaff(payload);
        setToastMsg(t("fm.staffAdded") + " · " + staffFormData.fullName);
      } else if (staffModalMode === "edit" && selectedStaff) {
        const payload = {
          fullName: staffFormData.fullName,
          phoneNumber: staffFormData.phoneNumber,
          position: staffFormData.position,
          assignmentRole: staffFormData.position,
          isActive: staffFormData.isActive,
          facilityId: Number(facilityId),
        };
        const staffId = selectedStaff?.userId ?? selectedStaff?.id;
        await managerUserService.updateStaff(staffId, payload);
        setToastMsg(t("fm.staffUpdated") + " · " + staffFormData.fullName);
      }
      closeStaffModal();
      loadStaffs();
    } catch (err) {
      setErrorMsg(err.message || t("fm.could_not_save_staff_details"));
    } finally {
      setStaffSubmitting(false);
    }
  }

  // Toggle Active / Inactive for Staff
  // "Xóa": hệ thống chưa có API xóa hẳn nhân viên, nên chuyển tài khoản sang Ngừng hoạt động (giữ lịch sử ca làm)
  async function handleDeleteStaff(staff) {
    const name = staff.fullName || staff.name || t("fm.this_employee");
    if ((staff.isActive ?? true) === false) return;
    if (!window.confirm(t("fm.deactivate").replace("{name}", name))) return;
    await handleToggleStaffStatus(staff);
  }

  async function handleToggleStaffStatus(staff) {
    const targetStaffId = staff?.userId ?? staff?.id;
    if (!targetStaffId) return;
    const nextStatus = !(staff.isActive ?? true);
    setStatusUpdatingId(targetStaffId);
    setErrorMsg("");

    // Optimistic UI update
    setStaffList((prev) =>
      prev.map((s) => ((s.userId ?? s.id) === targetStaffId ? { ...s, isActive: nextStatus } : s))
    );

    try {
      await managerUserService.updateStaffStatus(targetStaffId, nextStatus);
      setToastMsg((staff.fullName || staff.name) + " · " + t(nextStatus ? "fm.active" : "fm.inactive"));
    } catch (err) {
      // Revert if failed
      setStaffList((prev) =>
        prev.map((s) => ((s.userId ?? s.id) === targetStaffId ? { ...s, isActive: !nextStatus } : s))
      );
      setErrorMsg(err.message || t("fm.could_not_update_staff_status"));
    } finally {
      setStatusUpdatingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {t("nav.staff_customers", "Nhân sự & Khách hàng")}
          </h1>
        </div>

        {/* Tab switchers */}
        <div ref={tabsRef} className="relative flex items-center gap-1 rounded-xl bg-slate-100 p-1">
          <TabMark mark={tabMark} color="#ffffff" className="rounded-lg shadow-xs" />
          <button
            type="button"
            data-tab="staff"
            onClick={() => activeTab === "staff" || switchTab(() => setActiveTab("staff"))}
            className={`relative z-[3] inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors duration-300 ${
              activeTab === "staff" ? "text-slate-900" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">badge</span>
            <span>{t("fm.facility_staff")}{staffList.length})</span>
          </button>

          <button
            type="button"
            data-tab="customers"
            onClick={() => activeTab === "customers" || switchTab(() => setActiveTab("customers"))}
            className={`relative z-[3] inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors duration-300 ${
              activeTab === "customers" ? "text-slate-900" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">group</span>
            <span>{t("nav.customers", "Khách hàng")} ({customers.length})</span>
          </button>
        </div>
      </div>

      {toastMsg && (
        <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs font-bold text-emerald-900 shadow-xs">
          <span className="material-symbols-outlined text-emerald-600 text-[18px]">verified</span>
          <span>{toastMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-bold text-rose-800">
          <span className="material-symbols-outlined text-rose-600 text-[18px]">error</span>
          <span>{errorMsg}</span>
        </div>
      )}

      <div ref={holdRef} style={holdStyle}>
      {/* ========================================================
          TAB 1: STAFF MANAGEMENT
          ======================================================== */}
      {activeTab === "staff" && (
        <div className="space-y-3 rounded-2xl border border-[#e3e0d8] bg-[#fffefa] p-4 shadow-[0_1px_2px_rgba(28,27,25,0.05),0_6px_16px_rgba(28,27,25,0.05)]">
          {/* Controls bar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="relative flex w-full max-w-xs items-center">
              <span className="material-symbols-outlined pointer-events-none absolute left-3 text-[17px] text-slate-400">search</span>
              <input
                type="search"
                value={staffSearch}
                onChange={(e) => setStaffSearch(e.target.value)}
                placeholder={t("fm.search_by_id_name_identity_number_email_or_phone")}
                className="w-full rounded-lg border border-[#d6d1c6] bg-[#fffefa] py-2 pl-9 pr-3 text-xs text-slate-900 outline-none placeholder-slate-400 focus:border-[#835132]"
              />
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={loadStaffs}
                disabled={staffLoading}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
              >
                {staffLoading ? t("fm.loading") : t("fm.refresh")}
              </button>
              <button
                type="button"
                onClick={openCreateStaffModal}
                className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 text-white hover:bg-zinc-800 px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition"
              >
                <span className="material-symbols-outlined text-[16px]">person_add</span>
                <span>{t("manager.add_employee", "Thêm nhân viên")}</span>
              </button>
            </div>
          </div>

          {/* Staff Table */}
          <div ref={staffRows.wrapRef} onClick={staffRows.onClick} className="relative overflow-x-auto">
            <RowHighlight rect={staffRows.rect} />
            <table className="w-full min-w-max whitespace-nowrap text-left text-xs text-slate-700">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="px-3 py-2.5">{t("fm.id")}</th>
                  <th className="px-3 py-2.5">{t("fm.full_name_281")}</th>
                  <th className="px-3 py-2.5">{t("fm.identity_number")}</th>
                  <th className="px-3 py-2.5">{t("common.email", "Email")}</th>
                  <th className="px-3 py-2.5">{t("common.phone", "Số điện thoại")}</th>
                  <th className="px-3 py-2.5">{t("common.role", "Chức vụ")}</th>
                  <th className="px-3 py-2.5 text-center">{t("common.status", "Trạng thái")}</th>
                  <th className="px-3 py-2.5 text-right">{t("common.actions", "Thao tác")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {staffLoading ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-400 text-xs">
                      {t("manager.loading_staff", "Đang tải danh sách nhân viên...")}
                    </td>
                  </tr>
                ) : filteredStaffList.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-400 text-xs">
                      {t("manager.no_staff", "Không có nhân viên nào phù hợp.")}
                    </td>
                  </tr>
                ) : (
                  filteredStaffList.map((staff) => {
                    const isActive = staff.isActive ?? true;
                    const currentStaffId = staff?.userId ?? staff?.id;
                    const isUpdating = statusUpdatingId === currentStaffId;

                    return (
                      <tr key={currentStaffId ?? staff.employeeCode} className="cursor-pointer hover:bg-slate-50/60 transition">
                        <td className="px-3 py-2.5 font-mono font-semibold text-slate-900">{staffCode(staff)}</td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <StaffAvatar name={staff.fullName || staff.name || ""} />
                            <span className="text-[12.5px] text-[#1c1b19]">{staff.fullName || staff.name || `Staff #${currentStaffId}`}</span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-[12.5px] text-[#4e493f]">
                          {staff.identityNumber || staff.citizenId || staff.nationalId || "—"}
                        </td>

                        <td className="px-3 py-2.5 text-[12.5px] text-[#4e493f]">{staff.email || "—"}</td>

                        <td className="px-3 py-2.5 text-[12.5px] text-[#4e493f]">
                          {staff.phoneNumber || staff.phone || "—"}
                        </td>

                        <td className="px-3 py-2.5">
                          <span className="inline-block rounded-md bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
                            {(() => {
                              const pos = staff.position || staff.role;
                              const i = STAFF_POSITIONS.indexOf(pos);
                              if (i >= 0) return t(POSITION_KEYS[i]);
                              return !pos || pos === "facility_staff" ? t("fm.facility_staff_283") : pos;
                            })()}
                          </span>
                        </td>

                        {/* Toggle Active / Inactive */}
                        <td className="px-3 py-2.5 text-center">
                          <button
                            type="button"
                            disabled={isUpdating}
                            onClick={() => handleToggleStaffStatus(staff)}
                            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold transition shadow-2xs ${
                              isActive
                                ? "bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100"
                                : "bg-slate-100 text-slate-600 border border-slate-300 hover:bg-slate-200"
                            }`}
                            title={t("fm.click_to_change_account_status")}
                          >
                            <span
                              className={`h-2 w-2 rounded-full ${
                                isActive ? "bg-emerald-500" : "bg-slate-400"
                              }`}
                            />
                            <span>{isUpdating ? "..." : translateStatus(isActive ? "active" : "inactive")}</span>
                          </button>
                        </td>

                        {/* Action buttons */}
                        <td className="px-3 py-2.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditStaffModal(staff)}
                              className="rounded-lg border border-[#d6d1c6] bg-white px-3 py-1 text-xs font-semibold text-slate-700 transition hover:bg-[#f1f0ea]"
                            >
                              {t("fm.edit")}
                            </button>
                            <button
                              type="button"
                              disabled={!isActive || isUpdating}
                              onClick={() => handleDeleteStaff(staff)}
                              title={isActive ? t("fm.remove_from_facility_and_deactivate_account") : t("fm.employee_already_inactive")}
                              className="rounded-lg border border-[#f3b4ae] bg-[#fff6f5] px-3 py-1 text-xs font-semibold text-[#b42318] transition hover:bg-[#fde8e6] disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              {t("fm.remove")}
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================
          TAB 2: FACILITY CUSTOMERS (READ-ONLY)
          ======================================================== */}
      {activeTab === "customers" && (
        <div className="space-y-3 rounded-2xl border border-[#e3e0d8] bg-[#fffefa] p-4 shadow-[0_1px_2px_rgba(28,27,25,0.05),0_6px_16px_rgba(28,27,25,0.05)]">
          {/* Thanh công cụ gọn: ô tìm kiếm nhỏ bên trái, nút bên phải (giống tab Nhân viên) */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="relative flex w-full max-w-xs items-center">
              <span className="material-symbols-outlined pointer-events-none absolute left-3 text-[17px] text-slate-400">search</span>
              <input
                type="search"
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                placeholder={t("fm.search_by_id_name_identity_number_phone_or_unit")}
                className="w-full rounded-lg border border-[#d6d1c6] bg-[#fffefa] py-2 pl-9 pr-3 text-xs text-slate-900 outline-none placeholder-slate-400 focus:border-[#835132]"
              />
            </label>
            <button
              type="button"
              onClick={loadCustomers}
              disabled={customersLoading}
              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
            >
              {customersLoading ? t("fm.loading") : t("fm.refresh")}
            </button>
          </div>

          {/* Customer Table */}
          <div ref={custRows.wrapRef} onClick={custRows.onClick} className="relative overflow-x-auto">
            <RowHighlight rect={custRows.rect} />
            <table className="w-full min-w-max whitespace-nowrap text-left text-xs text-slate-700">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="px-3 py-2.5">{t("fm.customer_id")}</th>
                  <th className="px-3 py-2.5">{t("fm.full_name_281")}</th>
                  <th className="px-3 py-2.5">{t("fm.identity_number")}</th>
                  <th className="px-3 py-2.5">{t("common.email", "Email")}</th>
                  <th className="px-3 py-2.5">{t("common.phone", "Số điện thoại")}</th>
                  <th className="px-3 py-2.5">{t("manager.unit_in_use", "Ô kho sử dụng")}</th>
                  <th className="px-3 py-2.5">{t("manager.agreements", "Hợp đồng")}</th>
                  <th className="px-3 py-2.5 text-center">{t("common.status", "Trạng thái")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {customersLoading ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-400 text-xs">
                      {t("manager.loading_customers", "Đang tải danh sách khách hàng...")}
                    </td>
                  </tr>
                ) : filteredCustomers.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-slate-400 text-xs">
                      {t("manager.no_customers", "Không có khách hàng nào phù hợp.")}
                    </td>
                  </tr>
                ) : (
                  filteredCustomers.map((cus, idx) => {
                    const cusId = cus.customerId ?? cus.id ?? idx;
                    const hasActiveRentals = (cus.activeAgreements ?? 0) > 0 || cus.status === "active";
                    return (
                      <tr key={cusId} className="cursor-pointer hover:bg-slate-50/60 transition">
                        <td className="px-3 py-2.5 font-mono font-semibold text-slate-900">{cus.customerCode || `#CUS-${cusId}`}</td>
                        <td className="px-3 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <StaffAvatar name={cus.fullName || ""} />
                            <span className="text-[12.5px] text-[#1c1b19]">{cus.fullName || t("fm.customerName") + " #" + cusId}</span>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-[12.5px] text-[#4e493f]">
                          {cus.identityNumber || cus.citizenId || cus.nationalId || "—"}
                        </td>
                        <td className="px-3 py-2.5 text-[12.5px] text-[#4e493f]">{cus.email || "—"}</td>
                        <td className="px-3 py-2.5 text-[12.5px] text-[#4e493f]">{cus.phoneNumber || "—"}</td>
                        <td className="px-3 py-2.5 font-semibold text-slate-900">
                          {cus.unitCode || (cus.activeAgreements > 0 ? cus.activeAgreements + " " + t("fm.unitsRented") : "—")}
                        </td>
                        <td className="px-3 py-2.5 text-[12.5px] text-[#1c1b19]">
                          {cus.agreementNo || t("fm.activeCount").replace("{count}", cus.activeAgreements ?? 0).replace("{total}", cus.totalAgreements ?? 0)}
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          <span className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                            hasActiveRentals ? "bg-emerald-50 text-emerald-800" : "bg-slate-100 text-slate-600"
                          }`}>
                            {cus.status || (hasActiveRentals ? "Đang thuê" : "Đã trả kho")}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
      </div>

      {/* ========================================================
          MODAL: THÊM / SỬA NHÂN VIÊN
          ======================================================== */}
      {staffModalMode && createPortal(
        <div
          role="dialog"
          aria-modal="true"
          data-lenis-prevent
          className="fixed inset-0 z-[1000] flex items-center justify-center overflow-y-auto p-4 bg-black/50 backdrop-blur-xs"
        >
          <div className="relative w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-slate-100">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                {staffModalMode === "create" ? t("manager.add_employee", "Thêm nhân viên") : t("manager.edit_employee", "Chỉnh sửa nhân viên")}
              </h2>
              <button
                type="button"
                onClick={closeStaffModal}
                disabled={staffSubmitting}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <form onSubmit={handleSaveStaff} className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  {t("fm.full_name_291")}
                </label>
                <input
                  type="text"
                  required
                  placeholder={t("fm.enter_the_employee_s_full_name")}
                  value={staffFormData.fullName}
                  onChange={(e) => setStaffFormData({ ...staffFormData, fullName: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 outline-none focus:border-zinc-900 dark:border-zinc-100"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Email *
                </label>
                <input
                  type="email"
                  required
                  disabled={staffModalMode === "edit"} // Email thường không sửa được
                  placeholder="VD: staff.name@selfstorage.vn"
                  value={staffFormData.email}
                  onChange={(e) => setStaffFormData({ ...staffFormData, email: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 outline-none focus:border-zinc-900 dark:border-zinc-100 disabled:bg-slate-50 disabled:text-slate-500"
                />
              </div>

              {staffModalMode === "create" && (
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    {t("fm.initial_password")}
                  </label>
                  <input
                    type="text"
                    required
                    minLength={6}
                    placeholder={t("fm.at_least_6_characters")}
                    autoComplete="new-password"
                    value={staffFormData.password}
                    onChange={(e) => setStaffFormData({ ...staffFormData, password: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 outline-none focus:border-zinc-900 dark:border-zinc-100"
                  />
                  <p className="mt-1 text-[11px] text-slate-400">{t("fm.the_employee_will_use_this_password_for_the_first_si")}</p>
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  {t("fm.phone_296")}
                </label>
                <input
                  type="tel"
                  required
                  placeholder="VD: 0901234567"
                  value={staffFormData.phoneNumber}
                  onChange={(e) => setStaffFormData({ ...staffFormData, phoneNumber: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 outline-none focus:border-zinc-900 dark:border-zinc-100"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  {t("fm.position")}
                </label>
                <SelectDropdown
                  value={staffFormData.position}
                  onChange={(e) => setStaffFormData({ ...staffFormData, position: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-slate-900 outline-none focus:border-zinc-900 dark:border-zinc-100"
                >
                  {STAFF_POSITIONS.map((pos) => (
                    <option key={t(POSITION_KEYS[STAFF_POSITIONS.indexOf(pos)])} value={pos}>
                      {pos}
                    </option>
                  ))}
                </SelectDropdown>
              </div>

              {/* Checkbox Active */}
              <div className="flex items-center gap-2 pt-1">
                <input
                  type="checkbox"
                  id="staff-active-check"
                  checked={staffFormData.isActive}
                  onChange={(e) => setStaffFormData({ ...staffFormData, isActive: e.target.checked })}
                  className="rounded border-slate-300 text-zinc-900 dark:text-zinc-100 focus:ring-zinc-900/20 dark:ring-zinc-100/20"
                />
                <label htmlFor="staff-active-check" className="font-semibold text-slate-700 cursor-pointer">
                  {t("fm.activate_account")}
                </label>
              </div>

              {errorMsg && (
                <div role="alert" className="rounded-lg bg-rose-50 p-2.5 text-rose-700 font-semibold">
                  {errorMsg}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  disabled={staffSubmitting}
                  onClick={closeStaffModal}
                  className="rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 transition"
                >
                  {t("fm.cancel")}
                </button>
                <button
                  type="submit"
                  disabled={staffSubmitting}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 text-white hover:bg-zinc-800 px-4 py-1.5 font-bold text-white shadow-xs transition disabled:opacity-50"
                >
                  <span>{staffSubmitting ? t("common.saving", "Đang lưu...") : staffModalMode === "create" ? t("manager.add_employee", "Thêm nhân viên") : t("common.save", "Lưu thay đổi")}</span>
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
