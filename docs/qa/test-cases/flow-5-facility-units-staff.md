# Test Cases: Flow 5 — Facility Storage & Staff Management

- **Baseline:** `dev` @ `206fe44`
- **Nguồn:** `docs/SRS.md` (§4.5 `FR-5-01`..`FR-5-16`, `UC-22`..`UC-27`, `BR-OPS-01..03`), `backend/SelfStorageSystem/Controllers/ManagerController.cs`
- **Tài khoản mẫu:** `manager.hcm@example.test`, `staff.hcm@example.test`, `manager.hn@example.test` (mật khẩu `1`)

---

### Test Cases: Facility Storage & Staff Management

| ID | Title | Type | Preconditions | Steps | Test data | Expected result | Priority | Actual result | Note |
|---|---|---|---|---|---|---|---|---|---|
| TC-F5-01 | FM xem dashboard cơ sở với số liệu thật và giới hạn đúng cơ sở được gán | Happy path | Đăng nhập `manager.hcm@example.test` (gán `HCM-TD` only) | 1. Mở `/manager/dashboard`<br>2. Kiểm tra số lượng ô theo trạng thái, tỷ lệ lấp đầy, đơn chờ gán ô, hợp đồng sắp hết hạn (≤ 7 ngày), quá hạn, hoàn tiền chờ duyệt, doanh thu tháng<br>3. Thử gọi API dashboard của `HN-CG` | `manager.hcm@example.test`; Facility `HCM-TD` vs `HN-CG` | Số liệu khớp DB của `HCM-TD`; bấm vào thẻ KPI điều hướng đúng màn hình tương ứng; truy vấn `HN-CG` trả `403` | High |  |  |
| TC-F5-02 | FM tạo và chỉnh sửa ô kho thuộc cơ sở mình | Happy path | Đăng nhập `manager.hcm@example.test` | 1. Mở `/manager/units`<br>2. Tạo ô kho mới (mã ô, loại kho, tầng/khu vực, vị trí 2D)<br>3. Sửa thông tin mô tả/vị trí của ô vừa tạo | Mã ô: `Z-901`; Loại: `STD-S`; Cơ sở: `HCM-TD` | Tạo và cập nhật thành công; ô mới xuất hiện trên danh sách và bản đồ 2D của `HCM-TD` | High |  |  |
| TC-F5-03 | Chặn xóa ô kho đang có hợp đồng hoặc đơn giữ chỗ hoạt động (`FR-5-02`) | Negative | Có 1 ô kho đang `occupied` hoặc `reserved` tại `HCM-TD` | 1. Trên `/manager/units`, chọn ô đang `occupied`/`reserved`<br>2. Thử thực hiện thao tác xóa / vô hiệu hóa ô | Unit đang `occupied` | Hệ thống từ chối (`400`/`409`) và giữ nguyên ô kho; không làm hỏng hợp đồng đang chạy | High |  |  |
| TC-F5-04 | FM cập nhật vị trí ô trên bản đồ 2D theo tầng (`FR-5-04`) | Happy path | Đăng nhập `manager.hcm@example.test` | 1. Mở trình chỉnh sửa bản đồ 2D trên `/manager/units`<br>2. Kéo/đổi tọa độ ô `Z-901` và lưu bố cục | Tọa độ `(x, y)` mới trên bản đồ tầng | Lưu thành công; tải lại trang và kiểm tra trang đặt kho của Customer thấy vị trí mới khớp | Med |  |  |
| TC-F5-05 | FM xem bảng giá cơ sở và kiểm tra giới hạn quyền sửa giá (`FR-5-05`) | Security/RBAC | Đăng nhập `manager.hcm@example.test` | 1. Mở `/manager/pricing` xem bảng giá hiện tại của `HCM-TD`<br>2. Thử gửi `PUT /api/v1/facilities/{id}/pricing/rates` bằng token của FM | `manager.hcm@example.test` | **Known gap (`FR-5-05`):** FM xem được bảng giá nhưng `PUT pricing/rates` hiện chỉ cho phép BOM/Admin (`403` với FM — ghi nhận sai khác so với SRS) | Med |  |  |
| TC-F5-06 | FM lọc, sắp xếp danh sách hợp đồng và xem chi tiết hợp đồng (`FR-5-06`) | Happy path | `HCM-TD` có nhiều hợp đồng ở các trạng thái khác nhau | 1. Mở `/manager/agreements`<br>2. Lọc theo trạng thái (`active`, `expiring_soon`, `overdue`), sắp xếp theo ngày hết hạn<br>3. Mở chi tiết 1 hợp đồng | Facility `HCM-TD` | Danh sách lọc/sắp xếp đúng; trang chi tiết hiển thị đầy đủ hóa đơn, thanh toán, biên bản bàn giao và phiếu hỗ trợ | High |  |  |
| TC-F5-07 | FM gán / đổi ô kho cho reservation hoặc hợp đồng (`FR-5-07`) | Happy path | Có reservation `confirmed` chưa gán ô (hoặc cần đổi ô) và ít nhất 1 ô `available`, 1 ô `occupied` | 1. Mở chi tiết đơn/hợp đồng trên portal FM<br>2. Bấm Gán ô / Đổi ô<br>3. Kiểm tra danh sách ô gợi ý và chọn 1 ô `available` | Ô `available` trong toàn kỳ hạn | Chỉ các ô trống xuyên suốt kỳ hạn mới được chọn; không thể gán ô đang `occupied`/`reserved` trùng lịch | High |  |  |
| TC-F5-08 | FM xem danh sách sắp hết hạn / check-in và phân công kiểm tra trả kho (`FR-5-08`) | Happy path | Có hợp đồng sắp hết hạn hoặc yêu cầu move-out đang chờ; có `staff.hcm@example.test` `active` | 1. Mở `/manager/expiring-contracts` và `/manager/reservations`<br>2. Phân công kiểm tra trả kho cho `staff.hcm@example.test` | `staff.hcm@example.test` | Danh sách hiển thị đúng hạn; phân công thành công và Staff nhìn thấy việc kiểm tra trên portal của mình | Med |  |  |
| TC-F5-09 | FM tạo tài khoản Staff cho đúng cơ sở mình và bật/tắt trạng thái (`FR-5-11`, `FR-5-12`) | Business-rule | Đăng nhập `manager.hcm@example.test` | 1. Mở `/manager/facility-users`<br>2. Thử tạo Staff với mật khẩu < 6 ký tự → kiểm tra lỗi<br>3. Tạo Staff hợp lệ (mật khẩu ≥ 6 ký tự)<br>4. Thử truyền `facilityId` của `HN-CG` hoặc role `facility_manager` qua API → kiểm tra chặn<br>5. Tắt (`inactive`) rồi bật lại tài khoản Staff vừa tạo | Email: `staff.new.hcm@example.test`; Pass ngắn: `123`; Pass hợp lệ: `Staff@123` | Mật khẩu < 6 ký tự bị từ chối; không thể tạo FM hoặc gán cơ sở khác (`403`/`400`); tài khoản mới tự gán `HCM-TD` và đăng nhập được khi `active`, bị chặn khi `inactive` | High |  |  |
| TC-F5-10 | Bảng công việc Staff (`staff-tasks`) và danh sách việc hằng ngày (`FR-5-13`) | Happy path | Đăng nhập `staff.hcm@example.test` | 1. FM giao 1 task cho `staff.hcm@example.test`<br>2. Staff mở `/staff/dashboard` xem danh sách công việc<br>3. Kiểm tra bộ lọc trạng thái / tìm kiếm | Task thuộc `HCM-TD` | Staff thấy task được giao thuộc `HCM-TD`, không thấy task của `HN-CG`; cập nhật trạng thái hoàn thành task thành công | Med |  |  |
| TC-F5-11 | Kiểm tra các yêu cầu chuyển sang Task Board & bỏ ca trực (`FR-5-09`, `FR-5-10`, `FR-5-14`, `FR-5-16`) | Business-rule | Kiểm tra UI/API hiện tại trên `dev` | 1. Kiểm tra xem khi xác nhận đơn/tạo yêu cầu trả kho có tự sinh task hạn `21:00` không<br>2. Kiểm tra Staff có nút tự nhận task mở (`take task`) không<br>3. Kiểm tra màn hình `/manager/shifts` có còn tồn tại không | Reservation mới; Menu Manager | **Known gaps theo SRS v1.3:** task tự động, hạn `21:00`, self-claim `take task` chưa đầy đủ; màn hình ca trực (`ManagerShifts.jsx`) vẫn còn trong code (`FR-5-16` yêu cầu gỡ bỏ) | Low |  |  |

---

### Coverage Note

- **Truy vết yêu cầu:**
  - `FR-5-01`..`FR-5-04` / `UC-22`, `UC-26`: `TC-F5-01`..`TC-F5-04`
  - `FR-5-05`..`FR-5-08` / `UC-23`, `UC-24`: `TC-F5-05`..`TC-F5-08`
  - `FR-5-09`..`FR-5-16` / `UC-25`, `UC-27`, `BR-OPS-01`, `BR-OPS-03`: `TC-F5-09`..`TC-F5-11`
- **Gaps & Rủi ro trên `dev` @ `206fe44`:**
  - `FR-5-05`: FM hiện chỉ xem được bảng giá, chưa có quyền sửa giá (`ManagerController.cs:622` giới hạn BOM/Admin).
  - `FR-5-09`, `FR-5-10`, `FR-5-14`, `FR-5-15`: Tự động tạo task, hạn đóng cửa `21:00`, nhân viên tự nhận task và chặn nhận task trước quá 30 ngày chưa triển khai đủ.
  - `FR-5-16`: Màn hình và API ca trực (`ManagerShifts.jsx`, `shifts`) vẫn còn trong code trên `dev`.
