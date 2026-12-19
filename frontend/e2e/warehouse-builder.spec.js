import { test, expect, signInViaApi, apiLogin } from "./fixtures/index.js";
import { ROLE_ACCOUNTS } from "./fixtures/accounts.js";
import { API_URL } from "./fixtures/env.js";

async function generateSmall(board) {
  await board.getByRole("button", { name: "+ STD-S", exact: true }).click();
  await board.locator("aside .wb-primary").click();
}

test("BOM sets a missing rate, undoes edits and discards only draft units", async ({ page, request }) => {
  test.setTimeout(90000);
  const bom = ROLE_ACCOUNTS.find(a => a.role === "Business Operations Manager");
  const headers = { Authorization: "Bearer " + await apiLogin(request, bom.email) };
  // globalSetup requires an isolated QA database. There is no facility DELETE API.
  // qa-cleanup.ps1 drops the temporary database including this WB facility and its rates.
  const code = "WB" + Date.now();
  const created = await request.post(API_URL + "/admin/facilities", { headers, data: {
    code, name: code, addressLine: "Demo", city: "Ha Noi", timezone: "Asia/Ho_Chi_Minh",
    openingTime: "07:00:00", closingTime: "21:00:00", status: "active",
  } });
  expect(created).toBeOK();
  const { id } = (await created.json()).data;
  await signInViaApi(page, request, bom.email, "/ops/warehouse-builder");
  const board = page.locator(".wb");
  await board.locator("header select").selectOption(String(id));
  const slot = board.locator(".wb-grid button").first();
  await expect(board.locator(".wb-modes")).toHaveCount(0);
  await slot.click();
  await expect(slot).toContainText("+");
  await generateSmall(board);
  await expect(slot).toContainText("STD-S");
  await page.keyboard.press("Control+z");
  await expect(slot).toContainText("+");
  await generateSmall(board);
  const publish = board.locator(".wb-actions > .wb-primary").first();
  await expect(publish).toBeDisabled();
  await board.locator(".wb-set-price").click();
  const dialog = page.getByRole("dialog");
  await dialog.locator('[name="monthlyRate"]').fill("3000");
  await dialog.locator(".wb-primary").click();
  await expect(dialog).toHaveCount(0);
  await expect(publish).toBeEnabled();
  const saveDraft = board.getByRole("button", { name: /Lưu nháp|Save draft/ });
  const pending = board.getByRole("button", { name: "+ FRZ-L", exact: true });
  await pending.click();
  await board.locator(".wb-zones button").first().click();
  await expect(board.locator("aside .wb-primary")).toContainText("1/12");
  await expect(publish).toBeDisabled();
  await expect(saveDraft).toBeDisabled();
  await board.getByRole("button", { name: /Đặt lại số lượng|Reset quantities/ }).click();
  await expect(saveDraft).toBeEnabled();
  const confirmations = [];
  page.on("dialog", d => { confirmations.push(d.message()); return d.accept(); });
  await publish.click();
  await expect(slot).toHaveAttribute("data-live", "true");
  expect(confirmations[0]).toContain("(STD-S) × 1");
  expect(confirmations[0]).not.toContain("FRZ-L");
  await board.locator(".wb-zones button").last().click();
  await expect(board.getByRole("button", {name: /Tối đa 2 khu|2-zone limit/})).toBeDisabled();
  await generateSmall(board);
  await expect(slot).toContainText("STD-S");
  await board.getByRole("button", { name: /Lưu nháp|Save draft/ }).click();
  await expect(board.getByRole("status")).toContainText(/Đã lưu|saved/);
  await pending.click();
  await expect(publish).toBeDisabled();
  await expect(board.locator(".wb-zones button").first()).toBeDisabled();
  await board.getByRole("button", { name: /Đặt lại số lượng|Reset quantities/ }).click();
  await expect(publish).toBeEnabled();
  await board.getByRole("button", { name: /Xóa bản nháp|Discard draft/ }).click();
  await expect(board.getByRole("status")).toContainText(/Đã xóa|discarded/);
  const plan = (await (await request.get(API_URL + "/v1/warehouse-plans/" + id, { headers })).json()).data;
  expect(plan.draft ?? null).toBeNull();
  expect(plan.published).toHaveLength(1);
  expect(plan.published[0].filter(Boolean)).toHaveLength(1);
  expect(plan.types.find(t => t.code === "STD-S").rate).toBe(3000);
  const remove = board.getByRole("button", {name: /Xóa ô đã xuất bản|Remove published unit/});
  await expect(remove).toBeVisible();
  await expect(remove).toBeDisabled();
  await slot.click();
  await expect(remove).toBeEnabled();
  await expect(remove).toBeInViewport();
  await remove.click();
  await expect(slot).toHaveAttribute("data-live", "false");
  await page.reload();
  await expect(slot).toContainText("+");
  await generateSmall(board);
  await publish.click();
  await expect(slot).toHaveAttribute("data-live","true");
  const replaced = (await (await request.get(API_URL + "/v1/warehouse-plans/" + id, { headers })).json()).data;
  expect(replaced.published[0][0].id).not.toBe(plan.published[0][0].id);
  expect(replaced.published[0][0].code).toBe(plan.published[0][0].code);
});

test("BOM preserves unsaved slots on cancelled Back and Forward, including without WebGL", async ({ page, request }) => {
  test.setTimeout(90000);
  const bom = ROLE_ACCOUNTS.find(a => a.role === "Business Operations Manager");
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type.startsWith("webgl") ? null : getContext.call(this, type, ...args);
    };
  });
  await page.route("**/api/v1/warehouse-plans**", route => {
    const path = new URL(route.request().url()).pathname;
    const data = path.endsWith("warehouse-plans") ? [{ id: 1, name: "Demo" }] : {
      revision: "r1", published: [], draft: null, today: "2026-12-19",
      types: [{ id: 1, code: "STD-S", name: "Small", areaM2: 4, rate: 2500, bookable: true }],
    };
    return route.fulfill({ json: { success: true, data } });
  });
  await signInViaApi(page, request, bom.email, "/ops/facilities");
  await page.locator('a[href="/ops/warehouse-builder"]').first().click();
  const board = page.locator(".wb");
  const map = board.locator(".wb-flat");
  const slot = map.locator('[data-unit-id="1"]');
  await expect(map.locator("[data-unit-id]")).toHaveCount(12);
  // Navigate out while clean so the editor has history in both directions.
  const facilities = page.locator('a[href="/ops/facilities"]').first();
  await facilities.click();
  await expect(page).toHaveURL(/\/ops\/facilities$/);
  await page.goBack();
  await generateSmall(board);
  await slot.click();
  const cell = board.locator(".wb-grid button").first();
  await expect(cell).toContainText("STD-S");
  await board.getByRole("button", { name: /Xoay phải|Rotate right/ }).click();
  await expect(slot).toHaveAttribute("aria-pressed", "true");
  await expect(slot).toContainText("01");
  const width = await map.locator("svg").first().evaluate(el => el.getBoundingClientRect().width);
  await board.getByRole("button", { name: /Phóng to|Zoom in/ }).click();
  await expect.poll(() => map.locator("svg").first().evaluate(el => el.getBoundingClientRect().width)).toBeGreaterThan(width);
  await board.getByRole("button", { name: /Đặt lại góc nhìn|Reset view/ }).click();
  for (const leave of [() => page.goBack(), () => page.goForward(), () => facilities.click()]) {
    const confirmation = page.waitForEvent("dialog").then(async dialog => {
      expect(dialog.type()).toBe("confirm");
      await dialog.dismiss();
    });
    await Promise.all([leave(), confirmation]);
    await expect(page).toHaveURL(/\/ops\/warehouse-builder$/);
    await expect(cell).toContainText("STD-S");
  }
  page.once("dialog", dialog => dialog.accept());
  await page.goBack();
  await expect(page).toHaveURL(/\/ops\/facilities$/);
});

test("BOM pricing follows the selected warehouse and rejects an unavailable destination", async ({ page, request }) => {
  test.setTimeout(90000);
  const bom = ROLE_ACCOUNTS.find(a => a.role === "Business Operations Manager");
  const facilities = Array.from({ length: 101 }, (_, i) => ({ id: i + 1, name: i === 100 ? "South" : "North " + i }));
  await page.route("**/api/admin/facilities?*", route => {
    const start = (Number(new URL(route.request().url()).searchParams.get("PageNumber")) - 1) * 100;
    return route.fulfill({ json: { success: true, data: { items: facilities.slice(start, start + 100), totalPages: 2 } } });
  });
  await page.route("**/api/v1/warehouse-plans**", route => {
    const path = new URL(route.request().url()).pathname;
    const data = path.endsWith("warehouse-plans") ? facilities : {
      revision: "r1", published: [], today: "2026-12-19",
      draft: path.endsWith("/101") ? [[1, ...Array(11).fill(null)]] : null,
      types: [{ id: 1, code: "STD-S", name: "Small", areaM2: 4, rate: null, bookable: true }],
    };
    return route.fulfill({ json: { success: true, data } });
  });
  const rates = [];
  await page.route("**/api/v1/manager/facilities/*/pricing/rates*", route => {
    rates.push(new URL(route.request().url()).pathname);
    return route.fulfill({ json: { success: true, data: { items: [] } } });
  });
  await signInViaApi(page, request, bom.email, "/ops/warehouse-builder");
  const selector = page.locator(".wb header select");
  await selector.selectOption("101");
  await page.locator(".wb [role=alert] a").click();
  await expect.poll(() => rates.length).toBeGreaterThan(0);
  await page.goBack();
  await expect(selector).toHaveValue("101");
  await page.goto(new URL("/ops/pricing?facilityId=99999", page.url()).href);
  await expect(page.getByRole("alert").filter({ hasText: /Không tìm thấy cơ sở|Selected facility unavailable/ })).toBeVisible();
  const initialCalls = rates.length;
  await page.getByRole("button", { name: /South/ }).first().click();
  await page.getByRole("option", { name: /South/ }).click();
  await expect(page).toHaveURL(/\/ops\/pricing$/);
  await expect.poll(() => rates.length).toBeGreaterThan(initialCalls);
  expect([...new Set(rates)]).toEqual(["/api/v1/manager/facilities/101/pricing/rates"]);
  const minimum = page.getByLabel(/^(Giá tối thiểu|Minimum price)$/);
  for (const [from, to, id] of [[/South/, /North 0/, 1], [/North 0/, /South/, 101]]) {
    await page.getByRole("button", { name: from }).first().click();
    await page.getByRole("option", { name: to }).click();
    await expect.poll(() => rates.at(-1)).toBe(`/api/v1/manager/facilities/${id}/pricing/rates`);
    await expect(page.getByTestId("price-ranges-section")).toHaveCount(1);
    await expect(minimum).toHaveValue("");
    await minimum.pressSequentially("2000");
    await expect(minimum).toHaveValue("2000");
  }
});

test("BOM cancels logout without losing the session or edits and confirms only once", async ({ page, request }) => {
  test.setTimeout(90000);
  const bom = ROLE_ACCOUNTS.find(a => a.role === "Business Operations Manager");
  await page.route("**/api/v1/warehouse-plans**", route => {
    const path = new URL(route.request().url()).pathname;
    const data = path.endsWith("warehouse-plans") ? [{ id: 1, name: "Demo" }] : {
      revision: "r1", published: [], draft: null, today: "2026-12-19",
      types: [{ id: 1, code: "STD-S", name: "Small", areaM2: 4, rate: 2500, bookable: true }],
    };
    return route.fulfill({ json: { success: true, data } });
  });
  await signInViaApi(page, request, bom.email, "/ops/warehouse-builder");
  const cell = page.locator(".wb-grid button").first();
  await generateSmall(page.locator(".wb"));
  await expect(cell).toContainText("STD-S");
  const prompts = [];
  page.on("dialog", dialog => {
    prompts.push(dialog.type());
    return prompts.length === 1 ? dialog.dismiss() : dialog.accept();
  });
  const logout = page.locator("#admin-profile-menu button");
  await page.locator(".admin-profile-trigger").click();
  await logout.click();
  expect(prompts).toEqual(["confirm"]);
  expect(await page.evaluate(() => Boolean(localStorage.getItem("accessToken")))).toBe(true);
  await expect(page).toHaveURL(/\/ops\/warehouse-builder$/);
  await expect(cell).toContainText("STD-S");
  if (!await logout.isVisible()) await page.locator(".admin-profile-trigger").click();
  await logout.click();
  await expect(page).toHaveURL(/\/home$/);
  expect(prompts).toEqual(["confirm", "confirm"]);
});

test("BOM cannot resubmit a stale draft and can compare it after reload", async ({ page, request }) => {
  const bom = ROLE_ACCOUNTS.find(a => a.role === "Business Operations Manager");
  let writes = 0;
  await page.route("**/api/v1/warehouse-plans**", route => {
    const path = new URL(route.request().url()).pathname;
    if (route.request().method() === "PUT") {
      writes++;
      return route.fulfill({ status: 409, json: { success: false, message: "Layout.Stale" } });
    }
    const data = path.endsWith("warehouse-plans") ? [{ id: 1, name: "Demo" }] : {
      revision: writes ? "r2" : "r1", published: [], draft: null, today: "2026-12-19",
      types: [{ id: 1, code: "STD-S", name: "Small", areaM2: 4, rate: 2500, bookable: true }],
    };
    return route.fulfill({ json: { success: true, data } });
  });
  await signInViaApi(page, request, bom.email, "/ops/warehouse-builder");
  const board = page.locator(".wb");
  await generateSmall(board);
  const save = board.getByRole("button", { name: /Lưu nháp|Save draft/ });
  await save.click();
  const reload = board.getByRole("button", { name: /Tải lại để đối chiếu|Reload to compare/ });
  await expect(reload).toBeVisible();
  await expect(save).toBeDisabled();
  page.once("dialog", dialog => dialog.accept());
  await reload.click();
  await expect(board.locator("details")).toContainText("STD-S");
  await expect(board.locator(".wb-grid button").first()).toContainText("+");
  expect(writes).toBe(1);
});
