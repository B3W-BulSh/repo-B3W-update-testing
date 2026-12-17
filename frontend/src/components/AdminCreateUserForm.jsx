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
  const { t } = useLanguage();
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
      setError("Please provide a valid full name, email, and password.");
      return;
    }
    const facilityId = !canAssignFacility || form.initialFacilityId === "" ? null : Number(form.initialFacilityId);
    if (isEmployee && facilityId !== null && (!Number.isSafeInteger(facilityId) || facilityId <= 0)) {
      setError("Facility ID must be a positive integer.");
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
      setError(err.message || "Failed to create user account.");
      return;
    } finally {
      submitting.current = false;
      setSaving(false);
    }
    setForm({ ...emptyForm });
    if (setOpen) setOpen(false);
    setNotice(`Created user account for ${payload.email} successfully.`);
    setTimeout(() => setNotice(""), 4000);
    onCreated();
    window.dispatchEvent(new Event("admin-data-changed"));
  }

  if (!open) {
    if (!notice) return null;
    return (
      <div role="status" className="mb-5 flex items-center gap-2 rounded-lg bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-800 border border-emerald-200">
        <CheckCircle2 size={18} className="text-emerald-600" />
        <span>{notice}</span>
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
          <span>{notice}</span>
        </div>
      )}

      {error && (
        <div role="alert" className="reference-error mb-4">
          <AlertTriangle size={20} />
          <div>
            <strong>Account Creation Error</strong>
            <p>{error}</p>
          </div>
        </div>
      )}

      <form onSubmit={submit} aria-busy={saving}>
        <fieldset disabled={saving} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[
            ["fullName", "Full Name", "text", true, "name"],
            ["email", "Login Email", "email", true, "off"],
            ["password", "Initial Password", "password", true, "new-password"],
            ["phoneNumber", "Phone Number", "tel", false, "tel"],
          ].map(([key, label, type, required, autoComplete]) => (
            <label key={key} className="block">
              <span className="mb-1.5 block text-xs font-semibold text-[#25232c]">
                {label}
                {required && <span className="text-red-500"> *</span>}
              </span>
              <input
                type={type}
                required={required}
                autoComplete={autoComplete}
                value={form[key]}
                onChange={(event) => setForm({ ...form, [key]: event.target.value })}
                className="reference-input"
                placeholder={`Enter ${label.toLowerCase()}...`}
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
              {(roles || []).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </SelectDropdown>
          </label>

          {isEmployee && (
            <>
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-[#25232c]">Employee Code</span>
                <input
                  value={form.employeeCode}
                  onChange={(event) => setForm({ ...form, employeeCode: event.target.value })}
                  className="reference-input"
                  placeholder="e.g. ST-102"
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-[#25232c]">Hire Date</span>
                <DatePicker
                  value={form.hireDate}
                  onChange={(event) => setForm({ ...form, hireDate: event.target.value })}
                />
              </label>
              {canAssignFacility && <label className="block">
                <span className="mb-1.5 block text-xs font-semibold text-[#25232c]">Initial Facility ID</span>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={form.initialFacilityId}
                  onChange={(event) => setForm({ ...form, initialFacilityId: event.target.value })}
                  className="reference-input"
                  placeholder="Facility ID"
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
            Cancel
          </button>
          <button type="submit" disabled={saving} className="reference-button-primary">
            <UserPlus size={15} />
            {saving ? "Creating Account..." : "Confirm & Create Account"}
          </button>
        </div>
      </form>
    </section>
  );
}
