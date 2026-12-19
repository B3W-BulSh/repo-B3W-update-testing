import { test } from "node:test";
import assert from "node:assert/strict";
import { facilityName, facilityAddress, placeText, unitTypeName } from "./storageNames.js";

test("facility names read naturally in English and stay as stored in Vietnamese", () => {
  assert.equal(facilityName("Kho Lê Lợi - Chi nhánh Thủ Đức", "en"), "Le Loi Storage - Thu Duc Branch");
  assert.equal(facilityName("Kho Ngô Quyền - Chi nhánh Hà Nội", "en"), "Ngo Quyen Storage - Ha Noi Branch");
  assert.equal(facilityName("Kho Lê Lợi - Chi nhánh Thủ Đức", "vi"), "Kho Lê Lợi - Chi nhánh Thủ Đức");
  assert.equal(facilityName("GoBox Central", "en"), "GoBox Central");
  assert.equal(facilityName(null, "en"), "");
});

test("city names in addresses follow the language, street names are kept", () => {
  assert.equal(facilityAddress(["01 Vo Van Ngan", "Ho Chi Minh City"], "vi"), "01 Vo Van Ngan, TP. Hồ Chí Minh");
  assert.equal(facilityAddress(["01 Vo Van Ngan", "Ho Chi Minh City"], "en"), "01 Vo Van Ngan, Ho Chi Minh City");
  assert.equal(placeText("Thu Duc City, Ho Chi Minh City", "vi"), "TP. Thủ Đức, TP. Hồ Chí Minh");
  assert.equal(placeText("TP. Thủ Đức, Hà Nội", "en"), "Thu Duc City, Ha Noi");
  assert.equal(facilityAddress(["", null, "Ha Noi"], "vi"), "Hà Nội");
});

test("unit type names use the shared dictionary in both directions", () => {
  const english = { "Kho đông lạnh Nhỏ": "Small frozen storage" };
  assert.equal(unitTypeName("Kho đông lạnh Nhỏ", "en", english), "Small frozen storage");
  assert.equal(unitTypeName("Small frozen storage", "vi", english), "Kho đông lạnh Nhỏ");
  assert.equal(unitTypeName("Kho đông lạnh Nhỏ", "vi", english), "Kho đông lạnh Nhỏ");
  assert.equal(unitTypeName("Unknown", "en", english), "Unknown");
});
