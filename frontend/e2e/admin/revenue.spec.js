import { readFileSync } from "node:fs";
import { test, expect, signInViaApi } from "../fixtures/index.js";
import { ROLE_ACCOUNTS } from "../fixtures/accounts.js";
import { appUrl } from "../fixtures/env.js";

for (const portal of ["admin", "ops"]) {
  test(`Đối chiếu doanh thu ${portal} với API theo cả ba kỳ`, async ({ page, request }) => {
    const account = ROLE_ACCOUNTS.find(item => item.dashboard === `/${portal}/dashboard`);
    const mobile = portal === "ops";
    await page.setViewportSize(mobile ? { width: 390, height: 844 } : { width: 1440, height: 920 });
    await signInViaApi(page, request, account.email, account.dashboard);
    const endpoint = "**/api/admin/dashboard/overview";
    // Optional replay when the dev server is on an older API version.
    if (process.env.REVENUE_CAPTURE) {
      const actual = JSON.parse(readFileSync(process.env.REVENUE_CAPTURE, "utf8"));
      await page.route(endpoint, async route => {
        const response = await route.fetch();
        const json = await response.json();
        json.data.revenueKpi = actual;
        await route.fulfill({ response, json });
      });
    }
    // The dashboard calls the same endpoint. Let its request finish first, or waitForResponse can pick it
    // up and its body is gone once the page navigates to /revenue (#202).
    await page.waitForLoadState("networkidle");
    const pending = page.waitForResponse(endpoint);
    await page.goto(appUrl(`/${portal}/revenue`));
    const { data: { revenueKpi: kpi } } = await (await pending).json();
    const table = page.getByRole("table", { name: "Chi tiết doanh thu" });
    await expect(table).toBeVisible();
    const money = value => new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(value);
    for (const [label, key] of [["Tổng tiền thực thu", "grossReceipts"], ["Tiền cọc đã thu", "depositCollected"],
      ["Phí dịch vụ và phụ phí", "feeIncome"], ["Tổng tiền đã hoàn", "refunded"], ["Doanh thu ròng", "netRevenue"]]) {
      const cells = table.getByRole("row").filter({ hasText: label }).getByRole("cell");
      const values = [kpi.lastMonth, kpi.thisMonth, kpi.lifetime].map(period => money(period[key]));
      if (mobile) {
        for (const index of [0, 2, 1]) {
          await page.getByRole("combobox", { name: "Kỳ báo cáo" }).selectOption(String(index));
          await expect(cells).toHaveText([values[index]]);
        }
      } else {
        await expect(cells).toHaveText(values);
      }
    }
    await expect(page.locator(".revenue-breakdown strong")).toHaveText(money(kpi.depositHeld));
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    if (process.env.REVENUE_CAPTURE) await page.locator(".revenue-breakdown").screenshot({ path: `../.local/mergeQA/${portal}.png` });
  });
}
