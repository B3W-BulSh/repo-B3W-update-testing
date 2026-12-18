import test from "node:test";
import assert from "node:assert/strict";
import { rentalTermSections } from "./rentalTerms.js";

const t = (vi) => vi;
const money = v => `${v} đồng`;

test("rentalTermSections returns the ten sections in order", () => {
  const sections = rentalTermSections(t, money, []);
  assert.deepEqual(sections.map(s => s.key), ["payment", "cancellation", "checkin", "during", "protection", "renewal", "moveout", "overdue", "refunds", "commitment"]);
  for (const s of sections) {
    assert.ok(s.title);
    assert.ok(s.paragraphs.length >= 2);
  }
});

test("protection section lists plans only when plans are provided", () => {
  const plans = [{ vi: "Cơ bản", en: "Basic", fee: 10000, limit: 5000000 }];
  const withPlans = rentalTermSections(t, money, plans).find(s => s.key === "protection");
  const without = rentalTermSections(t, money, []).find(s => s.key === "protection");
  const defaulted = rentalTermSections(t, money).find(s => s.key === "protection");
  assert.equal(withPlans.paragraphs.length, without.paragraphs.length + 1);
  assert.equal(withPlans.paragraphs.filter(p => p.includes("Cơ bản")).length, 1);
  assert.equal(without.paragraphs.some(p => p.includes("Cơ bản")), false);
  assert.equal(defaulted.paragraphs.length, without.paragraphs.length);
});
