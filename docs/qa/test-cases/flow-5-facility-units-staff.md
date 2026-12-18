# Test Cases: Flow 5 — Facility Storage & Staff Management

- **Baseline:** `dev` @ `206fe44`; các TC ghi trong `#311` rà lại trên `dev` @ `1cba986` (19/12/2026)
- **Nguồn:** `docs/SRS.md` (§4.5 `FR-5-01`..`FR-5-16`, `UC-22`..`UC-27`, `BR-OPS-01..03`), `backend/SelfStorageSystem/Controllers/ManagerController.cs`
- **Tài khoản mẫu:** `manager.hcm@example.test`, `staff.hcm@example.test`, `manager.hn@example.test` (mật khẩu `1`)

---

### Test Cases: Facility Storage & Staff Management

| ID | Title | Type | Preconditions | Steps | Test data | Expected result | Priority | Actual result | Note |
|---|---|---|---|---|---|---|---|---|---|
| TC-F5-01 | FM xem dashboard cơ sở với số liệu thật và giới hạn đúng cơ sở được gán | Happy path | Đăng nhập `manager.hcm@example.test` (gán `HCM-TD` only) | 1. Mở `/manager/dashboard`<br>2. Kiểm tra số lượng ô theo trạng thái, tỷ lệ lấp đầy, đơn chờ gán ô, hợp đồng sắp hết hạn (≤ 7 ngày), quá hạn, hoàn tiền chờ duyệt, doanh thu tháng<br>3. Thử gọi API dashboard của `HN-CG` | `manager.hcm@example.test`; Facility `HCM-TD` vs `HN-CG` | Số liệu khớp DB của `HCM-TD`; bấm vào thẻ KPI điều hướng đúng màn hình tương ứng; truy vấn `HN-CG` trả `403` | High |  |  |
| TC-F5-02 | FM sửa ảnh, ghi chú và nhân viên phụ trách của ô kho; thông tin khác chỉ đọc (`FR-5-02`) | Happy path | Đăng nhập `manager.hcm@example.test` | 1. Mở `/manager/units`, chọn một ô trên bản đồ<br>2. Sửa ảnh và ghi chú, lưu<br>3. Với ô đang thuê, đổi nhân viên phụ trách<br>4. Tìm thao tác sửa mã, loại, kích thước, giá, khu, vị trí, hoặc tạo/xoá ô | Ô bất kỳ tại `HCM-TD` | Bước 2–3 lưu thành công và hiện lại khi mở lại ô; bước 4: các trường đó chỉ đọc, không có nút tạo, xoá hay sửa bố cục | High |  | API cũ `POST /api/manager/facilities/{id}/units` và `PUT .../map-layout` vẫn còn (SRS `FR-5-02` ◐) |
| TC-F5-03 | Chặn xóa ô kho đang có hợp đồng hoặc đơn giữ chỗ hoạt động (`FR-5-02`) | Negative | Có 1 ô kho đang `occupied` hoặc `reserved` tại `HCM-TD` | 1. Trên `/manager/units`, chọn ô đang `occupied`/`reserved`<br>2. Thử thực hiện thao tác xóa / vô hiệu hóa ô | Unit đang `occupied` | Hệ thống từ chối (`400`/`409`) và giữ nguyên ô kho; không làm hỏng hợp đồng đang chạy | High |  |  |
| TC-F5-04 | FM xem bản đồ 3D dùng chung và chi tiết ô (`FR-5-04`) | Happy path | Đăng nhập `manager.hcm@example.test` | 1. Mở `/manager/units`<br>2. Chọn một ô hoặc nhãn của ô trên bản đồ<br>3. Đóng chi tiết | Một ô đang thuê và một ô trống tại `HCM-TD` | Bản đồ 3D có chỉ báo trạng thái; chi tiết hiện mã ô, loại, ảnh, trạng thái, diện tích, giá thuê tháng, ghi chú, ngày đặt kế tiếp, và với ô đang thuê: khách, SĐT, hợp đồng, ngày thuê, nhân viên phụ trách; đóng chi tiết giữ nguyên góc nhìn | Med |  | Bản đồ không có trình chỉnh bố cục (`FR-5-02`) |
| TC-F5-05 | FM xem bảng giá cơ sở và kiểm tra giới hạn quyền sửa giá (`FR-5-05`) | Security/RBAC | Đăng nhập `manager.hcm@example.test` | 1. Mở `/manager/pricing` xem bảng giá hiện tại của `HCM-TD`<br>2. Thử gửi `PUT /api/manager/facilities/{id}/pricing/rates` bằng token của FM | `manager.hcm@example.test` | FM xem được bảng giá của cơ sở mình; `PUT` bảng giá bằng token FM bị từ chối `403` (đúng `FR-5-05`: chỉ BOM sửa giá) | Med |  |  |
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
- **Gaps & Rủi ro (rà lại trên `dev` @ `1cba986`):**
  - `FR-5-02`: UI của FM không còn tạo, xoá ô hay sửa bố cục, nhưng API cũ (`POST /api/manager/facilities/{id}/units`, `DELETE /api/manager/units/{id}`, `PUT .../map-layout`) vẫn còn.
  - `FR-5-09`, `FR-5-10`, `FR-5-14`, `FR-5-15`: Tự động tạo task, hạn đóng cửa `21:00`, nhân viên tự nhận task và chặn nhận task trước quá 30 ngày chưa triển khai đủ.
  - `FR-5-16`: đã gỡ màn hình và API ca (`#184`); URL `/staff/shifts` nay hiện lịch task.
