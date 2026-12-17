// API smoke test: calls the .NET API directly, no browser (Playwright `request` fixture).
// Read-only by design: only GET requests and logins. It creates, changes and deletes no business data
// (a login only adds a login-history row), so it can run again and again against the same database.
// Run: npm run test:api  (see e2e/README.md). Accounts: fake @example.test users from Local_Test_Accounts.sql.
import { test, expect } from "@playwright/test";
import { API_URL } from "../fixtures/env.js";
import { TEST_PASSWORD } from "../fixtures/accounts.js";

const API_ORIGIN = new URL(API_URL).origin;
const api = (path) => `${API_URL}${path}`;

// Role names as /v1/auth/me returns them.
const ACCOUNTS = {
  customer: { email: "customer.one@example.test", role: "Customer" },
  staff: { email: "staff.hcm@example.test", role: "Staff" },
  manager: { email: "manager.hcm@example.test", role: "Manager" },
  operations: { email: "operations@example.test", role: "BusinessOperationsManager" },
  admin: { email: "administrator@example.test", role: "Admin" },
};

// Expected status per role for read endpoints (permission matrix, docs/SRS.md section 10).
// A role left out of `allow` must get 403; anonymous must get 401.
// Admin is left out of the facility endpoints on purpose: today it gets 200 there, which is open bug #222.
const ACCESS = [
  { path: "/v1/reservations/my", allow: ["customer"], deny: ["staff", "manager", "operations", "admin"] },
  { path: "/v1/rentals/my", allow: ["customer"], deny: ["staff", "manager", "operations", "admin"] },
  { path: "/v1/customer/vouchers", allow: ["customer"], deny: ["staff", "manager", "operations", "admin"] },
  { path: "/v1/staff/my-facility", allow: ["staff", "manager"], deny: ["customer", "operations"] },
  { path: "/v1/manager/facilities/{facilityId}/check-ins", allow: ["manager"], deny: ["customer", "staff"] },
  { path: "/manager/pricing/price-ranges", allow: ["manager", "operations"], deny: ["customer", "staff"] },
  { path: "/admin/dashboard/overview", allow: ["operations", "admin"], deny: ["customer", "staff", "manager"] },
  { path: "/admin/users", allow: ["admin"], deny: ["customer", "staff", "manager", "operations"] },
  { path: "/admin/audit-logs", allow: ["admin"], deny: ["customer", "staff", "manager", "operations"] },
];

const sessions = {};
let managerFacilityId;
let otherFacilityId;

const auth = (who) => ({ headers: { Authorization: `Bearer ${sessions[who].token}` } });
const withFacility = (path) => path.replace("{facilityId}", String(managerFacilityId));

test.describe.configure({ mode: "serial" });

test.beforeAll(async ({ request }) => {
  for (const [who, account] of Object.entries(ACCOUNTS)) {
    const res = await request.post(api("/v1/auth/login"), { data: { email: account.email, password: TEST_PASSWORD } });
    expect(res, `login ${account.email}`).toBeOK();
    const token = (await res.json()).data?.accessToken;
    expect(token, `access token for ${account.email}`).toBeTruthy();
    sessions[who] = { token };
  }
  // The FM's own facility comes from my-facility; /auth/me lists every facility for an FM (bug #247).
  const mine = await request.get(api("/v1/staff/my-facility"), auth("manager"));
  expect(mine, "GET /v1/staff/my-facility for manager.hcm").toBeOK();
  managerFacilityId = (await mine.json()).data.facilityId;
  const facilities = (await (await request.get(api("/v1/facilities"))).json()).data.items;
  otherFacilityId = facilities.find((f) => f.id !== managerFacilityId)?.id;
  expect(managerFacilityId, "manager.hcm has a facility").toBeTruthy();
  expect(otherFacilityId, "a second facility exists").toBeTruthy();
});

test.describe("Hệ thống và dữ liệu công khai", () => {
  test("/health trả Healthy", async ({ request }) => {
    const res = await request.get(`${API_ORIGIN}/health`);
    expect(res.status()).toBe(200);
    expect(await res.text()).toContain("Healthy");
  });

  test("danh sách cơ sở công khai có HCM-TD và HN-CG", async ({ request }) => {
    const res = await request.get(api("/v1/facilities"));
    expect(res).toBeOK();
    const codes = (await res.json()).data.items.map((f) => f.code);
    expect(codes).toEqual(expect.arrayContaining(["HCM-TD", "HN-CG"]));
  });

  test("loại kho xem được khi chưa đăng nhập và pricing-config cũ đã gỡ (#252)", async ({ request }) => {
    const unitTypesRes = await request.get(api("/v1/unit-types"));
    expect(unitTypesRes, "/v1/unit-types").toBeOK();
    expect((await unitTypesRes.json()).success, "/v1/unit-types").toBe(true);

    const legacyRes = await request.get(api("/v1/pricing-config"));
    expect(legacyRes.status(), "/v1/pricing-config").toBe(404);
  });
});

test.describe("Đăng nhập và token", () => {
  for (const [who, account] of Object.entries(ACCOUNTS)) {
    test(`${account.email} đăng nhập, /auth/me trả vai trò ${account.role}`, async ({ request }) => {
      const res = await request.get(api("/v1/auth/me"), auth(who));
      expect(res).toBeOK();
      const me = (await res.json()).data;
      expect(me.email).toBe(account.email);
      expect(me.roles).toContain(account.role);
    });
  }

  test("sai mật khẩu trả 401 và không có token", async ({ request }) => {
    const res = await request.post(api("/v1/auth/login"), {
      data: { email: ACCOUNTS.customer.email, password: `${TEST_PASSWORD}-wrong` },
    });
    expect(res.status()).toBe(401);
    expect((await res.json().catch(() => ({}))).data?.accessToken).toBeFalsy();
  });

  test("chưa đăng nhập hoặc token giả thì /auth/me trả 401", async ({ request }) => {
    expect((await request.get(api("/v1/auth/me"))).status()).toBe(401);
    const forged = await request.get(api("/v1/auth/me"), { headers: { Authorization: "Bearer abc.def.ghi" } });
    expect(forged.status()).toBe(401);
  });

  test("file upload riêng tư không mở được khi chưa đăng nhập (#193)", async ({ request }) => {
    expect((await request.get(`${API_ORIGIN}/uploads/smoke-not-a-real-file.png`)).status()).toBe(401);
  });
});

test.describe("Phân quyền theo vai trò", () => {
  for (const { path, allow, deny } of ACCESS) {
    test(`GET ${path}: ${allow.join(", ")} được; ${deny.join(", ")} bị chặn; ẩn danh 401`, async ({ request }) => {
      const url = api(withFacility(path));
      expect((await request.get(url)).status(), "anonymous").toBe(401);
      for (const who of allow) expect((await request.get(url, auth(who))).status(), who).toBe(200);
      for (const who of deny) expect((await request.get(url, auth(who))).status(), who).toBe(403);
    });
  }

  test("FM không xem được check-in của cơ sở mình không quản lý", async ({ request }) => {
    const res = await request.get(api(`/v1/manager/facilities/${otherFacilityId}/check-ins`), auth("manager"));
    expect(res.status()).toBe(403);
  });
});

// Known open bugs. test.fail() keeps the run green while the bug exists and reports
// "expected to fail" as a failure once it is fixed: then remove the test.fail line.
test.describe("Lỗi đã biết, chưa sửa", () => {
  test("/auth/me của FM chỉ liệt kê cơ sở được giao (#247)", async ({ request }) => {
    test.fail(true, "Bug #247: Manager gets every facility in assignedFacilityIds");
    const me = (await (await request.get(api("/v1/auth/me"), auth("manager"))).json()).data;
    expect(me.assignedFacilityIds).toEqual([managerFacilityId]);
  });

  test("Admin không gọi được API vận hành của FM (#222)", async ({ request }) => {
    test.fail(true, "Bug #222: Admin gets 200 on FM operations endpoints");
    const res = await request.get(api(`/manager/facilities/${managerFacilityId}/units`), auth("admin"));
    expect(res.status()).toBe(403);
  });
});
