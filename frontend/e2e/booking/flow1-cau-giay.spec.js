import { test, expect } from "../fixtures/index.js";
import { CUSTOMER } from "../fixtures/accounts.js";
import { API_URL } from "../fixtures/env.js";
import { FACILITIES } from "../fixtures/booking.js";

// Flow 1 at the Ha Noi facility (Cau Giay, HN-CG). The Thu Duc happy path lives in flow1-booking-payment.spec.js.
const CAU_GIAY = FACILITIES.cauGiay;

test.describe("Flow 1 ở cơ sở Cầu Giấy (HN-CG)", () => {
  test("popup chọn cơ sở hiện địa chỉ, giờ mở cửa, giá và số ô trống của Cầu Giấy", async ({ bookingPage, request }) => {
    const res = await request.get(`${API_URL}/v1/facilities`);
    await expect(res).toBeOK();
    const facility = (await res.json()).data.items.find((f) => f.code === CAU_GIAY.code);
    expect(facility, `API không trả cơ sở ${CAU_GIAY.code}`).toBeTruthy();

    // PR #110: facility choice moved from a booking step to the popup behind "Đặt kho ngay".
    // It shows availability per storage type and no longer shows the facility code.
    await bookingPage.open();
    await bookingPage.openFacilityChoice("Kho Nhỏ", "Kho thường");
    const option = bookingPage.facilityOption(CAU_GIAY);
    await expect(option).toContainText(CAU_GIAY.address);
    // The seed stores "Ha Noi"; the UI shows the city in the selected language (vi: "Hà Nội").
    await expect(option).toContainText("Hà Nội");
    await expect(option).toContainText("07:00 - 21:00");
    await expect(option).toContainText(/[\d.]+ đ/);
    await expect(option).toContainText(/Hiện còn \d+ ô/);
  });

  for (const mode of ["Kho thường", "Kho đông lạnh"]) {
    test(`${mode}: mỗi size Nhỏ/Vừa/Lớn có giá và số ô còn trống ở Cầu Giấy, không có sơ đồ chọn ô (D6)`, async ({ bookingPage }) => {
      await bookingPage.open();
      for (const size of ["Kho Nhỏ", "Kho Vừa", "Kho Lớn"]) {
        await bookingPage.openFacilityChoice(size, mode);
        const option = bookingPage.facilityOption(CAU_GIAY);
        await expect(option.getByRole("button", { name: "Thuê tại đây" })).toBeEnabled();
        await expect(option).toContainText(/[\d.]+ đ/);
        await expect(option).toContainText(/Hiện còn \d+ ô/);
        await expect(bookingPage.page.getByText(/V2-HN-CG-/)).toHaveCount(0);
        await bookingPage.page.keyboard.press("Escape");
        await expect(bookingPage.page.getByRole("dialog")).toHaveCount(0);
      }
    });
  }

  test("đặt kho thường nhỏ, thanh toán qua giả lập SePay thì đơn confirmed và được gán ô ở Cầu Giấy (D7)", async ({ bookingPage, request, createdReservations }) => {
    const page = bookingPage.page;
    await bookingPage.goToDetails({ facility: CAU_GIAY, size: "Kho Nhỏ" });
    await bookingPage.chooseGoods("Đồ nội thất");
    await bookingPage.chooseMoveInToday();
    const amount = await bookingPage.openQuote({ facility: CAU_GIAY, goods: "Đồ nội thất" });

    // The facility can rename units. Verify assignment against inventory for the selected period.
    const params = new URL(page.url()).searchParams;
    const available = await request.get(`${API_URL}/v1/facilities/${CAU_GIAY.id}/units/available`, {
      params: {
        unitTypeId: params.get("unitTypeId"),
        startDate: params.get("startDate"),
        durationMonths: params.get("months"),
      },
    });
    await expect(available).toBeOK();
    const units = (await available.json()).data;
    const reservation = await bookingPage.payByQr(createdReservations, CUSTOMER.email);
    expect(reservation.facilityName).toBe(bookingPage.facilityName(CAU_GIAY));
    expect(units).toContainEqual(expect.objectContaining({
      facilityId: CAU_GIAY.id, unitTypeId: Number(params.get("unitTypeId")), unitCode: reservation.unitCode,
    }));
    expect(reservation.expiresInSeconds, "Giữ chỗ 15 phút").toBe(900);
    await expect(page.getByRole("main")).toContainText(amount);
    await expect(page.getByRole("main")).toContainText(bookingPage.facilityName(CAU_GIAY));

    await bookingPage.simulatePaid();

    const detail = await bookingPage.fetchReservation(request, reservation.reservationId);
    expect(detail.status).toBe("confirmed");
    expect(detail.facilityId).toBe(CAU_GIAY.id);
    expect(detail.goodsCategories).toEqual(["furniture"]);
  });

  test("kho đông lạnh nhỏ: báo giá ghi đúng cơ sở, loại bảo quản và đúng giá backend", async ({ bookingPage }) => {
    test.setTimeout(60_000); // two full booking flows in one test
    const page = bookingPage.page;
    // Remember the last backend quote the page asked for, with the request that produced it.
    let lastQuote = null;
    page.on("response", async (res) => {
      if (res.request().method() !== "POST" || !res.url().endsWith("/v1/pricing/quote") || !res.ok()) return;
      lastQuote = { request: res.request().postDataJSON(), data: (await res.json()).data };
    });
    const quoteFor = async (booking) => {
      lastQuote = null;
      await bookingPage.goToDetails(booking);
      await bookingPage.chooseGoods(booking.goods);
      await bookingPage.chooseMoveInToday();
      const shown = await bookingPage.openQuote(booking);
      await expect.poll(() => lastQuote?.request?.unitTypeId).toBeTruthy();
      return { shown, quote: lastQuote };
    };

    const standard = { facility: CAU_GIAY, size: "Kho Nhỏ", goods: "Đồ nội thất" };
    const std = await quoteFor(standard);
    const frozen = await quoteFor({ ...standard, mode: "Kho đông lạnh" });

    // Demo prices (Local_Demo_Pricing.sql) make STD-S and FRZ-S equal, so compare with the backend
    // quote for each unit type instead of assuming frozen storage costs more.
    const toNumber = (text) => Number(text.replace(/\D/g, ""));
    const hnId = bookingPage.facilities.find((f) => f.code === CAU_GIAY.code).id;
    for (const { shown, quote } of [std, frozen]) {
      expect(quote.request.facilityId).toBe(hnId);
      expect(toNumber(shown)).toBe(Number(quote.data.firstPaymentAmount));
    }
    expect(frozen.quote.request.unitTypeId).not.toBe(std.quote.request.unitTypeId);
  });

  test("mô tả có từ khóa hàng cấm thì bị chặn ở bước khai hàng (D8)", async ({ bookingPage }) => {
    await bookingPage.goToDetails({ facility: CAU_GIAY, size: "Kho Nhỏ" });
    await bookingPage.chooseMoveInToday();
    await bookingPage.chooseGoods("Khác");
    await bookingPage.page.getByRole("textbox", { name: /Mô tả hàng khác/ }).fill("Một thùng chất nổ");

    const banned = "Mô tả có từ khóa hàng cấm. Vui lòng kiểm tra lại khai báo trước khi tiếp tục.";
    await expect(bookingPage.page.getByText(banned)).toBeVisible();
    await bookingPage.expectBlocked(banned);
  });

  test("'GoBox lấy tận nhà' bị khóa và gắn nhãn Coming soon", async ({ bookingPage }) => {
    const page = bookingPage.page;
    await bookingPage.goToDetails({ facility: CAU_GIAY, size: "Kho Nhỏ" });
    await bookingPage.chooseGoods("Đồ nội thất");
    await bookingPage.chooseMoveInToday();
    await expect(bookingPage.toQuote).toBeEnabled();

    // #237 (FB9): home pickup replaced the #91 consultation flow with a locked "Coming soon" option,
    // so the customer cannot pick it and the pickup address form never opens.
    const pickup = page.getByRole("radio", { name: /GoBox lấy tận nhà/ });
    await expect(pickup).toBeDisabled();
    await expect(page.locator(".booking-delivery-option.is-locked")).toContainText("Coming soon");
    await expect(page.getByRole("textbox", { name: "Địa chỉ lấy hàng" })).toHaveCount(0);
  });
});
