import { test, expect, signInViaApi } from "../fixtures/index.js";
import { ROLE_ACCOUNTS } from "../fixtures/accounts.js";
import { appUrl } from "../fixtures/env.js";

test("BOM xem được khung giá và gợi ý khung giá khi đặt giá thuê trên /ops/pricing", async ({ page, request }) => {
  const ops = ROLE_ACCOUNTS.find((item) => item.dashboard === "/ops/dashboard");
  await page.setViewportSize({ width: 1440, height: 920 });
  await signInViaApi(page, request, ops.email, ops.dashboard);
  await page.waitForLoadState("networkidle");

  await page.goto(appUrl("/ops/pricing"));
  const ratesPanel = page.getByTestId("facility-rates-panel");
  await expect(ratesPanel).toBeVisible({ timeout: 15000 });

  const rangesSection = page.getByTestId("price-ranges-section");
  await expect(rangesSection).toBeVisible();
  await expect(rangesSection.getByTestId("price-range-row").first()).toBeVisible();

  const unitTypeSelect = ratesPanel.getByLabel("Loại kho", { exact: true });
  const options = await unitTypeSelect.locator("option").all();
  expect(options.length).toBeGreaterThan(1);
  const firstValue = await options[1].getAttribute("value");
  await unitTypeSelect.selectOption(firstValue);

  await expect(ratesPanel.getByTestId("effective-price-range-hint")).toBeVisible();
});
