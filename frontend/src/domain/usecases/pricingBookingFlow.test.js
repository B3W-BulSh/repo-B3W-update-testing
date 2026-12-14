import { test } from "node:test";
import assert from "node:assert/strict";
import {
  BOOKING_DRAFT_STORAGE_KEY,
  DEFAULT_PRICING_FILTERS,
  PENDING_BOOKING_STORAGE_KEY,
  buildArrivalTimeOptions,
  buildBookingSelectionPath,
  buildPricingReturnPath,
  classifyPaymentOutcome,
  clearBookingSessionData,
  countActivePricingFilters,
  getActivePendingReservation,
  getAppliedFilterTags,
  hasCompleteRentalPeriod,
  parseBookingSelectionFromParams,
  parsePricingFiltersFromParams,
  partitionGoodsForStorageMode,
  readScopedStorage,
  resolveEffectiveArrivalTime,
  writePricingFiltersToParams,
  writeScopedStorage,
} from "./pricingBookingFlow.js";

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test("pricing filter badge count and tags ignore default values and reflect non-default conditions", () => {
  assert.equal(countActivePricingFilters(DEFAULT_PRICING_FILTERS), 0);
  assert.deepEqual(getAppliedFilterTags(DEFAULT_PRICING_FILTERS, [], "vi"), []);

  const applied = { facilityId: "2", startDate: "2026-12-20", durationMonths: "3", onlyAvailable: true };
  assert.equal(countActivePricingFilters(applied), 4);
  assert.equal(hasCompleteRentalPeriod(applied), true);
  assert.equal(hasCompleteRentalPeriod({ ...applied, durationMonths: "" }), false);

  const tags = getAppliedFilterTags(applied, [{ id: 2, name: "Gobox 2" }], "vi");
  assert.deepEqual(tags.map((t) => t.key), ["facilityId", "startDate", "durationMonths", "onlyAvailable"]);
  assert.equal(tags[0].label, "Gobox 2");
  assert.deepEqual(tags[0].removePatch, { facilityId: "all" });
  assert.deepEqual(tags[3].removePatch, { onlyAvailable: false });
});

test("pricing filter URL serialization round-trips cleanly and drops defaults", () => {
  const applied = { facilityId: "1", minAreaM2: "10", startDate: "2026-12-25", durationMonths: "6", onlyAvailable: true };
  const params = writePricingFiltersToParams(new URLSearchParams("foo=bar"), applied, "frozen");
  assert.equal(params.get("foo"), "bar");
  assert.equal(params.get("facilityId"), "1");
  assert.equal(params.get("minSize"), "10");
  assert.equal(params.get("startDate"), "2026-12-25");
  assert.equal(params.get("months"), "6");
  assert.equal(params.get("available"), "true");
  assert.equal(params.get("mode"), "frozen");

  const parsed = parsePricingFiltersFromParams(params);
  assert.deepEqual(parsed.filters, applied);
  assert.equal(parsed.mode, "frozen");

  const standard = writePricingFiltersToParams(params, DEFAULT_PRICING_FILTERS, "standard");
  assert.equal(parsePricingFiltersFromParams(standard).mode, "standard");
  const resetParams = writePricingFiltersToParams(params, DEFAULT_PRICING_FILTERS, "all");
  assert.equal(parsePricingFiltersFromParams(resetParams).mode, "all");
  assert.equal(resetParams.toString(), "foo=bar");
  assert.equal(buildPricingReturnPath(DEFAULT_PRICING_FILTERS), "/storage");
});

test("booking selection URL builder validates IDs and never leaks PII", () => {
  const target = buildBookingSelectionPath({ facilityId: 1, unitTypeId: 3, startDate: "2026-12-20", durationMonths: 6 });
  assert.equal(target, "/customer/booking?step=details&facilityId=1&unitTypeId=3&startDate=2026-12-20&months=6");

  const parsed = parseBookingSelectionFromParams(new URLSearchParams(target.split("?")[1]));
  assert.deepEqual(parsed, { facilityId: 1, unitTypeId: 3, step: "details", startDate: "2026-12-20", durationMonths: "6" });

  assert.equal(buildBookingSelectionPath({ facilityId: "all", unitTypeId: 3 }), null);
  assert.equal(buildBookingSelectionPath({ facilityId: -1, unitTypeId: 3 }), null);
  assert.equal(parseBookingSelectionFromParams(new URLSearchParams("step=service")), null);
  assert.equal(parseBookingSelectionFromParams(new URLSearchParams("step=details&facilityId=1")), null);
});

test("partitionGoodsForStorageMode separates frozen-only goods when switching to standard storage", () => {
  const result = partitionGoodsForStorageMode(["food", "furniture", "documents"], "standard");
  assert.deepEqual(result.kept, ["furniture", "documents"]);
  assert.deepEqual(result.incompatible, ["food"]);

  const frozenResult = partitionGoodsForStorageMode(["food", "furniture"], "frozen");
  assert.deepEqual(frozenResult.kept, ["food", "furniture"]);
  assert.deepEqual(frozenResult.incompatible, []);
});

test("scoped draft and pending reservation storage isolate accounts, respect expiry, and clear on logout", () => {
  const store = memoryStorage();
  writeScopedStorage(BOOKING_DRAFT_STORAGE_KEY, 10, { goodsCategories: ["furniture"] }, store);
  assert.equal(readScopedStorage(BOOKING_DRAFT_STORAGE_KEY, 10, store)?.goodsCategories[0], "furniture");
  // Different user must never see previous user's draft and clears it
  assert.equal(readScopedStorage(BOOKING_DRAFT_STORAGE_KEY, 20, store), null);
  assert.equal(readScopedStorage(BOOKING_DRAFT_STORAGE_KEY, 10, store), null);

  const future = Date.now() + 300_000;
  writeScopedStorage(
    PENDING_BOOKING_STORAGE_KEY,
    10,
    { bookingKey: "k1", idempotencyKey: "idem-1", reservation: { reservationId: 99, holdUntil: new Date(future).toISOString() }, order: { expiresAt: future } },
    store
  );
  assert.equal(getActivePendingReservation(10, "k1", Date.now(), store)?.reservation.reservationId, 99);
  assert.equal(getActivePendingReservation(10, "k2", Date.now(), store), null);
  assert.equal(getActivePendingReservation(10, "k1", future + 1000, store), null);

  writeScopedStorage(BOOKING_DRAFT_STORAGE_KEY, 10, { goodsCategories: ["documents"] }, store);
  clearBookingSessionData(store);
  assert.equal(readScopedStorage(BOOKING_DRAFT_STORAGE_KEY, 10, store), null);
});

test("classifyPaymentOutcome relies on backend status and separates succeeded, reconciliation, failed, cancelled, expired, and pending", () => {
  assert.equal(classifyPaymentOutcome({ paymentStatus: "succeeded" }, 100), "succeeded");
  assert.equal(classifyPaymentOutcome({ paymentStatus: "paid" }, 0), "succeeded");
  assert.equal(classifyPaymentOutcome({ paymentStatus: "succeeded", requiresReconciliation: true }, 100), "reconciliation");
  assert.equal(classifyPaymentOutcome({ paymentStatus: "failed" }, 100), "failed");
  assert.equal(classifyPaymentOutcome({ reservationStatus: "cancelled" }, 100), "cancelled");
  assert.equal(classifyPaymentOutcome({ reservationStatus: "expired" }, 100), "expired");
  assert.equal(classifyPaymentOutcome({ paymentStatus: "pending" }, 0), "expired");
  assert.equal(classifyPaymentOutcome({ paymentStatus: "pending" }, 120), "pending");
});

test("booking accepts only 1, 3, 6 and 12 months", async () => {
  const {parseDurationMonths,PRICING_DURATION_OPTIONS} = await import("./pricingBookingFlow.js");
  assert.deepEqual(PRICING_DURATION_OPTIONS.map(o=>[o.months,o.percent]),[[1,0],[3,5],[6,10],[12,15]]);
  for (const n of [2,4,5,7,8,9,10,11]) assert.equal(parseDurationMonths(n),"");
});

test("buildArrivalTimeOptions and resolveEffectiveArrivalTime clamp out-of-hours slots to facility hours", () => {
  assert.deepEqual(buildArrivalTimeOptions("08:00:00", "12:00:00"), ["08:00", "09:00", "10:00", "11:00"]);
  assert.deepEqual(buildArrivalTimeOptions(null, null).slice(0, 3), ["07:00", "08:00", "09:00"]);
  assert.equal(buildArrivalTimeOptions(null, null).at(-1), "20:00");

  assert.equal(resolveEffectiveArrivalTime("14:00", "08:00", "20:00"), "14:00");
  assert.equal(resolveEffectiveArrivalTime("07:00", "08:00", "20:00"), "09:00");
  assert.equal(resolveEffectiveArrivalTime("20:00", "08:00", "19:00"), "09:00");
  assert.equal(resolveEffectiveArrivalTime("07:00", "10:00", "18:00"), "10:00");
});

