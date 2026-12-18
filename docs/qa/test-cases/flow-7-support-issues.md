# Test Cases: Flow 7 — Support Request & Issue Handling

- **Baseline:** `dev` @ `206fe44` (bao gồm `#144` cập nhật hỗ trợ, chọn hợp đồng đang hiệu lực, khóa gửi khi đang upload ảnh, điều kiện đánh giá)
- **Nguồn:** `docs/SRS.md` (§4.7 `FR-7-01`..`FR-7-11`, `UC-31`..`UC-33`, §6.4)
- **Tài khoản mẫu:** `customer.one@example.test`, `staff.hcm@example.test`, `manager.hcm@example.test`, `staff.hn@example.test` (mật khẩu `1`)

---

### Test Cases: Support Request & Issue Handling

| ID | Title | Type | Preconditions | Steps | Test data | Expected result | Priority | Actual result | Note |
|---|---|---|---|---|---|---|---|---|---|
| TC-F7-01 | Khách tạo phiếu hỗ trợ cho hợp đồng đang thuê (#144 lọc hợp đồng & tự khớp cơ sở) | Happy path | `customer.one@example.test` có 1 hợp đồng `active` tại `HCM-TD` và 1 hợp đồng đã `completed` | 1. Mở `/customer/support`<br>2. Mở dropdown chọn hợp đồng, kiểm tra danh sách<br>3. Chọn hợp đồng `active`, nhập mô tả (10–1000 ký tự), đính kèm ảnh và bấm gửi | Mô tả: `Khoa cua so A-101 bi ket nhe khi xoay`; Ảnh JPG hợp lệ | Hợp đồng `completed` KHÔNG xuất hiện trong dropdown; cơ sở tự điền khớp hợp đồng; nút gửi bị khóa trong lúc ảnh đang upload; sau khi gửi tạo ticket `open` | High |  |  |
| TC-F7-02 | Reset đồng ý kiểm tra bằng chìa khóa tổng khi đổi sang ô kho khác (#144) | Business-rule | Form Báo sự cố kỹ thuật trên `/customer/support`, khách có ≥ 2 hợp đồng | 1. Chọn hợp đồng 1, tích chọn đồng ý cho phép kiểm tra bằng chìa khóa tổng khi vắng mặt<br>2. Đổi dropdown sang hợp đồng 2 | 2 hợp đồng `active` | Checkbox đồng ý kiểm tra bằng chìa khóa tổng tự động bỏ chọn khi chuyển hợp đồng | Med |  |  |
| TC-F7-03 | Kiểm tra biên độ dài mô tả phiếu hỗ trợ (`< 10` và `> 1000` ký tự) (`FR-7-01`) | Boundary/edge | Đang ở form tạo phiếu hỗ trợ của Customer | 1. Nhập mô tả `9` ký tự → bấm gửi<br>2. Nhập mô tả `1001` ký tự → bấm gửi | Chuỗi 9 ký tự; Chuỗi 1001 ký tự | Hệ thống từ chối gửi và hiển thị thông báo độ dài hợp lệ `10–1000` ký tự | Med |  | Code lệch `FR-7-01` (`#309`); giữ kết quả mong đợi |
| TC-F7-04 | Staff/FM tạo phiếu sự cố tại chỗ hoặc sự cố khi check-in (`FR-7-03`) | Happy path | Đăng nhập `staff.hcm@example.test` hoặc `manager.hcm@example.test` | 1. Mở `/staff/support-tickets` (hoặc tạo sự cố từ màn hình check-in)<br>2. Tạo phiếu sự cố cho ô thuộc `HCM-TD` | Loại: `broken_lock`; Cơ sở: `HCM-TD` | Phiếu được tạo và gắn đúng cơ sở `HCM-TD`, hiển thị trên danh sách phiếu của cơ sở | Med |  |  |
| TC-F7-05 | FM gán phiếu cho Staff hoặc Staff tự nhận phiếu mở đúng cơ sở (`FR-7-04`) | Happy path | Có phiếu `open` tại `HCM-TD` và 1 phiếu `open` tại `HN-CG` | 1. `manager.hcm@example.test` gán phiếu `HCM-TD` cho `staff.hcm@example.test` (hoặc `staff.hcm` bấm Nhận phiếu)<br>2. `staff.hn@example.test` thử nhận phiếu của `HCM-TD` qua API | Phiếu `HCM-TD`; `staff.hcm@example.test` vs `staff.hn@example.test` | `staff.hcm` nhận/được gán thành công (`assigned`); `staff.hn` bị chặn `403` (`BR-OPS-03`) | High |  |  |
| TC-F7-06 | Trao đổi tin nhắn trong phiếu và thông báo real-time (`FR-7-05`) | Happy path | Phiếu đã ở trạng thái `assigned`/`in_progress` | 1. Staff gửi tin nhắn phản hồi trong phiếu<br>2. Kiểm tra màn hình của `customer.one@example.test` | Nội dung: `Da kiem tra va tra dau khoa, anh vui long thu lai` | Tin nhắn hiển thị đúng thứ tự thời gian; khách hàng nhận thông báo và phản hồi lại được | Med |  |  |
| TC-F7-07 | Staff tạo lệnh bảo trì (`maintenance`) hoặc yêu cầu đổi ô cho khách khi lỗi không do khách (`FR-7-08`, `FR-7-09`) | Business-rule | Phiếu sự cố ô kho hỏng nặng cần sửa chữa | 1. Staff tạo lệnh bảo trì (`CreateMaintenanceOrderAsync`) → kiểm tra trạng thái ô<br>2. FM chuyển khách sang ô tương đương (`reassign-unit`) | Unit lỗi → `maintenance` | Ô cũ chuyển `maintenance`; khách được chuyển sang ô tương đương khả dụng | Med |  |  |
| TC-F7-08 | Staff đề xuất phí bồi thường kèm bằng chứng và FM duyệt / từ chối (`FR-7-10`) | Business-rule | Phiếu sự cố do lỗi khách hàng (mất chìa / làm hỏng khóa) | 1. Staff mở chi tiết phiếu, tạo đề xuất phí (`ProposeTicketChargeAsync`) số tiền `50.000 đ` kèm ảnh bằng chứng<br>2. `manager.hcm@example.test` mở `/manager/charge-proposals`, bấm Duyệt (và thử 1 case Từ chối) | Đề xuất phí: `50.000 đ`; Ảnh minh chứng | Đề xuất được tạo; khi FM duyệt, khoản phí gắn vào hóa đơn/khấu trừ cọc hợp đồng; khi FM từ chối, không tính phí khách | High |  |  |
| TC-F7-09 | Staff giải quyết phiếu kèm ghi chú xử lý (`FR-7-06`) | Happy path | Phiếu đang `in_progress` do `staff.hcm@example.test` giữ | 1. Staff khác không giữ phiếu thử bấm Resolve → kiểm tra chặn<br>2. `staff.hcm@example.test` nhập ghi chú xử lý (≤ 1000 ký tự) và bấm Hoàn tất (`ResolveTicketAsync`) | Ghi chú: `Da thay o khoa moi va test mo cua` | Chỉ người giữ phiếu mới resolve được; phiếu chuyển `resolved`, đóng task liên quan và lưu lịch sử | High |  |  |
| TC-F7-10 | Ẩn form đánh giá khi phiếu đang chờ và cho phép xác nhận + đánh giá 1–5 sao khi `resolved` (#144, `FR-7-11`) | Happy path | Có 1 phiếu đang `in_progress` và 1 phiếu `resolved` của `customer.one@example.test` | 1. Mở chi tiết phiếu đang `in_progress` → kiểm tra form đánh giá<br>2. Mở chi tiết phiếu `resolved`, chọn `5` sao và xác nhận "Đã khắc phục" | Phiếu `in_progress` vs `resolved`; Rating: `5` sao | Phiếu đang xử lý KHÔNG hiện form đánh giá (`#144`); phiếu `resolved` cho phép đánh giá 1–5 sao và chuyển phiếu sang `closed` | High |  |  |

---

### Coverage Note

- **Truy vết yêu cầu:**
  - `FR-7-01`..`FR-7-05` + `#144`: `TC-F7-01`..`TC-F7-06`
  - `FR-7-06`, `FR-7-08`..`FR-7-11`: `TC-F7-07`..`TC-F7-10`
- **Gaps & Rủi ro trên `dev` @ `206fe44`:**
  - `FR-7-02` (Phân loại khẩn cấp tự đẩy lên đầu hàng đợi), `FR-7-07` (Cấp PIN mới ngay trong ticket khóa/truy cập) và `FR-7-11` (Khách chọn "Chưa khắc phục" mở lại phiếu + tự đóng sau 3 ngày) vẫn ở trạng thái đề xuất/một phần theo `docs/SRS.md` §4.7.
  - Theo `docs/SRS.md` §11, chưa có luồng bồi thường thiệt hại hàng hóa của khách (`BR-06`).
