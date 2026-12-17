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
