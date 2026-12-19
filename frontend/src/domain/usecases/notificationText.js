import { ticketSubject } from "./supportTicketText.js";

// Realtime notifications (IRealtimeNotifier.SendNotificationToUserAsync) arrive with a fixed
// Vietnamese title and message, except "Check-in completed", which is English. These rules show the
// known texts in the selected language; any other text is shown as received.
// Keep the patterns in step with the backend messages they translate.
const vnd = (amount) => `${amount} VND`;

const TO_EN = [
  [/^Gia hạn hợp đồng #(\S+) thành công$/, (no) => `Agreement #${no} renewed`],
  [/^Hợp đồng #(\S+) đã được gia hạn đến (\S+) và quyền truy cập đã được khôi phục\.$/, (no, date) => `Agreement #${no} has been renewed until ${date} and access has been restored.`],
  [/^Đã xác nhận thanh toán$/, () => "Payment confirmed"],
  [/^Đơn đặt kho (\S+) đã được xác nhận\.$/, (code) => `Booking ${code} has been confirmed.`],
  [/^Đơn nhận kho mới cần giao Staff$/, () => "New check-in needs a staff member"],
  [/^Đơn (\S+) đã thanh toán\. Hãy giao một Staff phụ trách nhận kho\.$/, (code) => `Booking ${code} is paid. Assign a staff member to handle the check-in.`],
  [/^Đã nhận một phần thanh toán$/, () => "Partial payment received"],
  [/^Đã nhận ([\d.,]+) đ\. Số tiền còn lại: ([\d.,]+) đ\.$/, (paid, left) => `Received ${vnd(paid)}. Remaining: ${vnd(left)}.`],
  [/^Thanh toán đến muộn, chờ đối soát$/, () => "Late payment awaiting reconciliation"],
  [/^Đã nhận ([\d.,]+) đ sau khi hết thời gian giữ chỗ\. Quản lý cơ sở sẽ đối soát và liên hệ với bạn\.$/, (paid) => `Received ${vnd(paid)} after the hold expired. The facility manager will reconcile it and contact you.`],
  [/^Yêu cầu trả kho mới cần giao Staff$/, () => "New move-out request needs a staff member"],
  [/^Khách yêu cầu trả kho hợp đồng (\S+), ngày dự kiến (\S+)\. Hãy giao một Staff nghiệm thu\.$/, (no, date) => `The customer requested a move-out for agreement ${no} on ${date}. Assign a staff member to inspect the unit.`],
  [/^Việc nhận kho mới: (\S+)$/, (code) => `New check-in task: ${code}`],
  [/^Quản lý cơ sở đã giao đơn nhận kho (\S+) \((.+), ngày (\S+)\) cho bạn\.$/, (code, name, date) => `The facility manager assigned check-in ${code} (${name}, ${date}) to you.`],
  [/^Đơn (\S+) đã được đổi ô kho$/, (code) => `Booking ${code} has a new unit`],
  [/^Quản lý cơ sở đã cập nhật ô kho của bạn từ (.+) sang (\S+)\.$/, (from, to) => `The facility manager changed your unit from ${from === "chưa gán" ? "unassigned" : from} to ${to}.`],
  [/^Hóa đơn phụ phí mới #(\S+) \(([\d.,]+) đ\)$/, (no, amount) => `New extra charge invoice #${no} (${vnd(amount)})`],
  [/^Quản lý cơ sở đã duyệt đề xuất phụ phí cho sự cố #(\S+)\. Vui lòng kiểm tra và thanh toán\.$/, (no) => `The facility manager approved an extra charge for ticket #${no}. Please review and pay.`],
  [/^Phân công sự cố mới$/, () => "New ticket assigned"],
  [/^Bạn vừa được Quản lý phân công xử lý Ticket #(\S+): (.*)$/s, (no, subject) => `The manager assigned you ticket #${no}: ${ticketSubject(subject, "en")}`],
  [/^Khóa quyền truy cập HĐ #(\S+)$/, (no) => `Access locked for agreement #${no}`],
  [/^Quyền truy cập mã PIN đã bị nhân viên tạm khóa do quá hạn\.$/, () => "PIN access has been temporarily locked by staff because the agreement is overdue."],
  [/^Hoàn tất kiểm tra trả kho #(\S+)$/, (no) => `Move-out inspection completed for #${no}`],
  [/^Kho đã được nghiệm thu\. Số tiền hoàn cọc dự kiến: ([\d.,]+) đ\.$/, (amount) => `Your unit has been inspected. Estimated deposit refund: ${vnd(amount)}.`],
  [/^\[CẢNH BÁO CÔNG NỢ\] Phí hư hại vượt tiền cọc ([\d.,]+) đ\. Vui lòng thanh toán trước hoặc trong ngày (\S+)\.$/, (amount, date) => `[OUTSTANDING BALANCE] Damage charges exceed the deposit by ${vnd(amount)}. Please pay by ${date}.`],
  [/^Kho đã được nghiệm thu trả kho hoàn tất\.$/, () => "Your move-out inspection is complete."],
  [/^\[CẢNH BÁO CÔNG NỢ\] Hóa đơn phạt nghiệm thu trả kho \(([\d.,]+) đ\)$/, (amount) => `[OUTSTANDING BALANCE] Move-out damage invoice (${vnd(amount)})`],
];

const TO_VI = [
  [/^Check-in completed$/, () => "Đã hoàn tất check-in"],
  [/^Unit (\S+) is now active under agreement (\S+)\.$/, (unit, no) => `Ô kho ${unit} đã được kích hoạt theo hợp đồng ${no}.`],
];

export function notificationText(text, lang) {
  const value = String(text ?? "");
  for (const [pattern, render] of lang === "en" ? TO_EN : TO_VI) {
    const match = pattern.exec(value);
    if (match) return render(...match.slice(1));
  }
  return value;
}
