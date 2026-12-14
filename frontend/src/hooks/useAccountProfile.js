import { useEffect, useRef, useState } from "react";
import { useAuth } from "../context/AuthContext";
import authApi from "../services/api/authApi";
import mediaService from "../api/mediaService";
import {
  EMPTY_PROFILE_FORM,
  buildProfileUpdatePayload,
  hasVatInfo,
  isValidCitizenId,
  profileFormFromApi,
} from "../domain/usecases/profileForm";

const unwrap = (res) => res?.data ?? res;
const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

function savedAvatarFor(user) {
  const saved = user?.id ? localStorage.getItem(`storage_user_avatar_${user.id}`) : null;
  return saved || user?.avatarUrl || "";
}

// Profile data, avatar and save logic shared by Profile and StaffProfilePanel (#205).
// isEmployee: staff/manager/ops/admin (no CCCD format check, keep the stored name).
// allowVat: show and send the invoice (VAT) fields; StaffProfilePanel never sends them.
export function useAccountProfile({ isEmployee, allowVat, isVi }) {
  const { user, updateAvatar, updateUser, refreshUser } = useAuth();

  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState({ ...EMPTY_PROFILE_FORM });
  const [showVat, setShowVat] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState(() => savedAvatarFor(user));
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [showPresets, setShowPresets] = useState(false);
  const [msg, setMsg] = useState({ type: "", text: "" });
  const fileInputRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    authApi
      .getProfile()
      .then((res) => {
        if (cancelled) return;
        const p = unwrap(res);
        setProfile(p);
        setForm(profileFormFromApi(p, user));
        if (allowVat && hasVatInfo(p)) setShowVat(true);
        const avatar = savedAvatarFor(user);
        if (avatar) setAvatarUrl(avatar);
      })
      .catch((err) => {
        if (cancelled) return;
        setMsg({ type: "error", text: err?.message || (isVi ? "Không tải được hồ sơ." : "Unable to load profile.") });
      });
    return () => {
      cancelled = true;
    };
    // Load once per signed-in user; later user updates come from this hook's own save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setMsg({ type: "error", text: isVi ? "Vui lòng chọn tệp hình ảnh (JPG, PNG, WebP)." : "Please select an image file." });
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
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
        // Fallback to data URL for seamless local preview / offline dev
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

    // CCCD format check for customers who have not locked their ID yet.
    if (!isEmployee && !profile?.identityNumberLocked && form.identityNumber && !isValidCitizenId(form.identityNumber)) {
      setMsg({
        type: "error",
        text: isVi
          ? "Số CCCD phải gồm đúng 12 chữ số theo chuẩn thẻ Căn cước công dân Việt Nam."
          : "Citizen ID must be exactly 12 digits according to Vietnam National ID standard.",
      });
      return;
    }

    setSaving(true);
    setMsg({ type: "", text: "" });
    try {
      const p = unwrap(await authApi.updateProfile(buildProfileUpdatePayload(form, { includeVat: allowVat && showVat })));
      setProfile(p);
      updateUser?.({
        fullName: isEmployee ? (profile?.fullName || form.fullName) : form.fullName,
        phoneNumber: form.phoneNumber,
        avatarUrl: avatarUrl || null,
      });
      if (refreshUser) await refreshUser();
      setMsg({ type: "ok", text: isVi ? "Lưu thông tin hồ sơ thành công!" : "Profile updated successfully!" });
    } catch (err) {
      setMsg({ type: "error", text: err?.message || (isVi ? "Cập nhật thất bại." : "Failed to update profile.") });
    } finally {
      setSaving(false);
    }
  };

  return {
    user,
    profile,
    form,
    setForm,
    showVat,
    setShowVat,
    avatarUrl,
    saving,
    uploadingAvatar,
    showPresets,
    setShowPresets,
    msg,
    fileInputRef,
    handleFileUpload,
    handleSelectPreset,
    handleRemoveAvatar,
    submitProfile,
  };
}
