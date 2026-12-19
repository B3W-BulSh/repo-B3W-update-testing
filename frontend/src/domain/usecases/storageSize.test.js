import test from "node:test";
import assert from "node:assert/strict";
import { storageSizeCode, compactStorageType } from "./storageSize.js";
import { getSizeFilters, getSizeGuideTabs } from "../../data/homeRepository.js";
test("all screens use API sizeCode regardless of area or translated name", () => {
  const unit = { sizeCode:"medium", storageMode:"frozen", unitTypeName:"Large test name", areaM2:20, widthM:4, lengthM:5 };
  assert.equal(storageSizeCode(unit),"medium");
  assert.equal(compactStorageType(unit),"Medium Freezer Unit · 20 m²");
  assert.equal(compactStorageType(unit,"vi"),"Kho đông lạnh Vừa · 20 m²");
  assert.equal(compactStorageType({ sizeCode:"small", storageMode:"standard", areaM2:4 }),"Compact Standard Unit · 4 m²");
  assert.deepEqual(getSizeFilters([unit]).map(x=>x.id),["all","medium"]);
  assert.equal(getSizeGuideTabs([unit])[0].label,"4m × 5m (20 m²)");
  assert.equal(storageSizeCode({unitTypeName:"Small",areaM2:4}),null);
  assert.equal(compactStorageType({unitTypeName:"Legacy name"}),"Legacy name");
});
