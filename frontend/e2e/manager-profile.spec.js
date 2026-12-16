import { test, expect, loginViaUi } from "./fixtures/index.js";
import { ROLE_ACCOUNTS } from "./fixtures/accounts.js";
import { appUrl } from "./fixtures/env.js";

test("Manager giữ thanh điều hướng, giao diện và quyền sửa hồ sơ", async ({ page }) => {
  const manager = ROLE_ACCOUNTS.find(account => account.dashboard === "/manager/dashboard");
  await page.emulateMedia({ colorScheme: "dark" });
  await loginViaUi(page, manager.email);
  await expect(page).toHaveURL(appUrl(manager.dashboard), { timeout: 15000 });
  // Wait for the dashboard after the login handoff reloads the app.
  await expect(page.locator(".fm-primary .fm-total")).toBeVisible({ timeout: 15000 });
  const bar = page.locator(".admin-topbar");
  await expect(bar.locator(".dashboard-theme")).toHaveCount(0);
  await bar.locator(".admin-profile-trigger").click();
  await expect(bar.locator(".admin-profile-trigger")).toHaveAttribute("aria-expanded", "true");
  await bar.locator('a[href="/account/profile"]').click();
  await expect(page).toHaveURL(appUrl("/account/profile"));
  await expect(page.locator("html")).toHaveAttribute("data-manager-theme", "light");
  await expect(page.locator("header")).toHaveCount(1);
  const form = page.locator(".profile-contact-form");
  for (const name of [/Email/, /CCCD/, /Họ và tên/]) {
    await expect(form.getByLabel(name)).toBeDisabled();
  }
  for (const name of [/Số điện thoại/, /Địa chỉ cư trú/]) {
    await expect(form.getByLabel(name)).toBeEditable();
  }
  await bar.locator(".gobox-language-trigger").click();
  await bar.getByRole("button", { name: "English" }).click();
  await expect(page.locator("h1")).toHaveText("My profile");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(bar.locator(".dashboard-theme")).toHaveCount(0);
  await expect(page.locator("html")).toHaveAttribute("data-manager-theme", "light");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await bar.getByRole("button", { name: "Toggle navigation menu" }).click();
  await expect(page.locator('.fm-rail a[href="/manager/units"]:visible')).toBeVisible();
});
