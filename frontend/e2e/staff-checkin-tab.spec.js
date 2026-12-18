import { test, expect, signInViaApi } from "./fixtures/index.js";
import { ROLE_ACCOUNTS } from "./fixtures/accounts.js";

test("Staff check-in tab renders reservation list without runtime error (#336)", async ({ page, request }) => {
  const staff = ROLE_ACCOUNTS.find((account) => account.dashboard === "/staff/dashboard");
  const pageErrors = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));

  await page.route("**/staff/reservations/check-in-lookup*", async (route) => {
    await route.fulfill({
      json: {
        success: true,
        data: [
          {
            reservationId: 9901,
            reservationCode: "RES-DEMO-001",
            unitCode: "V2-HCM-TD-STD-S-1",
            customerName: "Nguyen Van Demo",
            customerIdentityNumberMasked: "079***123",
            customerPhone: "0900000001",
            preferredCheckInTimeSlot: "09:00",
            plannedMoveInDate: "2026-12-20",
            status: "confirmed",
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
