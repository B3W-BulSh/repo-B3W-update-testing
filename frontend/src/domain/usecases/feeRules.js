const messages = {
  "Operations.FeeOverlap": ["Đã có biểu phí cùng mã và phạm vi trong khoảng thời gian này. Hãy đổi mã hoặc ngày hiệu lực.", "A fee with this code and scope overlaps this period. Change the code or dates."],
  "Operations.InvalidLateFee": ["Phí trễ hạn phải bằng 150% tiền thuê ngày, tính từ ngày quá hạn đầu tiên.", "Late fees must be 150% of daily rent from the first overdue day."],
  "Operations.FeeNotFound": ["Không tìm thấy biểu phí. Hãy tải lại danh sách.", "Fee rule not found. Reload the list."],
  "Operations.InvalidRequest": ["Thông tin biểu phí chưa hợp lệ. Kiểm tra cách tính và điều kiện áp dụng.", "Invalid fee details. Check the calculation and conditions."],
  save: ["Không thể lưu biểu phí.", "Unable to save the fee."],
  toggle: ["Không thể đổi trạng thái biểu phí.", "Unable to change the fee status."],
  load: ["Không thể tải biểu phí.", "Unable to load fees."],
};
const fields = {
  code: ["Nhập mã biểu phí từ 1 đến 255 ký tự.", "Enter a fee code of 1–255 characters."],
  validfrom: ["Chọn ngày bắt đầu.", "Select a start date."],
  validto: ["Ngày kết thúc phải sau ngày bắt đầu.", "End date must be after the start date."],
  amount: ["Số tiền phải từ 0 đến 999.999.999.999,99 đồng, tối đa 2 chữ số thập phân.", "Enter 0–999,999,999,999.99 VND with up to two decimal places."],
  ratepercent: ["Tỷ lệ phải từ 0,0001 đến 999,9999%, tối đa 4 chữ số thập phân.", "Enter 0.0001–999.9999% with up to four decimal places."],
  gracedays: ["Số ngày miễn phí phải là số nguyên không âm.", "Grace days must be a non-negative integer."],
  conditions: ["Điều kiện phải là một đối tượng JSON hợp lệ.", "Conditions must be a valid JSON object."],
  facilityid: ["Kiểm tra lại cơ sở áp dụng.", "Check the selected facility."],
  feetype: ["Chọn loại phí hợp lệ.", "Choose a valid fee type."],
  calculationmethod: ["Chọn cách tính hợp lệ.", "Choose a valid calculation method."],
};
export function feeErrorText(error, lang, action = "save") {
  const raw = error?.raw ?? error;
  const index = lang === "en" ? 1 : 0;
  if (raw?.errorCode === "Validation.Failed" || raw?.errors) {
    const details = Object.keys(raw.errors ?? {}).map(key => fields[key.split(".").pop().toLowerCase()]?.[index]).filter(Boolean);
    if (details.length) return [...new Set(details)].join(" ");
  }
  return (Object.hasOwn(messages, raw?.errorCode) ? messages[raw.errorCode] : messages[action])[index];
}

export function feePayload(rule, { toggle = false } = {}) {
  if (toggle) {
    // Changing status must preserve the stored terms, including custom conditions.
    const { id, facilityId, code, feeType, calculationMethod, amount, ratePercent,
      graceDays, conditions, validFrom, validTo, isActive } = rule;
    return { id, facilityId, code, feeType, calculationMethod, amount, ratePercent,
      graceDays, conditions, validFrom, validTo, isActive: !isActive };
  }
  const late = rule.feeType === "late_fee";
  const method = late ? "percentage" : rule.calculationMethod;
  return {
    ...(rule.id ? { id: rule.id } : { createOnly: true }),
    facilityId: rule.facilityId ? Number(rule.facilityId) : null,
    code: rule.code.trim().toUpperCase(),
    feeType: rule.feeType,
    calculationMethod: method,
    amount: method === "percentage" ? null : Number(rule.amount),
    ratePercent: late ? 150 : method === "percentage" ? Number(rule.ratePercent) : null,
    graceDays: late ? 0 : Number(rule.graceDays),
    conditions: late ? '{"base":"daily_rent","start_day":1}' : rule.conditions?.trim() || "{}",
    validFrom: rule.validFrom,
    validTo: rule.validTo || null,
    isActive: rule.isActive,
  };
}
