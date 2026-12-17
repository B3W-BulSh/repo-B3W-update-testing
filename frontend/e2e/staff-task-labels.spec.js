import { test, expect, signInViaApi } from "./fixtures/index.js";
import { ROLE_ACCOUNTS } from "./fixtures/accounts.js";

test("Staff tasks show the correct facility and the Requests tab", async ({ page, request }) => {
  const staff = ROLE_ACCOUNTS.find(account => account.dashboard === "/staff/dashboard");
  const facility = page.waitForResponse(r => r.url().endsWith("/v1/staff/my-facility"))
    .then(r => r.json()).then(json => json.data);
  await page.route("**/staff/tasks?*", async route => {
    const { facilityId, facilityCode } = await facility;
    await route.fulfill({ json: { success: true, data: [
      { id: 11, facilityId, facilityCode, title: "Kiểm tra khóa", status: "todo" },
      { id: 12, facilityId: 999999, facilityCode: "OTHER", title: "Kiểm tra cổng", status: "todo" },
    ] } });
  });
  await signInViaApi(page, request, staff.email, staff.dashboard);
  const board = page.getByRole("region", { name: "Nhiệm vụ và yêu cầu hôm nay" });
  await expect(board.getByText((await facility).facilityName, { exact: true })).toHaveCount(1);
  await expect(board.getByText("OTHER", { exact: true })).toBeVisible();
  const requests = board.getByRole("tab", { name: /Yêu cầu/ });
  await requests.click();
  await expect(requests).toHaveAttribute("aria-selected", "true");
});
