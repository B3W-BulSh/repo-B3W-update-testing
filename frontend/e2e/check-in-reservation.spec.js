import { test, expect, signInViaApi } from "./fixtures/index.js";
import { ROLE_ACCOUNTS } from "./fixtures/accounts.js";

test("Check-in pass matches the selected reservation across two facilities on the same day", async ({ page, request }) => {
  const customer = ROLE_ACCOUNTS.find(account => account.role === "Customer");
  const rentals = [12, 14].map(id => ({
    id, agreementId: id, facilityId: id, facilityName: "Branch " + id, unitCode: "A" + id,
    unitId: id, status: "active", startDate: "2026-12-17", endDate: "2030-01-01",
    checkInReservationId: id, checkInReservationCode: "RSV-" + id,
  }));
  await page.route("**/v1/rentals/my*", route => route.fulfill({ json: { success: true, data: rentals } }));
  await page.route("**/reservations/*/check-in-code", route => {
    const id = route.request().url().split("/").at(-2);
    return route.fulfill({ json: { success: true, data: {
      code: "ABCDEF" + id, expiresAt: new Date(Date.now() + 300000).toISOString(),
    } } });
  });
  await signInViaApi(page, request, customer.email, "/customer/my-units");
  for (const rental of rentals) {
    await page.getByRole("button", { name: new RegExp(rental.facilityName) }).click();
    await page.locator(".checkin-pass-button").click();
    const pass = page.locator(".checkin-pass-dialog[open]");
    for (const value of [rental.checkInReservationCode, rental.facilityName, rental.unitCode, "ABCDEF" + rental.id]) {
      await expect(pass).toContainText(value);
    }
    await page.keyboard.press("Escape");
  }
});
