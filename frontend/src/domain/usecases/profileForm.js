// Shared rules for the account profile screens (pages/Profile.jsx and components/StaffProfilePanel.jsx, #205).

export const PASSWORD_MIN_LENGTH = 6;

export const EMPTY_PROFILE_FORM = Object.freeze({
  fullName: "",
  phoneNumber: "",
  identityNumber: "",
  address: "",
  emergencyContactName: "",
  emergencyContactPhone: "",
  companyName: "",
  taxId: "",
  invoiceAddress: "",
});

// Editable form values from GET /v1/profile; name and phone fall back to the signed-in user.
export function profileFormFromApi(profile, user) {
  const p = profile || {};
  return {
    fullName: p.fullName || user?.fullName || "",
    phoneNumber: p.phoneNumber || user?.phoneNumber || "",
    identityNumber: p.identityNumber || "",
    address: p.address || "",
    emergencyContactName: p.emergencyContactName || "",
    emergencyContactPhone: p.emergencyContactPhone || "",
    companyName: p.companyName || "",
    taxId: p.taxId || "",
    invoiceAddress: p.invoiceAddress || "",
  };
}

export function hasVatInfo(profile) {
  return Boolean(profile?.companyName || profile?.taxId || profile?.invoiceAddress);
}

// Vietnamese citizen ID card number: exactly 12 digits.
export function isValidCitizenId(value) {
  return /^\d{12}$/.test(String(value ?? "").trim());
}

// Body for PUT /v1/profile. Invoice fields are null unless the VAT section is in use.
export function buildProfileUpdatePayload(form, { includeVat }) {
  return {
    fullName: form.fullName,
    phoneNumber: form.phoneNumber,
    address: form.address,
    identityNumber: form.identityNumber,
    emergencyContactName: form.emergencyContactName,
    emergencyContactPhone: form.emergencyContactPhone,
    companyName: includeVat ? form.companyName : null,
    taxId: includeVat ? form.taxId : null,
    invoiceAddress: includeVat ? form.invoiceAddress : null,
  };
}

// Returns the first validation message, or "" when the change may be sent.
export function passwordChangeError({ currentPassword, newPassword, confirmNewPassword }, isVi) {
  const text = (vi, en) => (isVi ? vi : en);
  if (!currentPassword) return text("Vui lòng nhập mật khẩu hiện tại.", "Please enter your current password.");
  if (!newPassword || newPassword.length < PASSWORD_MIN_LENGTH) {
    return text("Mật khẩu mới phải có ít nhất 6 ký tự.", "New password must be at least 6 characters.");
  }
  if (newPassword !== confirmNewPassword) {
    return text("Mật khẩu xác nhận không khớp với mật khẩu mới.", "Password confirmation does not match.");
  }
  if (newPassword === currentPassword) {
    return text("Mật khẩu mới không được trùng với mật khẩu hiện tại.", "New password cannot be the same as current password.");
  }
  return "";
}
