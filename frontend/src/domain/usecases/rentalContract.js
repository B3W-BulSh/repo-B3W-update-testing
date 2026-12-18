import { rentalTermSections } from "./rentalTerms.js";

export const CONTRACT_SIGNER = {
  name: "Nguyễn Ngọc Thạch",
  roleVi: "Đại diện Bên cho thuê",
  roleEn: "Lessor representative",
};

const DASH = "—";

export function formatContractDate(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || "");
  return match ? `${match[3]}/${match[2]}/${match[1]}` : DASH;
}

export function buildRentalContract({ rental, customer, approved, en }) {
  const t = (vi, eng) => (en ? eng : vi);
  const money = value => Number(value).toLocaleString(en ? "en-US" : "vi-VN") + t(" đồng", " VND");
  const r = rental || {};
  const c = customer || {};
  const start = formatContractDate(r.startDate);
  const end = formatContractDate(r.endDate);
  const [yyyy, mm, dd] = /^\d{4}-\d{2}-\d{2}/.test(r.startDate || "") ? r.startDate.slice(0, 10).split("-") : [];
  const dateText = dd
    ? t(`ngày ${dd} tháng ${mm} năm ${yyyy}`, `${dd}/${mm}/${yyyy}`)
    : DASH;
  const address = [r.facilityAddress, r.facilityCity].filter(Boolean).join(", ");

  const lesseeRows = [
    [t("Họ và tên", "Full name"), c.fullName || DASH],
    ["Email", c.email],
    [t("Điện thoại", "Phone"), c.phoneNumber],
    [t("Địa chỉ liên hệ", "Contact address"), c.address],
  ].filter(([, value], index) => index === 0 || value);

  const unitLine = [r.unitCode];
  if (r.floorLabel) unitLine.push(t(`tầng ${r.floorLabel}`, `floor ${r.floorLabel}`));
  if (r.zoneLabel) unitLine.push(t(`khu ${r.zoneLabel}`, `zone ${r.zoneLabel}`));
  const typeParts = [r.unitTypeName];
  if (r.dimensions) typeParts.push(t(`kích thước ${r.dimensions}`, `dimensions ${r.dimensions}`));
  if (r.areaM2 != null) typeParts.push(t(`diện tích ${r.areaM2} m²`, `area ${r.areaM2} m²`));
  if (r.volumeM3 != null) typeParts.push(t(`thể tích ${r.volumeM3} m³`, `volume ${r.volumeM3} m³`));

  const articleTitle = (n, title) => t(`Điều ${n}. ${title}`, `Article ${n}. ${title}`);
  const numbered = lines => lines.map((line, i) => `${i + 1}. ${line}`);
  const terms = rentalTermSections(t, money, []);
  const articles = [
    {
      title: t("Thông tin ô kho cho thuê", "Rented storage unit"),
      paragraphs: numbered([
        `${t("Cơ sở", "Facility")}: ${[r.facilityName, address].filter(Boolean).join(" – ")}`,
        `${t("Mã ô kho", "Unit code")}: ${unitLine.join("; ")}`,
        `${t("Loại kho", "Unit type")}: ${typeParts.filter(Boolean).join("; ")}`,
      ]),
    },
    {
      title: t("Giá thuê và tiền cọc", "Rent and deposit"),
      paragraphs: numbered([
        `${t("Giá thuê", "Rent")}: ${money(r.monthlyRate)}${t("/tháng", "/month")}`,
        `${t("Số dư tiền cọc", "Deposit balance")}: ${money(r.depositBalance)}`,
        t("Giá thuê chưa gồm phí bảo hiểm hàng hóa và các khoản phí phát sinh đã được duyệt; các khoản này được ghi trên hóa đơn.",
          "The rent excludes goods protection fees and approved additional charges; these are itemised on the invoice."),
      ]),
    },
    {
      title: t("Thời hạn thuê và bàn giao", "Term and handover"),
      paragraphs: numbered([
        t(`Từ ngày ${start} đến hết ngày ${end}.`, `From ${start} until the end of ${end}.`),
        r.checkedInAt
          ? t(`Ô kho đã được bàn giao ngày ${formatContractDate(r.checkedInAt)}.`, `The unit was handed over on ${formatContractDate(r.checkedInAt)}.`)
          : t("Ô kho được bàn giao tại cơ sở sau khi đối chiếu giấy tờ tùy thân và biên bản hiện trạng.",
            "The unit is handed over at the facility after identity and condition report checks."),
      ]),
    },
    ...terms.map(section => ({ title: section.title, paragraphs: numbered(section.paragraphs) })),
    {
      title: t("Hiệu lực của hợp đồng", "Effect of the agreement"),
      paragraphs: numbered([
        t(`Hợp đồng có hiệu lực từ ngày ${start}.`, `This agreement takes effect on ${start}.`),
        t("Hợp đồng được lập dưới dạng điện tử. Bên thuê xác nhận bằng việc đồng ý điều khoản thuê kho và thanh toán đơn đặt kho; Bên cho thuê duyệt bằng chữ ký và dấu dưới đây.",
          "This agreement is made electronically. The lessee confirms it by accepting the rental terms and paying the booking; the lessor approves it with the signature and seal below."),
        t("Các sửa đổi, gia hạn được ghi nhận trên hệ thống GoBox và là phần không tách rời của hợp đồng.",
          "Amendments and renewals are recorded in the GoBox system and form an integral part of this agreement."),
      ]),
    },
  ].map((article, i) => ({ ...article, title: articleTitle(i + 1, article.title) }));

  return {
    nationalHeader: [
      t("CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM", "SOCIALIST REPUBLIC OF VIETNAM"),
      t("Độc lập - Tự do - Hạnh phúc", "Independence - Freedom - Happiness"),
    ],
    place: r.facilityCity ? `${r.facilityCity}, ${dateText}` : dateText,
    number: t(`Số: ${r.agreementNo}`, `No.: ${r.agreementNo}`),
    title: t("HỢP ĐỒNG THUÊ KHO", "STORAGE UNIT RENTAL AGREEMENT"),
    bases: [
      t("Căn cứ Bộ luật Dân sự ngày 24 tháng 11 năm 2015;", "Pursuant to the Civil Code dated 24 November 2015;"),
      t("Căn cứ Điều khoản thuê kho và xử lý tài sản của GoBox đã được Bên thuê đồng ý khi đặt kho;",
        "Pursuant to the GoBox rental and property handling terms accepted by the lessee when booking;"),
      t("Căn cứ nhu cầu và khả năng của hai bên.", "Pursuant to the needs and capacity of both parties."),
    ],
    intro: t("Hai bên chúng tôi gồm:", "The parties are:"),
    lessor: {
      heading: t("I. BÊN CHO THUÊ (sau đây gọi tắt là Bên cho thuê):", "I. THE LESSOR (hereinafter the Lessor):"),
      rows: [
        [t("Tên tổ chức", "Organisation"), "GoBox Self Storage"],
        [t("Cơ sở cho thuê", "Facility"), r.facilityName],
        [t("Địa chỉ", "Address"), address],
        [t("Người đại diện", "Representative"),
          `${CONTRACT_SIGNER.name} – ${t("Chức vụ", "Position")}: ${t(CONTRACT_SIGNER.roleVi, CONTRACT_SIGNER.roleEn)}`],
      ],
    },
    lessee: {
      heading: t("II. BÊN THUÊ (sau đây gọi tắt là Bên thuê):", "II. THE LESSEE (hereinafter the Lessee):"),
      rows: lesseeRows,
    },
    agreementLine: t("Hai bên thống nhất ký kết hợp đồng thuê kho với các nội dung sau đây:",
      "The parties agree to enter into this storage unit rental agreement on the following terms:"),
    articles,
    signatures: {
      lessee: {
        heading: t("BÊN THUÊ", "THE LESSEE"),
        note: t("(Xác nhận điện tử khi đặt kho)", "(Electronically confirmed when booking)"),
        name: c.fullName || DASH,
      },
      lessor: {
        heading: t("BÊN CHO THUÊ", "THE LESSOR"),
        note: t("(Ký, ghi rõ họ tên, chức vụ và đóng dấu)", "(Signature, full name, position and seal)"),
        approved: !!approved,
        name: approved ? CONTRACT_SIGNER.name : null,
        role: approved ? t(CONTRACT_SIGNER.roleVi, CONTRACT_SIGNER.roleEn) : null,
        pendingText: approved ? null : t("Chờ thanh toán", "Awaiting payment"),
      },
    },
  };
}
