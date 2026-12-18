import test from "node:test";
import assert from "node:assert/strict";
import { buildRentalContract, formatContractDate, CONTRACT_SIGNER } from "./rentalContract.js";
import { rentalTermSections } from "./rentalTerms.js";

const rental = {
  agreementId: 7, agreementNo: "AGR-2026-0007", facilityName: "GoBox Quận 1", facilityAddress: "12 Nguyễn Huệ",
  facilityCity: "TP. Hồ Chí Minh", unitCode: "A-101", floorLabel: "2", zoneLabel: "B", unitTypeName: "Kho tiêu chuẩn",
  dimensions: "2 x 3 x 2.5", areaM2: 6, volumeM3: 15, startDate: "2026-12-01", endDate: "2027-03-01",
  monthlyRate: 1500000, depositBalance: 1500000, checkedInAt: null,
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
