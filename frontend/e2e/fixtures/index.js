import { test as base, expect } from "@playwright/test";
import { API_URL, appUrl } from "./env.js";
import { CUSTOMER, TEST_PASSWORD } from "./accounts.js";
import { BookingPage } from "./booking.js";

// Sign in through the public site's login dialog. The app then hands the session to app.localhost.
export async function loginViaUi(page, email, password = TEST_PASSWORD) {
  await page.goto("/home?auth=login");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Email" }).fill(email);
  await dialog.getByLabel("Mật khẩu", { exact: true }).fill(password);
  await dialog.getByRole("button", { name: "Đăng nhập", exact: true }).click();
}

export async function apiLogin(request, email, password = TEST_PASSWORD) {
  const res = await request.post(`${API_URL}/v1/auth/login`, { data: { email, password } });
  expect(res, `API login for ${email}`).toBeOK();
  return (await res.json()).data.accessToken;
}

// Sign in without the UI: store the same session AuthHandoff stores (accessToken + currentUser from
// /v1/auth/me) on the app origin, then open the dashboard. Tests that are not about the login screen
// use this, so parallel workers do not all load /home and /auth-handoff on the Vite dev server (#202).
// The login screen itself stays covered by e2e/auth/login-roles.spec.js.
export async function signInViaApi(page, request, email, dashboard) {
  const token = await apiLogin(request, email);
  const me = await request.get(`${API_URL}/v1/auth/me`, { headers: { Authorization: `Bearer ${token}` } });
  expect(me, `GET /v1/auth/me for ${email}`).toBeOK();
  const user = JSON.stringify((await me.json()).data);
  const appHost = new URL(appUrl("/")).host;
  await page.addInitScript(({ appHost, token, user }) => {
    if (location.host !== appHost || localStorage.getItem("accessToken")) return;
    for (const store of [localStorage, sessionStorage]) {
      store.setItem("accessToken", token);
      store.setItem("currentUser", user);
    }
  }, { appHost, token, user });
  await page.goto(appUrl(dashboard));
  await expect(page).toHaveURL(appUrl(dashboard));
}

export const test = base.extend({
  // Customer already signed in and on the app dashboard.
  customerPage: async ({ page, request }, provide) => {
    await signInViaApi(page, request, CUSTOMER.email, CUSTOMER.dashboard);
    await provide(page);
  },

  // Booking page object driven by the signed-in customer.
  bookingPage: async ({ customerPage }, provide) => {
    await provide(new BookingPage(customerPage));
  },

  // Reservations created by a test are cancelled afterwards so the seeded units stay free
  // (the local seed has only 2 units per size per facility).
  createdReservations: async ({ request }, provide, testInfo) => {
    const created = [];
    await provide(created); // named "provide", not "use": oxlint treats use() as a React hook
    for (const { id, email } of created) {
      const token = await apiLogin(request, email);
      const res = await request.post(`${API_URL}/v1/reservations/${id}/cancel`, {
        headers: { Authorization: `Bearer ${token}` },
        data: { reason: `E2E cleanup: ${testInfo.title}` },
      });
      if (!res.ok()) console.warn(`E2E cleanup: không hủy được reservation ${id} (HTTP ${res.status()})`);
    }
  },
});

export { expect };
