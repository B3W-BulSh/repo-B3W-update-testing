import { test, expect, signInViaApi } from "../fixtures/index.js";
import { ROLE_ACCOUNTS } from "../fixtures/accounts.js";
import { appUrl } from "../fixtures/env.js";

async function pricing(page, request, role) {
  const account = ROLE_ACCOUNTS.find(item => item.dashboard === "/" + role + "/dashboard");
  await signInViaApi(page, request, account.email, account.dashboard);
  await page.goto(appUrl("/" + role + "/pricing"));
  return page.getByRole("region", { name: "Biểu phí" });
}

test("BOM creates, edits and pauses a fee, with localized overlap and toggle errors", async ({ page, request }) => {
  const panel = await pricing(page, request, "ops");
  const code = "A" + Date.now();
  const create = async () => {
    await panel.getByRole("button", { name: "Tạo biểu phí" }).click();
    await panel.getByLabel("Mã biểu phí").fill(code);
    await panel.getByRole("button", { name: "Lưu biểu phí" }).click();
  };
  await create();
  const row = panel.getByRole("article").filter({ hasText: code });
  await expect(row).toContainText("150%");
  await create();
  await expect(panel.getByRole("alert")).toContainText("Đã có biểu phí cùng mã");
  await panel.getByRole("button", { name: "Hủy" }).click();
  await row.getByRole("button", { name: "Chỉnh sửa" }).click();
  await panel.getByLabel("Ngày kết thúc").fill("2099-12-31");
  await panel.getByRole("button", { name: "Lưu biểu phí" }).click();
  await expect(row).toContainText("2099-12-31");
  await row.getByRole("button", { name: "Tạm ngưng" }).click();
  await expect(row).toContainText("Đã tạm ngưng");
  await page.route("**/manager/pricing/fees", route => route.fulfill({
    status: 404, json: { errorCode: "Operations.FeeNotFound", message: "Fee not found" },
  }), { times: 1 });
  await row.getByRole("button", { name: "Kích hoạt" }).click();
  await expect(panel.getByRole("alert")).toContainText("Không tìm thấy biểu phí");
  await expect(row).toContainText("Đã tạm ngưng");
});

test("Admin sees fees without write controls", async ({ page, request }) => {
  const loaded = page.waitForResponse(r => r.url().includes("/admin/pricing/fees"));
  const panel = await pricing(page, request, "admin");
  expect((await loaded).ok()).toBeTruthy();
  await expect(panel).toBeVisible();
  await expect(panel.locator("form, article button")).toHaveCount(0);
  await expect(panel.getByText("Tạo biểu phí")).toHaveCount(0);
});

test("BOM pricing fits mobile and desktop with the fee editor open", async ({ page, request }) => {
  await page.setViewportSize({ width: 375, height: 844 });
  await pricing(page, request, "ops");
  for (const [lang, create] of [["vi", "Tạo biểu phí"], ["en", "Create fee"]]) {
    await page.evaluate(value => localStorage.setItem("app_language", value), lang);
    await page.reload();
    await page.getByRole("button", { name: create, exact: true }).click();
    await page.evaluate(() => document.fonts.ready);
    for (const width of [375, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
  }
});

test("BOM can manage global fees without an available facility", async ({ page, request }) => {
  await page.route("**/manager/my-facilities*", route => route.fulfill({ json: { success: true, data: [] } }));
  await page.route("**/admin/facilities*", route => route.fulfill({ json: { success: true, data: { items: [] } } }));
  const loaded = page.waitForResponse(r => r.url().includes("/manager/pricing/fees?"));
  const panel = await pricing(page, request, "ops");
  const response = await loaded;
  expect(response.ok()).toBeTruthy();
  expect(new URL(response.url()).searchParams.get("globalOnly")).toBe("true");
  await panel.getByRole("button", { name: "Tạo biểu phí" }).click();
  await expect(panel.getByLabel("Phạm vi").locator("option")).toHaveCount(1);
});

test("mixed role UI uses BOM controls only on the operations route", async ({ page, request }) => {
  await signInViaApi(page, request, "operations@example.test", "/ops/dashboard");
  const user = await page.evaluate(() => JSON.parse(localStorage.getItem("currentUser")));
  user.roles.push("system_administrator");
  await page.route("**/auth/me", route => route.fulfill({ json: { success: true, data: user } }));
  await page.addInitScript(data => {
    for (const store of [localStorage, sessionStorage]) store.setItem("currentUser", JSON.stringify(data));
  }, user);
  await page.goto(appUrl("/ops/pricing"));
  const create = page.getByRole("button", { name: "Tạo biểu phí" });
  await expect(create).toBeVisible();
  await page.goto(appUrl("/admin/pricing"));
  await expect(page.getByRole("region", { name: "Biểu phí" })).toBeVisible();
  await expect(create).toHaveCount(0);
});
