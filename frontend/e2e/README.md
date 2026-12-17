# Test E2E bằng Playwright

Test chạy trên app thật: Vite dev server + API .NET + SQL Server đã seed. Không mock API của GoBox.

| File | Nội dung |
|---|---|
| `auth/login-roles.spec.js` | 5 vai trò đăng nhập và vào đúng dashboard; sai mật khẩu; chưa đăng nhập; khách vào trang admin |
| `booking/flow1-booking-payment.spec.js` | Flow 1 ở Thu Duc: đặt kho thường nhỏ, thanh toán bằng nút giả lập SePay, kiểm tra reservation `confirmed`; 3 case chặn ở bước khai hàng |
| `booking/flow1-cau-giay.spec.js` | Flow 1 ở Cầu Giấy (HN-CG): thẻ cơ sở khớp API, giá và số ô của 6 loại kho, đặt + thanh toán và kiểm tra ô được gán thuộc HN-CG, báo giá kho đông lạnh, hàng cấm, "Lấy hàng tận nhà" (chọn dịch vụ này thì khóa thanh toán và hiện nút yêu cầu tư vấn, #91) |

| `api/api-smoke.spec.js` | Smoke test API, không mở trình duyệt: `/health`, dữ liệu công khai, đăng nhập 5 vai trò, sai mật khẩu và token giả trả 401, ma trận phân quyền đọc (SRS mục 10) cho 9 endpoint, FM bị chặn ở cơ sở khác. Lỗi chưa sửa (#222, #247) được đánh dấu `test.fail` |

Fixture dùng chung ở `fixtures/`: `customerPage` (khách đã đăng nhập), `bookingPage` (page object `BookingPage` cho `/customer/booking`, file `fixtures/booking.js`), `createdReservations` (tự hủy đơn đã tạo sau test). Danh sách cơ sở seed ở `FACILITIES`.

## Chuẩn bị (một lần)

1. SQL Server local đã đồng bộ bằng `scripts/sync-team-db.ps1` (máy mới: `scripts/setup-local.ps1 -InitializeDatabase`, xem [database/README.md](../../database/README.md)). Script đã gồm `Local_Test_Accounts.sql` và `Local_Storage_Model_V2_Seed.sql`.
2. API chạy ở môi trường Development (cần endpoint giả lập SePay):
   `dotnet run --project backend/SelfStorageSystem --launch-profile http` → `http://localhost:51283`.
3. Trong `frontend/`: `npm ci` rồi `npx playwright install chromium`.

## Chạy

```bash
cd frontend
npm run test:e2e              # tự mở Vite ở cổng 5173 nếu chưa chạy
npm run test:e2e:ui           # chế độ UI để xem từng bước
npx playwright show-report    # xem báo cáo HTML
npm run test:api              # chỉ smoke test API (project "api"), không mở Vite, không cần trình duyệt
```

Smoke test API chỉ gửi GET và đăng nhập. Nó không tạo, sửa hay xóa dữ liệu nghiệp vụ; mỗi lần đăng nhập chỉ thêm một dòng lịch sử đăng nhập. Vì vậy chạy lại bao nhiêu lần cũng được. Muốn chạy vào API khác thì đặt `E2E_API_URL`.

Ca trong nhóm "Lỗi đã biết" dùng `test.fail`. Khi lỗi còn, ca đó báo đạt. Khi lỗi đã sửa, ca đó báo *expected to fail* thành lỗi; lúc đó xóa dòng `test.fail` và đóng issue.

Playwright tự chạy `npm run dev -- --host localhost --port 5173 --strictPort`. Nếu Vite đã chạy sẵn ở cổng đó thì dùng lại. Không dùng `vite preview` hay bản build: nút giả lập SePay chỉ có ở `npm run dev`.

Biến môi trường (không bắt buộc):

| Biến | Mặc định | Ghi chú |
|---|---|---|
| `E2E_BASE_URL` | `http://localhost:5173` | Site công khai. App tự suy ra là `app.localhost` cùng cổng |
| `E2E_API_URL` | `http://localhost:51283/api` | Dùng để kiểm tra kết quả và dọn dữ liệu |
| `E2E_PASSWORD` | `1` | Mật khẩu tài khoản `*@example.test` |
| `PW_CHROMIUM_PATH` | trống | Dùng Chromium có sẵn trên máy thay cho bản Playwright tải về |

## Dữ liệu

- Seed local chỉ có 2 ô mỗi loại ở mỗi cơ sở. Test thanh toán tự **hủy reservation đã tạo** sau khi chạy (fixture `createdReservations`), nên chạy lại nhiều lần không làm hết ô. Nếu test dừng giữa chừng và ô "Kho Nhỏ" ở Thu Duc hoặc Cầu Giấy hết chỗ, chạy lại `Local_Storage_Model_V2_Seed.sql`.
- Seed đã có FM/Staff cho Cầu Giấy (`manager.hn`, `staff.hn`, `staff.hn2`; #92, PR #100), nhưng chưa có spec Flow 2 cho đơn ở Cầu Giấy.
- Test chỉ dùng tài khoản giả `@example.test`. Không trỏ test vào staging hay production.

## Chưa có trong CI

Test cần API + SQL Server có seed, nên chưa thêm vào GitHub Actions. Khi có job dựng DB (Docker `mssql`), thêm bước `npm run test:e2e`.
