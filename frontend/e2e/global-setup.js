import { API_URL, SITE_URL, APP_URL } from "./fixtures/env.js";
import { CUSTOMER, TEST_PASSWORD } from "./fixtures/accounts.js";

// Fail fast with a clear message when the backend or the seeded test accounts are missing,
// instead of 30 s timeouts in every test.
async function qaInstance(base) {
  const url = new URL(base + "/qa/e2e-target");
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) return null;
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(10000) });
  if (!response.ok) return null;
  const { instance } = await response.json();
  return typeof instance === "string" && /^[a-f0-9]{32}$/.test(instance) ? instance : null;
}

export default async function globalSetup(config) {
  // Check before login or any other write, including when reusing a running Vite server.
  const failure = "E2E: Chỉ chạy trên database tạm của qa-pr.ps1. Kiểm tra API và Vite theo frontend/e2e/README.md.";
  const instance = await qaInstance(API_URL).catch(() => null);
  if (!instance) throw new Error(failure);
  if (!config.metadata.apiOnly) {
    const site = new URL(SITE_URL);
    const app = new URL(APP_URL);
    const proxy = await qaInstance(site.origin + "/api").catch(() => null);
    if (proxy !== instance || app.protocol !== site.protocol || app.port !== site.port ||
        !["app.localhost", site.hostname].includes(app.hostname)) throw new Error(failure);
  }

  let res;
  try {
    res = await fetch(`${API_URL}/v1/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: CUSTOMER.email, password: TEST_PASSWORD }),
    });
  } catch (err) {
    throw new Error(`E2E: backend không chạy ở ${API_URL} (${err.cause?.code || err.message}). Chạy API trước, xem e2e/README.md.`);
  }
  if (!res.ok) throw new Error(`E2E: không đăng nhập được ${CUSTOMER.email} qua API (HTTP ${res.status}). Đã chạy database/Local_Test_Accounts.sql chưa?`);
}
