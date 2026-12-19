import { test, expect, signInViaApi } from "./fixtures/index.js";
import { ROLE_ACCOUNTS } from "./fixtures/accounts.js";

test("Staff can pick the last task status on short and long lists", async ({page,request})=>{
  const staff = ROLE_ACCOUNTS.find(m=>m.role==="Facility Staff");
  let count = 1;
  await page.route("**/staff/tasks?*",route=>route.fulfill({json:{success:true,data:
    Array.from({length:count},(_,i)=>({id:i+1,title:"Task "+i,taskType:"maintenance",maintenanceUnitId:2,maintenanceLocation:"A2",maintenanceCategory:"door",maintenanceDescription:"Fix the door hinge",status:"todo",progressPercent:0}))
  }}));
  await page.setViewportSize({width:1440,height:960});
  await signInViaApi(page,request,staff.email,staff.dashboard);
  const section=page.locator("section").filter({has:page.getByRole("tablist")}).last();
  const status=section.locator('fieldset [aria-haspopup="listbox"]');
  for(const n of [1,8]){
    count=n;
    if(n>1) await page.reload();
    await expect(status).toHaveCount(n);
    await expect(section).toContainText("A2");
    await expect(section).toContainText(/Cửa kho|Door/);
    await expect(section).toContainText("Fix the door hinge");
    if(n===1) expect(await section.evaluate(el=>innerHeight-el.getBoundingClientRect().bottom)).toBeLessThan(50);
    await status.last().click();
    await page.getByRole("option").last().click({timeout:4000});
    // Last status is "blocked". The browser runs in vi-VN, so the label must be the Vietnamese one
    // only (no English, no mixed "Severe / Blocked").
    await expect(status.last()).toContainText("Hư hỏng nặng - báo Quản lý đổi kho");
    await expect(status.last()).not.toContainText(/Severe|Blocked/);
  }
});
