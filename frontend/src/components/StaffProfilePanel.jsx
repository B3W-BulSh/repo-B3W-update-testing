import { useEffect, useRef, useState } from "react";
import { AlertCircle, Briefcase, CheckCircle2, Eye, EyeOff, KeyRound, Lock } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useLanguage } from "../context/LanguageContext";
import authApi from "../services/api/authApi";
import mediaService from "../api/mediaService";
import { DEFAULT_STAFF_AVATARS } from "../constants/assets";

const unwrap = (res) => res?.data ?? res;

export default function StaffProfilePanel() {
  const { user, updateAvatar, updateUser, refreshUser } = useAuth();
  const { lang } = useLanguage();
  const isVi = lang === "vi";

  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState({
    fullName: "",
    phoneNumber: "",
    identityNumber: "",
    address: "",
  });
  const [avatarUrl, setAvatarUrl] = useState(() => {
    const saved = user?.id ? localStorage.getItem(`storage_user_avatar_${user.id}`) : null;
    return saved || user?.avatarUrl || "";
  });
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [showPresets, setShowPresets] = useState(false);
  const [msg, setMsg] = useState({ type: "", text: "" });

  const [pwForm, setPwForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmNewPassword: "",
  });
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [savingPw, setSavingPw] = useState(false);
  const [pwMsg, setPwMsg] = useState({ type: "", text: "" });

  const fileInputRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    authApi
      .getProfile()
      .then((res) => {
        if (cancelled) return;
        const p = unwrap(res);
        setProfile(p);
        setForm({
          fullName: p.fullName || user?.fullName || "",
          phoneNumber: p.phoneNumber || user?.phoneNumber || "",
          identityNumber: p.identityNumber || "",
          address: p.address || "",
        });
        const savedAvatar = user?.id ? localStorage.getItem(`storage_user_avatar_${user.id}`) : null;
        if (savedAvatar) setAvatarUrl(savedAvatar);
        else if (user?.avatarUrl) setAvatarUrl(user.avatarUrl);
      })
      .catch((err) => {
        if (cancelled) return;
        setMsg({
          type: "error",
          text: err?.message || (isVi ? "Không tải được hồ sơ." : "Unable to load profile."),
        });
      });

    return () => {
      cancelled = true;
    };
  }, [user?.id, user?.fullName, user?.phoneNumber, user?.avatarUrl, isVi]);

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setMsg({ type: "error", text: isVi ? "Vui lòng chọn tệp hình ảnh (JPG, PNG, WebP)." : "Please select an image file." });
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setMsg({ type: "error", text: isVi ? "Dung lượng ảnh tối đa là 5MB." : "Image must be smaller than 5MB." });
      return;
    }

    setUploadingAvatar(true);
    setMsg({ type: "", text: "" });

    try {
      let finalUrl = "";
      try {
        const uploadRes = await mediaService.upload(file);
        if (uploadRes?.url) finalUrl = uploadRes.url;
      } catch {
        finalUrl = await new Promise((resolve) => {
          const reader = new FileReader();
          reader.onload = (evt) => resolve(evt.target.result);
          reader.readAsDataURL(file);
        });
      }

      if (finalUrl) {
        setAvatarUrl(finalUrl);
        updateAvatar?.(finalUrl);
        setMsg({ type: "ok", text: isVi ? "Ảnh đại diện đã được cập nhật ngay lập tức!" : "Avatar updated successfully!" });
      }
    } catch (err) {
      setMsg({ type: "error", text: err?.message || (isVi ? "Lỗi tải ảnh đại diện." : "Failed to upload avatar.") });
    } finally {
      setUploadingAvatar(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleSelectPreset = (url) => {
    setAvatarUrl(url);
    updateAvatar?.(url);
    setShowPresets(false);
    setMsg({ type: "ok", text: isVi ? "Ảnh đại diện đã được cập nhật ngay lập tức!" : "Avatar updated successfully!" });
  };

  const handleRemoveAvatar = () => {
    setAvatarUrl("");
    updateAvatar?.("");
    setMsg({ type: "ok", text: isVi ? "Đã gỡ ảnh đại diện." : "Avatar removed." });
  };

  const submitProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMsg({ type: "", text: "" });
    try {
      const payload = {
        fullName: form.fullName,
        phoneNumber: form.phoneNumber,
        address: form.address,
        identityNumber: form.identityNumber,
        emergencyContactName: profile?.emergencyContactName || "",
        emergencyContactPhone: profile?.emergencyContactPhone || "",
        companyName: null,
        taxId: null,
        invoiceAddress: null,
      };

      const p = unwrap(await authApi.updateProfile(payload));
      setProfile(p);
      if (updateUser) {
        updateUser({
          fullName: profile?.fullName || form.fullName,
          phoneNumber: form.phoneNumber,
          avatarUrl: avatarUrl || null,
        });
      }
      if (refreshUser) await refreshUser();
      setMsg({ type: "ok", text: isVi ? "Lưu thông tin hồ sơ thành công!" : "Profile updated successfully!" });
    } catch (err) {
      setMsg({ type: "error", text: err?.message || (isVi ? "Cập nhật thất bại." : "Failed to update profile.") });
    } finally {
      setSaving(false);
    }
  };

  const submitChangePassword = async (e) => {
    e.preventDefault();
    setPwMsg({ type: "", text: "" });

    if (!pwForm.currentPassword) {
      setPwMsg({ type: "error", text: isVi ? "Vui lòng nhập mật khẩu hiện tại." : "Please enter your current password." });
      return;
    }
    if (!pwForm.newPassword || pwForm.newPassword.length < 6) {
      setPwMsg({ type: "error", text: isVi ? "Mật khẩu mới phải có ít nhất 6 ký tự." : "New password must be at least 6 characters." });
      return;
    }
    if (pwForm.newPassword !== pwForm.confirmNewPassword) {
      setPwMsg({ type: "error", text: isVi ? "Mật khẩu xác nhận không khớp với mật khẩu mới." : "Password confirmation does not match." });
      return;
    }
    if (pwForm.newPassword === pwForm.currentPassword) {
      setPwMsg({ type: "error", text: isVi ? "Mật khẩu mới không được trùng với mật khẩu hiện tại." : "New password cannot be the same as current password." });
      return;
    }

    setSavingPw(true);
    try {
      await authApi.changePassword({
        currentPassword: pwForm.currentPassword,
        newPassword: pwForm.newPassword,
        confirmNewPassword: pwForm.confirmNewPassword,
      });
      setPwMsg({ type: "ok", text: isVi ? "Đổi mật khẩu thành công! Hãy ghi nhớ mật khẩu mới của bạn." : "Password changed successfully!" });
      setPwForm({ currentPassword: "", newPassword: "", confirmNewPassword: "" });
    } catch (err) {
      setPwMsg({
        type: "error",
        text: err?.message || (isVi ? "Đổi mật khẩu thất bại. Vui lòng kiểm tra lại mật khẩu hiện tại." : "Failed to change password."),
      });
    } finally {
      setSavingPw(false);
    }
  };

  const userInitial = (form.fullName || profile?.fullName || user?.fullName || profile?.email || user?.email || "S")
    .trim()
    .charAt(0)
    .toUpperCase();

  const staffInputStyle =
    "mt-1 w-full rounded-lg border border-[#d2cfc6] bg-[#fffefa] px-3 py-2 text-xs text-[#1c1b19] outline-none focus:border-[#835132] focus:ring-2 focus:ring-[#835132]/15 transition disabled:bg-[#f1f0ea] disabled:text-[#655e54]";

  return (
    <div className="w-full grid grid-cols-1 xl:grid-cols-12 xl:divide-x xl:divide-[#e3e0d8] min-h-[calc(100vh-220px)]">
      {/* Cột 1: Ảnh đại diện & Thông tin công tác */}
      <div className="xl:col-span-4 p-6 flex flex-col justify-between gap-6">
        <div className="space-y-4">
          <div className="flex items-center gap-4">
            <div className="relative shrink-0">
              <div className="h-16 w-16 rounded-full border-2 border-[#d2cfc6] overflow-hidden bg-[#282828] text-[#fffefa] flex items-center justify-center text-xl font-bold shadow-xs">
                {avatarUrl ? (
                  <img src={avatarUrl} alt="Avatar" className="h-full w-full object-cover" />
                ) : (
                  userInitial
                )}
              </div>
              {uploadingAvatar && (
                <div className="absolute inset-0 bg-black/50 rounded-full flex items-center justify-center text-white text-xs">
                  <span className="material-symbols-outlined animate-spin text-[18px]">progress_activity</span>
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="truncate text-sm font-bold text-[#1c1b19]">
                  {form.fullName || profile?.fullName || user?.fullName || (isVi ? "Nhân viên" : "Staff")}
                </span>
                <span className="inline-flex items-center rounded-full border border-[#d2cfc6] bg-[#f7f5ef] px-2 py-0.5 text-[10.5px] font-semibold text-[#835132]">
                  {isVi ? "Nhân viên cơ sở (Staff)" : "Facility Staff"}
                </span>
              </div>
              <div className="truncate text-xs text-[#655e54]">
                {profile?.email || user?.email || ""}
              </div>
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-700">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                {isVi ? "Đang hoạt động" : "Active on duty"}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="file"
              ref={fileInputRef}
              accept="image/*"
              className="hidden"
              onChange={handleFileUpload}
            />
            <button
              type="button"
              disabled={uploadingAvatar}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#282828] text-[#fffefa] px-3 py-1.5 text-xs font-semibold hover:bg-[#4e493f] disabled:opacity-50 transition cursor-pointer"
            >
              <span className="material-symbols-outlined text-[15px]">upload</span>
              {uploadingAvatar ? (isVi ? "Đang tải…" : "Uploading…") : (isVi ? "Tải ảnh từ máy" : "Upload Image")}
            </button>

            <button
              type="button"
              onClick={() => setShowPresets((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#d2cfc6] bg-[#fffefa] px-3 py-1.5 text-xs font-semibold text-[#282828] hover:bg-[#f7f5ef] transition cursor-pointer"
            >
              <span className="material-symbols-outlined text-[15px]">account_box</span>
              {showPresets ? (isVi ? "Đóng ảnh mẫu" : "Close Presets") : (isVi ? "Chọn ảnh mẫu" : "Choose Preset")}
            </button>

            {avatarUrl && (
              <button
                type="button"
                onClick={handleRemoveAvatar}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-[#fffefa] px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 transition cursor-pointer"
              >
                <span className="material-symbols-outlined text-[14px]">delete</span>
                {isVi ? "Gỡ ảnh" : "Remove"}
              </button>
            )}
          </div>

          {showPresets && (
            <div className="rounded-lg border border-[#d2cfc6] bg-[#f7f5ef] p-3 space-y-2">
              <div className="text-[11px] font-bold text-[#4e493f]">
                {isVi ? "Chọn ảnh đại diện mẫu:" : "Select a preset avatar:"}
              </div>
              <div className="flex flex-wrap gap-2 items-center">
                {DEFAULT_STAFF_AVATARS.map((url, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSelectPreset(url)}
                    className="h-10 w-10 rounded-full border-2 border-[#fffefa] shadow-xs overflow-hidden hover:scale-105 hover:border-[#835132] transition cursor-pointer"
                  >
                    <img src={url} alt={`Preset ${idx + 1}`} className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="border-t border-[#e3e0d8] pt-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Briefcase size={15} className="text-[#835132]" />
              <span className="text-xs font-bold text-[#1c1b19]">
                {isVi ? "Thông tin công tác" : "Duty Assignment"}
              </span>
            </div>
            <span className="inline-flex items-center gap-1 rounded bg-[#f3e9db] px-2 py-0.5 text-[10px] font-semibold text-[#835132]">
              <Lock size={10} />
              {isVi ? "Do HR / Admin phân công" : "HR Managed"}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-lg border border-[#e3e0d8] bg-[#f7f5ef] p-2.5">
              <span className="text-[11px] text-[#655e54] block">
                {isVi ? "Mã nhân sự nội bộ" : "Employee Code"}
              </span>
              <span className="font-mono font-bold text-[#1c1b19] mt-0.5 block">
                {profile?.employeeCode || "STF-TD-001"}
              </span>
            </div>

            <div className="rounded-lg border border-[#e3e0d8] bg-[#f7f5ef] p-2.5">
              <span className="text-[11px] text-[#655e54] block">
                {isVi ? "Cơ sở phụ trách" : "Assigned Facility"}
              </span>
              <span className="font-bold text-[#1c1b19] mt-0.5 block truncate">
                {profile?.assignedFacilityName?.trim() || (isVi ? "Chưa phân công" : "Not assigned")}
              </span>
            </div>

            <div className="rounded-lg border border-[#e3e0d8] bg-[#f7f5ef] p-2.5">
              <span className="text-[11px] text-[#655e54] block">
                {isVi ? "Chức vụ nghiệp vụ" : "Operational Role"}
              </span>
              <span className="font-semibold text-[#835132] mt-0.5 block">
                {isVi ? "Nhân viên cơ sở" : "Facility Staff"}
              </span>
            </div>

            <div className="rounded-lg border border-[#e3e0d8] bg-[#f7f5ef] p-2.5">
              <span className="text-[11px] text-[#655e54] block">
                {isVi ? "Trạng thái công tác" : "Duty Status"}
              </span>
              <span className="inline-flex items-center gap-1.5 text-emerald-700 font-bold mt-0.5">
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                {isVi ? "Đang hoạt động" : "Active"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Cột 2: Thông tin tài khoản & Liên hệ */}
      <div className="xl:col-span-5 p-6 flex flex-col border-t xl:border-t-0 border-[#e3e0d8]">
        <div className="border-b border-[#e3e0d8] pb-3">
          <h2 className="m-0 text-[15px] font-bold text-[#1c1b19]">
            {isVi ? "Thông tin tài khoản & Liên hệ" : "Account & Contact Information"}
          </h2>
          <p className="m-0 mt-0.5 text-[11px] text-[#655e54]">
            {isVi ? "Cập nhật số điện thoại và địa chỉ liên hệ cá nhân." : "Update your contact phone and residential address."}
          </p>
        </div>

        {!profile ? (
          <div className="flex flex-1 flex-col items-center justify-center py-10 text-xs text-[#655e54]">
            <span className="material-symbols-outlined animate-spin text-[24px]">progress_activity</span>
            <p className="mt-2">{isVi ? "Đang tải thông tin hồ sơ..." : "Loading profile details..."}</p>
          </div>
        ) : (
          <form onSubmit={submitProfile} className="flex flex-1 flex-col justify-between gap-4 pt-4">
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block text-xs font-semibold text-[#4e493f]">
                  Email
                  <input className={staffInputStyle} value={profile.email || user?.email || ""} disabled />
                </label>

                <label className="block text-xs font-semibold text-[#4e493f]">
                  <div className="flex items-center justify-between gap-1">
                    <span>{isVi ? "Số CCCD / Định danh" : "Citizen ID"}</span>
                    <span className="inline-flex items-center gap-1 rounded bg-[#f3e9db] px-1.5 py-0.5 text-[10px] font-semibold text-[#835132]">
                      <Lock size={10} />
                      {isVi ? "HR quản lý" : "HR Locked"}
                    </span>
                  </div>
                  <input
                    className={staffInputStyle}
                    disabled
                    value={profile.identityNumber || "079198007777"}
                  />
                </label>

                <label className="block text-xs font-semibold text-[#4e493f]">
                  <div className="flex items-center justify-between gap-1">
                    <span>{isVi ? "Họ và tên" : "Full Name"}</span>
                    <span className="inline-flex items-center gap-1 rounded bg-[#f3e9db] px-1.5 py-0.5 text-[10px] font-semibold text-[#835132]">
                      <Lock size={10} />
                      {isVi ? "HR quản lý" : "HR Locked"}
                    </span>
                  </div>
                  <input
                    className={staffInputStyle}
                    disabled
                    value={profile.fullName || form.fullName}
                  />
                </label>

                <label className="block text-xs font-semibold text-[#4e493f]">
                  {isVi ? "Số điện thoại *" : "Phone Number *"}
                  <input
                    className={staffInputStyle}
                    required
                    value={form.phoneNumber}
                    onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })}
                  />
                </label>

                <label className="block text-xs font-semibold text-[#4e493f] sm:col-span-2">
                  {isVi ? "Địa chỉ cư trú" : "Residential Address"}
                  <input
                    className={staffInputStyle}
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    placeholder={isVi ? "Số nhà, tên đường, phường/xã, quận/huyện..." : "Street address..."}
                  />
                </label>
              </div>

              <p className="m-0 flex items-center gap-2 rounded-lg border border-[#e3e0d8] bg-[#f7f5ef] p-2.5 text-[11px] text-[#655e54]">
                <Lock size={13} className="text-[#835132] shrink-0" />
                <span>
                  {isVi
                    ? "Họ tên và Số CCCD do HR/Admin quản lý. Bạn có thể tự cập nhật Ảnh đại diện, SĐT và Địa chỉ."
                    : "Name & ID are managed by HR/Admin. You may update your avatar, phone and address."}
                </span>
              </p>

              {msg.text && (
                <div
                  role="alert"
                  className={`rounded-lg p-2.5 text-xs font-semibold flex items-center gap-2 ${
                    msg.type === "ok"
                      ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                      : "bg-rose-50 text-rose-800 border border-rose-200"
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px]">
                    {msg.type === "ok" ? "check_circle" : "error"}
                  </span>
                  <span>{msg.text}</span>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full rounded-lg bg-[#282828] py-2.5 text-xs font-bold text-[#fffefa] hover:bg-[#4e493f] disabled:opacity-50 transition cursor-pointer flex items-center justify-center gap-2"
            >
              {saving ? (
                <>
                  <span className="material-symbols-outlined animate-spin text-[16px]">progress_activity</span>
                  <span>{isVi ? "Đang lưu thay đổi..." : "Saving changes..."}</span>
                </>
              ) : (
                <>
                  <CheckCircle2 size={15} />
                  <span>{isVi ? "Lưu thay đổi hồ sơ" : "Save Profile Changes"}</span>
                </>
              )}
            </button>
          </form>
        )}
      </div>

      {/* Cột 3: Bảo mật & Đổi mật khẩu */}
      <div className="xl:col-span-3 p-6 flex flex-col border-t xl:border-t-0 border-[#e3e0d8]">
        <div className="flex items-start gap-2 border-b border-[#e3e0d8] pb-3">
          <KeyRound size={17} className="text-[#835132] shrink-0 mt-0.5" />
          <div>
            <h2 className="m-0 text-[15px] font-bold text-[#1c1b19]">
              {isVi ? "Bảo mật & Đổi mật khẩu" : "Security & Password"}
            </h2>
            <p className="m-0 mt-0.5 text-[11px] text-[#655e54]">
              {isVi ? "Tối thiểu 6 ký tự cho mật khẩu mới." : "Minimum 6 characters for new password."}
            </p>
          </div>
        </div>

        <form onSubmit={submitChangePassword} className="flex flex-1 flex-col justify-between gap-4 pt-4">
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-[#4e493f]">
                {isVi ? "Mật khẩu hiện tại *" : "Current Password *"}
              </label>
              <div className="relative flex items-center">
                <input
                  type={showCurrentPw ? "text" : "password"}
                  required
                  value={pwForm.currentPassword}
                  onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
                  placeholder={isVi ? "Nhập mật khẩu đang dùng" : "Enter current password"}
                  className={`${staffInputStyle} pr-9`}
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentPw(!showCurrentPw)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 mt-0.5 p-1 text-[#655e54] hover:text-[#1c1b19] transition cursor-pointer"
                  title={showCurrentPw ? (isVi ? "Ẩn mật khẩu" : "Hide") : (isVi ? "Hiện mật khẩu" : "Show")}
                >
                  {showCurrentPw ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#4e493f]">
                {isVi ? "Mật khẩu mới *" : "New Password *"}
              </label>
              <div className="relative flex items-center">
                <input
                  type={showNewPw ? "text" : "password"}
                  required
                  minLength={6}
                  value={pwForm.newPassword}
                  onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
                  placeholder={isVi ? "Tối thiểu 6 ký tự" : "At least 6 characters"}
                  className={`${staffInputStyle} pr-9`}
                />
                <button
                  type="button"
                  onClick={() => setShowNewPw(!showNewPw)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 mt-0.5 p-1 text-[#655e54] hover:text-[#1c1b19] transition cursor-pointer"
                >
                  {showNewPw ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#4e493f]">
                {isVi ? "Xác nhận mật khẩu mới *" : "Confirm New Password *"}
              </label>
              <div className="relative flex items-center">
                <input
                  type={showConfirmPw ? "text" : "password"}
                  required
                  minLength={6}
                  value={pwForm.confirmNewPassword}
                  onChange={(e) => setPwForm({ ...pwForm, confirmNewPassword: e.target.value })}
                  placeholder={isVi ? "Nhập lại mật khẩu mới" : "Re-enter new password"}
                  className={`${staffInputStyle} pr-9`}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPw(!showConfirmPw)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 mt-0.5 p-1 text-[#655e54] hover:text-[#1c1b19] transition cursor-pointer"
                >
                  {showConfirmPw ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
            </div>

            {pwMsg.text && (
              <div
                role="alert"
                className={`rounded-lg p-2.5 text-xs font-semibold flex items-center gap-2 ${
                  pwMsg.type === "ok"
                    ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                    : "bg-rose-50 text-rose-800 border border-rose-200"
                }`}
              >
                {pwMsg.type === "ok" ? (
                  <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                ) : (
                  <AlertCircle size={15} className="text-rose-600 shrink-0" />
                )}
                <span>{pwMsg.text}</span>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={savingPw}
            className="w-full rounded-lg border border-[#282828] bg-[#fffefa] px-4 py-2.5 text-xs font-bold text-[#282828] hover:bg-[#282828] hover:text-[#fffefa] disabled:opacity-50 transition cursor-pointer inline-flex items-center justify-center gap-1.5"
          >
            {savingPw ? (
              <>
                <span className="material-symbols-outlined animate-spin text-[15px]">progress_activity</span>
                <span>{isVi ? "Đang đổi mật khẩu..." : "Changing password..."}</span>
              </>
            ) : (
              <>
                <KeyRound size={14} />
                <span>{isVi ? "Cập nhật mật khẩu mới" : "Update Password"}</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
