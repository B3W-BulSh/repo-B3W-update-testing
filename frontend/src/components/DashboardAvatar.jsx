import { useRef } from "react";
import { Camera, Check, X } from "lucide-react";
import { customerAvatars, useCustomerAvatar } from "../hooks/useCustomerAvatar";
import ProtectedImage from "./ProtectedImage";

export default function DashboardAvatar({ src, onSelect, en }) {
  const dialog = useRef(null);
  const { url: current, onError } = useCustomerAvatar(src);
  const title = en ? "Choose an avatar" : "Chọn ảnh đại diện";
  return (
    <>
      <button type="button" className="depot-avatar" aria-label={title} aria-haspopup="dialog"
        onClick={() => dialog.current.showModal()}>
        <ProtectedImage src={current} alt="" onError={onError} />
        <Camera size={22} aria-hidden="true" />
      </button>
      <dialog className="avatar-picker" ref={dialog} aria-label={title}>
        <div className="avatar-picker-heading">
          <strong>{title}</strong>
          <button type="button" aria-label={en ? "Close" : "Đóng"} onClick={() => dialog.current.close()}>
            <X size={20} />
          </button>
        </div>
        <AvatarOptions current={current} en={en} onSelect={url => {
          if (url !== current) onSelect(url);
          dialog.current.close();
        }} />
      </dialog>
    </>
  );
}

export function AvatarOptions({ current, en, onSelect }) {
  return (
    <div className="avatar-options">
      {customerAvatars.map(option => (
        <button type="button" key={option.url} aria-pressed={option.url === current}
          onClick={() => onSelect(option.url)}>
          <img src={option.url} alt="" />
          {option.url === current && <Check size={22} aria-hidden="true" />}
          {en ? option.en : option.vi}
        </button>
      ))}
    </div>
  );
}
