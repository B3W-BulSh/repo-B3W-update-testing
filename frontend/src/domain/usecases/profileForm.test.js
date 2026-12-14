import test from "node:test";
import assert from "node:assert/strict";
import {
  EMPTY_PROFILE_FORM,
  PASSWORD_MIN_LENGTH,
  buildProfileUpdatePayload,
  hasVatInfo,
  isValidCitizenId,
  passwordChangeError,
  profileFormFromApi,
} from "./profileForm.js";

test("profile form maps the API profile and falls back to the signed-in user", () => {
  const form = profileFormFromApi(
    { fullName: "", phoneNumber: null, identityNumber: "079200000001", address: "Q1", emergencyContactName: "Mẹ", taxId: "0312" },
    { fullName: "Nguyen A", phoneNumber: "0900000001" }
  );
  assert.deepEqual(form, {
    ...EMPTY_PROFILE_FORM,
    fullName: "Nguyen A",
    phoneNumber: "0900000001",
    identityNumber: "079200000001",
    address: "Q1",
    emergencyContactName: "Mẹ",
    taxId: "0312",
  });
  assert.deepEqual(profileFormFromApi(null, null), EMPTY_PROFILE_FORM);
});

test("VAT section opens only when the profile already has invoice data", () => {
  assert.equal(hasVatInfo({ companyName: "GoBox" }), true);
  assert.equal(hasVatInfo({ invoiceAddress: "Q1" }), true);
  assert.equal(hasVatInfo({ companyName: "", taxId: null }), false);
  assert.equal(hasVatInfo(null), false);
});

test("citizen ID must be exactly 12 digits after trimming", () => {
  assert.equal(isValidCitizenId(" 079200000001 "), true);
  assert.equal(isValidCitizenId("07920000000"), false);
  assert.equal(isValidCitizenId("07920000000A"), false);
  assert.equal(isValidCitizenId(""), false);
});

test("update payload sends invoice fields only when VAT is included", () => {
  const form = { ...EMPTY_PROFILE_FORM, fullName: "A", companyName: "GoBox", taxId: "0312", invoiceAddress: "Q1", emergencyContactName: "B" };
  const withVat = buildProfileUpdatePayload(form, { includeVat: true });
  assert.equal(withVat.companyName, "GoBox");
  assert.equal(withVat.taxId, "0312");
  assert.equal(withVat.invoiceAddress, "Q1");
  const withoutVat = buildProfileUpdatePayload(form, { includeVat: false });
  assert.deepEqual(
    [withoutVat.companyName, withoutVat.taxId, withoutVat.invoiceAddress],
    [null, null, null]
  );
  assert.equal(withoutVat.fullName, "A");
  assert.equal(withoutVat.emergencyContactName, "B");
  assert.deepEqual(Object.keys(withoutVat).sort(), Object.keys(EMPTY_PROFILE_FORM).sort());
});

test("password change validation keeps the same rules and Vietnamese/English messages", () => {
  const ok = { currentPassword: "old123", newPassword: "new1234", confirmNewPassword: "new1234" };
  assert.equal(PASSWORD_MIN_LENGTH, 6);
  assert.equal(passwordChangeError(ok, true), "");
  assert.equal(passwordChangeError({ ...ok, currentPassword: "" }, true), "Vui lòng nhập mật khẩu hiện tại.");
  assert.equal(passwordChangeError({ ...ok, newPassword: "12345", confirmNewPassword: "12345" }, true), "Mật khẩu mới phải có ít nhất 6 ký tự.");
  assert.equal(passwordChangeError({ ...ok, confirmNewPassword: "other12" }, true), "Mật khẩu xác nhận không khớp với mật khẩu mới.");
  assert.equal(passwordChangeError({ currentPassword: "same123", newPassword: "same123", confirmNewPassword: "same123" }, true), "Mật khẩu mới không được trùng với mật khẩu hiện tại.");
  assert.equal(passwordChangeError({ ...ok, currentPassword: "" }, false), "Please enter your current password.");
});
