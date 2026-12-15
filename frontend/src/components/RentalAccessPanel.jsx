import { useEffect, useRef, useState } from "react";
import { useLanguage } from "../context/LanguageContext";
import rentalService from "../api/customerRentalService";
import AuthorizedMembersPanel from "./AuthorizedMembersPanel";
import { canFetchAccessCredentials } from "../domain/usecases/storageEntryAccess";

export default function RentalAccessPanel({ unit, initialTab = "pin" }) {
  const { lang } = useLanguage();
  const text = (vi, en) => lang === "en" ? en : vi;
  const id = unit.agreementId;
  const [tab, setTab] = useState(initialTab);
  const [detail, setDetail] = useState(null);
  const [credentials, setCredentials] = useState(null);
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [memberError, setMemberError] = useState("");
  const [membersLoading, setMembersLoading] = useState(true);
  const [show, setShow] = useState(false);
  const [editing, setEditing] = useState(false);
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const lock = useRef(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true); setMembersLoading(true); setError(""); setMemberError(""); setCredentials(null); setShow(false);
    async function load() {
      try {
        const rental = await rentalService.getRentalDetail(id);
        if (!active) return;
        setDetail(rental);
        if (canFetchAccessCredentials(rental)) {
          const access = await rentalService.getAccessCredentials(id);
          if (active) setCredentials(access);
        }
      } catch (err) { if (active) setError(err.message || text("Không tải được quyền truy cập.", "Could not load access.")); }
      finally { if (active) setLoading(false); }
    }
    load();
    rentalService.getAuthorizedMembers(id).then(data => { if (active) setMembers(data); }).catch(err => { if (active) setMemberError(err.message); }).finally(() => { if (active) setMembersLoading(false); });
    return () => { active = false; };
  }, [id, reload]);
  const available = !loading && !error && detail?.checkedInAt && credentials?.status === "active" && Boolean(credentials?.keypadPin);
  const awaiting = detail && !detail.checkedInAt;
  async function changePin(event) {
    event.preventDefault();
    if (!available || lock.current) return;
    setMessage("");
    if (!/^\d{6}$/.test(currentPin) || !/^\d{6}$/.test(newPin) || newPin !== confirmPin) {
      setMessage(text("Nhập PIN 6 chữ số và xác nhận mã mới trùng khớp.", "Enter six-digit PINs and matching confirmation.")); return;
    }
    lock.current = true; setSaving(true);
    try {
      await rentalService.changePin(id, { currentPin, newPin });
      setCurrentPin(""); setNewPin(""); setConfirmPin(""); setEditing(false); setShow(false);
      setCredentials(null); setReload(value => value + 1);
      setMessage(text("Đã đổi PIN. Đang tải lại trạng thái truy cập.", "PIN changed. Refreshing access status."));
    } catch (err) { setMessage(err.message || text("Không đổi được PIN.", "Could not change PIN.")); }
    finally { lock.current = false; setSaving(false); }
  }
  const reloadMembers = async () => { try { setMembers(await rentalService.getAuthorizedMembers(id)); setMemberError(""); } catch (err) { setMemberError(err.message); } };
  return <div className="rental-access-panel">
    <div className="rental-access-tabs" role="tablist" aria-label={text("Quyền truy cập", "Access")}>
      {[['pin',text('Mã PIN mở khóa','Unlock PIN')],['members',text('Chia sẻ quyền truy cập kho','Shared access')]].map(([key,label]) => <button key={key} type="button" role="tab" id={`access-tab-${key}`} aria-controls={`access-panel-${key}`} aria-selected={tab===key} tabIndex={tab===key ? 0 : -1} onKeyDown={event => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        const next = event.key === "Home" ? "pin" : event.key === "End" ? "members" : key === "pin" ? "members" : "pin";
        setTab(next); setShow(false); document.getElementById(`access-tab-${next}`)?.focus();
      }} onClick={() => { setTab(key); setShow(false); }}>{label}</button>)}
    </div>
    {tab === "pin" ? <section role="tabpanel" id="access-panel-pin" aria-labelledby="access-tab-pin" className="rental-pin-panel">
      {loading ? <p role="status">{text("Đang tải…", "Loading…")}</p> : error ? <div role="alert"><p>{error}</p><button type="button" onClick={() => setReload(v => v + 1)}>{text("Thử lại", "Retry")}</button></div> : awaiting ? <p>{text("Mã PIN được kích hoạt sau khi hoàn tất nhận kho tại cơ sở.", "Your PIN is activated after facility check-in.")}</p> : !available ? <p role="status">{credentials?.suspendedReason || text("Quyền truy cập hiện chưa khả dụng. Kiểm tra trạng thái hợp đồng và thanh toán.", "Access is unavailable. Check the agreement and payment status.")}</p> : <>
        <p>{text("Mã PIN hiện tại", "Current PIN")}</p>
        <div className="rental-pin-value"><span>{show ? credentials.keypadPin : "••••••"}</span><button type="button" aria-label={show ? text("Ẩn PIN", "Hide PIN") : text("Hiện PIN", "Show PIN")} onClick={() => setShow(v => !v)}><span className="material-symbols-outlined" aria-hidden="true">{show ? 'visibility_off' : 'visibility'}</span></button></div>
        <button className="rental-pin-edit" type="button" onClick={() => { setEditing(v => !v); setShow(false); setMessage(""); }}>{text(editing ? "Hủy đổi PIN" : "Đổi mã PIN", editing ? "Cancel PIN change" : "Change PIN")}</button>
        {editing && <form onSubmit={changePin} className="rental-pin-form">
          {[[text("PIN hiện tại", "Current PIN"),currentPin,setCurrentPin],[text("PIN mới", "New PIN"),newPin,setNewPin],[text("Nhập lại PIN mới", "Confirm new PIN"),confirmPin,setConfirmPin]].map(([label,value,setter],index) => <label key={index}>{label}<input type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} required autoComplete={index === 0 ? "current-password" : "new-password"} value={value} disabled={saving} onChange={e => setter(e.target.value.replace(/\D/g,''))}/></label>)}
          <button type="submit" disabled={saving}>{text(saving ? "Đang lưu…" : "Lưu PIN mới", saving ? "Saving…" : "Save new PIN")}</button>
        </form>}
      </>}
      {message && <p role="status" className="rental-pin-message">{message}</p>}
    </section> : <section role="tabpanel" id="access-panel-members" aria-labelledby="access-tab-members">
      <AuthorizedMembersPanel members={members} loading={loading || membersLoading} error={memberError} agreementStatus={available ? detail?.status : "suspended"}
        onAddMember={async payload => { if (!available) throw new Error(text("Quyền truy cập chưa khả dụng.", "Access unavailable.")); const created = await rentalService.addAuthorizedMember(id,payload); await reloadMembers(); return created; }}
        onRevokeMember={async memberId => { await rentalService.revokeAuthorizedMember(id,memberId); await reloadMembers(); }}/>
    </section>}
  </div>;
}
