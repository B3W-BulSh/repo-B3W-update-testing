import { test, expect, signInViaApi } from "../fixtures/index.js";
import { ROLE_ACCOUNTS } from "../fixtures/accounts.js";

for (const portal of ["admin", "ops"]) {
  test(`${portal} policy version permissions`, async ({ page, request }) => {
    const account = ROLE_ACCOUNTS.find(a => a.dashboard === `/${portal}/dashboard`);
    const policy = { policyType: "deposit", content: "{}", isApplied: true };
    await page.route("**/api/admin/policies*", route => route.fulfill({
      json: { success: true, data: [
        { ...policy, id: 1, version: "scheduled-test", state: "scheduled", validFrom: "2030-01-01" },
        { ...policy, id: 2, version: "expired-test", state: "expired", validFrom: "2020-01-01", validTo: "2021-01-01" },
      ] },
    }));
    await signInViaApi(page, request, account.email, `/${portal}/policies`);
    await expect(page.getByText("scheduled-test")).toBeVisible();
    await expect(page.getByText("expired-test")).toBeVisible();
    for (const name of [/Tạo phiên bản mới|Create version/, /Áp dụng ngay|Apply now/, /Dùng lại nội dung|Reuse content/]) {
      const button = page.getByRole("button", { name });
      if (portal === "ops") await expect(button).toBeVisible();
      else await expect(button).toHaveCount(0);
    }
  });
}
