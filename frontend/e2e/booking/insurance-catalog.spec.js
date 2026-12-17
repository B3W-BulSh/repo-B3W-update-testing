import { test, expect } from "../fixtures/index.js";
import { FACILITIES } from "../fixtures/booking.js";

test("A failed catalog offers retry and never displays outdated insurance prices", async ({ bookingPage }) => {
  const { page } = bookingPage;
  let available = false;
  await page.route("**/v1/insurance-plans", route => route.fulfill(available
    ? { json: { success: true, data: [
      { code: "BASIC", label: "Cơ bản", monthlyFee: 0, coverCap: 100000 },
      { code: "ADVANCED", label: "Nâng cao", monthlyFee: 3456, coverCap: 600000 },
    ] } }
    : { status: 503, json: { success: false } }));
  await bookingPage.goToDetails({ facility: FACILITIES.cauGiay, size: "Kho Nhỏ" });
  await expect(page.locator(".plan-cards button")).toHaveCount(0);
  available = true;
  await page.getByRole("button", { name: "Thử lại", exact: true }).click();
  await page.locator("#stored-value").fill("550000");
  const advanced = page.locator('button[data-plan="ADVANCED"]');
  await expect(advanced).toContainText("3.456");
  await expect(advanced).toBeEnabled();
  await expect(page.locator('button[data-plan="BASIC"]')).toBeDisabled();
  await advanced.click();
  await expect(advanced).toHaveAttribute("aria-pressed", "true");
});
