import { CUSTOMER } from "../fixtures/accounts.js";
import { test, expect, signInViaApi } from "../fixtures/index.js";
import { appUrl } from "../fixtures/env.js";
import { FACILITIES } from "../fixtures/booking.js";

test("Thanh toán hiển thị số liệu API và giữ liên kết trả kho cũ", async ({ page, request }) => {
  const overview = page.waitForResponse(r => r.url().endsWith("/payments/my-overview") && r.ok());
  // Open billing directly so a late dashboard response cannot be mistaken for the billing request.
  await signInViaApi(page, request, CUSTOMER.email, "/customer/billing");
  const { data } = await (await overview).json();
  for (const [group, amount] of Object.entries({
    paid: data.totalPaid, pending: data.pendingRefund, refunded: data.totalRefunded,
  })) {
    const card = page.locator(`.bill-stats [data-group="${group}"]`);
    await expect.poll(async () => (await card.locator("strong").innerText()).replace(/[^0-9]/g, "")).toBe(String(amount));
    await card.click();
    await expect(card).toHaveAttribute("aria-pressed", "true");
  }
  await page.goto(appUrl("/customer/returns"));
  await expect(page).toHaveURL(appUrl("/customer/billing?tab=returns"));
  await expect(page.getByRole("button", { name: /^Hoàn cọc & trả kho/ })).toHaveAttribute("aria-pressed", "true");
});

test("Mobile: gói thuê, trần bảo hiểm và chứng từ lỗi", async ({ bookingPage }) => {
  const { page } = bookingPage;
  await page.setViewportSize({ width: 390, height: 844 });
  await bookingPage.goToDetails({ facility: FACILITIES.cauGiay, size: "Kho Nhỏ" });
  await expect(page.locator(".term-cards b")).toHaveText(["1 tháng", "3 tháng", "6 tháng", /12 tháng/]);
  await page.locator(".term-cards button").nth(2).click();
  const plans = page.locator(".plan-cards button");
  const proof = page.locator(".proof-upload");
  await expect(proof).toHaveAttribute("data-state", "default");
  await expect(proof.getByRole("alert")).toHaveCount(0);
  const premiumName = plans.nth(2).locator("b > span");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(premiumName).toHaveCSS("animation-name", "premium-lettering");
  await expect(premiumName).toHaveCSS("animation-iteration-count", "infinite");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(premiumName).toHaveCSS("animation-name", "none");
  await expect(premiumName).toHaveCSS("color", "rgb(232, 206, 150)");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  for (const plan of await plans.all()) {
    await plan.click();
    await expect(plan).toHaveAttribute("aria-pressed", "true");
    await expect(plan.locator(".plan-check")).toBeVisible();
    await expect(page.locator(".plan-check")).toHaveCount(1);
  }
  await plans.first().click();
  const total = page.locator(".plan-sum b");
  const cap = page.locator(".booking-protection p[aria-live] b");
  const value = page.locator("#stored-value");
  const suggestion = page.locator(".plan-cards .is-recommended b");
  await value.fill("100000");
  await expect(suggestion).toHaveText("Cơ bản");
  await expect(total).toHaveText("0 đồng");
  await expect(cap).toHaveText("100.000 đồng");
  await value.fill("100001");
  await expect(plans.first()).toBeDisabled();
  await expect(suggestion).toHaveText("Nâng cao");
  await expect(total).toHaveText("—");
  await expect(page.locator(".plan-cards [aria-pressed=true]")).toHaveCount(0);
  await plans.nth(2).click();
  await expect(total).toHaveText("30.000 đồng");
  await value.fill("500000");
  await expect(suggestion).toHaveText("Nâng cao");
  await expect(plans.nth(2)).toHaveAttribute("aria-pressed", "true");
  await plans.nth(1).click();
  await expect(total).toHaveText("12.000 đồng");
  await value.fill("500001");
  await expect(plans.nth(1)).toBeDisabled();
  await expect(suggestion).toHaveText("Cao cấp");
  await value.fill("1000000");
  await plans.nth(2).click();
  await expect(cap).toHaveText("1.000.000 đồng");
  await value.fill("1000001");
  await expect(page.locator(".plan-cards button:disabled")).toHaveCount(3);
  await expect(suggestion).toHaveCount(0);
  await expect(page.locator(".coverage-excess")).toContainText("1.000.000 đồng");
  await value.fill("100000");
  await expect(page.locator(".plan-cards button:disabled")).toHaveCount(0);
  await plans.first().click();
  const bad = { name: "bad.png", mimeType: "image/png", buffer: Buffer.from("invalid") };
  const upload = page.locator(".proof-file");
  await upload.setInputFiles(Array.from({ length: 6 }, (_, i) => ({ ...bad, name: i + ".png" })));
  await expect(page.locator(".proof-upload [role=alert]")).toContainText("tối đa 5 tệp");
  await expect(proof).toHaveAttribute("data-state", "error");
  await upload.setInputFiles(bad);
  await expect(page.locator(".proof-upload [role=alert]")).toContainText("Không đọc được ảnh");
  await expect(page.locator(".proof-strip img")).toHaveCount(0);
  // Missing proof points the customer at the upload area, not at the value input.
  await page.getByRole("button", { name: /^Hôm nay/ }).click();
  await bookingPage.expectBlocked("Chứng từ giá trị hàng hóa");
  await expect(page.locator(".proof-upload")).toHaveAttribute("data-missing", "true");
  await expect(page.locator(".proof-upload .proof-add")).toBeFocused();
  await expect(value).not.toHaveAttribute("aria-invalid", "true");
  const pdf = {name:"invoice.PDF", mimeType:"application/pdf", buffer:await page.pdf()};
  await upload.setInputFiles({...pdf, buffer:bad.buffer});
  await expect(page.locator(".proof-upload [role=alert]")).toContainText("PDF không hợp lệ");
  await upload.setInputFiles({...pdf, buffer:Buffer.alloc(3_000_001)});
  await expect(page.locator(".proof-upload [role=alert]")).toContainText("3 MB");
  const png = await page.screenshot();
  const jpg = await page.screenshot({type:"jpeg"});
  await upload.setInputFiles([pdf, {name:"receipt.png",mimeType:"image/png",buffer:png},
    ...["jpg","jpeg"].map(ext => ({name:"receipt."+ext,mimeType:"image/jpeg",buffer:jpg}))]);
  // Images are compressed one by one on a canvas; wait for the upload to finish before counting (#202).
  await expect(page.getByRole("button", { name: /Đang xử lý/ })).toHaveCount(0, { timeout: 20_000 });
  await expect(proof).toHaveAttribute("data-state", "success");
  await expect(proof.getByRole("status")).toContainText("4/5");
  await expect(proof.getByRole("alert")).toHaveCount(0);
  await expect(page.locator(".proof-strip img")).toHaveCount(3);
  await expect(page.locator(".proof-pdf")).toHaveAttribute("download", "invoice.PDF");
  await page.getByRole("button",{name:"Xóa tệp 1"}).click();
  await expect(page.locator(".proof-pdf")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});

test("Điều khoản trên điện thoại khi hệ thống dùng màu sáng hoặc tối", async ({ bookingPage }) => {
  const { page } = bookingPage;
  await bookingPage.goToDetails({ facility: FACILITIES.cauGiay, size: "Kho Nhỏ" });
  await bookingPage.chooseMoveInToday({ accept: false });
  const confirmation = page.locator(".start-picker .rdp-footer");
  await expect(confirmation).toHaveAttribute("aria-live", "polite");
  await expect(confirmation.locator(".selected-date-value")).toHaveText(/^\d{2}\/\d{2}\/\d{4}$/);
  for (const colorScheme of ["dark","light"]) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator(".dashboard-theme")).toHaveCount(0);
    await expect(page.locator("html")).toHaveAttribute("data-customer-theme", "light");
    await page.setViewportSize({width:390,height:844});
    await expect(bookingPage.toQuote).toHaveCount(1);
    await expect(bookingPage.toQuote).toBeInViewport();
    await page.locator(".bt-open").click();
    const dialog = page.locator("dialog.booking-terms");
    await expect(dialog.locator(".bt-summary dl")).toBeVisible();
    expect(await dialog.locator(".bt-body").evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await dialog.locator(".bt-links button").last().click();
    await expect(dialog.getByRole("button",{name:"Tôi đồng ý"})).toBeEnabled();
    await dialog.getByRole("button",{name:"Đóng"}).click();
    await expect(page.getByRole("checkbox",{name:/Tôi đã đọc/})).not.toBeChecked();
    await page.setViewportSize({width:1280,height:800});
  }
});

test("Lăn chuột chỉ cuộn nội dung điều khoản và trả lại vị trí trang khi đóng", async ({ bookingPage }) => {
  const { page } = bookingPage;
  await bookingPage.goToDetails({ facility: FACILITIES.cauGiay, size: "Kho Nhỏ" });
  const trigger = page.locator(".bt-open");
  await trigger.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => window.scrollY);
  await trigger.click();
  const panel = page.locator(".bt-body");
  await panel.hover();
  const background = () => trigger.evaluate(el => el.getBoundingClientRect().top);
  const top = await background();
  await page.mouse.wheel(0, 450);
  await expect.poll(() => panel.evaluate(el => el.scrollTop)).toBeGreaterThan(100);
  await page.mouse.wheel(0, -10000);
  await expect.poll(() => panel.evaluate(el => el.scrollTop)).toBe(0);
  await page.mouse.wheel(0, 10000);
  await expect(page.getByRole("button",{name:"Tôi đồng ý"})).toBeEnabled();
  await page.mouse.wheel(0, 500);
  await page.mouse.move(5,5);
  await page.mouse.wheel(0,-600);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  expect(await background()).toBeCloseTo(top, 0);
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeCloseTo(before,0);
  await page.mouse.wheel(0,-450);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeLessThan(before);
});

test("Khách xem chính sách ở footer Home mà không cần đăng nhập", async ({ page }) => {
  await page.goto("/home");
  const link = page.locator(".ds-footer button[aria-haspopup=dialog]");
  await link.click();
  const dialog = page.locator("dialog.booking-terms");
  await expect(dialog).toBeVisible();
  await expect(dialog.locator(".bt-links button")).toHaveCount(10);
  await expect(dialog.locator(".bt-summary")).toHaveCount(0);
  await expect(dialog.locator("footer button")).toHaveCount(1);
  await dialog.locator(".bt-links button").last().click();
  await expect(dialog.locator("#bt-9")).toBeInViewport();
  await dialog.locator("footer button").click();
  await expect(link).toBeFocused();
});

async function expectBookingBackdrop(page) {
  const pageRoot = page.locator(".booking-storage");
  await expect(pageRoot).toHaveCSS("background-color", "rgb(253, 252, 247)");
  await expect(pageRoot).toHaveCSS("background-image", "none");
  await expect(pageRoot.locator(".booking-backdrop")).toHaveCount(0);
}

test("Thông tin khách hàng đủ tương phản ở cả hai chế độ màu hệ thống", async ({ bookingPage }) => {
  const { page } = bookingPage;
  await bookingPage.goToDetails({ facility: FACILITIES.cauGiay, size: "Kho Nhỏ" });
  const inputs = page.locator(".booking-profile-grid input");
  await expect(inputs).toHaveCount(5);
  for (const colorScheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator(".dashboard-theme")).toHaveCount(0);
    await expect(page.locator("html")).toHaveAttribute("data-customer-theme", "light");
    await expectBookingBackdrop(page);
    await inputs.first().fill("Khách demo");
    await expect.poll(() => inputs.evaluateAll(fields => {
      function luminance(rgb) {
        const [r, g, b] = rgb.match(/\d+/g).map(value => {
          const c = Number(value) / 255;
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      }
      return Math.min(...fields.map(field => {
        const style = getComputedStyle(field);
        const text = luminance(style.color);
        const bg = luminance(style.backgroundColor);
        return (Math.max(text, bg) + 0.05) / (Math.min(text, bg) + 0.05);
      }));
    })).toBeGreaterThanOrEqual(4.5);
  }
});

test("Sửa liên hệ riêng cho đơn và kiểm tra thông tin trước thanh toán", async ({ bookingPage }) => {
  const { page, toQuote } = bookingPage;
  await bookingPage.goToDetails({ facility: FACILITIES.thuDuc, size: "Kho Nhỏ" });
  await bookingPage.chooseGoods("Đồ nội thất");
  await bookingPage.chooseMoveInToday();
  const name = page.locator("#booking-fullName");
  const original = await name.inputValue();
  await name.fill("Khách demo");
  await page.getByText("Dùng lại thông tin hồ sơ").click();
  await expect(name).toHaveValue(original);
  const fields = {fullName:"Khách demo", phoneNumber:"0900123456", email:"demo@example.test",
    identityNumber:"P1234567",address:"Địa chỉ thử nghiệm"};
  for (const [key,value] of Object.entries(fields)) await page.locator("#booking-"+key).fill(value);
  const email = page.locator("#booking-email");
  await email.fill("invalid");
  await bookingPage.expectBlocked("Thông tin liên hệ khách hàng");
  await email.fill(fields.email);
  await toQuote.click();
  await expect(page.locator(".pc-case, .pc-screen, .pc-keyboard")).toHaveCount(0);
  const manifest = page.locator(".pc-manifest");
  await expect(manifest).toContainText("1/2");
  await expect(manifest).not.toContainText(fields.email);
  // Delivery describes how goods reach the unit, so it sits with the storage facts.
  await expect(manifest).toContainText("Tự mang đến kho");
  await expect(manifest.locator(".goods-tags span").first()).toHaveCSS("color", "rgb(40, 40, 40)");
  const next = manifest.getByRole("button", { name: /Tiếp tục/ });
  await next.click();
  await expect(manifest).toContainText("2/2");
  await expect(manifest).not.toContainText("Tự mang đến kho");
  await manifest.getByRole("button", { name: /Quay lại/ }).click();
  await expect(manifest).toContainText("Đồ nội thất");
  await next.click();
  const summary = page.locator(".booking-review-contact");
  await expect(summary).toBeVisible();
  await expectBookingBackdrop(page);
  // The review shows the full ID/passport number so the customer can check it before paying.
  for (const value of [fields.fullName,fields.phoneNumber,fields.email,fields.address,fields.identityNumber]) {
    await expect(summary).toContainText(value);
  }
  await expect(summary).not.toContainText("••••");
  await page.locator(".pc-action").click();
  await expect(page.locator(".pc-due output")).toBeVisible();
  await page.getByRole("button", { name: "Hoàn tất", exact: true }).click();
  const method = page.locator(".booking-review .quote-card");
  await expect(method.locator("h2")).toHaveCSS("color", "rgb(40, 40, 40)");
  await expect(method.locator(".quote-method-option strong")).toHaveCSS("color", "rgb(40, 40, 40)");
  await expect(method).toContainText("Cần thanh toán");
  await page.goBack();
  await expect(name).toHaveValue(fields.fullName);
});

test("Kho trống có ảnh và liên kết thuê kho", async ({ customerPage: page }) => {
  await page.goto(appUrl("/customer/my-units?previewUnit=empty"));
  const card = page.locator(".rental-empty");
  await expect(card).toBeVisible();
  await expect(card.locator(".empty-unit-plus")).toBeVisible();
  await expect(card.locator(".empty-unit-bubble text")).toHaveText("Thuê kho ngay!");
  await expect(card.locator(".rental-selector")).toHaveText("00 / 00");
  await expect(page.getByText("Không có kho thuê khả dụng")).toBeVisible();
  await expect(page.getByRole("button",{name:"Vị trí kho",exact:true})).toBeDisabled();
  await expect(page.locator(".rental-info button:enabled")).toHaveCount(0);
  await expect(page.locator(".rental-top-actions button:disabled")).toHaveCount(2);
  await expect(page.locator(".rental-access-actions button:disabled")).toHaveCount(2);
  await expect(page.locator(".rental-details[inert]")).toHaveCount(1);
  await expect(page.getByText("Chọn dấu cộng để tìm và thuê ô kho.")).toHaveCount(0);
  await expect(card).toHaveAttribute("href","/storage");
  await page.getByRole("button",{name:/Lịch sử/}).click();
  await expect(card).toHaveCount(0);
  await page.getByRole("button",{name:/Đang sử dụng/}).click();
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await card.locator(".empty-unit-plus").click();
  await expect(page).toHaveURL(/\/storage/);
});

test("Giấy QR và biên nhận đủ tương phản khi đổi màu hệ thống", async ({ customerPage: page }) => {
  let paid = false;
  await page.route("**/payments/998877/status", route => route.fulfill({
    json: { success: true, data: { paymentStatus: paid ? "Succeeded" : "Pending" } },
  }));
  for (const colorScheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme });
    await expect(page.locator(".dashboard-theme")).toHaveCount(0);
    for (const confirmed of [false, true]) {
      paid = confirmed;
      await page.evaluate(() => sessionStorage.setItem("gobox:qr-payment-order", JSON.stringify({
        paymentId: 998877, isLiveOrder: true, code: "RSV-DEMO", transferContent: "DH1",
        amount: 4500, facility: "GoBox", duration: "1 tháng",
      })));
      await page.goto(appUrl("/customer/qr-payment"));
      await expect(page.locator("html")).toHaveAttribute("data-customer-theme", "light");
      const slip = page.locator(confirmed ? ".confirmed-slip" : ".transfer-slip");
      await expect(slip).toBeVisible();
      // Both receipt variants have white paper, independent of the surrounding theme.
      for (const selector of ["h1", ".qr-amount", ".qr-summary-list dd"]) {
        const ratio = await slip.locator(selector).first().evaluate(el => {
          const [r, g, b] = getComputedStyle(el).color.match(/\d+/g).map(n => {
            const c = Number(n) / 255;
            return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
          });
          return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
        });
        expect(ratio).toBeGreaterThanOrEqual(4.5);
      }
      if (!confirmed) await expect(slip.locator(".qr-copy-cell code")).toHaveText("DH1");
    }
  }
});

test("Hóa đơn tạm tính ở bước 1 không bị thanh điều hướng che khi cuộn", async ({ bookingPage }) => {
  const { page } = bookingPage;
  await page.setViewportSize({ width: 1280, height: 720 });
  await bookingPage.goToDetails({ facility: FACILITIES.thuDuc, size: "Kho Nhỏ" });
  await expect(bookingPage.toQuote).toHaveCount(1);
  await expect(bookingPage.toQuote).toBeInViewport();
  const invoice = page.locator(".booking-invoice");
  await expect(invoice).toBeVisible();
  await page.mouse.wheel(0, 1500);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(500);
  const layout = await page.evaluate(() => {
    const stepper = document.querySelector(".booking-stepper-sticky").getBoundingClientRect();
    const title = document.querySelector(".booking-invoice h2").getBoundingClientRect();
    const hit = document.elementFromPoint(title.left + 10, title.top + title.height / 2);
    return { stepperBottom: stepper.bottom, invoiceTop: document.querySelector(".booking-invoice").getBoundingClientRect().top, titleOnTop: !!hit?.closest(".booking-invoice") };
  });
  expect(layout.invoiceTop).toBeGreaterThanOrEqual(layout.stepperBottom);
  expect(layout.titleOnTop).toBe(true);
});
