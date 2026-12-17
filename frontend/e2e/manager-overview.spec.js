import { test, expect, signInViaApi } from "./fixtures/index.js";
import { ROLE_ACCOUNTS } from "./fixtures/accounts.js";

// Chrome resolves app.localhost automatically. Node's route.fetch may not on Windows.
// Keep the same Vite API proxy, port, path and query for local dashboard requests.
function fetchDashboard(route) {
  const url = new URL(route.request().url());
  if (url.hostname === "app.localhost") url.hostname = "localhost";
  return route.fetch({ url: url.href });
}

test("Manager dashboard shows facility data, interactive schedule and navigation", async ({ page, request }) => {
  const manager = ROLE_ACCOUNTS.find(m => m.dashboard === "/manager/dashboard");
  const result = page.waitForResponse(r => r.request().method() === "GET" && /facilities\/\d+\/dashboard/.test(r.url()));
  await signInViaApi(page, request, manager.email, manager.dashboard);
  const { data } = await (await result).json();
  await expect(page.locator(".fm-total")).toContainText(String(data.totalUnits));
  await expect(page.locator(".fm-rate strong")).toHaveText(data.occupancyRate.toFixed(1) + "%");
  await expect(page.locator(".fm-sections a")).toHaveCount(4);
  const links = page.locator(".fm-rail nav a:visible");
  await expect(links).toHaveText(["Số liệu", "Bảng việc"]);
  await expect(page.locator("#fm-details, #fm-handover, .fm-arrivals")).toHaveCount(0);
  await expect(page.locator(".fm-primary .fm-total")).toBeVisible();
  await expect(page.locator(".fm-revenue strong")).toBeVisible();
  await page.setViewportSize({width:1024,height:768});
  const cards = page.locator(".fm-activity > section");
  await expect(cards).toHaveCount(2);
  expect(await cards.evaluateAll(nodes=>nodes[0].offsetTop === nodes[1].offsetTop)).toBeTruthy();
  expect(await page.locator(".fm-units-summary").evaluate(el=>{
    const rect = el.getBoundingClientRect();
    return rect.bottom - el.querySelector("dl").getBoundingClientRect().bottom;
  })).toBeLessThan(50);
  await page.setViewportSize({width:390,height:844});
  await page.locator(".fm-bell > button").click();
  await expect(page.locator("#fm-alerts > a")).toBeInViewport();
  expect(await page.locator("#fm-alerts").evaluate(el=>{
    const rect=el.getBoundingClientRect();
    return rect.left >= 0 && rect.right <= innerWidth;
  })).toBeTruthy();
  await page.keyboard.press("Escape");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.setViewportSize({width:1366,height:768});
  await page.locator(".fm-revenue").click();
  await expect(page.locator(".fm-dashboard h1")).toHaveText("Doanh thu");
  const bell = page.locator(".fm-bell > button");
  await bell.click();
  await expect(page.locator("#fm-alerts")).toBeVisible();
  const count = await page.locator("#fm-alerts div a").count();
  if (count) await expect(bell.locator("b")).toHaveText(String(count));
  await page.keyboard.press("Escape");
  await expect(bell).toBeFocused();
  await bell.click();
  await page.locator("#fm-alerts > a").click();
  const filters = page.locator(".fm-filters button");
  await expect(filters).toHaveCount(4);
  const clock = page.locator(".fm-sync time");
  await expect(clock).toContainText(/Cập nhật lúc.*\d{2}:\d{2}/);
  const before = await clock.getAttribute("datetime");
  await page.locator(".fm-sync button").click();
  await expect(clock).not.toHaveAttribute("datetime", before);
  await expect(page.locator(".fm-attention footer")).toHaveCount(0);
  await expect(page.getByRole("tablist")).toHaveCount(0);
  for (const [i, group] of ["urgent", "approval", "notice", "all"].entries()) {
    const filter = filters.nth((i+1)%4);
    await filter.click();
    await expect(filter).toHaveAttribute("aria-pressed","true");
    await expect(page.locator(".fm-alert-row")).toHaveCount(Number(await filter.locator("span").innerText()));
    if (group !== "all") await expect(page.locator(".fm-attention [data-group]:not([data-group="+group+"])")).toHaveCount(0);
  }
  await page.setViewportSize({width:360,height:800});
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.setViewportSize({width:1366,height:850});
  await expect(page.locator(".fm-primary, #fm-handover")).toHaveCount(0);
  await links.last().click();
  const openTask = page.locator(".fm-new-task");
  await expect(openTask).toHaveText("Giao việc");
  await page.locator("[popovertarget]").click();
  await expect(page.locator("#fm-work-help")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#fm-handover")).toHaveCount(0);
  await page.setViewportSize({width:360,height:800});
  await openTask.click();
  const taskDialog = page.locator(".fm-task-dialog");
  await expect(taskDialog.locator("footer button[type=submit]")).toBeInViewport();
  await taskDialog.locator("fieldset label").last().click();
  await expect(taskDialog.locator("textarea")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(openTask).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.setViewportSize({width:1366,height:850});
  await page.locator(".fm-sections a").nth(1).click();
  await page.locator('.fm-rail a[href="/manager/reservations"]:visible').click();
  await expect(page.locator(".rs-panel table")).toBeVisible();
  await expect(page.locator("#fm-handover")).toHaveCount(0);
  await expect(page.locator(".dashboard-theme")).toHaveCount(0);
  await expect(page.locator("html")).toHaveAttribute("data-manager-theme", "light");
  for (const width of [1280, 1024, 820, 390, 360]) {
    await page.setViewportSize({ width, height: 850 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  const first = page.locator(".rs-panel .fm-assign").first();
  if (await first.count()) {
    await first.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect.poll(async () => dialog.evaluate(d => {
      const r = d.getBoundingClientRect();
      return Math.abs(r.left + r.width/2 - innerWidth/2) + Math.abs(r.top + r.height/2 - innerHeight/2);
    })).toBeLessThan(2);
    const picker = dialog.locator(".fm-pick select");
    if (await picker.isEnabled() && await picker.locator("option").count() > 1) {
      if (await picker.inputValue()) await picker.selectOption({index:0});
      else await picker.selectOption({index:1});
      const save = dialog.locator(".fm-pick button");
      await expect(save).toBeVisible();
      expect(await save.evaluate(b => b.scrollWidth <= b.clientWidth && b.getBoundingClientRect().height <= 48)).toBeTruthy();
    }
    expect(await dialog.evaluate(d=>d.scrollWidth <= d.clientWidth)).toBeTruthy();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  }
  await page.locator(".fm-sections a").nth(1).click();
  await page.getByRole("button", { name: /^(Mở trình đơn|Toggle navigation menu)$/ }).click();
  await expect(links).toHaveCount(5);
  await page.locator('.fm-rail a[href="/manager/units"]:visible').click();
  await expect(page.locator(".unit-map")).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator(".fm-sections [aria-current]")).toHaveText("Vận hành");
  for (const [index, count] of [[2,1],[3,4]]) {
    await page.locator(".fm-sections a").nth(index).click();
    await expect(links).toHaveCount(count);
    if (index === 3) await expect(page.locator('.fm-rail a[href="/manager/charge-proposals"]:visible')).toHaveCount(1);
  }
  await page.locator(".fm-sections a").first().click();
  await expect(page.locator(".fm-primary")).toBeVisible();
});

test("Assign check-in from the board without leaving it or writing to the facility", async ({page,request}) => {
  const manager = ROLE_ACCOUNTS.find(m => m.role === "Facility Manager");
  let assigned = false;
  const id = 80999;
  await page.route("**/manager/facilities/*/dashboard*", async route => {
    const response = await fetchDashboard(route);
    const json = await response.json();
    json.data.dailySchedule.workItems = assigned ? [] : [{
      source:"reservation", id, type:"check_in", title:"RSV-SAMPLE · A1", status:"todo", dueAt:new Date().toISOString()
    }];
    await route.fulfill({response,json});
  });
  await page.route("**/manager/facilities/*/check-ins*", route => route.fulfill({json:{success:true,data:[
    {reservationId:id,reservationCode:"RSV-SAMPLE",assignedUnitCode:"A1",assignedUnitId:1,unitTypeName:"Small",unitTypeId:7,availableBackupUnits:[{unitId:2,unitTypeId:7,physicalStatus:"available"}]}
  ]}}));
  await page.route("**/manager/facilities/*/staff*", route => route.fulfill({json:{success:true,data:[
    {employeeId:70001,fullName:"Test employee",employmentStatus:"active",assignmentRole:"facility_staff"}
  ]}}));
  await page.route("**/manager/reservations/*/assign-staff", async route => {
    assigned = route.request().url().endsWith("/80999/assign-staff") && route.request().postDataJSON().staffUserId === 70001;
    await route.fulfill({json:{success:true,data:{assignedStaffName:"Test employee"}}});
  });
  await page.route("**/manager/facilities/*/units?*", route=>route.fulfill({json:{success:true,data:{items:[1,2,3].map(id=>({
    id,unitCode:"A"+id,unitTypeId:7,unitTypeCode:"STD-S",physicalStatus:id===1?"reserved":"available",isListed:true
  }))}}}));
  let maintenance;
  await page.route("**/manager/facilities/*/staff-tasks", route=>{
    maintenance=route.request().postDataJSON();
    return route.fulfill({json:{success:true,data:{}}});
  });
  await signInViaApi(page,request,manager.email,"/manager/dashboard?tab=tasks");
  await page.locator(".fm-new-task").click();
  await expect(page.locator(".fm-task-dialog")).toBeVisible();
  await expect(page.locator(".fm-task-dialog small")).toBeInViewport();
  const form=page.locator("form").filter({has:page.locator('[name="location"]')});
  await form.locator('[name="staff"]').selectOption("70001");
  await form.locator('[name="title"]').fill("Check door");
  await form.locator('[name="location"]').selectOption("area");
  await form.locator('[name="area"]').fill("Cổng chính");
  expect(await form.locator('[name="area"]').evaluate(el=>el.checkValidity())).toBe(true);
  await form.locator('[name="location"]').selectOption("2");
  await form.locator('[name="category"]').selectOption("door");
  await form.locator('textarea').fill("Fix the door hinge");
  await form.locator('button').last().click();
  await expect.poll(()=>maintenance).toMatchObject({maintenanceUnitId:2,maintenanceCategory:"door",maintenanceDescription:"Fix the door hinge"});
  const button = page.locator("article .fm-assign");
  await button.click({timeout:8000});
  await page.locator("dialog .fm-pick select").selectOption("70001");
  await page.locator(".fm-change").click();
  const swap = page.locator("dialog.fm-swap");
  await expect(swap).toBeVisible();
  await expect(swap.getByText("2.5D")).toHaveCount(0);
  await expect(swap.locator("select")).toHaveCount(0);
  await expect(swap.locator(".warehouse-orbit canvas")).toBeVisible();
  await expect.poll(()=>swap.evaluate(d=>d.scrollHeight-d.clientHeight)).toBeLessThan(2);
  await expect(swap.locator("button[data-unit-id]")).toHaveCount(1);
  await swap.locator('button[data-unit-id="2"]').click();
  await expect(swap.locator("output")).toContainText("A2");
  await expect(swap.locator(".fm-confirm")).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(swap).toHaveCount(0);
  await expect(page.locator(".fm-pick select")).toHaveValue("70001");
  await page.locator("dialog .fm-pick button").click();
  await expect(button).toHaveCount(0);
  expect(assigned).toBeTruthy();
  await page.unrouteAll({behavior:"wait"});
  await expect(page).toHaveURL(/dashboard[?]tab=tasks/);
});

test("Cancel internal work only after confirmation and a reason", async ({page,request}) => {
  const manager = ROLE_ACCOUNTS.find(m => m.role === "Facility Manager");
  const requests = [];
  let cancelled = false;
  await page.route("**/manager/facilities/*/dashboard*", async route => {
    const response = await fetchDashboard(route);
    const json = await response.json();
    const dueAt = new Date().toISOString();
    json.data.dailySchedule.workItems = [
      {source:"reservation",id:81201,type:"check_in",status:"todo",title:"RSV-20261216-01010 · Gobox2-COLD-A1 · Nguyen Minh Anh",dueAt},
      {source:"reservation",id:81200,type:"check_in",status:"todo",title:"RSV-TEST",dueAt},
      ...cancelled ? [] : [{source:"task",id:81199,type:"maintenance",status:"todo",title:"Door test",dueAt,canCancel:true}]
    ];
    await route.fulfill({response,json});
  });
  await page.route("**/manager/facilities/*/staff-tasks/*/cancel", async route => {
    requests.push(route.request().postDataJSON());
    if (requests.length === 1) return route.fulfill({status:409,json:{success:false}});
    cancelled = true;
    await route.fulfill({json:{success:true,data:true}});
  });
  await signInViaApi(page,request,manager.email,"/manager/dashboard?tab=tasks");
  const rows = page.locator("article.fm-work-row");
  await expect(rows).toHaveCount(3);
  for (const width of [1440, 1024, 390]) {
    await page.setViewportSize({width,height:800});
    const positions = await rows.evaluateAll(list=>list.map(row=>({
      columns: Array.from(row.children, el=>Math.round(el.getBoundingClientRect().left)),
      overflow: row.scrollWidth > row.clientWidth
    })));
    expect(positions.every(row=>!row.overflow)).toBeTruthy();
    expect(positions[0].columns).toEqual(positions[1].columns);
    expect(positions[0].columns.slice(0,3)).toEqual(positions[2].columns.slice(0,3));
  }
  const cancel = page.getByRole("button",{name:/^(Hủy nhiệm vụ|Cancel task)$/});
  await expect(cancel).toHaveCount(1);
  await cancel.click();
  const dialog = page.getByRole("dialog");
  const confirm = dialog.locator('button[type="submit"]');
  await dialog.locator("textarea").fill("   ");
  await expect(confirm).toBeDisabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(requests).toHaveLength(0);
  await cancel.click();
  await dialog.locator("textarea").fill("  duplicate entry  ");
  await confirm.click();
  await expect(dialog.getByRole("alert")).toBeVisible();
  await confirm.click();
  await expect(cancel).toHaveCount(0);
  await expect(page.locator("article").filter({hasText:"RSV-TEST"})).toBeVisible();
  expect(requests).toEqual([{reason:"duplicate entry"},{reason:"duplicate entry"}]);
  await page.unrouteAll({behavior:"wait"});
});

test("Manager task board belongs to Overview only and replaces the old shifts page", async ({page, request}) => {
  const manager = ROLE_ACCOUNTS.find(m => m.role === "Facility Manager");
  const shiftRequests = [];
  page.on("request", req => {
    if (/\/api\/.*\/(shifts|shift-roster|shift-assignments)\b/.test(req.url())) shiftRequests.push(req.url());
  });
  await signInViaApi(page, request, manager.email, "/manager/users");
  const links = page.locator(".fm-rail nav a:visible");
  await expect(links).toHaveCount(1);
  await expect(links).toHaveAttribute("href", "/manager/users");
  await page.goto(new URL("/manager/shifts", page.url()).href);
  await expect(page).toHaveURL(/\/manager\/dashboard\?tab=tasks$/);
  await expect(links).toHaveText(["Số liệu", "Bảng việc"]);
  await expect(page.locator(".fm-work-board input[type=date]").first()).toBeVisible();
  expect(shiftRequests).toEqual([]);
});

test("Unassigned filter includes returns and opens the matching agreement", async ({page,request})=>{
  const manager = ROLE_ACCOUNTS.find(m=>m.role==="Facility Manager");
  const dueAt = new Date().toISOString();
  await page.route("**/manager/facilities/*/dashboard*", async route=>{
    const response = await fetchDashboard(route);
    const json = await response.json();
    json.data.dailySchedule.workItems = [
      {source:"return",id:17,type:"check_out",title:"AGR/17",dueAt},
      {source:"ticket",id:15,type:"support",title:"T-15",dueAt,assignee:"Staff A"},
      {source:"reservation",id:18,type:"check_in",title:"RSV-18",dueAt,assignee:null}
    ];
    await route.fulfill({response,json});
  });
  await page.route("**/manager/facilities/*/expiring-cases*",route=>route.fulfill({json:{success:true,data:[
    {id:17,agreementNo:"AGR/OTHER",unitCode:"C1",isMoveOutRequested:true},
    {id:99,agreementNo:"AGR/17",unitCode:"B2",isMoveOutRequested:true}
  ]}}));
  await signInViaApi(page,request,manager.email,"/manager/dashboard");
  await page.locator('a[href*="assignment=unassigned"]').filter({hasText:"2"}).click();
  await expect(page.getByText("T-15",{exact:false})).toHaveCount(0);
  await expect(page.getByText("RSV-18")).toBeVisible();
  await page.unroute("**/manager/facilities/*/dashboard*");
  await page.getByRole("link",{name:/AGR\/17/}).click();
  await expect(page.getByRole("dialog").getByText("AGR/17")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.unrouteAll({behavior:"wait"});
});
