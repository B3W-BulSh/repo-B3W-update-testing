// Ticket subjects are saved in the language the customer used ("Mã PIN / Bàn phím số · A2" or
// "PIN / Keypad · A2"), and the master-key consent line is appended in English (hooks/useSupport.js).
// These helpers show both in the selected language; free text written by people is kept as is.
// Keep CATEGORY_LABELS in step with the support.cat_* keys in locales/translations.js.
const CATEGORY_LABELS = [
  ["Mã PIN / Bàn phím số", "PIN / Keypad"],
  ["Cửa kho / Ổ khóa", "Door / Shutter"],
  ["Nhiệt độ / Điều hòa", "Climate / Temperature"],
  ["Hóa đơn / Biên lai thanh toán", "Invoice / Payment"],
  ["Tài sản / Đồ lưu kho", "Stored Items"],
  ["Khác", "Other"],
];
const MASTER_KEY = ["Khách cho phép dùng chìa khóa tổng khi vắng mặt.", "Customer allows master key access while away."];

export function ticketSubject(subject, lang) {
  const text = String(subject ?? "");
  const target = lang === "en" ? 1 : 0;
  for (const pair of CATEGORY_LABELS) {
    for (const label of pair) {
      if (text === label || text.startsWith(`${label} · `)) return pair[target] + text.slice(label.length);
    }
  }
  return text;
}

export function ticketDescription(description, lang) {
  const text = String(description ?? "");
  const [vi, en] = MASTER_KEY;
  return lang === "en" ? text.split(vi).join(en) : text.split(en).join(vi);
}
