# Kịch bản thao tác & click chi tiết trên trình duyệt (7 Flows — GoBox)

> **Môi trường chạy thử:** `http://localhost:5173` (tự chuyển sang `http://app.localhost:5173` cho các trang đăng nhập) + Backend API `http://localhost:51283` + DB seed chuẩn (`sync-team-db.ps1`).  
> **Mật khẩu chung các tài khoản demo (`*@example.test`):** `1`

---

## Flow 1 — Đặt kho & Thanh toán SePay (`customer.one@example.test`)
1. Mở `/login` → nhập `customer.one@example.test` / `1` → bấm **Đăng nhập** → vào `/customer/dashboard`.
2. Trên thanh điều hướng, bấm **Thuê ô kho** (`/storage`).
3. Chọn loại kho (vd: **Kho Nhỏ · 4 m²** — `Kho thường`) → chọn cơ sở **Gobox 1 (TP.HCM)** → bấm **Thuê tại đây** (`/customer/booking?step=details...`).
4. Ở bước khai báo:
   - Chọn **Ngày nhận kho** (vd: ngày mai).
   - Nhập **Giá trị hàng hóa ước tính** (vd: `50000`) và upload ảnh biên nhận (`.png`/`.jpg`/`.pdf` hợp lệ).
   - Chọn **Danh mục hàng** (vd: `Đồ gia dụng`) và hình thức **Tự mang đến kho**.
   - Tích chọn cam kết **không chứa hàng cấm**, mở hộp thoại **Điều khoản** → cuộn xuống cuối → bấm **Tôi đồng ý**.
   - Bấm **Kiểm tra & thanh toán**.
5. Ở bước báo giá (`?step=quote`):
   - Bấm **Tiếp tục →** (xác nhận tóm tắt đơn) → **Thông tin chính xác →** → **Hoàn tất** (hiện tổng tiền `5.000 đ`) → chọn SePay / VietQR → bấm **Thanh toán**.
6. Ở `/customer/qr-payment`:
   - Bấm **Giả lập SePay (Dev)** (`POST /api/v1/dev/sepay/simulate-paid/{id}`).
   - **Kết quả mong đợi:** Hiện `PAYMENT OK / ĐÃ THANH TOÁN`, mã đặt chỗ `RSV-...`, mã hợp đồng `AGR-...`, ô được gán (vd: `Gobox1-A1`), menu cập nhật `Kho của tôi (1)`.

---

## Flow 2 — Check-in & Bàn giao kho (`manager.hcm@example.test`, `staff.hcm@example.test`, `customer.one@example.test`)
1. **Customer**: vào `/customer/my-units` → chọn ô `Gobox1-A1` (`Sắp bắt đầu`) → xem thông tin lịch nhận kho / đặt lịch hẹn check-in.
2. **Facility Manager**: đăng nhập `manager.hcm@example.test` / `1`:
   - Vào `/manager/reservations` → kiểm tra đơn `RSV-...` trạng thái **Đã xác nhận** / **Đã thanh toán**.
   - Vào `/manager/dashboard/handovers` → theo dõi và phân công nhân viên bàn giao.
3. **Facility Staff**: đăng nhập `staff.hcm@example.test` / `1`:
   - Vào `/staff/dashboard` → kiểm tra tab bàn giao / nhiệm vụ → thực hiện check-in & bàn giao khi tới lịch hẹn.

---

## Flow 3 — Quản lý kho đang thuê, thanh toán & trả kho (`customer.one@example.test`)
1. Vào `/customer/my-units`:
   - Kiểm tra danh sách ô đang thuê/sắp bắt đầu (`Đang sử dụng`, `Lịch sử`).
   - Bấm **Chi tiết kho & hợp đồng** để xem thông tin hợp đồng, PIN mở khóa (khi đã check-in), yêu cầu chuyển ô hoặc gia hạn.
2. Vào `/customer/billing`:
   - Chuyển qua các tab **Hóa đơn & giao dịch**, **Biên lai**, **Hoàn cọc & trả kho**, bấm **Làm mới** để đối chiếu số liệu từ API.

---

## Flow 4 — Quy định, Biểu giá, Khung giá & Doanh thu (`operations@example.test`)
1. Đăng nhập `operations@example.test` / `1` → vào `/ops/dashboard`.
2. **Quản lý khung giá & biểu giá (`/ops/pricing`) — Issue #219**:
   - Kiểm tra bảng **Khung giá cho phép theo loại kho (FR-4-03)**.
   - Để tạo khung giá mới: trong form khung giá, chọn **Loại kho**, nhập **Giá tối thiểu**, **Giá tối đa**, chọn **Áp dụng từ** (`>= hôm nay`) → bấm **Lưu khung giá**.
   - Để đặt giá thuê cơ sở: chọn **Loại kho** → quan sát dòng gợi ý `Khung giá: ...` hiện ngay dưới ô **Tiền thuê / tháng (đ)** → nhập giá nằm trong khung (vd: `2500` hoặc `3000`), chọn ngày **Áp dụng từ** → bấm **Lưu giá mới** → xác nhận dòng `Hẹn áp dụng` xuất hiện.
3. **Chính sách (`/ops/policies`)**: xem các phiên bản chính sách đang hiệu lực và lịch sử phiên bản.
4. **Doanh thu (`/ops/revenue`)**: xem KPI doanh thu thuần, tiền cọc đang giữ và bảng chi tiết `Tháng trước / Tháng này / Toàn kỳ`; bấm **Refresh data**.

---

## Flow 5 — Quản lý ô kho & Nhân sự cơ sở (`manager.hcm@example.test`)
1. Đăng nhập `manager.hcm@example.test` / `1` → vào `/manager/dashboard` để xem KPI cơ sở.
2. Vào `/manager/units`:
   - Trên bản đồ 2.5D, click vào một ô (vd: `Gobox1-A1 · Đã đặt trước`) → mở modal chi tiết loại kho, giá, diện tích, lịch đặt tiếp theo, và liên kết **Xem đơn đặt kho** / **Xem bàn giao**.
3. Vào `/manager/agreements` → kiểm tra danh sách hợp đồng (`Draft` / `Active`).
4. Vào `/manager/shifts` → bấm **Tuần sau** / **Hôm nay** để xem lịch trực nhân viên (vd: `Le Hoang Staff`).
5. Vào `/manager/users` → xem danh sách nhân sự tại cơ sở.

---

## Flow 6 — Gia hạn & Xử lý quá hạn (`manager.hcm@example.test`, `customer.one@example.test`)
1. **Manager**:
   - Vào `/manager/delinquent-cases` → click các bộ lọc **Khóa kho**, **Đang ân hạn**, **Tất cả** để kiểm tra các ca quá hạn.
   - Vào `/manager/expiring-contracts` → theo dõi các hợp đồng sắp hết hạn.
   - Vào `/manager/refund-approvals` → duyệt các yêu cầu hoàn tiền (nếu có).
2. **Customer**: vào `/customer/my-units` / `/customer/billing` để gia hạn hợp đồng hoặc thanh toán hóa đơn quá hạn.

---

## Flow 7 — Yêu cầu hỗ trợ & Xử lý sự cố (`customer.one@example.test` → `manager.hcm@example.test` → `staff.hcm@example.test`)
1. **Customer** vào `/customer/support`:
   - Chọn ô kho trong dropdown (vd: `Ô kho Gobox1-A1 · Gobox 1`), chọn danh mục & mức ưu tiên.
   - Nhập mô tả (vd: `"Browser E2E Test Ticket - Testing support flow"`), tích quyền mở khóa (Master Key nếu cần) → bấm **Gửi yêu cầu**.
   - **Kết quả mong đợi:** Hiện `"Gửi yêu cầu thành công"`, mã ticket `TCK-...` xuất hiện trong danh sách; bấm **Chi tiết** để xem lại nội dung.
2. **Facility Manager** vào `/manager/tickets`:
   - Thấy ticket `TCK-...` trong tab **Chưa phân công** → click vào ticket để mở chi tiết, chọn nhân viên xử lý (vd: `Le Hoang Staff`) và chuyển các tab **Trao đổi**, **Phụ phí**, **Thông tin**.
3. **Facility Staff** vào `/staff/dashboard` (tab **Sự cố** / **Nhiệm vụ**) và `/staff/inspections` (bộ lọc **Hôm nay** / **Tất cả ngày**) để kiểm tra và xử lý công việc được giao.
