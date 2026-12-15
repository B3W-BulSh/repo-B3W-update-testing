import { test, expect, signInViaApi } from "./fixtures/index.js";
import { ROLE_ACCOUNTS } from "./fixtures/accounts.js";

test("Manager dashboard shows facility data, interactive schedule and navigation", async ({ page, request }) => {
  const manager = ROLE_ACCOUNTS.find(m => m.dashboard === "/manager/dashboard");
  const result = page.waitForResponse(r => r.request().method() === "GET" && /facilities\/\d+\/dashboard/.test(r.url()));
  await signInViaApi(page, request, manager.email, manager.dashboard);
  const { data } = await (await result).json();
  await expect(page.locator(".fm-total")).toContainText(String(data.totalUnits));
  await expect(page.locator(".fm-rate strong")).toHaveText(data.occupancyRate.toFixed(1) + "%");
  await expect(page.locator(".fm-sections a")).toHaveCount(4);
  const links = page.locator(".fm-rail nav a:visible");
  await expect(links).toHaveText(["Số liệu", "Cần xử lý", "Chờ bàn giao"]);
  await expect(page.locator("#fm-details, #fm-handover, .fm-arrivals")).toHaveCount(0);
  await expect(page.locator(".fm-revenue strong")).toBeVisible();
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.setViewportSize({width:1366,height:768});
  await page.locator(".fm-revenue").click();
  await expect(page.locator(".fm-dashboard h1")).toHaveText("Doanh thu");
  await links.nth(1).click();
  const filters = page.locator(".fm-filters button");
  await expect(filters).toHaveCount(4);
  const clock = page.locator(".fm-sync time");
  await expect(clock).toContainText(/Cập nhật lúc.*\d{2}:\d{2}/);
  const before = await clock.getAttribute("datetime");
  await page.locator(".fm-sync button").click();
  await expect(clock).not.toHaveAttribute("datetime", before);
  await expect(page.locator(".fm-attention footer")).toHaveCount(0);
  await expect(page.getByRole("tablist")).toHaveCount(0);
  for (const [i, group] of ["urgent", "approval", "notice", "all"].entries()) {
    const filter = filters.nth((i+1)%4);
    await filter.click();
    await expect(filter).toHaveAttribute("aria-pressed","true");
    await expect(page.locator(".fm-alert-row")).toHaveCount(Number(await filter.locator("span").innerText()));
    if (group !== "all") await expect(page.locator(".fm-attention [data-group]:not([data-group="+group+"])")).toHaveCount(0);
  }
  await page.setViewportSize({width:360,height:800});
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.setViewportSize({width:1366,height:850});
  await expect(page.locator(".fm-primary, #fm-handover")).toHaveCount(0);
  await links.last().click();
  await expect(page.locator("#fm-handover")).toBeVisible();
  await expect(page.locator(".fm-primary, #fm-details")).toHaveCount(0);
  await expect(page.locator(".fm-plot, .fm-range")).toHaveCount(0);
  const dates = await page.locator(".fm-day time").evaluateAll(nodes => nodes.map(n => n.dateTime));
  expect(dates).toEqual([...new Set(dates)].sort());
  await expect(page.locator(".dashboard-theme")).toHaveCount(0);
  await expect(page.locator("html")).toHaveAttribute("data-manager-theme", "light");
  for (const width of [1280, 1024, 820, 390, 360]) {
    await page.setViewportSize({ width, height: 850 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  const first = page.locator(".fm-order").first();
  if (await first.count()) {
    await expect(first.locator("select")).toHaveCount(0);
    await expect(first.locator(".fm-staff-status")).toHaveText(/Đã phân công|Chưa phân công/);
    await first.locator(".fm-staff-status").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect.poll(async () => dialog.evaluate(d => {
      const r = d.getBoundingClientRect();
      return Math.abs(r.left + r.width/2 - innerWidth/2) + Math.abs(r.top + r.height/2 - innerHeight/2);
    })).toBeLessThan(2);
    const picker = dialog.locator(".fm-pick select");
    if (await picker.isEnabled() && await picker.locator("option").count() > 1) {
      if (await picker.inputValue()) await picker.selectOption({index:0});
      else await picker.selectOption({index:1});
      const save = dialog.locator(".fm-pick button");
      await expect(save).toBeVisible();
      expect(await save.evaluate(b => b.scrollWidth <= b.clientWidth && b.getBoundingClientRect().height <= 48)).toBeTruthy();
    }
    expect(await dialog.evaluate(d=>d.scrollWidth <= d.clientWidth)).toBeTruthy();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  }
  await page.locator(".fm-sections a").nth(1).click();
  await page.getByRole("button", { name: "Toggle navigation menu" }).click();
  await expect(links).toHaveCount(5);
  await page.locator('.fm-rail a[href="/manager/units"]:visible').click();
  await expect(page.locator(".unit-map")).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator(".fm-sections [aria-current]")).toHaveText("Vận hành");
  for (const [index, count] of [[2,2],[3,3]]) {
    await page.locator(".fm-sections a").nth(index).click();
    await expect(links).toHaveCount(count);
  }
  await page.locator(".fm-sections a").first().click();
  await expect(page.locator(".fm-primary")).toBeVisible();
});
