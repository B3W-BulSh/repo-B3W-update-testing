import { test, expect, signInViaApi } from "./fixtures/index.js";
import { ROLE_ACCOUNTS } from "./fixtures/accounts.js";

test("Staff check-in tab renders reservation list without runtime error (#336)", async ({ page, request }) => {
  const staff = ROLE_ACCOUNTS.find((account) => account.dashboard === "/staff/dashboard");
  const pageErrors = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  // StaffDashboard loads the list with staffCheckInApi.lookupReservations (GET /v1/staff/reservations/lookup).
  // Fields follow StaffReservationLookupDto; the table shows assignedUnitCode and customerName.
  await page.route("**/staff/reservations/lookup*", async (route) => {
    await route.fulfill({
      json: {
        success: true,
        data: [
          {
            reservationId: 9901,
            reservationCode: "RES-DEMO-001",
            customerId: 9901,
            customerName: "Nguyen Van Demo",
            customerPhone: "0900000001",
            customerIdentityNumberMasked: "079***123",
            facilityId: 1,
            facilityCode: "HCM-TD",
            unitTypeId: 1,
            unitTypeName: "Kho thường Nhỏ",
            assignedUnitId: 9901,
            assignedUnitCode: "V2-HCM-TD-STD-S-1",
            startDate: "2026-12-20",
            endDate: "2027-01-19",
            status: "confirmed",
            quotedTotal: 5000,
            depositSnapshot: 0,
            createdAt: "2026-12-19T08:00:00+07:00",
            expectedArrivalTime: "09:00",
          },
        ],
      },
    });
  });

  await signInViaApi(page, request, staff.email, "/staff/dashboard?tab=checkin");

  await expect(page.getByText("V2-HCM-TD-STD-S-1")).toBeVisible();
  await expect(page.getByText("Nguyen Van Demo")).toBeVisible();
  expect(pageErrors).toEqual([]);
});
