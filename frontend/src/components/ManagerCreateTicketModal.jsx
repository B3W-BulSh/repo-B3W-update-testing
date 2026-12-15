import { useRef, useEffect, useState } from "react";
import { X } from "lucide-react";
import { useModalDialog } from "../hooks/useModalDialog";
import { collectPages } from "../domain/usecases/managerInbox";
import core from "../api/managerCoreService";
import tickets from "../api/managerTicketService";

export default function CreateTicket({ facilityId, staff, t, close, done }) {
  const ref = useRef(null);
  useModalDialog(ref);
  const [list, set] = useState(null),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  useEffect(() => {
    collectPages((page) => core.getAgreements(facilityId, page))
      .then(set)
      .catch((e) => fail(e.message));
  }, [facilityId]);
  async function submit(e) {
    e.preventDefault();
    const { agreement, subject, description, category, priority, employee } =
      Object.fromEntries(new FormData(e.currentTarget));
    const a = list.find((x) => String(x.id) === agreement);
    if (!a || busy) return;
    fail("");
    wait(true);
    try {
      const result = await tickets.createTicket({
        facilityId: Number(facilityId),
        customerId: a.customerId,
        agreementId: a.id,
        storageUnitId: a.storageUnitId || null,
        subject: subject.trim(),
        description: description.trim(),
        category,
        priority,
        assignToEmployeeId: Number(employee) || null,
      });
      done(result);
    } catch (e) {
      fail(e.message);
      wait(false);
    }
  }
  return (
    <dialog
      ref={ref}
      data-lenis-prevent
      className="fm-handover-dialog ib-create"
      aria-labelledby="new-request"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div>
        <div className="fm-heading">
          <h2 id="new-request">
            {t("Tạo yêu cầu hỗ trợ", "New support ticket")}
          </h2>
          <button
            disabled={busy}
            aria-label={t("Đóng", "Close")}
            onClick={close}
          >
            <X size={19} />
          </button>
        </div>
        <form onSubmit={submit}>
          <label>
            {t("Hợp đồng và khách hàng", "Agreement and customer")}
            <select name="agreement" required>
              <option value="">
                {!list
                  ? t("Đang tải…", "Loading…")
                  : list.length
                    ? t("Chọn hợp đồng", "Choose agreement")
                    : t("Chưa có hợp đồng", "No agreements")}
              </option>
              {list
                ?.filter((a) => a.customerId)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {[a.unitCode, a.customerName, a.agreementNo]
                      .filter(Boolean)
                      .join(" · ")}
                  </option>
                ))}
            </select>
          </label>
          <label>
            {t("Tiêu đề", "Subject")}
            <input required name="subject" />
          </label>
          <div className="ib-pair">
            <label>
              {t("Loại yêu cầu", "Category")}
              <select name="category" defaultValue="unit">
                <option value="unit">
                  {t("Sự cố ô kho / cơ sở", "Unit or facility issue")}
                </option>
                <option value="access">
                  {t("Khóa / ra vào / an ninh", "Lock, access or security")}
                </option>
                <option value="stored_item">
                  {t("Hàng hóa (hư hỏng, mất)", "Stored goods (damage, loss)")}
                </option>
                <option value="payment">{t("Thanh toán", "Payment")}</option>
                <option value="maintenance">
                  {t("Bảo trì / vệ sinh", "Maintenance or cleaning")}
                </option>
                <option value="other">{t("Khác", "Other")}</option>
              </select>
            </label>
            <label>
              {t("Mức ưu tiên", "Priority")}
              <select name="priority">
                <option value="normal">{t("Thông thường", "Normal")}</option>
                <option value="high">{t("Cao", "High")}</option>
                <option value="urgent">{t("Khẩn cấp", "Urgent")}</option>
              </select>
            </label>
          </div>
          <label>
            {t("Mô tả", "Description")}
            <textarea required name="description" rows={4} />
          </label>
          <label>
            {t("Người phụ trách", "Assigned to")}
            <select name="employee">
              <option value="">{t("Phân công sau", "Assign later")}</option>
              {staff.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName}
                </option>
              ))}
            </select>
          </label>
          {error && <p role="alert">{error}</p>}
          <button className="ib-main" disabled={!list?.length || busy}>
            {t("Tạo yêu cầu", "Create ticket")}
          </button>
        </form>
      </div>
    </dialog>
  );
}
