import { test, expect, signInViaApi } from "./fixtures/index.js";
import { ROLE_ACCOUNTS } from "./fixtures/accounts.js";

test("Manage and check-in buttons share the wave and sheen with inverse colours", async ({page,request}) => {
  const customer = ROLE_ACCOUNTS.find(m=>m.role==="Customer");
  await page.route("**/v1/rentals/my*",route=>route.fulfill({json:{success:true,data:[{
    agreementId:1001,facilityId:1,facilityName:"GoBox",unitCode:"A1",unitId:1,status:"active",
    startDate:"2026-12-17",endDate:"2030-01-01",checkInReservationId:999
  }]}}));
  await page.emulateMedia({reducedMotion:"no-preference"});
  await signInViaApi(page,request,customer.email,"/customer/my-units");
  const buttons = page.locator(".mu-actions .unit-action-wave");
  await expect(buttons).toHaveCount(2);
  const [manage,pass] = await buttons.evaluateAll(els=>els.map(el=>({
    base:getComputedStyle(el).backgroundColor,
    fill:getComputedStyle(el,"::before").backgroundColor,
    slide:getComputedStyle(el,"::before").transitionDuration,
    sheen:getComputedStyle(el,"::after").animationName
  })));
  expect(manage.base).not.toBe(pass.base);
  expect(manage).toEqual({...pass,base:pass.fill,fill:pass.base});
  expect(manage.sheen).toBe("checkin-sheen");
  expect(manage.slide).toBe("0.52s");
  await page.emulateMedia({reducedMotion:"reduce"});
  expect(await buttons.first().evaluate(el=>getComputedStyle(el,"::after").animationName)).toBe("none");
});

test("Storage pass fades in and animates masked PIN digits without unlocking", async ({page,request})=>{
  const customer = ROLE_ACCOUNTS.find(m=>m.role==="Customer");
  await page.route("**/v1/rentals/my*",route=>route.fulfill({json:{success:true,data:[{
    agreementId:1001,facilityId:1,facilityName:"GoBox",unitCode:"A1",unitId:1,status:"active",
    startDate:"2026-12-17",endDate:"2030-01-01",checkedInAt:"2026-12-17T10:00:00+07:00"
  }]}}));
  await page.route("**/1001/access-credentials*",route=>route.fulfill({json:{success:true,data:{status:"active"}}}));
  await page.emulateMedia({reducedMotion:"no-preference"});
  await signInViaApi(page,request,customer.email,"/customer/storage-pass?agreementId=1001");
  await expect(page.locator(".storage-entry-main")).toHaveCSS("opacity","1");
  await page.locator("#entry-pin").fill("123");
  const digits = page.locator(".entry-code-cell > span").filter({hasText:"•"});
  await expect(digits).toHaveCount(3);
  await expect(digits.last()).toHaveCSS("opacity","1");
  await expect(digits.last()).toHaveText("•");
});
