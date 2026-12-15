import { useRef, useId } from "react";
import { createPortal } from "react-dom";
import { useLanguage } from "../context/LanguageContext";
import { useModalDialog } from "../hooks/useModalDialog";
import RentalAccessPanel from "./RentalAccessPanel";
import MoveOutRequest from "./MoveOutRequest";
import UnitTransferRequest from "./UnitTransferRequest";

export default function RentalActionDialog({ action, unit, onClose, initialTab }) {
  const dialog = useRef(null);
  const titleId = useId();
  const { lang } = useLanguage();
  const text = (vi, en) => lang === "en" ? en : vi;
  const returning = action === "return";
  useModalDialog(dialog);
  return createPortal(
    <dialog ref={dialog} className={`rental-action-dialog ${action === "access" ? "rental-access-dialog" : ""}`} data-lenis-prevent aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); onClose(); }}>
      <header className="rental-dialog-header">
        <div>{action !== "access" && <p>{unit.unitCode}</p>}<h2 id={titleId}>{action === "access" ? unit.unitCode : returning ? text("Trả kho & hoàn cọc", "Move out & deposit refund") : text("Chuyển kho", "Transfer storage")}</h2></div>
        <button type="button" autoFocus onClick={onClose} aria-label={text("Đóng", "Close")}><span className="material-symbols-outlined" aria-hidden="true">close</span></button>
      </header>
      <div className="rental-dialog-content">
        {returning && <p className="rental-dialog-intro">{text("Chọn ngày trả kho và tài khoản nhận cọc. Tiền hoàn sẽ được xác định sau khi nhân viên kiểm tra kho và đối soát các khoản cần thanh toán.", "Choose your move-out date and refund account. The final refund is determined after the storage inspection and settlement of outstanding charges.")}</p>}
        {action === "access" ? <RentalAccessPanel initialTab={initialTab} key={unit.agreementId} unit={unit} /> : returning
          ? <MoveOutRequest rental={unit.rawRental} agreementId={unit.agreementId} embedded portalContainerRef={dialog} />
          : <UnitTransferRequest agreementId={unit.agreementId} facilityId={unit.facilityId} currentFacilityName={unit.facilityName} embedded portalContainerRef={dialog} />}
      </div>
    </dialog>, document.body
  );
}
