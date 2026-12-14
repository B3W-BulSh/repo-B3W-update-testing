import { useState } from "react";
import authApi from "../services/api/authApi";
import { passwordChangeError } from "../domain/usecases/profileForm";

const EMPTY_PASSWORD_FORM = { currentPassword: "", newPassword: "", confirmNewPassword: "" };

// Change-password form shared by Profile and StaffProfilePanel (#205).
export function usePasswordChange(isVi) {
  const [pwForm, setPwForm] = useState(EMPTY_PASSWORD_FORM);
  const [showCurrentPw, setShowCurrentPw] = useState(false);
  const [showNewPw, setShowNewPw] = useState(false);
  const [showConfirmPw, setShowConfirmPw] = useState(false);
  const [savingPw, setSavingPw] = useState(false);
  const [pwMsg, setPwMsg] = useState({ type: "", text: "" });

  const submitChangePassword = async (e) => {
    e.preventDefault();
    setPwMsg({ type: "", text: "" });

    const error = passwordChangeError(pwForm, isVi);
    if (error) {
      setPwMsg({ type: "error", text: error });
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
      setPwForm(EMPTY_PASSWORD_FORM);
    } catch (err) {
      setPwMsg({
        type: "error",
        text: err?.message || (isVi ? "Đổi mật khẩu thất bại. Vui lòng kiểm tra lại mật khẩu hiện tại." : "Failed to change password."),
      });
    } finally {
      setSavingPw(false);
    }
  };

  return {
    pwForm,
    setPwForm,
    showCurrentPw,
    setShowCurrentPw,
    showNewPw,
    setShowNewPw,
    showConfirmPw,
    setShowConfirmPw,
    savingPw,
    pwMsg,
    submitChangePassword,
  };
}
