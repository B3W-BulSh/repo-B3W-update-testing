# Test Cases: Flow 8 — System Administration, RBAC & Audit

- **Baseline:** `dev` @ `206fe44`; các TC ghi trong `#311` rà lại trên `dev` @ `1cba986` (19/12/2026)
- **Nguồn:** `docs/SRS.md` (§4.8 `FR-8-01`..`FR-8-06`, §10 Permission Matrix, `UC-34`..`UC-36`, `NFR-03,04,05,10`)
- **Tài khoản mẫu:** `administrator@example.test`, `operations@example.test`, `manager.hcm@example.test`, `staff.hcm@example.test`, `customer.one@example.test`, `customer.two@example.test` (mật khẩu `1`)

---

### Test Cases: System Administration, RBAC & Audit

| ID | Title | Type | Preconditions | Steps | Test data | Expected result | Priority | Actual result | Note |
|---|---|---|---|---|---|---|---|---|---|
| TC-F8-01 | Admin tìm kiếm, tạo tài khoản người dùng mới và gán vai trò (`FR-8-01`, `FR-8-02`) | Happy path | Đăng nhập `administrator@example.test` | 1. Mở `/admin/users`, tìm kiếm `customer.one@example.test`<br>2. Tạo tài khoản mới với email chưa tồn tại và gán vai trò `facility_staff` (hoặc `customer`)<br>3. Thử tạo lại cùng email để kiểm tra chặn trùng | Email mới: `audit.user@example.test`; Role: `facility_staff` | Tìm kiếm trả kết quả đúng; tạo mới thành công với role đã chọn; tạo trùng email bị từ chối `400`/`409` | High |  |  |
| TC-F8-02 | Admin gán và thu hồi phạm vi cơ sở cho Staff / Facility Manager (`FR-8-03`) | Happy path | Tài khoản `staff.hcm@example.test` đang gán `HCM-TD` | 1. Mở chi tiết người dùng `/admin/users/{id}`<br>2. Gán thêm cơ sở `HN-CG` (hoặc gỡ quyền) và lưu<br>3. Đăng nhập lại tài khoản Staff để kiểm tra phạm vi dữ liệu | `staff.hcm@example.test`; Facility `HN-CG` | Thay đổi phân quyền cơ sở lưu thành công và phản ánh đúng phạm vi dữ liệu sau khi cấp token mới | High |  |  |
| TC-F8-03 | Khóa tài khoản: chặn đăng nhập mới và kiểm tra phiên JWT hiện có (`FR-8-01`, `FR-8-06`) | Security/RBAC | `customer.two@example.test` đang `active`; đã lấy sẵn 1 JWT hợp lệ trước khi khóa | 1. Admin khóa tài khoản `customer.two@example.test` (`locked`/`inactive`)<br>2. Thử đăng nhập mới bằng `customer.two@example.test` → kiểm tra bị chặn<br>3. Gửi request API bằng JWT đã lấy trước khi bị khóa<br>4. Admin mở khóa lại tài khoản và xác nhận đăng nhập lại bình thường | `customer.two@example.test` | Đăng nhập mới bị từ chối `403`; request bằng JWT lấy trước khi khóa bị từ chối `401` (trạng thái user được kiểm tra ở mỗi request, `Program.cs:246-266`); sau khi mở khóa đăng nhập lại bình thường | High |  |  |
| TC-F8-04 | Bảo vệ IDOR phía server: Customer 1 không xem/thao tác được dữ liệu của Customer 2 (`NFR-04`) | Security/RBAC | `customer.one` và `customer.two` mỗi người có reservation, agreement, invoice, ticket riêng | 1. Lấy `reservationId`, `agreementId`, `invoiceId`, `ticketId` của `customer.two`<br>2. Dùng JWT của `customer.one` gọi trực tiếp các endpoint `GET`/`POST` tương ứng | JWT `customer.one`; ID tài nguyên của `customer.two` | Tất cả request chéo tài khoản trả `403 Forbidden` hoặc `404 Not Found`; không rò rỉ dữ liệu | High |  |  |
| TC-F8-05 | Chặn leo thang đặc quyền: Customer/Staff gọi endpoint của Admin/BOM (`NFR-04`) | Security/RBAC | Có JWT của `customer.one@example.test` và `staff.hcm@example.test`; có request chưa đăng nhập | 1. Gọi `GET /api/v1/admin/users` và `GET /api/v1/admin/audit-logs` không có token<br>2. Gọi lại các endpoint trên với JWT của Customer và Staff | Endpoint Admin/BOM | Không token trả `401 Unauthorized`; Customer và Staff trả `403 Forbidden` | High |  |  |
| TC-F8-06 | Admin xem và lọc lịch sử đăng nhập (`LoginHistory`) và nhật ký hệ thống (`AuditLog`) (`FR-8-05`, `NFR-05`) | Happy path | Đã có dữ liệu đăng nhập thành công/thất bại và thao tác sửa đổi từ các luồng trước | 1. Đăng nhập `administrator@example.test`, mở `/admin/audit-log` và phần Login History<br>2. Lọc theo user, khoảng ngày, loại hành động (`action`), thực thể (`entity`) | Filter: `user = customer.one@example.test`, `date = today` | Hiển thị đúng bản ghi thời gian, IP, thiết bị, kết quả đăng nhập và giá trị cũ/mới trong Audit Log | Med |  |  |
| TC-F8-07 | Bảo mật dữ liệu cá nhân: ảnh CCCD và biên bản không truy cập ẩn danh qua URL công khai (`NFR-10`) | Security/RBAC | Đã tải ảnh CCCD/kiểm tra lên hệ thống | 1. Lấy đường dẫn media/ảnh CCCD từ portal Staff/Admin<br>2. Mở đường dẫn đó bằng trình duyệt ẩn danh hoặc `curl` không có JWT | URL ảnh tài liệu/CCCD | Nếu là tài liệu nhạy cảm không được phục vụ tự do không kiểm quyền; yêu cầu xác thực đúng vai trò được phép | High |  |  |

---

### Coverage Note

- **Truy vết yêu cầu:**
  - `FR-8-01`..`FR-8-03` / `UC-34`, `UC-35`: `TC-F8-01`, `TC-F8-02`, `TC-F8-03`
  - `FR-8-04`, `FR-8-06`, `NFR-04`: `TC-F8-03`, `TC-F8-04`, `TC-F8-05`
  - `FR-8-05` / `UC-36`, `NFR-05`, `NFR-10`: `TC-F8-06`, `TC-F8-07`
- **Gaps & Rủi ro (rà lại trên `dev` @ `1cba986`):**
  - `FR-8-06`: đã sửa; token của tài khoản không `active` bị từ chối ở mỗi request (`Program.cs:246-266`). Chưa có test tự động cho trường hợp này.
  - Ranh giới giữa BOM (`operations@example.test`) và System Admin (`administrator@example.test`) ở một số màn hình/API bảng giá và báo cáo vẫn đang dùng chung prefix `/api/v1/admin/...` (`docs/SRS.md` §12 mục 1).
