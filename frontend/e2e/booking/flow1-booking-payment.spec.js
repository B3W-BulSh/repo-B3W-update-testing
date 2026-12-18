import { test, expect } from "../fixtures/index.js";
import { appUrl } from "../fixtures/env.js";
import { CUSTOMER } from "../fixtures/accounts.js";
import { FACILITIES } from "../fixtures/booking.js";

// Flow 1 (design doc 06/12): customer picks facility + storage type (not a unit), declares goods,
// gets a quote, pays by SePay QR. Payment is confirmed with the Development-only
// simulate endpoint behind the "Giả lập SePay (Dev)" button (visible only under `npm run dev`).
const BOOKING = {
  facility: FACILITIES.thuDuc,
  size: "Kho Nhỏ",
  goods: "Đồ nội thất",
};

test.describe("Flow 1: khách đặt kho và thanh toán SePay", () => {
  test("đặt kho thường nhỏ, thanh toán qua giả lập SePay thì đơn được xác nhận", async ({ bookingPage, request, createdReservations }) => {
    const page = bookingPage.page;
    await bookingPage.goToDetails(BOOKING);
    await bookingPage.chooseGoods(BOOKING.goods);
    await bookingPage.chooseMoveInToday();
    await page.locator("#booking-arrival-time").selectOption("14:00");
    const amount = await bookingPage.openQuote(BOOKING);

    const reservation = await bookingPage.payByQr(createdReservations, CUSTOMER.email);
    await expect(page.getByRole("img", { name: /Mã QR thanh toán đơn RSV-/ })).toBeVisible();
    await expect(page.getByRole("main")).toContainText(amount);

    await bookingPage.simulatePaid();
    await expect(page.getByText("nhân viên bàn giao kho và kích hoạt mã PIN", { exact: false })).toBeVisible();

    // #294: the paid slip opens the formal contract, sealed by the lessor representative.
    await page.getByTestId("btn-open-contract").click();
    const contract = page.getByTestId("rental-contract");
    await expect(contract).toContainText("HỢP ĐỒNG THUÊ KHO");
    await expect(contract).toContainText("Số: AGR-");
    await expect(page.getByTestId("contract-seal")).toBeVisible();
    await expect(contract).toContainText("Nguyễn Ngọc Thạch");
    await expect(contract).toContainText("Điều 10. Trả kho & tất toán");
    await expect(contract).toContainText("Tiền cọc ban đầu");
    await page.getByTestId("btn-close-contract").click();
    await expect(contract).toHaveCount(0);

    const detail = await bookingPage.fetchReservation(request, reservation.reservationId);
    expect(detail.status).toBe("confirmed");
    expect(detail.expectedArrivalTime).toBe("14:00");

    // Before handover the unit is still held by the reservation (FR-1-04).
    await page.goto(appUrl("/customer/my-units"));
    await page.locator(".mu-sites button").filter({ hasText: reservation.facilityName }).click();
    const position = reservation.unitCode.split("-").at(-1);
    const name = "GoBox - " + position;
    await page.locator(".mu-table").getByRole("button", { name, exact: true }).click();
    await expect(page.locator(".mu-selected")).toHaveAccessibleName(name);
    await expect(page.locator(".mu-table tr[data-selected=true] .mu-status")).toBeVisible();
    await expect(page.locator(".mu-actions .mu-enter")).toHaveCount(0);
    const map = page.locator(".mu-scene");
    await expect(map.locator(".orbit-plate, .iso-bay-label")).toHaveCount(12);
    await expect(map.locator(".orbit-selected, .iso-bay-label.is-mine")).toContainText(position);
    await expect(map.locator(".orbit-plate, .iso-bay-label").filter({ hasText: "A1-C" })).toHaveCount(1);
  });

  test("chọn loại hàng 'Khác' mà chưa mô tả thì không sang được bước báo giá", async ({ bookingPage }) => {
    await bookingPage.goToDetails(BOOKING);
    await bookingPage.chooseMoveInToday();
    await bookingPage.chooseGoods("Khác");

    const otherError = "Vui lòng mô tả hàng bạn muốn gửi ở mục Khác.";
    await expect(bookingPage.page.getByText(otherError)).toBeVisible();
    await bookingPage.expectBlocked(otherError);

    await bookingPage.page.getByRole("textbox", { name: /Mô tả hàng khác/ }).fill("Dụng cụ thể thao");
    await expect(bookingPage.missingBanner).toHaveCount(0);
  });

  test("mô tả có từ khóa hàng cấm thì bị chặn ở bước khai hàng", async ({ bookingPage }) => {
    await bookingPage.goToDetails(BOOKING);
    await bookingPage.chooseMoveInToday();
    await bookingPage.chooseGoods("Khác");

    await bookingPage.page.getByRole("textbox", { name: /Mô tả hàng khác/ }).fill("Một thùng chất nổ");

    const banned = "Mô tả có từ khóa hàng cấm. Vui lòng kiểm tra lại khai báo trước khi tiếp tục.";
    await expect(bookingPage.page.getByText(banned)).toBeVisible();
    await bookingPage.expectBlocked(banned);
  });

  test("chưa chọn loại hàng thì không sang được bước báo giá", async ({ bookingPage }) => {
    await bookingPage.goToDetails(BOOKING);
    await bookingPage.chooseMoveInToday();

    await expect(bookingPage.page.getByText("Vui lòng chọn ít nhất một loại hàng.")).toBeVisible();
    await bookingPage.expectBlocked("Vui lòng chọn ít nhất một loại hàng.");
  });

  test("chỉ mở báo giá khi đã xác nhận cả hai cam kết", async ({ bookingPage }) => {
    const { page, toQuote } = bookingPage;
    await bookingPage.goToDetails(BOOKING);
    await expect(page.locator(".booking-stack > section > h2")).toHaveText([
      "Ngày bắt đầu thuê", "Thông tin khoang kho", "Thời hạn thuê & bảo hiểm",
      "Khai báo hàng hóa", "Thông tin khách hàng", "Cách gửi đồ",
    ]);
    await bookingPage.chooseGoods(BOOKING.goods);
    await bookingPage.chooseMoveInToday({ accept: false });
    await expect(page.locator(".booking-avail-ok")).toBeVisible();
    const goods = page.getByRole("checkbox", { name: /Tôi cam kết/ });
    const terms = page.getByRole("checkbox", { name: /Tôi đã đọc/ });
    await expect(goods).not.toBeChecked();
    await expect(terms).not.toBeChecked();
    const goodsPledge = "Cam kết không gửi hàng cấm";
    const termsPledge = "Đồng ý điều khoản thuê kho";
    await bookingPage.expectBlocked(goodsPledge, termsPledge);
    await goods.check();
    await expect(bookingPage.missingBanner).not.toContainText(goodsPledge);
    await expect(bookingPage.missingBanner).toContainText(termsPledge);
    await page.getByRole("button",{name:/Xem điều khoản/}).click();
    const dialog = page.locator("dialog.booking-terms");
    await expect(dialog.locator(".bt-links button")).toHaveCount(10);
    await expect(dialog.getByRole("button",{name:"Tôi đồng ý"})).toBeDisabled();
    await expect(dialog.locator(".bt-summary")).toHaveCount(0);
    await expect(dialog).not.toContainText("Tóm tắt đơn của bạn");
    await dialog.getByText("Thu gọn tất cả").click();
    await dialog.locator(".bt-links button").nth(4).click();
    await expect(dialog.locator("#bt-4")).toBeVisible();
    await expect(dialog.locator("#bt-4")).toContainText("500.000 đồng");
    await page.keyboard.press("Escape");
    await expect(terms).not.toBeChecked();
    await bookingPage.acceptTerms();
    await expect(terms).toBeChecked();
    await expect(bookingPage.missingBanner).toHaveCount(0);
    await goods.uncheck();
    await bookingPage.expectBlocked(goodsPledge);
    await expect(toQuote).toBeEnabled();
  });
});
