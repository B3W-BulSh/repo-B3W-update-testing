import { test, expect, loginViaUi } from "./fixtures/index.js";
import { ROLE_ACCOUNTS } from "./fixtures/accounts.js";
import { appUrl } from "./fixtures/env.js";

async function openMap(page) {
  const manager = ROLE_ACCOUNTS.find((a) => a.dashboard === "/manager/dashboard");
  await page.emulateMedia({ colorScheme: "dark" });
  await loginViaUi(page, manager.email);
  await expect(page).toHaveURL(appUrl(manager.dashboard), { timeout: 30000 });
  await page.locator(".fm-sections a").nth(1).click();
  await expect(page).toHaveURL(appUrl("/manager/units"));
  await expect(page.locator(".unit-map")).toBeVisible({ timeout: 20000 });
  await expect(page.locator(".unit-info,.unit-view-tabs,#admin-content table")).toHaveCount(0);
}

test("Orbit a single map and inspect models without writing demo data", async ({ page }) => {
  test.setTimeout(75000);
  await page.setViewportSize({ width: 1440, height: 960 });
  await openMap(page);
  const canvas = page.locator(".unit-map canvas");
  const bays = page.getByTestId("manager-map-unit");
  const webgl = await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2"));
  if (!webgl) {
    await expect(page.locator(".iso-manager-unit").first()).toBeVisible();
    return;
  }
  await expect(canvas).toBeVisible();
  await expect(page.locator(".orbit-gate")).toHaveText("Lối ra vào");
  await expect(bays).toHaveCount(12);
  await expect(page.locator(".unit-map header small")).toHaveCount(0);
  const available = page.locator(".unit-filter").filter({hasText:"Khả dụng"});
  if (await available.isEnabled()) {
    await available.click();
    await expect(available).toHaveAttribute("aria-pressed","true");
    const matches = await bays.evaluateAll(nodes=>nodes.every(n=> (n.dataset.dim === "true") !== n.getAttribute("aria-label").includes("Khả dụng")));
    expect(matches).toBeTruthy();
    await available.click();
    await expect(page.locator(".orbit-plate[data-dim]")).toHaveCount(0);
  }
  const models = await bays.evaluateAll((nodes) => nodes.map((n) => n.dataset.model));
  expect([...new Set(models)].sort()).toEqual(["FRZ-L", "FRZ-M", "FRZ-S", "STD-L", "STD-M", "STD-S"]);
  const last = bays.last();
  await expect(last).toHaveCSS("visibility", "visible");
  const before = await last.boundingBox();
  const x = before.x + before.width / 2,
    y = before.y + before.height + 20;
  // Hit the actual front panel below its DOM label.
  await page.mouse.click(x, y);
  await expect(page.locator(".unit-info h2")).toHaveText(
    (await last.getAttribute("aria-label")).split(" · ")[0],
  );
  await page.keyboard.press("Escape");
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 140, y - 65, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => Math.abs((await last.boundingBox()).x - before.x)).toBeGreaterThan(10);
  await expect(page.locator(".unit-info")).toHaveCount(0);
  const tools = page.locator(".unit-map header button");
  await tools.nth(3).click();
  await expect(tools.nth(2)).toBeEnabled();
  await tools.nth(4).click();
  await expect.poll(async () => Math.abs((await last.boundingBox()).x - before.x)).toBeLessThan(2);
  await expect(page.locator(".dashboard-theme")).toHaveCount(0);
  for (const bay of await bays.all()) {
    await bay.click();
    const label = await bay.getAttribute("aria-label");
    await expect(page.locator(".unit-info h2")).toHaveText(label.split(" · ")[0]);
    await expect(page.locator(".unit-info .unit-current-status").first()).toHaveText(label.split(" · ")[1]);
    await page.keyboard.press("Escape");
  }
  const occupied = page.locator('.orbit-plate[aria-label$=" · Đang thuê"]');
  const rented = (await occupied.count()) > 0;
  await (rented ? occupied.first() : bays.first()).press("Enter");
  await page.locator(".unit-info .unit-primary").click();
  const form = page.locator(".unit-info form");
  await expect(form.locator("input")).toHaveCount(2);
  await expect(form.locator("textarea")).toHaveCount(1);
  await expect(form.locator("input[type=number]")).toHaveCount(0);
  await expect(form.locator("select")).toHaveCount(0);
  await form.getByRole("button", { name: "Hủy" }).click();
  if (rented) {
    await expect(page.locator(".unit-lock")).toBeVisible();
    await page.getByRole("button", { name: "Đổi người phụ trách" }).click();
    await expect(form.locator("select")).toBeEnabled();
    await expect(form.locator("button[type=submit]")).toBeDisabled();
  }
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(canvas).toBeVisible();
  await last.click();
  await expect(page.locator(".unit-info")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("Manager can inspect all units when WebGL is unavailable", async ({ page }) => {
  test.setTimeout(60000);
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type === "webgl2" ? null : get.call(this, type, ...args);
    };
  });
  await openMap(page);
  const bays = page.locator(".iso-manager-unit");
  await expect(bays).toHaveCount(12);
  const filter = page.locator(".unit-filter:enabled").first();
  await filter.click();
  await expect(filter).toHaveAttribute("aria-pressed","true");
  await expect(bays).toHaveCount(12);
  await filter.click();
  for (let i = 0; i < 4; i++) {
    await page.locator(".unit-map header button").nth(1).click();
    await expect(page.locator(".iso-entrance-badge")).toHaveText("Lối ra vào");
    expect(await page.locator(".unit-flat svg").first().innerHTML()).not.toContain("NaN");
  }
  for (const bay of await bays.all()) {
    await bay.press("Enter");
    await expect(page.locator(".unit-info h2")).toHaveText(
      (await bay.getAttribute("aria-label")).split(" · ")[0],
    );
    await page.keyboard.press("Escape");
  }
});
