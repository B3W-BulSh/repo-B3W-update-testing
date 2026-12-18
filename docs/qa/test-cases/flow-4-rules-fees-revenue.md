# Test Cases: Flow 4 — Business Rules, Fee Management & Revenue Monitoring

- **Baseline:** `dev` @ `206fe44`; các TC ghi trong `#311` rà lại trên `dev` @ `1cba986` (19/12/2026). Bao gồm (bao gồm `#159` đặt giá theo ngày hiệu lực, `#158` deposit months policy, `#156` renewal policy, `#150` exclusive `valid_to`)
- **Nguồn:** `docs/SRS.md` (§4.4 `FR-4-01`..`FR-4-13`, `UC-17`..`UC-21`, `BR-FIN-01,03,04`)
- **Tài khoản mẫu:** `operations@example.test` (BOM), `administrator@example.test` (Admin), `manager.hcm@example.test` (FM), `customer.one@example.test` (mật khẩu `1`)

---

### Test Cases: Business Rules, Fee Management & Revenue Monitoring

| ID | Title | Type | Preconditions | Steps | Test data | Expected result | Priority | Actual result | Note |
|---|---|---|---|---|---|---|---|---|---|
| TC-F4-01 | BOM tạo, chỉnh sửa và vô hiệu hóa cơ sở (`FR-4-01`) | Happy path | Đăng nhập `operations@example.test` (hoặc `administrator@example.test`) | 1. Tạo cơ sở mới với tên, mã, địa chỉ, giờ mở cửa (`07:00–21:00`)<br>2. Sửa thông tin giờ mở cửa<br>3. Vô hiệu hóa (`inactive`) cơ sở thử nghiệm này | Mã cơ sở: `HCM-TEST`; Giờ: `07:00–21:00` | Cơ sở tạo/sửa thành công; sau khi `inactive`, cơ sở không nhận đặt chỗ mới trên catalog nhưng hợp đồng cũ (nếu có) không bị hủy | High |  |  |
| TC-F4-02 | Quản lý danh mục loại kho (`api/admin/unit-types`): trùng mã/tên, kích thước ≤ 0 và quyền BOM (`FR-4-02`) | Negative | Đăng nhập `operations@example.test` | 1. Gửi `POST /api/admin/unit-types` trùng mã `STD-S` hoặc trùng tên `Kho thường Nhỏ`<br>2. Gửi loại kho có `widthM = 0` (hoặc `areaM2 ≤ 0`)<br>3. Tạo loại kho hợp lệ với mã và tên chưa có, kích thước > `0`<br>4. Dùng token `administrator@example.test` gửi lại bước 3 | Trùng: `STD-S` / `Kho thường Nhỏ`; Sai: `widthM = 0` | Bước 1 trả `409` (`Operations.Conflict`); bước 2 trả `422`; bước 3 tạo thành công; bước 4 trả `403` (chỉ BOM được tạo, sửa loại kho) | Med |  | Endpoint `storage-categories` đã gỡ (`#252`). Giá thuê nằm ở bảng giá cơ sở, không thuộc loại kho |
| TC-F4-03 | BOM đặt bảng giá cơ sở theo ngày hiệu lực trên `/ops/pricing` (#159) | Happy path | Đăng nhập `operations@example.test`; có khung giá hợp lệ cho loại kho | 1. Mở `/ops/pricing`, chọn cơ sở `HCM-TD` và loại kho<br>2. Nhập giá thuê tháng nằm trong khung giá, phí đặt chỗ và ngày bắt đầu áp dụng (`valid_from`)<br>3. Không nhập tiền cọc để kiểm tra mặc định từ BOM policy (`#158`) rồi Lưu | `monthlyRate = 100000` (hoặc trong khung); `valid_from = today` | Lưu thành công; nếu bỏ trống cọc, hệ thống tự tính `deposit = monthlyRate × deposit_months` (`#158`); báo giá mới áp dụng mức giá này | High |  |  |
| TC-F4-04 | Từ chối giá cơ sở nằm ngoài khung giá BOM (`BR-FIN-03`, `FR-4-03`) | Business-rule | Khung giá loại kho quy định `min = 700.000`, `max = 1.300.000` | 1. Mở `/ops/pricing`, nhập giá thuê tháng `2.000` (thấp hơn min) hoặc `5.000.000` (cao hơn max)<br>2. Bấm Lưu | `monthlyRate = 2000` (khi chưa sửa `price_ranges`) | Hệ thống từ chối (`400`) với thông báo vượt ngoài khung giá cho phép của loại kho | High |  |  |
| TC-F4-05 | Thay đổi giá không ảnh hưởng đến reservation/hợp đồng đã tạo (`FR-4-04`) | Business-rule | Đã có reservation/agreement tạo ở mức giá cũ `100.000 đ/tháng` | 1. BOM cập nhật bảng giá cơ sở lên `150.000 đ/tháng` từ hôm nay<br>2. Kiểm tra hóa đơn/giá của reservation và hợp đồng cũ<br>3. Tạo báo giá cho reservation mới | Giá cũ `100.000`; Giá mới `150.000` | Đơn/hợp đồng cũ giữ nguyên `MonthlyRateSnapshot = 100.000 đ`; reservation mới áp dụng `150.000 đ` | High |  |  |
| TC-F4-06 | Biên ngày hiệu lực `valid_to` exclusive (#150) | Boundary/edge | Có 2 bản ghi giá/khung giá hoặc phí có `valid_to = 2026-12-20` và bản ghi kế tiếp `valid_from = 2026-12-20` | 1. Truy vấn báo giá vào ngày `2026-12-19` và đúng ngày `2026-12-20` | `valid_to = 2026-12-20` | Ngày `19` dùng bản ghi cũ; đúng ngày `20` không bị lỗi chồng lấn và dùng bản ghi mới | Med |  |  |
| TC-F4-07 | Quản lý chính sách thuê theo phiên bản (`deposit`, `renewal`, `cancellation`, `overdue`, `rental_terms`) | Business-rule | Đăng nhập `operations@example.test`; kiểm tra các loại chính sách đã mở khóa (#156, #158, #162) | 1. Tạo/cập nhật phiên bản mới cho `deposit` (`deposit_months = 1`) và `renewal` (`lead_time`, `min/max months`)<br>2. Kiểm tra danh sách phiên bản cũ<br>3. Kiểm tra chính sách `move_out` | Policy types: `deposit`, `renewal`, `cancellation`, `overdue`, `rental_terms`, `move_out` | Tạo phiên bản mới không ghi đè bản cũ, chỉ 1 bản `active` tại một thời điểm; `move_out` vẫn bị khóa theo `dev` | High |  |  |
| TC-F4-08 | Quản lý danh mục phí (`pricing/fees`: flat, percentage, per day) (`FR-4-08`) | Happy path | Đăng nhập `operations@example.test` (hoặc Admin tùy quyền hiện tại) | 1. Mở cấu hình danh mục phí<br>2. Tạo/cập nhật phí đặt chỗ (flat), thuế VAT (percentage), phí trễ hạn (per day) | `booking_fee = 1000`, `late_fee = 150%` | Lưu thành công và hiển thị đúng loại tính phí | Med |  |  |
| TC-F4-09 | Tạo và kiểm tra biên mã khuyến mại / voucher (`FR-4-09`, `BR-FIN-04`) | Boundary/edge | Đăng nhập `operations@example.test` | 1. Thử tạo mã ngắn < 3 ký tự hoặc % giảm > `100%` hoặc ngày hết hạn < ngày bắt đầu<br>2. Tạo mã hợp lệ 3–30 ký tự, giới hạn lượt dùng tổng và mỗi khách, giới hạn loại kho | Sai: `AB`, `150%`; Đúng: `TEST10` (`10%`, limit `1`/khách) | Dữ liệu sai biên bị từ chối (`400`); mã hợp lệ lưu thành công và áp dụng đúng điều kiện | High |  |  |
| TC-F4-10 | Xem dashboard tổng quan, báo cáo doanh thu / công suất và xuất CSV (`FR-4-11`) | Happy path | Đăng nhập `operations@example.test`; DB có dữ liệu thanh toán và hợp đồng | 1. Mở `/admin/revenue`, `/admin/capacity`, `/admin/facility-report`<br>2. Lọc theo cơ sở và khoảng thời gian<br>3. Bấm Export CSV | Khoảng ngày chứa giao dịch demo | Hiển thị số liệu doanh thu, tỷ lệ lấp đầy, hợp đồng hoạt động/quá hạn; file CSV tải về đọc được, không lỗi dữ liệu | Med |  |  |
| TC-F4-11 | Ghi nhận `AuditLog` khi BOM thay đổi giá, phí, chính sách, cơ sở, voucher (`FR-4-13`) | Business-rule | Thực hiện 1 thay đổi giá ở `TC-F4-03` và 1 thay đổi voucher ở `TC-F4-09` | 1. Đăng nhập `administrator@example.test` mở Audit Logs<br>2. Lọc theo tài khoản `operations@example.test` | `operations@example.test` | Có bản ghi audit tương ứng cho thao tác thay đổi giá/chính sách/voucher kèm thời gian và người thực hiện | Med |  |  |
| TC-F4-12 | Phân quyền: Customer/Staff không truy cập được API/trang quản trị của BOM | Security/RBAC | Đăng nhập `customer.one@example.test` và `staff.hcm@example.test` | 1. Truy cập `/ops/pricing` trên trình duyệt<br>2. Gọi API `PUT /api/v1/.../pricing/rates` hoặc `POST /api/v1/admin/facilities` bằng JWT của Customer/Staff | JWT Customer & Staff | UI chặn truy cập; API trả `403 Forbidden` | High |  |  |

---

### UC-37 · Thiết kế mặt bằng 3D (SRS 1.17)

| ID | Tình huống | Thao tác và kết quả mong đợi |
|---|---|---|
| TC-F4-13 | Thủ công và hoàn tác | Thêm khu thứ hai với 12 vị trí. Nút thêm bị khóa. Gửi 3 khu qua API lưu nháp và xuất bản đều bị từ chối, dữ liệu cũ giữ nguyên. Đặt, thay, gỡ loại kho. Ctrl+Z khôi phục từng bước. Ô đã công bố giữ nguyên. |
| TC-F4-14 | Tạo nhanh và sao chép | Tạo theo số lượng tối đa bằng số vị trí còn trống. Chép sang khu mới chỉ giữ loại và vị trí, dùng mã và giá cơ sở đích. |
| TC-F4-15 | Giá còn thiếu | Thử xuất bản khi chưa có giá, đặt giá ngoài khung rồi giá hợp lệ. Chỉ giá hợp lệ được lưu. Kiểm tra doanh thu cập nhật, không ghi đè giá do phiên khác vừa tạo. |
| TC-F4-16 | Xóa bản nháp | Lưu nháp và tải lại. Hủy xác nhận phải giữ bản nháp. Xác nhận xóa rồi tải lại, đối chiếu giá và ô đã công bố. Phiên cũ nhận 409. |
| TC-F4-17 | Đồng bộ sau xuất bản | Kiểm tra mã ô, audit, bản đồ Manager và Staff thuộc cơ sở, Admin chỉ đọc và Customer chỉ thấy khu được gán. |

### Coverage Note

- **Truy vết yêu cầu:**
  - `FR-4-01`..`FR-4-04` / `UC-17`, `UC-19`, `BR-FIN-03` (`#159`, `#150`): `TC-F4-01`..`TC-F4-06`
  - `FR-4-05`..`FR-4-09` / `UC-18`, `UC-20`, `BR-FIN-01`, `BR-FIN-04` (`#156`, `#158`, `#162`): `TC-F4-07`..`TC-F4-09`
  - `FR-4-10`..`FR-4-13` / `UC-21`: `TC-F4-10`..`TC-F4-12`
  - `FR-4-17`..`FR-4-20`: `TC-F4-13`..`TC-F4-17`
- **Gaps & Rủi ro (rà lại trên `dev` @ `1cba986`):**
  - **Khung giá (`FR-4-03`):** SRS ghi ✅; e2e `frontend/e2e/admin/ops-pricing-ranges.spec.js` kiểm BOM xem khung giá trên `/ops/pricing`. Chưa kiểm lại cách chuẩn bị giá demo 5.000 đ. Đặt giá nhanh trên mặt bằng dùng khung hiệu lực của loại kho.
  - **Phân tách doanh thu (`FR-4-10`) & miễn phí trễ hạn cấp BOM (`FR-4-12`):** Theo `docs/SRS.md` §4.4, công thức 4 cột doanh thu (thuê, phí, hoàn, cọc đang giữ) và quyền BOM miễn phí trễ hạn toàn hệ thống chưa được xác minh đầy đủ.
  - **Chính sách `move_out`:** Đang bị khóa trong danh sách chính sách áp dụng ở `#156`/`#158`/`#162`.
