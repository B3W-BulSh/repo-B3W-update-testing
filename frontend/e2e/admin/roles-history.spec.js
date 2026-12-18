import { test, expect, signInViaApi } from "../fixtures/index.js";
import { ROLE_ACCOUNTS } from "../fixtures/accounts.js";
import { appUrl } from "../fixtures/env.js";

const admin = ROLE_ACCOUNTS.find(account => account.dashboard === "/admin/dashboard");

test("Admin filters BOM and submits multiple roles without changing a real account", async ({ page, request }) => {
  await signInViaApi(page, request, admin.email, "/admin/users");
  const filtered = page.waitForResponse(r => r.url().includes("/admin/users?") && r.url().includes("business_operations_manager"));
  await page.getByRole("button", { name: "Quản lý vận hành kinh doanh" }).click();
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

for (const width of [375, 1440]) {
  test(`Admin user list and forms switch between Vietnamese and English at ${width}px`, async ({ page, request }) => {
    await page.setViewportSize({ width, height: 844 });
    await signInViaApi(page, request, admin.email, "/admin/users");
    const row = page.locator("tbody tr").filter({ hasText: admin.email });
    const checkWidth = async () => {
      await page.evaluate(() => document.fonts.ready);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    };
    await page.getByRole("button", { name: "Thêm tài khoản" }).click();
    await expect(page.getByText("Mật khẩu ban đầu", { exact: false })).toBeVisible();
    await expect(row).toContainText("Quản trị viên hệ thống");
    await expect(row).toContainText("Hoạt động");
    await expect(page.getByRole("columnheader", { name: "Đăng nhập gần nhất" })).toBeVisible();
    await checkWidth();
    await page.getByText("ENG", { exact: true }).click();
    await expect(page.getByText("Initial Password", { exact: false })).toBeVisible();
    await expect(row).toContainText("System Administrator");
    await expect(row).toContainText("Active");
    await expect(page.getByRole("columnheader", { name: "Last Login" })).toBeVisible();
    await checkWidth();
    await row.getByRole("link", { name: "Details" }).click();
    await expect(page.getByRole("group", { name: "User Roles" })).toBeVisible();
    await checkWidth();
    await page.getByText("VIE", { exact: true }).click();
    await expect(page.getByRole("group", { name: "Vai trò tài khoản" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Lưu vai trò" })).toBeVisible();
    await checkWidth();
  });
}
