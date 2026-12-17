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

test("Admin can review facility rates and ranges without editing them", async ({ page, request }) => {
  const admin = ROLE_ACCOUNTS.find(item => item.dashboard === "/admin/dashboard");
  await signInViaApi(page, request, admin.email, admin.dashboard);
  await page.goto(appUrl("/admin/pricing"));
  const panel = page.getByTestId("facility-rates-panel");
  await expect(panel.getByTestId("price-range-row").first()).toBeVisible();
  await expect(panel.locator("form, button")).toHaveCount(0);
});

test("BOM creates and deactivates a voucher from pricing", async ({ page, request }) => {
  const ops = ROLE_ACCOUNTS.find(item => item.dashboard === "/ops/dashboard");
  await signInViaApi(page, request, ops.email, ops.dashboard);
  await page.goto(appUrl("/ops/pricing"));
  const panel = page.getByRole("region", { name: "Voucher" });
  await panel.getByRole("button", { name: "Tạo voucher" }).click();
  const code = "QA" + Date.now();
  await panel.getByLabel("Mã voucher").fill(code);
  await panel.getByLabel("Giá trị giảm").fill("10");
  await panel.getByLabel("Giảm tối đa").fill("10000");
  const created = page.waitForResponse(r => r.url().endsWith("/v1/manager/promotions") && r.request().method() === "POST");
  await panel.getByRole("button", { name: "Lưu voucher" }).click();
  expect((await created).ok()).toBeTruthy();
  const row = panel.locator("div").filter({ has: page.getByText(code, { exact: true }) });
  await row.getByRole("button", { name: "Tạm ngưng" }).click();
  await expect(row.getByRole("button", { name: "Kích hoạt" })).toBeVisible();
});
