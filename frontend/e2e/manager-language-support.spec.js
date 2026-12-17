import { test, expect, signInViaApi } from "./fixtures/index.js";
import { ROLE_ACCOUNTS } from "./fixtures/accounts.js";

const email = role => ROLE_ACCOUNTS.find(account => account.role === role).email;
const ok = (route, data) => route.fulfill({ json: { success: true, data } });

test("Manager language selection survives pointer gap and navigation", async ({ page, request }) => {
  await signInViaApi(page, request, email("Facility Manager"), "/manager/dashboard");
  await expect(page.locator(".fm-total")).toBeVisible();
  const trigger = page.locator(".gobox-language-trigger").first();
  await trigger.click();
  const english = page.locator(".gobox-language-options button[lang=en]");
  const a = await trigger.boundingBox();
  const b = await english.boundingBox();
  await page.mouse.move(a.x + a.width / 2, b.y + 10, { steps: 30 });
  await english.click();
  await expect(page.locator(".fm-rail:visible")).toContainText(/overview/i);
  await page.reload();
  await expect(page.locator(".fm-rail:visible")).toContainText(/overview/i);
  await trigger.click();
  await page.locator(".gobox-language-options button[lang=vi]").click();
  await expect(page.locator(".fm-rail:visible")).toContainText(/tổng quan/i);
});

for (const elapsed of [false, true]) {
test("Paid receipt selects the matching rental " + (elapsed ? "after hold expiry" : "during the hold"), async ({ page, request }) => {
  await signInViaApi(page, request, email("Customer"), "/customer/dashboard");
  await page.route("**/payments/80999/status*", route => ok(route, { paymentStatus: "succeeded" }));
  await page.route("**/rentals/my*", route => ok(route, [
    { checkInReservationId: 8, agreementNo: "OTHER-AGREEMENT" },
    { checkInReservationId: 9, agreementNo: "MATCH-9", unitCode: "B9", startDate: "2026-12-18",
      endDate: "2027-01-18", monthlyRate: 10000, depositBalance: 10000 }
  ]));
  await page.evaluate(expired => sessionStorage.setItem("gobox:qr-payment-order", JSON.stringify({
    isLiveOrder: true, paymentId: 80999, reservationId: 9, code: "RSV-9", amount: 20000,
    expiresAt: Date.now() + (expired ? -600000 : 600000), facility: "Demo", size: "Small", duration: "1", date: "18/12/2026"
  })), elapsed);
  await page.goto(new URL("/customer/qr-payment", page.url()).href);
  const receipt = page.locator(".paid-agreement");
  await expect(receipt).toContainText("MATCH-9");
  await expect(receipt).not.toContainText("OTHER-AGREEMENT");
  await page.setViewportSize({ width: 375, height: 812 });
  await expect.poll(() => receipt.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThan(2);
});
}

const ticket = { id: 80999, ticketNo: "TK-80999", subject: "Door", description: "Handle broken",
  status: "open", createdAt: "2026-12-16T07:00:00Z", customerName: "Customer", messages: [] };

test("Customer can reply and sees public messages only", async ({ page, request }) => {
  const messages = [{ id: 1, body: "Private", isInternal: true }];
  await page.route("**/customer/support-tickets**", route => {
    if (route.request().method() === "POST") {
      const row = { id: 2, body: route.request().postDataJSON().body };
      messages.push(row);
      return ok(route, row);
    }
    return ok(route, route.request().url().includes("/80999") ? { ...ticket, messages } : [ticket]);
  });
  await signInViaApi(page, request, email("Customer"), "/customer/support");
  await page.locator("button").filter({ hasText: "visibility" }).first().click();
  const dialog = page.locator("dialog[open]");
  await expect(dialog.locator("blockquote")).toHaveText("“Handle broken”");
  await dialog.locator("textarea").first().fill("Please help");
  await dialog.locator("button[type=submit]").first().click();
  await expect(dialog.locator("ol")).toContainText("Please help");
  await expect(dialog).not.toContainText("Private");
});

test("Manager public reply stays separate from internal notes", async ({ page, request }) => {
  let reply;
  await page.route("**/api/v1/manager/tickets**", route => ok(route, route.request().url().includes("/80999/") ? [] : [ticket]));
  await page.route("**/api/v1/manager/tickets/80999/messages", route => {
    if (route.request().method() === "GET") return ok(route, []);
    reply = route.request().postDataJSON();
    return ok(route, { ...reply, id: 3 });
  });
  await signInViaApi(page, request, email("Facility Manager"), "/manager/tickets");
  await page.locator(".ib-list").getByText("TK-80999").click();
  await expect(page.locator(".ib-detail blockquote")).toHaveText("“Handle broken”");
  await page.locator(".ib-compose textarea").fill("Private");
  await page.locator(".ib-compose .ib-groups button").last().click();
  await expect(page.locator(".ib-compose textarea")).toHaveValue("");
  await page.locator(".ib-compose textarea").fill("On the way");
  await page.locator(".ib-compose .ib-main").click();
  await expect.poll(() => reply).toMatchObject({ body: "On the way", isInternal: false });
});

test("Manager previews and opens a customer's protected ticket attachment", async ({ page, request }) => {
  const attachments = [
    { id: 1, fileName: "door.png", mimeType: "image/png", objectUrl: "/uploads/u1/door.png" },
    { id: 2, fileName: "unsafe.pdf", mimeType: "application/pdf", objectUrl: "javascript:alert(1)" },
  ];
  const authorized = [];
  await page.route("**/api/v1/manager/tickets**", route => ok(route, route.request().url().includes("/80999/") ? [] : [{ ...ticket, attachments }]));
  await page.route("**/uploads/u1/door.png", route => {
    authorized.push(Boolean(route.request().headers().authorization));
    return route.fulfill({ contentType: "image/png", body: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64") });
  });
  await signInViaApi(page, request, email("Facility Manager"), "/manager/tickets");
  await page.locator(".ib-list").getByText("TK-80999").click();
  const image = page.getByRole("button", {name: "door.png"});
  await expect(image.locator("img")).toHaveAttribute("src", /^blob:/);
  await expect(page.getByText("unsafe.pdf")).toHaveCount(0);
  const popup = page.waitForEvent("popup");
  await image.click();
  await expect(await popup).toHaveURL(/^blob:/);
  expect(authorized.length).toBeGreaterThanOrEqual(2);
  expect(authorized.every(Boolean)).toBe(true);
});
