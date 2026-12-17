import { test, expect, signInViaApi } from "../fixtures/index.js";
import { ROLE_ACCOUNTS } from "../fixtures/accounts.js";
import { appUrl } from "../fixtures/env.js";

const admin = ROLE_ACCOUNTS.find(account => account.dashboard === "/admin/dashboard");

test("Admin filters BOM and submits multiple roles without changing a real account", async ({ page, request }) => {
  await signInViaApi(page, request, admin.email, "/admin/users");
  const filtered = page.waitForResponse(r => r.url().includes("/admin/users?") && r.url().includes("business_operations_manager"));
  await page.getByRole("button", { name: "Business Operations Manager" }).click();
  expect((await filtered).ok()).toBeTruthy();
  await page.locator('tbody a[href^="/admin/users/"]').first().click();
  const bom = page.locator('input[type="checkbox"][value="business_operations_manager"]');
  const staff = page.locator('input[type="checkbox"][value="facility_staff"]');
  const submit = page.getByRole("button", { name: "Lưu vai trò" });
  await expect(bom).toBeChecked();
  await bom.uncheck();
  await expect(submit).toBeDisabled();
  await bom.check();
  await staff.check();
  let submitted;
  await page.route("**/admin/users/*/roles", route => {
    submitted = route.request().postDataJSON().roles;
    return route.fulfill({ status: 200, json: { success: true } });
  });
  await submit.click();
  await expect.poll(() => submitted).toEqual(["business_operations_manager", "facility_staff"]);
});

test("Admin opens login history and filters by account, result and suspicious activity", async ({ page, request }) => {
  await signInViaApi(page, request, admin.email, admin.dashboard);
  await page.getByText("Lịch sử đăng nhập", { exact: true }).first().click();
  await expect(page).toHaveURL(appUrl("/admin/login-history"));
  const table = page.getByRole("table", { name: "Lịch sử đăng nhập" });
  await expect(table).toBeVisible();
  await page.getByLabel("Email", {exact: true}).fill(admin.email);
  await page.getByRole("combobox", { name: "Kết quả", exact: true }).selectOption("succeeded");
  await page.getByRole("button", { name: "Lọc", exact: true }).click();
  await expect(table).toContainText(admin.email);
  await page.getByLabel("Chỉ hiện lượt đáng ngờ").check();
  const filtered = page.waitForResponse(r => r.url().includes("login-histories?") && r.url().includes("isSuspiciousOnly=true"));
  await page.getByRole("button", { name: "Lọc", exact: true }).click();
  expect((await filtered).ok()).toBeTruthy();
  await expect(table).toBeVisible();
});
