# Test E2E bằng Playwright

Test chạy trên app thật: Vite dev server + API .NET + SQL Server đã seed. Không mock API của GoBox.

| File | Nội dung |
|---|---|
| `auth/login-roles.spec.js` | 5 vai trò đăng nhập và vào đúng dashboard; sai mật khẩu; chưa đăng nhập; khách vào trang admin |
| `booking/flow1-booking-payment.spec.js` | Flow 1 ở Thu Duc: đặt kho thường nhỏ, thanh toán bằng nút giả lập SePay, kiểm tra reservation `confirmed`; 3 case chặn ở bước khai hàng |
| `booking/flow1-cau-giay.spec.js` | Flow 1 ở Cầu Giấy (HN-CG): thẻ cơ sở khớp API, giá và số ô của 6 loại kho, đặt + thanh toán và kiểm tra ô được gán thuộc HN-CG, báo giá kho đông lạnh, hàng cấm, "Lấy hàng tận nhà" (chọn dịch vụ này thì khóa thanh toán và hiện nút yêu cầu tư vấn, #91) |

| `api/api-smoke.spec.js` | Smoke test API, không mở trình duyệt: `/health`, dữ liệu công khai, đăng nhập 5 vai trò, sai mật khẩu và token giả trả 401, ma trận phân quyền đọc (SRS mục 10) cho 9 endpoint, FM bị chặn ở cơ sở khác. Lỗi chưa sửa (#222, #247) được đánh dấu `test.fail` |

Fixture dùng chung ở `fixtures/`: `customerPage` (khách đã đăng nhập), `bookingPage` (page object `BookingPage` cho `/customer/booking`, file `fixtures/booking.js`), `createdReservations` (tự hủy đơn đã tạo sau test). Danh sách cơ sở seed ở `FACILITIES`.

## Chỉ chạy trên database tạm

Không chạy Playwright trên `GoBox`, database demo, staging hoặc production. Test biểu phí tạo mã `A<timestamp>` rồi tạm ngưng. Dòng này vẫn tồn tại cho tới khi xóa database tạm. Không đổi luật kiểm tra trùng phí để dọn dữ liệu test.

Cài SQL Server local, .NET, Node và Chromium (trong `frontend/` chạy `npx playwright install chromium`). Từ thư mục gốc, thay số PR bằng PR cần kiểm tra.

```powershell
$pr = Read-Host 'Nhập số PR có bản sửa #291'
./scripts/qa/qa-pr.ps1 -Pr $pr -Scope All
```

Script dựng API Development, Vite và database `GoBox_QA_<GUID 32 ký tự>`, chạy kiểm thử rồi dọn môi trường. Với smoke test API, dùng `-Scope Api`. Trước khi đăng nhập, Playwright kiểm tra API local có dùng đúng dạng database tạm. Khi chạy trình duyệt, proxy Vite phải trỏ đến cùng tiến trình API.

### Chạy riêng một ca hoặc mở giao diện Playwright

Giữ môi trường tạm rồi chạy test trong đúng worktree QA. Ví dụ dưới đây dùng các cổng mặc định của script.

```powershell
$pr = Read-Host 'Nhập số PR có bản sửa #291'
./scripts/qa/qa-pr.ps1 -Pr $pr -Scope All -Name feecheck -KeepEnv
$env:E2E_BASE_URL = "http://localhost:5181"
$env:E2E_API_URL = "http://localhost:51393/api"
Push-Location ../qa-feecheck-wt/frontend
try {
    npx playwright test admin/fee-rules.spec.js --workers=1
    # Hoặc npm run test:e2e:ui
} finally {
    Pop-Location
    ./scripts/qa/qa-cleanup.ps1 -Name feecheck
}
```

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

- Seed local chỉ có 2 ô mỗi loại ở mỗi cơ sở. Test thanh toán tự **hủy reservation đã tạo** sau khi chạy (fixture `createdReservations`), nên chạy lại nhiều lần không làm hết ô. Nếu test bị gián đoạn, dọn môi trường tạm và dựng lại bằng script QA.
- Seed đã có FM/Staff cho Cầu Giấy (`manager.hn`, `staff.hn`, `staff.hn2`; #92, PR #100), nhưng chưa có spec Flow 2 cho đơn ở Cầu Giấy.
- Test chỉ dùng tài khoản giả `@example.test`. Không trỏ test vào staging hay production.

## Chưa có trong CI

Test cần API + SQL Server có seed, nên chưa thêm vào GitHub Actions. Khi có job dựng DB (Docker `mssql`), thêm bước `npm run test:e2e`.
