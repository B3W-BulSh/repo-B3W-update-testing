import { expect } from "@playwright/test";
import { API_URL, appUrl } from "./env.js";

// Seeded facilities (Local_Storage_Model_V2_Seed.sql): 2 units per storage type per facility.
export const FACILITIES = {
  thuDuc: { id: 1, code: "HCM-TD", address: "01 Vo Van Ngan", city: "Ho Chi Minh" },
  cauGiay: { id: 2, code: "HN-CG", city: "Ha Noi", address: "10 Tran Thai Tong" },
};

// Page object for Flow 1 (PR #110 "GoBox Home Core"): /storage pricing cards -> facility popup
// "Thuê tại đây" -> /customer/booking?step=details (contact, delivery, goods, start date, months)
// -> "Kiểm tra & thanh toán" (step=quote) -> QR payment.
export class BookingPage {
  constructor(page) {
    this.page = page;
    this.toQuote = page.getByRole("button", { name: "Kiểm tra & thanh toán", exact: true });
    this.payButton = page.getByRole("button", { name: "Xem trước hợp đồng", exact: true });
  }

  async open() {
    const catalog = this.page.waitForResponse(r => r.request().method() === "GET" &&
      new URL(r.url()).pathname.endsWith("/v1/facilities") && r.ok());
    const availResponse = this.page.waitForResponse(
      (r) => r.request().method() === "GET" && r.url().includes("/units/available") && r.ok(),
    );
    await this.page.goto(appUrl("/storage"));
    await availResponse;
    this.facilities = (await (await catalog).json()).data.items;
    await expect(this.page.locator("li.pricing-card").first()).toBeVisible();
    await expect(this.page.locator("li.pricing-card button", { hasText: "Đặt kho ngay" }).first()).toBeEnabled({ timeout: 10000 });
  }

  // Pricing card for one size and storage mode, e.g. ("Kho Nhỏ", "Kho đông lạnh") -> "Kho đông lạnh Nhỏ · 4 m²".
  sizeCard(size, mode = "Kho thường") {
    const heading = mode === "Kho đông lạnh" ? size.replace(/^Kho /, "Kho đông lạnh ") : size;
    return this.page.locator("li.pricing-card").filter({ has: this.page.locator("h2", { hasText: new RegExp(`^${heading} ·`) }) });
  }

  facilityName(facility) {
    const entry = this.facilities.find(f => f.code === facility.code);
    expect(entry?.name, facility.code).toBeTruthy();
    return entry.name;
  }

  // Facility row in the popup opened by "Đặt kho ngay".
  facilityOption(facility) {
    return this.page.getByRole("dialog").getByRole("listitem").filter({ hasText: this.facilityName(facility) });
  }

  async openFacilityChoice(size, mode) {
    const card = this.sizeCard(size, mode);
    await expect(card.getByRole("button", { name: "Đặt kho ngay" }), `Còn ô trống loại ${size} (${mode})? Nếu không, chạy lại seed DB.`).toBeEnabled();
    await card.getByRole("button", { name: "Đặt kho ngay" }).click();
    await expect(this.page.getByRole("dialog")).toBeVisible();
  }

  // Pricing -> details step for "Tự mang đến kho" at the given facility.
  async goToDetails({ facility, size, mode = "Kho thường" }) {
    await this.open();
    await this.openFacilityChoice(size, mode);
    await this.facilityOption(facility).getByRole("button", { name: "Thuê tại đây" }).click();
    await expect(this.page).toHaveURL(/step=details/);
    await expect(this.page.getByRole("heading", { name: "Thông tin đặt kho" })).toBeVisible();
    await expect(this.page.locator(".booking-selected-summary")).toContainText(this.facilityName(facility));
    await this.page.getByRole("radio", { name: /Tự mang đến kho/ }).check();
    await expect(this.page.getByRole("radio", { name: /Tự mang đến kho/ })).toBeChecked();
  }

  // The "Review & payment" button is always enabled (#187 FB8). Pressing it with missing details
  // keeps the customer on step 1 and lists what is missing.
  get missingBanner() {
    return this.page.locator(".booking-missing-banner");
  }

  async expectBlocked(...missing) {
    await this.toQuote.click();
    await expect(this.page).toHaveURL(/step=details/);
    await expect(this.missingBanner).toBeVisible();
    for (const item of missing) await expect(this.missingBanner).toContainText(item);
  }

  async chooseGoods(...categories) {
    await this.page.getByRole("button", { name: /Chọn loại hàng muốn gửi|Đã chọn \d+ loại hàng/ }).click();
    for (const name of categories) await this.page.getByRole("checkbox", { name, exact: true }).check();
    await this.page.getByRole("button", { name: "Xong" }).click();
  }

  async acceptTerms() {
    await this.page.getByRole("checkbox", { name: /Tôi đã đọc/ }).click();
    const dialog = this.page.locator("dialog.booking-terms");
    await dialog.locator(".bt-body").evaluate(el => { el.scrollTop = el.scrollHeight; });
    await dialog.getByRole("button", { name: "Tôi đồng ý" }).click();
    await expect(dialog).toHaveCount(0);
  }

  // Start date = check-in date (D9). Today is always selectable and always in the visible month.
  async chooseMoveInToday({ accept = true } = {}) {
    await expect(this.page.locator(".booking-calendar")).toBeVisible();
    await this.page.getByRole("button", { name: /^Hôm nay/ }).click();
    await this.page.locator("#stored-value").fill("100000");
    const png = await this.page.evaluate(() => {
      const canvas = document.createElement("canvas");
      canvas.getContext("2d").fillText("Test receipt 100000", 10, 20);
      return canvas.toDataURL().split(",")[1];
    });
    await this.page.locator(".proof-file").setInputFiles({
      name: "receipt.png", mimeType: "image/png", buffer: Buffer.from(png, "base64")
    });
    await expect(this.page.locator(".proof-strip img")).toHaveCount(1);
    if (accept) {
      await this.page.getByRole("checkbox", { name: /Tôi cam kết/ }).check();
      await this.acceptTerms();
    }
  }

  // Details -> quote. Returns the first-payment amount shown in the quote, e.g. "250.000 đ".
  async openQuote({ facility, goods, mode = "Kho thường" }) {
    await this.toQuote.click();
    // One review sheet precedes prices and the payment method.
    await expect(this.page).toHaveURL(/step=quote/);
    const manifest = this.page.locator(".pc-manifest");
    await expect(manifest.getByRole("heading", { name: this.facilityName(facility), exact: true })).toBeVisible();
    if (facility.address) await expect(manifest).toContainText(facility.address);
    await expect(manifest.locator(".pc-tag")).toHaveText(mode);
    await expect(manifest.getByRole("region", { name: "Hàng dự kiến gửi" })).toContainText(goods);

    await expect(manifest.locator(".booking-review-contact")).toBeVisible();
    await this.page.getByRole("button", { name: /Thông tin chính xác/ }).click();
    const amount = await this.page.locator(".pc-due output").innerText();
    await this.page.getByRole("button", { name: /^Hoàn tất$/ }).click();
    await expect(this.page.getByRole("heading", { name: "Phương thức thanh toán" })).toBeVisible();
    await expect(this.page.getByRole("radio", { name: /Chuyển khoản QR/ })).toBeChecked();
    await expect(this.payButton).toBeEnabled();
    return amount.match(/[\d.]+ đ/)[0];
  }

  // Step 4 -> QR page. Registers the reservation for cleanup and returns the API payload.
  async payByQr(createdReservations, email) {
    const response = this.page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/v1/reservations"));
    await this.payButton.click();
    const preview = this.page.getByTestId("rental-contract");
    await expect(preview).toContainText("BẢN XEM TRƯỚC");
    await expect(preview).toContainText("Điều 14. Hiệu lực của hợp đồng");
    await expect(preview).toContainText("Gói bảo hiểm đã chọn");
    await expect(preview).toContainText("Chờ thanh toán");
    await expect(this.page.getByTestId("contract-seal")).toHaveCount(0);
    const confirm = this.page.getByTestId("confirm-contract");
    await expect(confirm).toBeDisabled();
    const accept = this.page.getByRole("checkbox", { name: /đồng ý với hợp đồng thuê kho/ });
    await accept.check();
    await this.page.getByTestId("btn-close-contract").click();
    await this.payButton.click();
    await expect(confirm).toBeDisabled();
    await accept.check();
    await confirm.click();
    const reservation = (await (await response).json()).data;
    createdReservations.push({ id: reservation.reservationId, email });
    await expect(this.page).toHaveURL(appUrl("/customer/qr-payment"));
    await expect(this.page.getByRole("heading", { name: "Thanh toán QR SePay" })).toBeVisible();
    return reservation;
  }

  // Development-only SePay webhook simulation (#66: its own button, visible under `npm run dev`).
  // The QR page itself only polls the payment status; it never simulates.
  async simulatePaid() {
    await this.page.getByRole("button", { name: "Giả lập SePay (Dev)" }).click();
    await expect(this.page.getByRole("heading", { name: "Thanh toán thành công" })).toBeVisible();
  }

  // Backend is the source of truth for reservation state.
  async fetchReservation(request, reservationId) {
    const token = await this.page.evaluate(() => localStorage.getItem("accessToken"));
    const res = await request.get(`${API_URL}/v1/reservations/${reservationId}`, { headers: { Authorization: `Bearer ${token}` } });
    await expect(res).toBeOK();
    return (await res.json()).data;
  }
}
