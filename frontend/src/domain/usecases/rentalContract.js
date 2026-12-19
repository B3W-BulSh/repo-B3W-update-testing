import { rentalTermSections } from "./rentalTerms.js";
import { facilityAddress, facilityName, placeText, unitTypeName } from "./storageNames.js";
import { customerEnglish } from "../../locales/customerEnglish.js";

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

export function buildRentalContract({ rental, customer, approved, en, signer = CONTRACT_SIGNER, sections }) {
  const t = (vi, eng) => (en ? eng : vi);
  const money = value => Number(value).toLocaleString(en ? "en-US" : "vi-VN") + t(" đồng", " VND");
  const r = rental || {};
  const c = customer || {};
  const start = formatContractDate(r.startDate);
  const end = formatContractDate(r.endDate);
  const issued = r.preview ? null : r.signedDate ?? r.startDate;
  const [yyyy, mm, dd] = /^\d{4}-\d{2}-\d{2}/.test(issued || "") ? issued.slice(0, 10).split("-") : [];
  const dateText = dd
    ? t(`ngày ${dd} tháng ${mm} năm ${yyyy}`, `${dd}/${mm}/${yyyy}`)
    : DASH;
  const lang = en ? "en" : "vi";
  const address = facilityAddress([r.facilityAddress, r.facilityCity], lang);
  const facility = facilityName(r.facilityName, lang);

  const lesseeRows = [
    [t("Họ và tên", "Full name"), c.fullName || DASH],
    ["Email", c.email],
    [t("Điện thoại", "Phone"), c.phoneNumber],
    // The lessee's own declaration: printed exactly as entered, never translated.
    [t("Địa chỉ liên hệ", "Contact address"), c.address],
  ].filter(([, value], index) => index === 0 || value);

  const unitLine = [r.unitCode];
  if (r.floorLabel) unitLine.push(t(`tầng ${r.floorLabel}`, `floor ${r.floorLabel}`));
  if (r.zoneLabel) unitLine.push(t(`khu ${r.zoneLabel}`, `zone ${r.zoneLabel}`));
  const typeParts = [unitTypeName(r.unitTypeName, lang, customerEnglish)];
  if (r.dimensions) typeParts.push(t(`kích thước ${r.dimensions}`, `dimensions ${r.dimensions}`));
  if (r.areaM2 != null) typeParts.push(t(`diện tích ${r.areaM2} m²`, `area ${r.areaM2} m²`));
  if (r.volumeM3 != null) typeParts.push(t(`thể tích ${r.volumeM3} m³`, `volume ${r.volumeM3} m³`));

  const articleTitle = (n, title) => t(`Điều ${n}. ${title}`, `Article ${n}. ${title}`);
  const numbered = lines => lines.map((line, i) => `${i + 1}. ${line}`);
  const terms = sections ?? rentalTermSections(t, money, []);
  const pricing = r.prices;
  const planNames = { BASIC: "Basic", ADVANCED: "Advanced", PREMIUM: "Premium" };
  const plan = r.selectedPlan;
  const articles = [
    {
      title: t("Thông tin ô kho cho thuê", "Rented storage unit"),
      paragraphs: numbered([
        `${t("Cơ sở", "Facility")}: ${[facility, address].filter(Boolean).join(" – ")}`,
        `${t("Mã ô kho", "Unit code")}: ${unitLine.join("; ")}`,
        `${t("Loại kho", "Unit type")}: ${typeParts.filter(Boolean).join("; ")}`,
      ]),
    },
    {
      title: t("Giá thuê và tiền cọc", "Rent and deposit"),
      paragraphs: numbered([
        `${t("Giá thuê", "Rent")}: ${money(r.monthlyRate)}${t("/tháng", "/month")}`,
        `${t("Tiền cọc ban đầu", "Original deposit")}: ${money(r.depositSnapshot)}`,
        ...(pricing ? [
          `${t("Thanh toán kỳ đầu", "First payment")}: ${money(pricing.firstPayment)}`,
          `${t("Phí chậm trả tiền thuê tại thời điểm báo giá", "Late rent fee at quotation")}: ${money(pricing.dailyLateFee)}${t("/ngày", "/day")}`,
        ] : []),
        ...(plan ? [
          `${t("Gói bảo hiểm đã chọn", "Selected protection plan")}: ${en ? planNames[plan.code] ?? plan.label : plan.label} · ${t("Phí cả kỳ", "Term premium")}: ${money(pricing.premium)}`,
          `${t("Giá trị khai báo", "Declared value")}: ${money(r.declaredValue)} · ${t("Hạn mức áp dụng", "Coverage cap")}: ${money(Math.min(plan.limit, r.declaredValue))}`,
        ] : []),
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
    place: r.facilityCity ? `${placeText(r.facilityCity, lang)}, ${dateText}` : dateText,
    number: r.preview ? t("BẢN XEM TRƯỚC · Chờ thanh toán", "PREVIEW · Awaiting payment") : t(`Số: ${r.agreementNo}`, `No.: ${r.agreementNo}`),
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
        [t("Tên tổ chức", "Organisation"), signer.organisation ?? "GoBox Self Storage"],
        [t("Cơ sở cho thuê", "Facility"), facility],
        [t("Địa chỉ", "Address"), address],
        [t("Người đại diện", "Representative"),
          `${signer.name} – ${t("Chức vụ", "Position")}: ${t(signer.roleVi, signer.roleEn)}`],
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
        note: r.preview ? t("(Chưa xác nhận)", "(Not yet confirmed)") : t("(Xác nhận điện tử khi đặt kho)", "(Electronically confirmed when booking)"),
        name: c.fullName || DASH,
      },
      lessor: {
        heading: t("BÊN CHO THUÊ", "THE LESSOR"),
        note: t("(Ký, ghi rõ họ tên, chức vụ và đóng dấu)", "(Signature, full name, position and seal)"),
        approved: !!approved,
        name: approved ? signer.name : null,
        role: approved ? t(signer.roleVi, signer.roleEn) : null,
        pendingText: approved ? null : t("Chờ thanh toán", "Awaiting payment"),
      },
    },
  };
}

export function reviewedPrices(quote) {
  return { monthlyRate: quote.baseMonthlyRate, deposit: quote.depositAmount, premium: quote.insuranceAmount,
    dailyLateFee: quote.dailyLateFee, firstPayment: quote.firstPaymentAmount };
}

// Match DateOnly.AddMonths, including the last day of short months.
export function contractEndDate(start, months) {
  const [year, month, day] = start.split("-").map(Number);
  const last = new Date(Date.UTC(year, month + Number(months), 0));
  last.setUTCDate(Math.min(day, last.getUTCDate()));
  return last.toISOString().slice(0, 10);
}

export function buildContractPreview({ facility, type, size, contact, start, months, plans, planCode, declaredValue, quote }, en) {
  const prices = reviewedPrices(quote);
  const selected = plans.find(p => p.code === planCode);
  const money = n => n.toLocaleString(en ? "en-US" : "vi-VN") + (en ? " VND" : " đồng");
  return buildRentalContract({
    rental: {
      preview: true, startDate: start, endDate: contractEndDate(start, months), prices,
      monthlyRate: prices.monthlyRate, depositSnapshot: prices.deposit,
      unitCode: en ? "Assigned at reservation" : "Chờ phân bổ khi tạo đơn",
      facilityName: facility.name, facilityAddress: facility.address, facilityCity: facility.city,
      unitTypeName: type.name ?? size?.name, dimensions: size?.dimensions, areaM2: type.areaM2, volumeM3: type.volumeM3,
      selectedPlan: selected && {code: selected.code, label: selected.vi, limit: selected.limit}, declaredValue,
    },
    customer: contact, approved: false, en,
    sections: rentalTermSections((vi, english) => en ? english : vi, money, plans),
  });
}

// Do not merge live profile, balance, renewal or unit fields into signed copies.
export function buildStoredContract(detail, approved, en) {
  const snapshot = detail.contractSnapshot;
  if (snapshot == null) {
    const signedDate = detail.signedAt ? new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Asia/Ho_Chi_Minh",
    }).format(new Date(detail.signedAt)) : "";
    const model = buildRentalContract({
      rental: { agreementNo: detail.agreementNo, signedDate },
      customer: {}, approved, en, sections: [],
    });
    model.bases = [];
    model.intro = en
      ? "Historical record only. The original terms and party details were not archived. Current terms do not apply retroactively."
      : "Bản tra cứu hợp đồng cũ. Chưa có bản lưu điều khoản và thông tin các bên tại thời điểm ký. Không áp dụng hồi tố điều khoản hiện tại.";
    model.lessor.rows = [];
    model.lessee.rows = [];
    model.agreementLine = "";
    model.articles = [{
      title: en ? "Original deposit" : "Tiền cọc ban đầu",
      paragraphs: [detail.depositSnapshot == null ? DASH :
        Number(detail.depositSnapshot).toLocaleString(en ? "en-US" : "vi-VN") + (en ? " VND" : " đồng")],
    }];
    model.signatures.lessee.note = "";
    model.signatures.lessor.name = DASH;
    model.signatures.lessor.role = "";
    return model;
  }
  const sections = snapshot.terms?.text?.[en ? "en" : "vi"];
  if (snapshot.schema !== 1 || !Array.isArray(sections) || !snapshot.rental ||
      !snapshot.customer || !snapshot.lessor || !snapshot.signedDate) return null;
  return buildRentalContract({
    rental: { ...snapshot.rental, signedDate: snapshot.signedDate,
      prices: snapshot.terms.prices, declaredValue: snapshot.terms.declaredValue,
      selectedPlan: snapshot.terms.prices && snapshot.terms.plans?.find(p => p.code === snapshot.terms.planCode) },
    customer: snapshot.customer, signer: snapshot.lessor, approved, en,
    sections: sections.map(section => {
      if (section.key !== "protection" || !snapshot.terms.plans?.length) return section;
      const money = n => n.toLocaleString(en ? "en-US" : "vi-VN") + (en ? " VND" : " đồng");
      const names = { BASIC: "Basic", ADVANCED: "Advanced", PREMIUM: "Premium" };
      const prices = snapshot.terms.plans.map(p =>
        (en ? names[p.code] ?? p.label : p.label) + " · " + money(p.fee) +
        (en ? "/month · up to " : "/tháng · tối đa ") + money(p.limit));
      return { ...section, paragraphs: [section.paragraphs[0], ...prices, ...section.paragraphs.slice(1)] };
    }),
  });
}
