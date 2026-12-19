import { test, expect, apiLogin } from "../fixtures/index.js";
import { appUrl, API_URL } from "../fixtures/env.js";
import { ROLE_ACCOUNTS, TEST_PASSWORD } from "../fixtures/accounts.js";

for (const same of [true, false]) {
  test("Expired Staff session returns to profile only for the same account: " + same, async ({ page, request }) => {
    test.setTimeout(60000);
    const staff = ROLE_ACCOUNTS.find(a => a.role === "Facility Staff");
    const account = same ? staff : ROLE_ACCOUNTS.find(a => a.role === "Facility Manager");
    const token = await apiLogin(request, staff.email);
    const user = (await (await request.get(API_URL + "/v1/auth/me", { headers: { Authorization: "Bearer " + token } })).json()).data;
    await page.goto(appUrl("/login"));
    await page.evaluate(user => {
      sessionStorage.setItem("accessToken", "expired");
      sessionStorage.setItem("currentUser", JSON.stringify(user));
    }, user);
    await page.goto(appUrl("/account/profile"));
    await expect(page).toHaveURL(/login\?sessionExpired=true/);
    await page.getByRole("textbox", {name:"Email"}).fill(account.email);
    await page.getByLabel("Mật khẩu", {exact:true}).fill(TEST_PASSWORD);
    await page.getByRole("button", { name:"Đăng nhập", exact:true }).click();
    // Profile.jsx routes Staff to the profile tab within their dashboard.
    const destination = appUrl(same ? "/staff/dashboard?tab=profile" : account.dashboard);
    await expect(page).toHaveURL(destination, { timeout:15000 });
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("gobox:expired-return"))).toBeNull();
    await page.reload();
    await expect(page).toHaveURL(destination);
  });
}
