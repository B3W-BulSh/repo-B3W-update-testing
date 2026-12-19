import test from "node:test";
import assert from "node:assert/strict";
import {
  resolveNotificationPortal,
  buildStaffAlerts,
  buildBomAlerts,
  buildAdminAlerts,
} from "./roleAlerts.js";

test("resolveNotificationPortal enforces strict 2-layer route + role isolation", () => {
  const multiRoleUser = {
    roles: ["system_administrator", "business_operations_manager"],
  };

  assert.equal(resolveNotificationPortal("/ops/pricing", multiRoleUser), "bom");
  assert.equal(resolveNotificationPortal("/admin/users", multiRoleUser), "admin");
  assert.equal(resolveNotificationPortal("/staff/dashboard", multiRoleUser), null);
  assert.equal(resolveNotificationPortal("/manager/dashboard", { roles: ["facility_manager"] }), null);
  assert.equal(resolveNotificationPortal("/staff/inspections", { roles: ["facility_staff"] }), "staff");
  assert.equal(resolveNotificationPortal("/ops/delinquent", { roles: ["facility_staff"] }), null);
  assert.equal(resolveNotificationPortal("/admin/audit-log", { roles: ["business_operations_manager"] }), null);
});

test("buildStaffAlerts builds all 5 categories, escalates TCK-CALL and unlocked overdue agreements", () => {
  const alerts = buildStaffAlerts(
    {
      reservations: [
        { reservationId: 1, status: "confirmed", startDate: "2026-12-19" },
        { reservationId: 2, status: "confirmed", startDate: "2026-12-25" }, // future, not due today
        { reservationId: 3, status: "checked_in", startDate: "2026-12-19" }, // already handed over
      ],
      tickets: [
        { id: 10, ticketNo: "TCK-CALL-2026-001", status: "assigned", priority: "normal" },
        { id: 11, ticketNo: "TCK-100", status: "resolved", priority: "urgent" },
      ],
      inspections: [
        { id: 20, status: "pending_inspection" },
        { id: 21, status: "completed" },
      ],
      refundsQueue: [
        { refundId: 30, status: "pending_counter_payout", provider: "cash", amount: 500000 },
      ],
      overdueAgreements: [
        { agreementId: 40, credentialStatus: "active" },
      ],
    },
    "vi",
    "2026-12-19",
  );

  assert.equal(alerts.length, 5);
  assert.deepEqual(
    alerts.map((a) => a.id),
    [
      "staff-checkin-due",
      "staff-tickets",
      "staff-cash-refunds",
      "staff-overdue-lock",
      "staff-inspections",
    ],
  );
  assert.equal(alerts[0].count, 1);
  assert.equal(alerts[1].group, "urgent");
  assert.match(alerts[1].detail, /TCK-CALL/);
  assert.equal(alerts[3].to, "/staff/dashboard?tab=access#overdue");
});

test("buildStaffAlerts downgrades overdue alert to notice when all PINs are already locked", () => {
  const alerts = buildStaffAlerts(
    {
      overdueAgreements: [
        { agreementId: 40, credentialStatus: "suspended" },
        { agreementId: 41, credentialStatus: "revoked" },
      ],
    },
    "en",
    "2026-12-19",
  );

  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].id, "staff-overdue-monitor");
  assert.equal(alerts[0].group, "notice");
  assert.match(alerts[0].title, /locked PIN/);
});

test("buildBomAlerts detects pricing/late_fee gaps and skips rate check when rates failed to load", () => {
  const alerts = buildBomAlerts(
    {
      delinquentCases: [{ delinquencyCaseId: 1, status: "open", lateFeeAmount: 150000, isWaived: false }],
      compensationClaims: [{ ticketId: 2, status: "under_review" }],
      policies: [{ id: 3, state: "scheduled" }],
      facilities: [{ id: 1, status: "active" }],
      unitTypes: [{ id: 10, isActive: true }, { id: 11, isActive: true }],
      rates: [{ id: 100, facilityId: 1, unitTypeId: 10, validFrom: "2026-01-01", validTo: null }],
      fees: [],
      overview: {
        occupancyKpi: { maintenanceUnits: 3 },
        facilityBreakdown: [{ facilityId: 1, status: "active", occupancyRate: 90 }],
      },
    },
    "vi",
    "2026-12-19",
  );

  assert.equal(alerts.length, 5);
  assert.deepEqual(
    alerts.map((a) => a.id),
    ["bom-delinquent", "bom-pricing-gaps", "bom-compensation", "bom-capacity", "bom-policies-scheduled"],
  );
  assert.match(alerts[1].detail, /1 cặp cơ sở\/loại kho chưa có giá/);
  assert.match(alerts[1].detail, /late_fee/);

  // Partial failure on rates/fees must NOT emit false-positive pricing gap alert
  const partialAlerts = buildBomAlerts(
    {
      facilities: [{ id: 1, status: "active" }],
      unitTypes: [{ id: 10, isActive: true }],
      rates: [],
      fees: [],
      unavailable: { rates: true, fees: true },
    },
    "en",
    "2026-12-19",
  );
  assert.equal(partialAlerts.length, 0);
});

test("buildAdminAlerts covers all 5 admin categories and ignores customers without facilities", () => {
  const alerts = buildAdminAlerts(
    {
      loginHistoryReport: {
        summary: { suspiciousAttemptsCount: 2, lockedAttempts: 1, blockedAttempts: 3 },
      },
      lockedUsersCount: 2,
      disabledUsersCount: 1,
      activeUsers: [
        { id: 1, status: "active", roles: ["storage_customer"], assignedFacilityIds: [] },
        { id: 2, status: "active", roles: ["facility_staff"], assignedFacilityIds: [] },
        { id: 3, status: "active", roles: ["facility_manager"], assignedFacilityIds: [5] },
      ],
      facilities: [
        { id: 5, status: "active" },
        { id: 6, status: "inactive" },
      ],
      auditLogs24h: {
        items: [
          { id: 10, action: "UPDATE_ROLE", entityType: "User" },
          { id: 11, action: "VIEW", entityType: "Report" },
        ],
      },
    },
    "en",
  );

  assert.equal(alerts.length, 5);
  assert.deepEqual(
    alerts.map((a) => a.id),
    [
      "admin-security-logins",
      "admin-restricted-users",
      "admin-unassigned-staff",
      "admin-inactive-facilities",
      "admin-audit-24h",
    ],
  );
  assert.equal(alerts[1].count, 3);
  assert.equal(alerts[2].count, 1);
  assert.equal(alerts[4].count, 1);
});
