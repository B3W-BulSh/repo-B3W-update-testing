import test from "node:test";
import assert from "node:assert/strict";
import {
  RESERVATION_STATUS_OPTIONS,
  buildReservationQuery,
  holdMinutesLeft,
  reservationPaymentSummary,
  reservationStatusLabel,
  reservationStatusTone,
} from "./managerReservations.js";

test("#62: status labels and tones, case and spaces ignored, unknown status shown as is", () => {
  assert.equal(reservationStatusLabel("pending"), "Chờ thanh toán");
  assert.equal(reservationStatusLabel(" Confirmed "), "Đã xác nhận");
  assert.equal(reservationStatusLabel("expired"), "Hết hạn giữ chỗ");
  assert.equal(reservationStatusLabel("weird_state"), "weird_state");
  assert.equal(reservationStatusLabel(null), "—");
  assert.equal(reservationStatusTone("pending"), "amber");
  assert.equal(reservationStatusTone("converted"), "emerald");
  assert.equal(reservationStatusTone("weird_state"), "slate");
});

test("#62: every filter option except 'all' is a status the API accepts", () => {
  const api = ["pending", "awaiting_deposit", "confirmed", "checked_in", "converted", "completed", "no_show", "cancelled", "expired"];
  assert.deepEqual(RESERVATION_STATUS_OPTIONS.slice(1).map(o => o.value).sort(), api.sort());
  for (const option of RESERVATION_STATUS_OPTIONS.filter((o) => o.value)) {
    assert.ok(api.includes(option.value), option.value);
  }
  assert.equal(RESERVATION_STATUS_OPTIONS[0].value, "");
});

test("#62: payment summary for each invoice state", () => {
  assert.deepEqual(reservationPaymentSummary({ invoiceId: null }), { label: "Chưa có hoá đơn", tone: "slate" });
  assert.equal(
    reservationPaymentSummary({ invoiceId: 1, invoiceStatus: "open", invoiceTotal: 1000000, paidAmount: 0, amountDue: 1000000 }).label,
    "Chưa thanh toán · 1.000.000₫",
  );
  assert.equal(
    reservationPaymentSummary({ invoiceId: 1, invoiceStatus: "partially_paid", invoiceTotal: 1000000, paidAmount: 300000, amountDue: 700000 }).label,
    "Đã trả 300.000₫ / 1.000.000₫ · còn 700.000₫",
  );
  assert.deepEqual(
    reservationPaymentSummary({ invoiceId: 1, invoiceStatus: "paid", invoiceTotal: 2000000, paidAmount: 2000000, amountDue: 0 }),
    { label: "Đã thanh toán 2.000.000₫", tone: "emerald" },
  );
  assert.deepEqual(
    reservationPaymentSummary({ invoiceId: 1, invoiceStatus: "voided", invoiceTotal: 1000000, paidAmount: 400000, amountDue: 0 }),
    { label: "Hoá đơn đã huỷ · đã trả 400.000₫ (hoàn tiền)", tone: "rose" },
  );
  assert.deepEqual(reservationPaymentSummary({ invoiceId: 1, invoiceStatus: "voided", invoiceTotal: 1000000, paidAmount: 0 }), {
    label: "Hoá đơn đã huỷ",
    tone: "slate",
  });
});

test("#62: hold minutes left only for pending reservations, rounded up, never negative", () => {
  const now = new Date("2026-12-12T10:00:00Z");
  assert.equal(holdMinutesLeft({ status: "pending", holdUntil: "2026-12-12T10:13:00Z" }, now), 13);
  assert.equal(holdMinutesLeft({ status: "pending", holdUntil: "2026-12-12T10:00:01Z" }, now), 1);
  assert.equal(holdMinutesLeft({ status: "pending", holdUntil: "2026-12-12T10:00:00Z" }, now), 0);
  assert.equal(holdMinutesLeft({ status: "pending", holdUntil: "2026-12-12T09:50:00Z" }, now), 0);
  assert.equal(holdMinutesLeft({ status: "confirmed", holdUntil: "2026-12-12T10:13:00Z" }, now), 0);
  assert.equal(holdMinutesLeft({ status: "pending", holdUntil: "not a date" }, now), 0);
  assert.equal(holdMinutesLeft(null, now), 0);
});

test("#62: query keeps only filled filters and rejects a reversed date range", () => {
  assert.deepEqual(buildReservationQuery(), { params: { pageNumber: 1, pageSize: 20 } });
  assert.deepEqual(
    buildReservationQuery({ status: "pending", search: "  RSV-01 ", startFrom: "2026-12-15", startTo: "2026-12-20", pageNumber: 2 }),
    { params: { pageNumber: 2, pageSize: 20, status: "pending", search: "RSV-01", startFrom: "2026-12-15", startTo: "2026-12-20" } },
  );
  assert.deepEqual(buildReservationQuery({ startFrom: "2026-12-15", startTo: "2026-12-15" }).params.startTo, "2026-12-15");
  assert.ok(buildReservationQuery({ startFrom: "2026-12-21", startTo: "2026-12-20" }).error);
  assert.deepEqual(buildReservationQuery({ search: "   " }), { params: { pageNumber: 1, pageSize: 20 } });
});
