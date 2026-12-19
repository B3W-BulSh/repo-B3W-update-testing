// Invoice line descriptions are written by the backend when the invoice is created and stored as
// text, some in English and some in Vietnamese. This shows each known template in the selected
// language; text that matches no template is shown as stored.
// `name(value, lang)` translates a unit type name such as "Kho thường Nhỏ".
const TEMPLATES = [
  {
    en: /^First-month rental fee for (.+) \((\S+) - (\S+)\)$/, vi: /^Tiền thuê tháng đầu (.+) \((\S+) - (\S+)\)$/,
    render: ([type, from, to], lang, name) => lang === "en"
      ? `First-month rental fee for ${name(type, lang)} (${from} - ${to})`
      : `Tiền thuê tháng đầu ${name(type, lang)} (${from} - ${to})`,
  },
  {
    en: /^Rental fee for (.+) \((\S+) - (\S+)\)$/, vi: /^Tiền thuê (?!tháng đầu|kho định kỳ)(.+) \((\S+) - (\S+)\)$/,
    render: ([type, from, to], lang, name) => lang === "en"
      ? `Rental fee for ${name(type, lang)} (${from} - ${to})`
      : `Tiền thuê ${name(type, lang)} (${from} - ${to})`,
  },
  { en: /^Security deposit at the configured facility rate$/, vi: /^Tiền cọc theo mức của cơ sở$/,
    render: (_, lang) => lang === "en" ? "Security deposit at the configured facility rate" : "Tiền cọc theo mức của cơ sở" },
  { en: /^Reservation booking fee$/, vi: /^Phí giữ chỗ$/,
    render: (_, lang) => lang === "en" ? "Reservation booking fee" : "Phí giữ chỗ" },
  { en: /^Promotion voucher discount \((.+)\)$/, vi: /^Giảm giá mã khuyến mãi \((.+)\)$/,
    render: ([code], lang) => lang === "en" ? `Promotion voucher discount (${code})` : `Giảm giá mã khuyến mãi (${code})` },
  { en: /^Promo code (.+)$/, vi: /^Mã khuyến mãi (.+)$/,
    render: ([code], lang) => lang === "en" ? `Promo code ${code}` : `Mã khuyến mãi ${code}` },
  { en: /^Transfer price difference #(\S+)$/, vi: /^Chênh lệch giá thuê chuyển kho #(\S+)$/,
    render: ([id], lang) => lang === "en" ? `Transfer price difference #${id}` : `Chênh lệch giá thuê chuyển kho #${id}` },
  { en: /^Transfer deposit difference #(\S+)$/, vi: /^Chênh lệch tiền cọc chuyển kho #(\S+)$/,
    render: ([id], lang) => lang === "en" ? `Transfer deposit difference #${id}` : `Chênh lệch tiền cọc chuyển kho #${id}` },
  { en: /^Inter-facility transfer \/ cleaning fee #(\S+)$/, vi: /^Phí chuyển đổi \/ vệ sinh kho liên cơ sở #(\S+)$/,
    render: ([id], lang) => lang === "en" ? `Inter-facility transfer / cleaning fee #${id}` : `Phí chuyển đổi / vệ sinh kho liên cơ sở #${id}` },
  { en: /^Renewal of agreement #(\S+) \((\d+) months?, until (\S+)\)$/, vi: /^Gia hạn hợp đồng #(\S+) \((\d+) tháng, đến (\S+)\)$/,
    render: ([no, n, date], lang) => lang === "en"
      ? `Renewal of agreement #${no} (${n} ${n === "1" ? "month" : "months"}, until ${date})`
      : `Gia hạn hợp đồng #${no} (${n} tháng, đến ${date})` },
  { en: /^Agreement renewal \((\d+) months?\)$/, vi: /^Gia hạn hợp đồng \((\d+) tháng\)$/,
    render: ([n], lang) => lang === "en" ? `Agreement renewal (${n} ${n === "1" ? "month" : "months"})` : `Gia hạn hợp đồng (${n} tháng)` },
  { en: /^Overdue balance & late fees settled with renewal$/, vi: /^Công nợ quá hạn & phí phạt trễ hạn tất toán kèm gia hạn$/,
    render: (_, lang) => lang === "en" ? "Overdue balance & late fees settled with renewal" : "Công nợ quá hạn & phí phạt trễ hạn tất toán kèm gia hạn" },
  { en: /^(\d+)-month discount \((.+)\) · first month$/, vi: /^Ưu đãi (\d+) tháng \((.+)\) · tháng đầu$/,
    render: ([n, pct], lang) => lang === "en" ? `${n}-month discount (${pct}) · first month` : `Ưu đãi ${n} tháng (${pct}) · tháng đầu` },
  { en: /^(\d+)-month discount \((.+)\)$/, vi: /^Ưu đãi (\d+) tháng \((.+)\)$/,
    render: ([n, pct], lang) => lang === "en" ? `${n}-month discount (${pct})` : `Ưu đãi ${n} tháng (${pct})` },
  { en: /^Goods coverage · (.+) · (\d+) months?$/, vi: /^Bảo hiểm hàng hóa · (.+) · (\d+) tháng$/,
    render: ([plan, n], lang) => lang === "en"
      ? `Goods coverage · ${plan} · ${n} ${n === "1" ? "month" : "months"}` : `Bảo hiểm hàng hóa · ${plan} · ${n} tháng` },
  { en: /^Damage above deposit at move-out, agreement #(\S+) \(shortfall: (.+)\)$/, vi: /^Phí hư hại vượt tiền cọc khi trả kho HĐ #(\S+) \(Thiếu hụt: (.+)\)$/,
    render: ([no, amount], lang) => lang === "en"
      ? `Damage above deposit at move-out, agreement #${no} (shortfall: ${amount})`
      : `Phí hư hại vượt tiền cọc khi trả kho HĐ #${no} (Thiếu hụt: ${amount})` },
  { en: /^Damage penalty above deposit \(total damage (.+) - deposit recovered (.+)\)$/, vi: /^Phạt hư hỏng kho vượt quá tiền cọc \(Tổng thiệt hại (.+) - Cọc thu hồi (.+)\)$/,
    render: ([damage, deposit], lang) => lang === "en"
      ? `Damage penalty above deposit (total damage ${damage} - deposit recovered ${deposit})`
      : `Phạt hư hỏng kho vượt quá tiền cọc (Tổng thiệt hại ${damage} - Cọc thu hồi ${deposit})` },
  { en: /^Monthly rent, month (\d+) - agreement #(\S+)$/, vi: /^Tiền thuê kho định kỳ tháng thứ (\d+) - Hợp đồng #(\S+)$/,
    render: ([k, no], lang) => lang === "en" ? `Monthly rent, month ${k} - agreement #${no}` : `Tiền thuê kho định kỳ tháng thứ ${k} - Hợp đồng #${no}` },
  { en: /^Automatic renewal for the next period, agreement #(\S+)$/, vi: /^Gia hạn tự động kỳ tiếp theo cho hợp đồng #(\S+)$/,
    render: ([no], lang) => lang === "en" ? `Automatic renewal for the next period, agreement #${no}` : `Gia hạn tự động kỳ tiếp theo cho hợp đồng #${no}` },
  { en: /^Overdue renewal, agreement #(\S+)$/, vi: /^Gia hạn quá hạn hợp đồng #(\S+)$/,
    render: ([no], lang) => lang === "en" ? `Overdue renewal, agreement #${no}` : `Gia hạn quá hạn hợp đồng #${no}` },
  { en: /^Late fee for (\S+) \(agreement #(\S+)\)$/, vi: /^Phí phạt quá hạn ngày (\S+) \(HĐ #(\S+)\)$/,
    render: ([date, no], lang) => lang === "en" ? `Late fee for ${date} (agreement #${no})` : `Phí phạt quá hạn ngày ${date} (HĐ #${no})` },
];

const keepName = (value) => value;

export function invoiceLineText(description, lang, name = keepName) {
  const text = String(description ?? "").trim();
  if (!text || (lang !== "vi" && lang !== "en")) return text;
  for (const template of TEMPLATES) {
    const match = text.match(template.en) || text.match(template.vi);
    if (match) return template.render(match.slice(1), lang, name);
  }
  return text;
}
