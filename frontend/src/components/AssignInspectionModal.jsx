import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Check, X } from "lucide-react";
import { Link } from "react-router-dom";
import { useModalDialog } from "../hooks/useModalDialog";
import { useStorageNames } from "../hooks/useStorageNames";
import { daysBetween, moveOutAction, stages } from "../domain/usecases/managerMoveOut";
import { models } from "./rentalModels";
import { rentalModelCode } from "../domain/usecases/rentalModelCode";
import StaffAvatar from "./StaffAvatar";
import { managerUserService } from "../api/managerUserService";
import managerExpiringContractsService from "../api/managerExpiringContractsService";

function formatAssignErrorMessage(err) {
  if (!err) return "Không thể phân công kiểm tra kho. Vui lòng thử lại.";
  const msg = typeof err === "string" ? err : err.message || "";
  const lower = msg.toLowerCase();

  if (lower.includes("not assigned to this facility") || lower.includes("staffnotassignedtofacility")) {
    return "Nhân viên được chọn chưa được gán hoặc đã hết hạn nhiệm vụ tại cơ sở này. Vui lòng chọn nhân viên khác.";
  }
  if (lower.includes("ck__inspections") || lower.includes("inspections")) {
    return "Lỗi khởi tạo biên bản nghiệm thu: Không tìm thấy ô kho hợp lệ trên hợp đồng.";
  }
  if (lower.includes("status transition") || lower.includes("51052")) {
    return "Hợp đồng đã được phân công hoặc đã hoàn tất thủ tục trước đó.";
  }
  return msg || "Không thể phân công kiểm tra kho. Vui lòng thử lại.";
}

function getStaffId(s) {
  if (!s) return "";
  return s.employeeId ?? s.userId ?? s.id ?? s.employeeUserId ?? "";
}

function getStaffName(s) {
  if (!s) return "";
  return s.fullName || s.name || s.employeeName || s.employeeCode || `Staff #${getStaffId(s)}`;
}

function Assignment({ agreement, facilityId, onSuccess, t, submitting, setSubmitting }) {
  const [staffList, setStaffList] = useState([]);
  const [loadingStaff, setLoadingStaff] = useState(false);
  const [selectedStaffId, setSelectedStaffId] = useState("");
  const [notes, setNotes] = useState("");

  const [error, setError] = useState("");

  useEffect(() => {
    if (!facilityId) return;
    let active = true;
    setLoadingStaff(true);
    setError("");

    managerUserService
      .getStaffs(facilityId)
      .then((data) => {
        if (!active) return;
        const list = Array.isArray(data) ? data : [];
        const activeStaff = list.filter((s) => s.status === undefined || s.status === "active" || s.isActive !== false);
        setStaffList(activeStaff);
        if (activeStaff.length > 0) {
          const firstId = getStaffId(activeStaff[0]);
          setSelectedStaffId(String(firstId));
        }
      })
      .catch((err) => {
        if (active) setError(err.message || "Không thể tải danh sách nhân viên tại cơ sở.");
      })
      .finally(() => {
        if (active) setLoadingStaff(false);
      });

    return () => {
      active = false;
    };
  }, [facilityId]);

  async function handleSubmit(e) {
    e.preventDefault();
    const numericStaffId = Number(selectedStaffId);
    if (!selectedStaffId || isNaN(numericStaffId) || numericStaffId <= 0) {
      setError("Vui lòng chọn một nhân viên để phân công nghiệm thu kho.");
      return;
    }

    setSubmitting(true);
    setError("");

    const chosenStaff = staffList.find(
      (s) => String(getStaffId(s)) === String(selectedStaffId)
    );
    const staffName = getStaffName(chosenStaff);

    try {
      await managerExpiringContractsService.assignInspection(agreement.id, {
        employeeId: numericStaffId,
        staffId: numericStaffId,
        staffName,
        notes: notes.trim(),
      });

      if (onSuccess) {
        onSuccess();
      }

    } catch (err) {
      setError(formatAssignErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return <form className="mo-form" onSubmit={handleSubmit}>
    {!agreement.isMoveOutRequested && <p className="mo-warning">
      {t("Chưa có yêu cầu trả kho. Xác nhận phân công sẽ tạo lịch trả kho theo ngày hết hạn hợp đồng.",
        "No move-out request. Confirming will schedule move-out for the agreement end date.")}
    </p>}
    <label>{t("Nhân viên nghiệm thu","Inspector")}
      <select value={selectedStaffId} disabled={loadingStaff || submitting || !staffList.length}
        onChange={e=>setSelectedStaffId(e.target.value)}>
        {!staffList.length && <option value="">{loadingStaff ? t("Đang tải…","Loading…") : t("Không có nhân viên","No staff available")}</option>}
        {staffList.map(s=><option key={getStaffId(s)} value={getStaffId(s)}>{getStaffName(s)}</option>)}
      </select>
    </label>
    <label>{t("Ghi chú cho nhân viên","Notes for staff")}
      <textarea rows={2} value={notes} disabled={submitting} onChange={e=>setNotes(e.target.value)}/>
    </label>
    {error && <p role="alert">{error}</p>}
    <button className="mo-action" disabled={submitting || !selectedStaffId || !staffList.length}>
      {submitting ? t("Đang lưu…","Saving…") : t("Xác nhận phân công","Confirm assignment")}
    </button>
  </form>;
}

const date = v => v?.slice(0,10).split("-").reverse().join("/") || "—";
const money = v => v == null ? "—" : Number(v).toLocaleString("vi-VN")+" ₫";

function Progress({ item, info, t }) {
  const step = info.group==="reviewed" ? 3 : info.group==="inspecting" ? 2 : 1;
  const labels = [t("Yêu cầu trả","Requested"),t("Phân công","Assignment"),t("Nghiệm thu","Inspection"),t("Quyết toán","Settlement")];
  return <ol className="mo-progress">
    {labels.map((label,i)=>{
      const done = i === 3 ? item.postInspectionStatus==="refunded" : i < step;
      return <li key={label} data-done={done} aria-current={!done && i===step ? "step" : undefined}>
        <span>{done ? <Check size={13}/> : i+1}</span>{label}
      </li>;
    })}
  </ol>;
}

export default function AssignInspectionModal({ agreement:item, info, facilityId, onClose, onSuccess, t }) {
  const names = useStorageNames();
  const ref = useRef(null);
  useModalDialog(ref);
  const [submitting,setSubmitting] = useState(false);
  const [editing,setEditing] = useState(false);
  const action = moveOutAction(item);
  const duration = daysBetween(item.startDate,item.endDate);
  const percent = duration>0 && info.endDays!=null ? Math.max(0,Math.min(100,100*(1-info.endDays/duration))) : null;
  const reviewed = info.group==="reviewed";
  const title = reviewed ? t("Kết quả nghiệm thu","Inspection results") : info.group==="inspecting" ?
    t("Chi tiết nghiệm thu","Inspection details") : item.isMoveOutRequested ?
    t("Chi tiết trả kho","Move-out details") : t("Thời hạn hợp đồng","Agreement term");
  const showForm = action==="assign" && (editing || info.group==="unassigned");
  return <dialog ref={ref} className="fm-handover-dialog mo-dialog" aria-labelledby="mo-title" data-lenis-prevent
    onCancel={e=>{e.preventDefault(); if(!submitting) onClose();}}
    onClick={e=>{if(e.target===ref.current && !submitting) onClose();}}>
    <div>
      <div className="fm-heading">
        <h2 id="mo-title">{title}</h2>
        <button aria-label={t("Đóng","Close")} disabled={submitting} onClick={onClose}><X size={18}/></button>
      </div>
      <div className="fm-unit-summary">
        <img src={models[rentalModelCode(item)].image} alt=""/>
        <div><h3>{item.unitCode || "—"} · {names.unitType(item.unitTypeName)}</h3><p>{item.agreementNo}</p>
          <strong data-stage={info.stage}>{t(...stages[info.stage])}</strong>
        </div>
      </div>
      {item.isMoveOutRequested ? <Progress item={item} info={info} t={t}/> :
        <div className="mo-term">
          <strong>{t("Thời gian thuê","Rental period")}</strong>
          {info.endDays>=0 && info.endDays!=null && !info.closed && <span>{t("Còn "+info.endDays+" ngày",info.endDays+" days left")}</span>}
          {percent!=null && <div><i style={{width:percent+"%"}}/></div>}
          <span>{date(item.startDate)}</span><span>{date(item.endDate)}</span>
        </div>}
      <dl>
        <dt>{t("Khách hàng","Customer")}</dt><dd>{item.customerName}</dd>
        <dt>{t("Điện thoại","Phone")}</dt><dd>{item.customerPhone || "—"}</dd>
        {item.customerEmail && <><dt>Email</dt><dd>{item.customerEmail}</dd></>}
        {item.isMoveOutRequested && <>
          <dt>{t("Hết hạn hợp đồng","Agreement end")}</dt><dd>{date(item.endDate)}</dd>
          <dt>{t("Ngày trả kho","Move-out date")}</dt><dd>{date(info.moveDate)}
            {info.early>0 && <small>{t("Trước hạn "+info.early+" ngày",info.early+" days early")}</small>}
          </dd>
        </>}
        {item.assignedStaffName && <><dt>{t("Nghiệm thu","Inspector")}</dt>
          <dd className="mo-staff"><StaffAvatar name={item.assignedStaffName} size={24}/>{item.assignedStaffName}</dd></>}
      </dl>
      <dl className="mo-money">
        {!reviewed && <><dt>{t("Giá thuê tháng","Monthly rent")}</dt><dd>{money(item.monthlyRent)}</dd></>}
        <dt>{t("Tiền cọc","Deposit")}</dt><dd>{money(item.depositAmount)}</dd>
        <dt>{t("Công nợ quá hạn","Overdue balance")}</dt><dd>{money(item.totalDebt)}</dd>
        {reviewed && <>
          <dt>{t("Chi phí nghiệm thu","Inspection charges")}</dt><dd>{money(item.damageCost)}</dd>
          {item.postInspectionStatus==="waiting_penalty_payment" ?
            <><dt>{t("Cần thu thêm","Payment due")}</dt><dd>{money(item.penaltyAmount)}</dd></> :
            <><dt>{t("Tiền hoàn cọc","Deposit refund")}</dt><dd>{money(item.refundAmount)}</dd></>}
        </>}
      </dl>
      {item.notes && <p>{item.notes}</p>}
      {!item.isMoveOutRequested && !info.closed && !reviewed && <p>{t("Chưa có yêu cầu trả kho.","No move-out request.")}</p>}
      <div className="mo-links">
        <Link to={"/manager/agreements/"+item.id}>{t("Xem hợp đồng","View agreement")} <ArrowUpRight size={16}/></Link>
        {action==="refund" && <Link className="mo-action" to="/manager/refund-approvals">{t("Đến hoàn tiền cọc","Go to refunds")} <ArrowUpRight size={16}/></Link>}
        {action==="assign" && !showForm && <button className="mo-action" onClick={()=>setEditing(true)}>
          {item.assignedStaffId ? t("Phân công lại","Reassign") : t("Phân công nghiệm thu","Assign inspection")}
        </button>}
      </div>
      {showForm && <Assignment agreement={item} facilityId={facilityId} t={t} submitting={submitting} setSubmitting={setSubmitting} onSuccess={onSuccess}/>}
    </div>
  </dialog>;
}
