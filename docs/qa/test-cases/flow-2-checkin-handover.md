# Test Cases: Flow 2 — Storage Check-in and Handover

- **Baseline:** `dev` @ `206fe44` (`#101` cổng Staff theo `employeeId`, `#144` khung biên bản bàn giao)
- **Nguồn:** `docs/SRS.md` (§4.2 `FR-2-01`..`FR-2-11`, `UC-06`..`UC-08`, `BR-RSV-04`, `BR-OPS-01`..`03`)
- **Tài khoản mẫu:** `customer.one@example.test`, `staff.hcm@example.test`, `staff.hn@example.test`, `manager.hcm@example.test` (mật khẩu `1`)

---

### Test Cases: Storage Check-in and Handover

| ID | Title | Type | Preconditions | Steps | Test data | Expected result | Priority | Actual result | Note |
|---|---|---|---|---|---|---|---|---|---|
| TC-F2-01 | Khách hàng xem mã QR check-in cho đơn đã xác nhận | Happy path | `customer.one@example.test` có reservation `confirmed` tại `HCM-TD` | 1. Đăng nhập `customer.one@example.test`<br>2. Mở chi tiết đơn đặt kho đã thanh toán<br>3. Kiểm tra hiển thị mã QR / mã đặt chỗ check-in | Reservation `confirmed` tại `HCM-TD` | Hiển thị rõ mã đặt chỗ, mã QR check-in, thông tin cơ sở, ngày nhận kho và ô kho (hoặc loại kho) | High |  |  |
| TC-F2-02 | Staff tra cứu reservation bằng QR, mã đơn, SĐT hoặc tên khách | Happy path | `staff.hcm@example.test` đăng nhập cổng Staff; có reservation `confirmed` tại `HCM-TD` | 1. Mở màn hình Check-in / Tra cứu của Staff<br>2. Tìm theo mã đơn (`RSV-...`)<br>3. Tìm lại theo SĐT hoặc tên khách hàng<br>4. Thử quét/nhập mã QR check-in | Mã đơn tại `HCM-TD`; SĐT/tên của `customer.one@example.test` | Trả về đúng thông tin reservation, trạng thái đã thanh toán, thông tin khách hàng và CCCD cần đối chiếu | High |  |  |
| TC-F2-03 | Cách ly theo cơ sở: Staff HCM không thấy hoặc không check-in được đơn của HN-CG | Security/RBAC | `HN-CG` có một reservation `confirmed`; đăng nhập `staff.hcm@example.test` (chỉ gán `HCM-TD`) | 1. Ở cổng Staff HCM, tìm kiếm mã đơn của `HN-CG`<br>2. Thử gọi trực tiếp API check-in với `reservationId` của `HN-CG` | `staff.hcm@example.test`; Reservation thuộc `HN-CG` | Không hiển thị trong kết quả tìm kiếm; gọi API trực tiếp bị từ chối `403`/`404` (`BR-OPS-03`) | High |  |  |
| TC-F2-04 | Xác minh CCCD khớp và thực hiện kiểm tra, chụp ảnh, bàn giao thành công | Happy path | Reservation `confirmed` tại `HCM-TD` có unit `reserved`; đăng nhập `staff.hcm@example.test` | 1. Mở đơn check-in của `customer.one@example.test`<br>2. Đối chiếu và ghi nhận số CCCD `079200000001`<br>3. Kiểm tra các hạng mục tình trạng ô kho (khóa, cửa, đèn, vệ sinh) và tải ảnh kiểm tra<br>4. Nhập thông tin khóa/thẻ/chìa bàn giao và bấm Xác nhận bàn giao | CCCD: `079200000001`; Ảnh PNG/JPG hợp lệ; Checklist đạt | Tạo `HandoverRecord`; reservation chuyển `checked_in`/`converted`, agreement chuyển `active`, unit chuyển `occupied`; hệ thống phát hành PIN 6 chữ số và Gate QR (`BR-RSV-04`) | High |  |  |
| TC-F2-05 | Từ chối bàn giao khi CCCD không khớp hồ sơ khách hàng | Negative | Reservation `confirmed` của khách có CCCD `079200000001` | 1. Staff mở đơn check-in<br>2. Ghi nhận kết quả xác minh CCCD không khớp (`mismatch` / từ chối) | CCCD xuất trình: `079200000999` | Hệ thống từ chối hoàn tất bàn giao, ghi nhận sự kiện kiểm tra danh tính thất bại; agreement vẫn `scheduled`, chưa cấp PIN | High |  |  |
| TC-F2-06 | Chặn check-in đối với đơn chưa thanh toán, đã hủy hoặc đã hết hạn | Negative | Có 3 reservation ở trạng thái `awaiting_deposit`, `cancelled`, `expired` tại `HCM-TD` | 1. Staff tra cứu từng đơn và thử thực hiện bước check-in / bàn giao | `awaiting_deposit`, `cancelled`, `expired` | Hệ thống chặn thao tác bàn giao và hiển thị rõ lý do theo trạng thái đơn; không kích hoạt hợp đồng | High |  |  |
| TC-F2-07 | Tự động/gán ô kho khi reservation đặt theo loại kho chưa có ô cụ thể (`FR-2-06`) | Business-rule | Có reservation `confirmed` theo loại kho nhưng chưa gắn `unitId` cụ thể; có ô trống cùng loại tại `HCM-TD` | 1. Staff hoặc FM mở đơn check-in<br>2. Chọn một ô kho `available` cùng loại kho<br>3. Tiến hành kiểm tra và bàn giao | Ô trống cùng loại tại `HCM-TD` | Ô kho được gán hợp lệ vào reservation/agreement trước hoặc khi bàn giao; hoàn tất bàn giao chuyển ô sang `occupied` | Med |  |  |
| TC-F2-08 | Ô kho được gán bị hư/bẩn khi kiểm tra check-in — chuyển trạng thái và đổi ô khác | Business-rule | Unit gán cho reservation bị phát hiện hỏng khóa hoặc bẩn khi Staff kiểm tra | 1. Staff chuyển unit cũ sang `maintenance` hoặc `cleaning`<br>2. FM (`manager.hcm@example.test`) hoặc Staff gán lại ô tương đương đang `available`<br>3. Tiếp tục quy trình bàn giao trên ô mới | Unit cũ → `maintenance`; Unit mới `available` cùng loại | Unit cũ không thể bàn giao tiếp; sau khi đổi sang unit mới, bàn giao hoàn tất và hợp đồng `active` gắn đúng unit mới | Med |  |  |
| TC-F2-09 | Bàn giao bắt buộc phải có kết quả kiểm tra và ảnh minh chứng (`BR-OPS-02`) | Negative | Đang ở form bàn giao check-in | 1. Bỏ trống hạng mục kiểm tra hoặc không đính kèm ảnh/chưa xác nhận kiểm tra<br>2. Bấm Xác nhận bàn giao | Thiếu checklist/ảnh | Hệ thống báo lỗi validation, không cho tạo `HandoverRecord` khi thiếu kiểm tra (`BR-OPS-02`) | Med |  |  |
| TC-F2-10 | Khách hàng xem biên bản bàn giao trên modal mới (#144) | Happy path | Đã hoàn tất bàn giao ở `TC-F2-04`; đăng nhập `customer.one@example.test` | 1. Mở `/customer/my-units`, chọn hợp đồng vừa `active`<br>2. Bấm xem Biên bản bàn giao<br>3. Kiểm tra vị trí modal phía trên navbar, cuộn nội dung dài, bấm In, nhấn `Escape` và nút Đóng (trên/dưới) | Viewport desktop & mobile (`375px`) | Modal nằm trên navbar, không bị cắt khung, cuộn được phần nội dung bên trong; đóng được bằng cả nút Đóng trên/dưới và phím `Escape` | Med |  |  |
| TC-F2-11 | Kiểm tra quy tắc giờ đến dự kiến, task check-in và no-show (`FR-2-01`, `FR-2-02`, `FR-2-11`) | Business-rule | Có đơn đặt mới và đơn quá ngày nhận kho | 1. Kiểm tra form đặt kho xem có trường chọn giờ đến dự kiến (07:00–20:00, mặc định `09:00`) hay không<br>2. Kiểm tra danh sách task check-in của Staff<br>3. Kiểm tra đơn quá ngày bắt đầu có tự thành `no_show` không | Đơn `confirmed` có `startDate < today` | **Known gaps:** ghi nhận trạng thái thực tế của `FR-2-01` (giờ đến dự kiến), `FR-2-02` (auto task hạn `21:00`) và `#161` (`FR-2-11` đơn quá ngày chưa tự chuyển `no_show`) | Low |  |  |

---

### Coverage Note

- **Truy vết yêu cầu:**
  - `FR-2-03`..`FR-2-05` / `UC-06`, `UC-07`: `TC-F2-01`, `TC-F2-02`, `TC-F2-03`, `TC-F2-05`, `TC-F2-06`
  - `FR-2-06`..`FR-2-09` / `UC-08`, `BR-RSV-04`, `BR-OPS-02`, `BR-OPS-03`: `TC-F2-04`, `TC-F2-07`, `TC-F2-08`, `TC-F2-09`
  - `FR-2-10` + `#144` (Biên bản bàn giao): `TC-F2-10`
  - `FR-2-01`, `FR-2-02`, `FR-2-11` (`#161`): `TC-F2-11`
- **Gaps & Rủi ro trên `dev` @ `206fe44`:**
  - **Không có E2E tự động cho Flow 2:** Mọi kiểm chứng Flow 2 phải chạy thủ công hoặc bổ sung Playwright spec sau khi mở khóa code (🔒).
  - **Known gaps theo SRS §11 & `#161`:** Giờ đến dự kiến (`FR-2-01`), task check-in tự động hạn đóng cửa 21:00 (`FR-2-02`, `FR-5-10`) và tự động đánh dấu `no_show` (`FR-2-11`, `#161`) chưa hoàn thiện đồng bộ.
