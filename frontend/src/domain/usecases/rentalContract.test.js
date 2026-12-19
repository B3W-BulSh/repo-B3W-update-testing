import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildContractPreview, contractEndDate, reviewedPrices, buildStoredContract, buildRentalContract, formatContractDate, CONTRACT_SIGNER } from "./rentalContract.js";
import { TERMS_VERSION, rentalTermSections } from "./rentalTerms.js";

const rental = {
  agreementId: 7, agreementNo: "AGR-2026-0007", facilityName: "GoBox Quận 1", facilityAddress: "12 Nguyễn Huệ",
  facilityCity: "TP. Hồ Chí Minh", unitCode: "A-101", floorLabel: "2", zoneLabel: "B", unitTypeName: "Kho tiêu chuẩn",
  dimensions: "2 x 3 x 2.5", areaM2: 6, volumeM3: 15, startDate: "2026-12-01", endDate: "2027-03-01",
  monthlyRate: 1500000, depositSnapshot: 1500000, depositBalance: 1500000, checkedInAt: null,
};
const customer = {
  fullName: "Trần Văn A", email: "a@example.test", phoneNumber: "0900000000", address: "1 Lê Lợi",
  identityNumber: "079200001234", taxId: "0312345678",
};
const build = (extra = {}) => buildRentalContract({ rental, customer, approved: true, en: false, ...extra });

test("approved contract shows the lessor signer and no pending text", () => {
  const { lessor } = build().signatures;
  assert.equal(lessor.approved, true);
  assert.equal(lessor.name, "Nguyễn Ngọc Thạch");
  assert.equal(lessor.name, CONTRACT_SIGNER.name);
  assert.equal(lessor.pendingText, null);
});

test("unapproved contract has no signer and shows the pending text", () => {
  const vi = build({ approved: false }).signatures.lessor;
  assert.equal(vi.approved, false);
  assert.equal(vi.name, null);
  assert.equal(vi.pendingText, "Chờ thanh toán");
  assert.equal(build({ approved: false, en: true }).signatures.lessor.pendingText, "Awaiting payment");
});

test("number and lessee rows use real data and never include identity or tax data", () => {
  const model = build();
  assert.ok(model.number.includes("AGR-2026-0007"));
  assert.ok(model.lessee.rows.some(([, value]) => value === "Trần Văn A"));
  const json = JSON.stringify(model);
  assert.equal(json.includes("079200001234"), false);
  assert.equal(json.includes("0312345678"), false);
});

test("formatContractDate does not shift the date", () => {
  assert.equal(formatContractDate("2026-12-01"), "01/12/2026");
  assert.equal(formatContractDate(null), "—");
  assert.equal(formatContractDate(""), "—");
});

test("optional unit attributes appear only when present", () => {
  const full = build().articles[0].paragraphs.join(" ");
  assert.match(full, /tầng 2/);
  assert.match(full, /m²/);
  const bare = buildRentalContract({ rental: { ...rental, floorLabel: null, zoneLabel: null, areaM2: null, volumeM3: null }, customer, approved: true, en: false })
    .articles[0].paragraphs.join(" ");
  assert.equal(bare.includes("tầng"), false);
  assert.equal(bare.includes("m²"), false);
  assert.equal(bare.includes("m³"), false);
});

test("term articles come from the shared term sections", () => {
  const model = build();
  const money = v => `${v}`;
  const sections = rentalTermSections((vi) => vi, money, []);
  assert.equal(model.articles.length, 3 + sections.length + 1);
  sections.forEach((section, i) => assert.ok(model.articles[3 + i].title.endsWith(section.title)));
  assert.ok(model.articles[0].title.startsWith("Điều 1."));
});

test("english model uses english title and omits missing city prefix", () => {
  assert.equal(build({ en: true }).title, "STORAGE UNIT RENTAL AGREEMENT");
  assert.equal(build({ en: true }).articles[0].title.startsWith("Article 1."), true);
  const noCity = buildRentalContract({ rental: { ...rental, facilityCity: null }, customer, approved: true, en: false });
  assert.equal(noCity.place, "ngày 01 tháng 12 năm 2026");
  assert.equal(build().place, "TP. Hồ Chí Minh, ngày 01 tháng 12 năm 2026");
});

for (const en of [false, true]) {
  test(`lessee contact address is printed exactly as entered (${en ? "EN" : "VI"})`, () => {
    for (const address of ["12 Ngõ 5, Ha Noi", "Số 3 Hà Nội", "01 Vo Van Ngan, Ho Chi Minh City"]) {
      const model = buildRentalContract({ rental, customer: { ...customer, address }, approved: true, en });
      const row = model.lessee.rows.find(([label]) => label === (en ? "Contact address" : "Địa chỉ liên hệ"));
      assert.equal(row?.[1], address);
    }
  });
}

for (const en of [false, true]) {
  test(`article 10 matches the move-out terms shown at booking (${en ? "EN" : "VI"})`, () => {
    const sections = rentalTermSections((vi, english) => en ? english : vi, String);
    const terms = sections.find(section => section.key === "moveout");
    const { articles } = build({ en });
    assert.equal(articles.length, 14);
    const settlement = articles[9];
    assert.equal(settlement.title, (en ? "Article 10. " : "Điều 10. ") + terms.title);
    assert.deepEqual(settlement.paragraphs, terms.paragraphs.map((text, i) => `${i + 1}. ${text}`));
    const body = settlement.paragraphs.join(" ");
    assert.match(body, en ? /normal wear and tear/ : /hao mòn tự nhiên/);
    assert.match(body, en ? /within 7 days of GoBox issuing/ : /07 ngày kể từ ngày GoBox phát hành/);
    assert.match(body, en ? /dispute the inspection/ : /khiếu nại/);
    assert.match(body, en ? /bring a civil claim/ : /khởi kiện tại Tòa án có thẩm quyền/);
  });
}

test("server archive matches the bilingual booking text and release", () => {
  const template = JSON.parse(readFileSync(new URL("../../../../backend/SelfStorageSystem.Infrastructure/Services/RentalTerms.json", import.meta.url), "utf8"));
  assert.equal(template.version, TERMS_VERSION);
  assert.deepEqual(template.vi, rentalTermSections(vi => vi));
  assert.deepEqual(template.en, rentalTermSections((_, en) => en));
});

test("reprinting uses the archived parties, date, deposit, unit and clauses", () => {
  const vi = rentalTermSections(v => v);
  vi[6].paragraphs = ["Điều khoản cũ"];
  const contractSnapshot = { schema: 1, signedDate: "2026-11-24", customer: {fullName: "Tên cũ"},
    rental, lessor: CONTRACT_SIGNER, terms: {text: {vi}} };
  const copy = buildStoredContract({contractSnapshot, depositBalance: -500000, unitCode: "NEW", fullName: "Tên mới"}, true, false);
  assert.equal(copy.articles.length, 14);
  assert.deepEqual(copy.articles[9].paragraphs, ["1. Điều khoản cũ"]);
  assert.match(copy.place, /ngày 24 tháng 11/);
  assert.match(copy.articles[1].paragraphs[1], /1.500.000/);
  assert.equal(copy.signatures.lessee.name, "Tên cũ");
  assert.doesNotMatch(JSON.stringify(copy), /NEW|Tên mới|07 ngày/);
  assert.equal(buildStoredContract({contractSnapshot: {schema: 2}}, true, true), null);
});

test("historical copies never borrow current terms or the live balance", () => {
  const copy = buildStoredContract({agreementNo: "AGR-H", depositSnapshot: 1500000, depositBalance: -500000}, true, false);
  assert.match(copy.intro, /Bản tra cứu/);
  assert.doesNotMatch(JSON.stringify(copy), /07 ngày|500.000 đồng dư nợ|-500/);
  assert.equal(copy.articles.length, 1);
});

test("preview follows DateOnly.AddMonths across short months", () => {
  assert.equal(contractEndDate("2028-01-31", 1), "2028-02-29");
  assert.equal(contractEndDate("2026-12-31", 2), "2027-02-28");
});

for (const en of [false, true]) {
  test(`unsealed preview and signed agreement share prices, plan and terms (${en ? "EN" : "VI"})`, () => {
    const quote = {baseMonthlyRate: 1500000, depositAmount: 1500000, dailyLateFee: 50000,
      insuranceAmount: 90000, firstPaymentAmount: 3090000};
    const plans = [{code:"BASIC", vi:"Cơ bản", en:"Basic", fee:30000, limit:5000000}];
    const preview = buildContractPreview({facility:{name:"GoBox"}, type:{name:"A"}, contact:customer,
      start:rental.startDate, months:3, plans, planCode:"BASIC", declaredValue:2000000, quote}, en);
    const signed = buildStoredContract({contractSnapshot:{schema:1, signedDate:"2026-11-28",
      rental, customer, lessor:CONTRACT_SIGNER, terms:{prices:reviewedPrices(quote), planCode:"BASIC",
      declaredValue:2000000, plans:[{...plans[0], label:"Cơ bản"}],
      text:{vi:rentalTermSections(v=>v), en:rentalTermSections((_,e)=>e)}}}}, true, en);
    assert.deepEqual(preview.articles.slice(1), signed.articles.slice(1));
    assert.equal(preview.signatures.lessor.approved, false);
    assert.equal(preview.signatures.lessor.name, null);
    assert.equal(signed.signatures.lessor.approved, true);
    assert.match(preview.articles[1].paragraphs.join(" "), en ? /50,000 VND/ : /50.000 đồng/);
    assert.doesNotMatch(JSON.stringify(preview), /079200001234|0312345678/);
  });
}
