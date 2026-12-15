import { defineConfig, devices } from "@playwright/test";
import { SITE_URL } from "./e2e/fixtures/env.js";

// E2E tests drive the real app: Vite dev server (started here) + .NET API + SQL Server (started by you).
// See e2e/README.md for the setup steps and environment variables.
// The "api" project (e2e/api/) calls the API only, so `--project=api` does not start Vite.
const API_TESTS = /[\\/]api[\\/].*\.spec\.js$/;
const argv = process.argv.join(" ");
const apiOnly = /--project[= ]api(\s|$)/.test(argv);

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [["html", { open: "never" }], ["list"]],
  globalSetup: "./e2e/global-setup.js",
  use: {
    baseURL: SITE_URL,
    locale: "vi-VN",
    timezoneId: "Asia/Ho_Chi_Minh",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "api",
      testMatch: API_TESTS,
    },
    {
      name: "chromium",
      testIgnore: API_TESTS,
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: {
          // Optional: reuse a Chromium already on the machine instead of `npx playwright install chromium`.
          executablePath: process.env.PW_CHROMIUM_PATH || undefined,
          // app.localhost must never go through a corporate/sandbox HTTP proxy.
          args: ["--proxy-bypass-list=localhost;*.localhost;127.0.0.1"],
        },
      },
    },
  ],
  webServer: apiOnly ? undefined : {
    // Port 5173 matches the backend CORS defaults (appsettings.example.json) and README; vite.config.js says 5174 (issue #50).
    command: `npm run dev -- --host localhost --port ${new URL(SITE_URL).port || 80} --strictPort`,
    url: SITE_URL,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
