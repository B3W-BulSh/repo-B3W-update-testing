import { test, expect } from "../fixtures/index.js";
import { CUSTOMER } from "../fixtures/accounts.js";
import { FACILITIES } from "../fixtures/booking.js";

// Flow 1 (design doc 06/12): customer picks facility + storage type (not a unit), declares goods,
// gets a quote, pays by SePay QR. Payment is confirmed with the Development-only
// simulate endpoint behind the "Tôi đã chuyển khoản" button (visible only under `npm run dev`).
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
    const amount = await bookingPage.openQuote(BOOKING);

    const reservation = await bookingPage.payByQr(createdReservations, CUSTOMER.email);
    await expect(page.getByRole("img", { name: /Mã QR thanh toán đơn RSV-/ })).toBeVisible();
    await expect(page.getByRole("main")).toContainText(amount);

    await bookingPage.simulatePaid();
    await expect(page.getByText("nhân viên bàn giao kho và kích hoạt mã PIN", { exact: false })).toBeVisible();

    const detail = await bookingPage.fetchReservation(request, reservation.reservationId);
    expect(detail.status).toBe("confirmed");
  });

  test("chọn loại hàng 'Khác' mà chưa mô tả thì không sang được bước báo giá", async ({ bookingPage }) => {
    await bookingPage.goToDetails(BOOKING);
    await bookingPage.chooseMoveInToday();
    await bookingPage.chooseGoods("Khác");

    await expect(bookingPage.page.getByText("Vui lòng mô tả hàng bạn muốn gửi ở mục Khác.")).toBeVisible();
    await expect(bookingPage.toQuote).toBeDisabled();

    await bookingPage.page.getByRole("textbox", { name: /Mô tả hàng khác/ }).fill("Dụng cụ thể thao");
    await expect(bookingPage.toQuote).toBeEnabled();
  });

  test("mô tả có từ khóa hàng cấm thì bị chặn ở bước khai hàng", async ({ bookingPage }) => {
    await bookingPage.goToDetails(BOOKING);
    await bookingPage.chooseMoveInToday();
    await bookingPage.chooseGoods("Khác");

    await bookingPage.page.getByRole("textbox", { name: /Mô tả hàng khác/ }).fill("Một thùng chất nổ");

    await expect(bookingPage.page.getByText("Mô tả có từ khóa hàng cấm. Vui lòng kiểm tra lại khai báo trước khi tiếp tục.")).toBeVisible();
    await expect(bookingPage.toQuote).toBeDisabled();
  });

  test("chưa chọn loại hàng thì không sang được bước báo giá", async ({ bookingPage }) => {
    await bookingPage.goToDetails(BOOKING);
    await bookingPage.chooseMoveInToday();

    await expect(bookingPage.page.getByText("Vui lòng chọn ít nhất một loại hàng.")).toBeVisible();
    await expect(bookingPage.toQuote).toBeDisabled();
  });
});
