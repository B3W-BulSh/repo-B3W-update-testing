# Test Cases: Flow 0 — Common Functions & Authentication

- **Baseline:** `dev` @ `206fe44` (`feat: cập nhật luồng khách hàng, voucher, thanh toán QR và hỗ trợ (#144)`)
- **Nguồn:** `docs/SRS.md` (§4.0 `FR-C-01`..`FR-C-07`, `UC-01`, `NFR-03`, `NFR-04`), `frontend/src/pages/PortalAuthPage.jsx`, `backend/SelfStorageSystem/Controllers/AuthController.cs`
- **Tài khoản mẫu:** `database/Local_Test_Accounts.sql` (`@example.test`, mật khẩu `1`)

---

### Test Cases: Common Functions & Authentication

| ID | Title | Type | Preconditions | Steps | Test data | Expected result | Priority | Actual result | Note |
|---|---|---|---|---|---|---|---|---|---|
| TC-F0-01 | Đăng ký Customer mới và xác thực Email OTP hợp lệ | Happy path | Email chưa tồn tại trong hệ thống; SMTP/OTP service hoạt động | 1. Mở trang đăng ký (`/register` / tab Register trên `PortalAuthPage`)<br>2. Nhập họ tên, email mới, số điện thoại, mật khẩu hợp lệ<br>3. Bấm Gửi OTP / Đăng ký<br>4. Nhập đúng mã OTP 6 chữ số nhận được và xác nhận | Email: `new.customer@example.test`; Mật khẩu: `Password@123`; OTP: mã hợp lệ từ email/log | Tài khoản được tạo ở trạng thái `active` với vai trò `customer`; trả JWT hợp lệ và chuyển hướng tới `/customer/dashboard` | High |  |  |
| TC-F0-02 | Đăng ký bị từ chối khi nhập OTP sai hoặc hết hạn | Negative | Đã gửi yêu cầu OTP cho email chưa đăng ký | 1. Nhập thông tin đăng ký và yêu cầu OTP<br>2. Nhập mã OTP sai (`000000`) hoặc OTP đã quá hạn<br>3. Bấm xác nhận | Email: `otp.fail@example.test`; OTP: `000000` | Hệ thống trả lỗi `400`, hiển thị thông báo OTP không hợp lệ/hết hạn; tài khoản không được kích hoạt | High |  |  |
| TC-F0-03 | Đăng ký trùng email đã tồn tại | Negative | `customer.one@example.test` đã tồn tại trong DB | 1. Mở form đăng ký<br>2. Nhập email `customer.one@example.test` và mật khẩu mới<br>3. Gửi form | Email: `customer.one@example.test` | Trả lỗi `400`/`409` báo email đã được sử dụng; không ghi đè tài khoản cũ | High |  |  |
| TC-F0-04 | Chống spam gửi lại Email OTP liên tiếp | Boundary/edge | Đã gửi OTP lần 1 cho cùng email trong vòng vài giây | 1. Bấm gửi OTP lần 1<br>2. Bấm gửi lại OTP liên tiếp nhiều lần vượt ngưỡng cooldown/giới hạn | Email: `otp.spam@example.test` | Request vượt ngưỡng bị chặn (`429`/`400`) với thông báo chờ hết thời gian cooldown | Med |  |  |
| TC-F0-05 | Đăng nhập thành công cho cả 5 vai trò và điều hướng đúng portal | Happy path | 5 tài khoản mẫu `active` trong `Local_Test_Accounts.sql` | 1. Mở `/login` (hoặc `/portal/login`)<br>2. Lần lượt đăng nhập với từng tài khoản vai trò Customer, Staff, FM, BOM, Admin<br>3. Quan sát URL chuyển hướng và menu hiển thị | `customer.one@example.test`, `staff.hcm@example.test`, `manager.hcm@example.test`, `operations@example.test`, `administrator@example.test`; Mật khẩu: `1` | Nhận JWT hợp lệ; mỗi vai trò vào đúng dashboard tương ứng (`/customer`, `/staff`, `/manager`, `/ops`, `/admin`) và chỉ thấy menu được phép | High |  |  |
| TC-F0-06 | Đăng nhập sai mật khẩu và khóa tạm thời sau 5 lần sai | Security/RBAC | Tài khoản `customer.two@example.test` đang `active` | 1. Gửi đăng nhập sai mật khẩu 5 lần liên tiếp cho `customer.two@example.test`<br>2. Thử đăng nhập lần thứ 6 bằng mật khẩu đúng `1` trong thời gian khóa | Email: `customer.two@example.test`; Sai 5 lần: `wrong-pass`; Lần 6: `1` | 5 lần đầu trả `401` kèm ghi nhận `LoginHistory` thất bại; lần thứ 6 bị chặn khóa tạm theo email (không cho vào dù đúng mật khẩu) | High |  | Code chưa khóa theo tài khoản (`NFR-15`; `#23` đã đóng nhưng chưa có code); giữ kết quả mong đợi |
| TC-F0-07 | Đăng nhập bằng Google Sign-In hợp lệ | Happy path | Đã cấu hình Google Identity Client ID và có Google ID token hợp lệ | 1. Mở trang `/login`<br>2. Bấm nút Đăng nhập với Google<br>3. Hoàn tất xác thực với token hợp lệ | Google OAuth ID token hợp lệ *(mô phỏng)* | Backend xác minh ID token, cấp JWT và điều hướng vào portal khách hàng | Med |  |  |
| TC-F0-08 | Cập nhật hồ sơ cá nhân (SĐT, địa chỉ, CCCD) | Happy path | Đăng nhập bằng `customer.one@example.test` | 1. Mở trang `/profile`<br>2. Sửa số điện thoại, địa chỉ và số CCCD<br>3. Bấm Lưu và tải lại trang | SĐT: `0901234567`; Địa chỉ: `123 Vo Van Ngan, Thu Duc`; CCCD: `079200000001` | Lưu thành công (`200`), thông tin mới hiển thị sau khi reload và được ghi vào `AuditLog` | High |  |  |
| TC-F0-09 | Đổi mật khẩu thành công và từ chối khi sai mật khẩu cũ / mật khẩu yếu | Business-rule | Đăng nhập bằng `customer.one@example.test` | 1. Mở phần Đổi mật khẩu trên `/profile`<br>2. Nhập sai mật khẩu hiện tại → gửi<br>3. Nhập đúng mật khẩu hiện tại nhưng mật khẩu mới quá yếu → gửi<br>4. Nhập đúng mật khẩu hiện tại và mật khẩu mới đạt chuẩn → gửi | Sai cũ: `wrong1`; Yếu: `12`; Đúng: cũ `1`, mới `NewPass@123` (khôi phục về `1` sau test) | Trường hợp sai mật khẩu cũ và mật khẩu yếu bị từ chối (`400`); trường hợp hợp lệ đổi thành công và đăng nhập được bằng mật khẩu mới | High |  |  |
| TC-F0-10 | Quên mật khẩu (`FR-C-04`) — kiểm tra trạng thái hiện tại | Negative | Mở trang `/login` | 1. Kiểm tra sự hiện diện của liên kết "Quên mật khẩu?" trên `PortalAuthPage` | Không có | **Known gap (`FR-C-04`):** trang không hiển thị liên kết đặt lại mật khẩu qua email, API chưa hoàn chỉnh; xác nhận hành vi hiện tại không gây crash JS và ghi nhận thiếu chức năng | Low |  |  |
| TC-F0-11 | Giao diện Auth cập nhật (#144): nút Quay lại `/home`, menu ngôn ngữ và responsive | Happy path | Truy cập `/login` và `/register` trên viewport desktop và mobile | 1. Mở `/login` ở `320px`, `375px`, `1280px`<br>2. Kiểm tra vị trí nút `← Quay lại` bên trái, logo GoBox ở giữa, menu chọn ngôn ngữ (VI/EN có cờ + dấu chọn) bên phải<br>3. Bấm đổi ngôn ngữ sang EN rồi bấm `← Quay lại` | Viewports: `320x640`, `375x812`, `1280x800` | Nhãn `Quay lại` hiển thị rõ trên cả mobile; đổi ngôn ngữ cập nhật text VI/EN; bấm Quay lại điều hướng về `/home`; không tràn ngang | Med |  |  |
| TC-F0-12 | Ghi nhận `LoginHistory` và `AuditLog` cho các thao tác xác thực | Business-rule | Đăng nhập thành công và thất bại bằng `customer.one@example.test`; cập nhật hồ sơ | 1. Thực hiện 1 lần login sai, 1 lần login đúng, 1 lần sửa profile<br>2. Đăng nhập `administrator@example.test` mở màn hình Login History và Audit Logs | `customer.one@example.test`, `administrator@example.test` | `LoginHistory` ghi đủ trạng thái thành công/thất bại, thời gian, IP, thiết bị; `AuditLog` ghi thao tác sửa hồ sơ | Med |  |  |

---

### Coverage Note

- **Truy vết yêu cầu:**
  - `FR-C-01` (Đăng ký + OTP): `TC-F0-01`, `TC-F0-02`, `TC-F0-03`, `TC-F0-04`
  - `FR-C-02` (Login email/password + Google + JWT): `TC-F0-05`, `TC-F0-06`, `TC-F0-07`
  - `FR-C-03` (Menu & dữ liệu theo vai trò): `TC-F0-05`
  - `FR-C-04` (Quên mật khẩu): `TC-F0-10`
  - `FR-C-06` (Xem & cập nhật hồ sơ, đổi mật khẩu): `TC-F0-08`, `TC-F0-09`
  - `FR-C-07` (Login history & Audit log): `TC-F0-12`
  - Cập nhật `#144` (Auth UI/i18n/responsive): `TC-F0-11`
- **Gaps & Rủi ro trên `dev` @ `206fe44`:**
  - `FR-C-04` (Quên / đặt lại mật khẩu qua email) chưa được triển khai đầy đủ backend/frontend (đã ghi nhận tại `docs/SRS.md` §11).
  - Issue `#23` / `#128`: Giới hạn rate limit đăng nhập mặc định (`AuthPermitLimit = 10` lần/phút/IP) có thể trả `429` khi nhiều tài khoản demo đăng nhập liên tiếp cùng mạng Wi-Fi nếu chưa nâng cấu hình lên `60`.
