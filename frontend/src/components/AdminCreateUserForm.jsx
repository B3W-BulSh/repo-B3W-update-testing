import DatePicker from "@/components/ui/date-picker";
import SelectDropdown from "@/components/ui/select-dropdown";
import { useLanguage } from "../context/LanguageContext";
import { useRef, useState } from "react";
import { UserPlus, X, CheckCircle2, AlertTriangle } from "lucide-react";
import adminUserService from "../api/adminUserService";
import { USER_ROLES } from "../constants/roles";

const emptyForm = {
  email: "",
  password: "",
  fullName: "",
  phoneNumber: "",
  role: USER_ROLES.FACILITY_STAFF,
  employeeCode: "",
  hireDate: "",
  initialFacilityId: "",
};

export default function AdminCreateUserForm({
 roles, onCreated, open, setOpen }) {
  const { t, lang } = useLanguage();
  const label = (vi, en) => lang === "vi" ? vi : en;
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const submitting = useRef(false);
  const canAssignFacility = [USER_ROLES.FACILITY_STAFF, USER_ROLES.FACILITY_MANAGER].includes(form.role);
  const isEmployee = form.role !== USER_ROLES.CUSTOMER;

  async function submit(event) {
    event.preventDefault();
    if (submitting.current) return;
    setError("");
    setNotice("");
    if (!form.fullName.trim() || !form.email.trim() || !form.password.trim()) {
      setError("required");
      return;
    }
    const facilityId = !canAssignFacility || form.initialFacilityId === "" ? null : Number(form.initialFacilityId);
    if (isEmployee && facilityId !== null && (!Number.isSafeInteger(facilityId) || facilityId <= 0)) {
      setError("facility");
      return;
    }
    const payload = {
      email: form.email.trim(),
      password: form.password,
      fullName: form.fullName.trim(),
      role: form.role,
      ...(form.phoneNumber.trim() ? { phoneNumber: form.phoneNumber.trim() } : {}),
      ...(isEmployee && form.employeeCode.trim() ? { employeeCode: form.employeeCode.trim() } : {}),
      ...(isEmployee && form.hireDate ? { hireDate: form.hireDate } : {}),
      ...(isEmployee && facilityId !== null ? { initialFacilityId: facilityId } : {}),
    };
    submitting.current = true;
    setSaving(true);
    try {
      await adminUserService.createUser(payload);
    } catch (err) {
      setError(err.status === 409 ? "duplicate" : "create");
      return;
    } finally {
      submitting.current = false;
      setSaving(false);
    }
    setForm({ ...emptyForm });
    if (setOpen) setOpen(false);
    setNotice(payload.email);
    setTimeout(() => setNotice(""), 4000);
    onCreated();
    window.dispatchEvent(new Event("admin-data-changed"));
  }

  if (!open) {
    if (!notice) return null;
    return (
      <div role="status" className="mb-5 flex items-center gap-2 rounded-lg bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 border border-emerald-200">
        <CheckCircle2 size={18} className="text-emerald-600" />
        <span>{label(`Đã tạo tài khoản cho ${notice}.`, `Created account for ${notice}.`)}</span>
      </div>
    );
  }

  return (
    <section className="reference-card mb-6 p-6">
      <div className="reference-card-heading mb-4">
        <div>
          <h2>{t("admin.create_user_title", "Create New User Account")}</h2>
          <p className="reference-muted">
            {t("admin.create_user_desc_short", "Cấp tài khoản người dùng cho Quản lý, Nhân viên hoặc Khách hàng.")}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            if (setOpen) setOpen(false);
            setError("");
            setForm({ ...emptyForm });
          }}
          className="reference-pill hover:bg-slate-50 cursor-pointer"
        >
          <X size={13} /> {t("common.cancel", "Hủy")}
        </button>
      </div>

      {notice && (
        <div role="status" className="mb-4 flex items-center gap-2 rounded-lg bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 border border-emerald-200">
          <CheckCircle2 size={18} className="text-emerald-600" />
          <span>{label(`Đã tạo tài khoản cho ${notice}.`, `Created account for ${notice}.`)}</span>
        </div>
      )}

      {error && (
        <div role="alert" className="reference-error mb-4">
          <AlertTriangle size={20} />
          <div>
            <strong>{label("Lỗi tạo tài khoản", "Account Creation Error")}</strong>
            <p>{error === "required" ? label("Vui lòng nhập họ tên, email và mật khẩu hợp lệ.", "Enter a valid name, email and password.")
              : error === "facility" ? label("Mã cơ sở phải là số nguyên dương.", "Facility ID must be a positive integer.")
              : error === "duplicate" ? label("Thông tin tài khoản đã tồn tại.", "Account details already exist.")
              : label("Không thể tạo tài khoản. Vui lòng kiểm tra thông tin.", "Unable to create the account. Check the details.")}</p>
          </div>
        </div>
      )}

      <form onSubmit={submit} aria-busy={saving}>
        <fieldset disabled={saving} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            ["fullName", label("Họ và tên", "Full Name"), "text", true, "name"],
            ["email", label("Email đăng nhập", "Login Email"), "email", true, "off"],
            ["password", label("Mật khẩu ban đầu", "Initial Password"), "password", true, "new-password"],
            ["phoneNumber", label("Số điện thoại", "Phone Number"), "tel", false, "tel"],
          ].map(([key, fieldLabel, type, required, autoComplete]) => (
            <label key={key} className="block">
              <span className="mb-1.5 block text-xs font-semibold text-[#25232c]">
                {fieldLabel}
                {required && <span className="text-red-500"> *</span>}
              </span>
              <input
                type={type}
                required={required}
                autoComplete={autoComplete}
                value={form[key]}
                onChange={(event) => setForm({ ...form, [key]: event.target.value })}
                className="reference-input"
                placeholder={label(`Nhập ${fieldLabel.toLowerCase()}...`, `Enter ${fieldLabel.toLowerCase()}...`)}
              />
            </label>
          ))}

          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold text-[#25232c]">
              {t("admin.account_role", "Vai trò tài khoản")} <span className="text-red-500">*</span>
            </span>
            <SelectDropdown
              required
              value={form.role}
              onChange={(event) => setForm({ ...form, role: event.target.value })}
              className="reference-select"
            >
              {(roles || []).map(([value, fieldLabel]) => (
                <option key={value} value={value}>
                  {fieldLabel}
                </option>
              ))}
            </SelectDropdown>
          </label>

          {isEmployee && (
            <>
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-[#25232c]">{label("Mã nhân viên", "Employee Code")}</span>
                <input
                  value={form.employeeCode}
                  onChange={(event) => setForm({ ...form, employeeCode: event.target.value })}
                  className="reference-input"
                  placeholder={label("VD: ST-102", "e.g. ST-102")}
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-[#25232c]">{label("Ngày vào làm", "Hire Date")}</span>
                <DatePicker
                  value={form.hireDate}
                  onChange={(event) => setForm({ ...form, hireDate: event.target.value })}
                />
              </label>
              {canAssignFacility && <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-[#25232c]">{label("Mã cơ sở ban đầu", "Initial Facility ID")}</span>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={form.initialFacilityId}
                  onChange={(event) => setForm({ ...form, initialFacilityId: event.target.value })}
                  className="reference-input"
                  placeholder={label("Mã cơ sở", "Facility ID")}
                />
              </label>}
            </>
          )}
        </fieldset>

        <div className="mt-5 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={() => {
              if (setOpen) setOpen(false);
              setForm({ ...emptyForm });
            }}
            className="reference-button-secondary"
          >
            {t("common.cancel", "Cancel")}
          </button>
          <button type="submit" disabled={saving} className="reference-button-primary">
            <UserPlus size={15} />
            {saving ? label("Đang tạo tài khoản...", "Creating Account...") : label("Xác nhận tạo tài khoản", "Confirm & Create Account")}
          </button>
        </div>
      </form>
    </section>
  );
}
