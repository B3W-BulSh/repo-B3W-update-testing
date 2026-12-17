import { test, expect } from "@playwright/test";
import { API_URL } from "../fixtures/env.js";
import { CUSTOMER, ROLE_ACCOUNTS, TEST_PASSWORD } from "../fixtures/accounts.js";

const api = (path) => `${API_URL}${path}`;

async function loginToken(request, email) {
  const res = await request.post(api("/v1/auth/login"), {
    data: { email, password: TEST_PASSWORD },
  });
  expect(res.ok(), `login ${email}`).toBe(true);
  return (await res.json()).data.accessToken;
}

test.describe("Flow 4 (#250): Voucher rules[] BOM -> Customer", () => {
  test("BOM tạo voucher giới hạn HN-CG + >=3 tháng; Customer bị chặn ở HCM-TD / 1 tháng và áp thành công ở HN-CG 3 tháng", async ({ request }) => {
    const bomAccount = ROLE_ACCOUNTS.find((a) => a.dashboard === "/ops/dashboard");
    const bomToken = await loginToken(request, bomAccount.email);
    const customerToken = await loginToken(request, CUSTOMER.email);

    const bomAuth = { headers: { Authorization: `Bearer ${bomToken}` } };
    const custAuth = { headers: { Authorization: `Bearer ${customerToken}` } };

    // Resolve HCM-TD, HN-CG, and STD-S IDs dynamically from live API
    const facRes = await request.get(api("/v1/facilities"));
    expect(facRes.ok()).toBe(true);
    const facilities = (await facRes.json()).data.items;
    const hcm = facilities.find((f) => f.code === "HCM-TD");
    const hn = facilities.find((f) => f.code === "HN-CG");
    expect(hcm && hn, "HCM-TD and HN-CG must exist").toBeTruthy();

    const utRes = await request.get(api("/v1/unit-types"));
    expect(utRes.ok()).toBe(true);
    const unitTypes = (await utRes.json()).data.items ?? (await utRes.json()).data;
    const stdS = unitTypes.find((u) => u.code === "STD-S");
    expect(stdS, "STD-S must exist").toBeTruthy();

    const now = new Date();
    const validFrom = new Date(now.getTime() - 3600_000).toISOString();
    const validTo = new Date(now.getTime() + 7 * 24 * 3600_000).toISOString();
    const startDate = new Date(now.getTime() + 24 * 3600_000).toISOString().slice(0, 10);

    // 1. Code < 3 chars rejected (422)
    const shortCodeRes = await request.post(api("/manager/promotions"), {
      ...bomAuth,
      data: {
        code: "AB",
        name: "Short code",
        discountType: "percentage",
        discountValue: 10,
        validFrom,
        validTo,
        isActive: true,
        rules: [],
      },
    });
    expect(shortCodeRes.status()).toBe(422);

    // 2. validFrom >= validTo rejected (422)
    const badDateRes = await request.post(api("/manager/promotions"), {
      ...bomAuth,
      data: {
        code: `BADDATE_${Date.now().toString().slice(-6)}`,
        name: "Bad dates",
        discountType: "percentage",
        discountValue: 10,
        validFrom: validTo,
        validTo: validFrom,
        isActive: true,
        rules: [],
      },
    });
    expect(badDateRes.status()).toBe(422);

    // 3. Create valid voucher restricted to HN-CG + >= 3 months
    const code = `PW250_${Date.now().toString().slice(-6)}`;
    const createRes = await request.post(api("/manager/promotions"), {
      ...bomAuth,
      data: {
        code,
        name: "Playwright HN-CG 3M",
        discountType: "percentage",
        discountValue: 20,
        maxDiscountAmount: 300000,
        usageLimit: 50,
        perCustomerLimit: 2,
        validFrom,
        validTo,
        isActive: true,
        rules: [
          { ruleType: "facility", operator: "eq", ruleValue: String(hn.id) },
          { ruleType: "minimum_months", operator: "gte", ruleValue: "3" },
        ],
      },
    });
    expect(createRes.ok(), await createRes.text()).toBe(true);
    const created = (await createRes.json()).data;
    expect(created.code).toBe(code);
    expect(created.usedCount).toBe(0);
    expect(created.rules).toHaveLength(2);

    try {
      // 4. Customer tries voucher at HCM-TD (wrong facility) -> rejected
      const wrongFacRes = await request.post(api("/v1/pricing/quote"), {
        ...custAuth,
        data: {
          facilityId: hcm.id,
          unitTypeId: stdS.id,
          startDate,
          durationMonths: 3,
          promotionCode: code,
        },
      });
      expect(wrongFacRes.ok(), "HCM-TD must reject HN-CG voucher").toBe(false);

      // 5. Customer tries voucher at HN-CG for 1 month (< 3) -> rejected
      const shortDurRes = await request.post(api("/v1/pricing/quote"), {
        ...custAuth,
        data: {
          facilityId: hn.id,
          unitTypeId: stdS.id,
          startDate,
          durationMonths: 1,
          promotionCode: code,
        },
      });
      expect(shortDurRes.ok(), "1-month duration must reject >=3m voucher").toBe(false);

      // 6. Customer applies voucher at HN-CG for 3 months -> succeeds with discount > 0
      const okQuoteRes = await request.post(api("/v1/pricing/quote"), {
        ...custAuth,
        data: {
          facilityId: hn.id,
          unitTypeId: stdS.id,
          startDate,
          durationMonths: 3,
          promotionCode: code,
        },
      });
      expect(okQuoteRes.ok(), await okQuoteRes.text()).toBe(true);
      const quote = (await okQuoteRes.json()).data;
      expect(quote.appliedPromotionCode).toBe(code);
      expect(quote.discountAmount).toBeGreaterThan(0);
    } finally {
      // Clean up: deactivate the test voucher so demo catalog stays clean
      await request.put(api(`/manager/promotions/${created.id}/status`), {
        ...bomAuth,
        data: { isActive: false },
      });
    }
  });
});
