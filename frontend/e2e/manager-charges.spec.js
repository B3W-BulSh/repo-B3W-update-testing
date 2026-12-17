import { test, expect, signInViaApi } from "./fixtures/index.js";
import { ROLE_ACCOUNTS } from "./fixtures/accounts.js";

const manager = ROLE_ACCOUNTS.find(a => a.role === "Facility Manager");
const path = "/manager/charge-proposals";
const list = "**/manager/facilities/*/charge-proposals*";
const reply = (route, data) => route.fulfill({ json: { success: true, data } });

test("Finance links to charge approvals even without pending proposals", async ({ page, request }) => {
  await page.route(list, route => reply(route, []));
  await signInViaApi(page, request, manager.email, "/manager/dashboard");
  await page.locator(".fm-sections").getByText("Tài chính").click();
  await page.locator(".fm-rail:visible").getByText("Duyệt phụ phí").click();
  await expect(page.locator(".charge-empty")).toContainText("Chưa có đề xuất phụ phí");
  await expect(page.locator(".fm-rail:visible nav h2")).toHaveText(["Tài chính"]);
  await expect(page.locator(".fm-sections [aria-current]")).toHaveText("Tài chính");
  await expect(page.locator(".fm-rail:visible [aria-current=page]")).toHaveText("Duyệt phụ phí");
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Duyệt phụ phí");
  await page.locator(".gobox-language-trigger").first().click();
  await page.locator(".gobox-language-options button[lang=en]").click();
  await expect(page.locator(".fm-rail:visible [aria-current=page]")).toHaveText("Charge approvals");
  await expect(page.locator(".charge-empty")).toContainText("No charge proposals yet");
});

test("Bell opens pending charges and decisions refresh history without real writes", async ({ page, request }) => {
  const rows = [1, 2].map(id => ({ id, customerName: "Demo " + id, agreementNo: "QA-1",
    description: "Thay khóa", amount: 150000, ticketTitle: "Mất chìa khóa",
    proposedByStaffName: "Staff", status: "pending", createdAt: "2026-12-17T02:00:00Z" }));
  await page.route(list, route => reply(route, rows));
  await page.route("**/manager/charge-proposals/*/decide", route => {
    const { decision, reason } = route.request().postDataJSON();
    const row = rows.find(p => route.request().url().endsWith("/" + p.id + "/decide"));
    row.status = decision;
    row.decisionReason = reason;
    return reply(route, decision === "approved" ? { generatedInvoiceNo: "TEST-1" } : {});
  });
  await signInViaApi(page, request, manager.email, "/manager/dashboard");
  const bell = page.locator(".fm-bell > button");
  // Wait for the facility and its pending charges before opening the menu.
  await expect(bell.locator("b")).toBeVisible();
  await bell.click();
  await expect(bell).toHaveAttribute("aria-expanded", "true");
  await page.locator('#fm-alerts a[href="' + path + '"]').click();
  const panel = page.locator(".fm-charges");
  await expect(panel.locator("article")).toHaveCount(2);
  await panel.getByLabel("Ghi chú quyết định").first().fill("Đã kiểm tra");
  await panel.getByText("Duyệt và xuất hóa đơn").first().click();
  await expect(panel.getByRole("status")).toContainText("TEST-1");
  await expect(panel.getByText("Ghi chú quyết định · Đã kiểm tra")).toBeVisible();
  await panel.getByRole("button", { name: "Từ chối", exact: true }).click();
  await expect(panel.locator("fieldset")).toHaveCount(0);
  await panel.locator(".fm-filters").getByText("Đã từ chối").click();
  await expect(panel.locator("article")).toHaveCount(1);
  await expect(panel.locator("article")).toContainText("Demo 2");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => panel.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThan(2);
});

test("A ticket decision refreshes the facility charge queue", async ({ page, request }) => {
  const ticket = { id: 80999, ticketNo: "TK-80999", subject: "Door", description: "Handle broken",
    status: "open", createdAt: "2026-12-16T07:00:00Z", customerName: "Demo", messages: [] };
  const fee = { id: 905, ticketId: ticket.id, amount: 150000, description: "Door lock",
    status: "pending", createdAt: ticket.createdAt };
  let refreshed = false;
  await page.route(list, route => {
    if (fee.status === "approved") refreshed = true;
    return reply(route, [fee]);
  });
  await page.route("**/api/v1/manager/tickets**", route => {
    const url = route.request().url();
    return reply(route, url.endsWith("/charge-proposals") ? [fee] : url.includes("/80999/") ? [] : [ticket]);
  });
  await page.route("**/manager/charge-proposals/*/decide", route => {
    fee.status = route.request().postDataJSON().decision;
    return reply(route, { generatedInvoiceNo: "TEST-2" });
  });
  await signInViaApi(page, request, manager.email, "/manager/tickets");
  await page.locator(".ib-list").getByText(ticket.ticketNo).click();
  await page.locator(".ib-tabs").getByText("Phụ phí").click();
  await page.locator(".ib-charge").getByText("Duyệt phụ phí").click();
  await expect(page.locator(".ib-charge")).toContainText("Đã duyệt");
  await expect.poll(() => refreshed).toBe(true);
});
