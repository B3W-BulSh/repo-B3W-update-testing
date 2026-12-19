# Bộ Test Case theo từng luồng — GoBox Self Storage (SWP391)

- **Baseline:** `dev` @ `206fe44` (`feat: cập nhật luồng khách hàng, voucher, thanh toán QR và hỗ trợ (#144)`). Ngày 19/12/2026 rà lại trên `dev` @ `1cba986` các TC lệch ghi trong [#311](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/311) (Flow 1, 2, 3, 4, 5, 8); các TC khác chưa rà lại. TC mà code là phía sai giữ kết quả mong đợi theo SRS và ghi số issue ở cột Note.
- **Nguồn đặc tả:** [docs/SRS.md](../../SRS.md), [docs/qa/real-payment-demo.md](../real-payment-demo.md)
- **Tài khoản test chuẩn:** `database/Local_Test_Accounts.sql` (`@example.test`, mật khẩu `1`). Không dùng dữ liệu thật, không dùng tài khoản thật.
- **Tài liệu cũ (giữ nguyên):** [SelfStorage_Test_Case_Detailed.xlsx](SelfStorage_Test_Case_Detailed.xlsx)

## Danh mục bộ test case theo luồng

| Luồng | Tài liệu | Mức độ SRS | Phạm vi UC / FR | Số lượng TC |
|---|---|---|---|---|
| Flow 0 | [flow-0-common-auth.md](flow-0-common-auth.md) | Must | `UC-01`, `FR-C-01`..`FR-C-07`, `#144` Auth UI | 12 |
| Flow 1 | [flow-1-reservation-payment.md](flow-1-reservation-payment.md) | Must | `UC-02`..`UC-05`, `FR-1-01`..`FR-1-13`, `BR-RSV-01..05`, `BR-FIN-01,04,05`, `#144`, `#158`, `#162` | 20 |
| Flow 2 | [flow-2-checkin-handover.md](flow-2-checkin-handover.md) | Must | `UC-06`..`UC-08`, `FR-2-01`..`FR-2-11`, `BR-RSV-04`, `BR-OPS-01..03`, `#101`, `#144` | 11 |
| Flow 3 | [flow-3-rented-unit-management.md](flow-3-rented-unit-management.md) | Must | `UC-09`..`UC-16`, `UC-28`, `FR-3-01`..`FR-3-16`, `BR-ACC-01..02`, `BR-FIN-02`, `BR-TRF-01..05` | 19 |
| Flow 4 | [flow-4-rules-fees-revenue.md](flow-4-rules-fees-revenue.md) | Must | `UC-17`..`UC-21`, `UC-37`, `FR-4-01`..`FR-4-13`, `FR-4-17`..`FR-4-20`, `BR-FIN-01,03,04`, `#150`, `#156`, `#158`, `#159` | 17 |
| Flow 5 | [flow-5-facility-units-staff.md](flow-5-facility-units-staff.md) | Must | `UC-22`..`UC-27`, `FR-5-01`..`FR-5-16`, `BR-OPS-01..03` | 11 |
| Flow 6 | [flow-6-renewal-overdue.md](flow-6-renewal-overdue.md) | Nice | `UC-29`..`UC-30`, `FR-6-01`..`FR-6-11`, `BR-REN-01..04`, `#156`, `#160` | 11 |
| Flow 7 | [flow-7-support-issues.md](flow-7-support-issues.md) | Nice | `UC-31`..`UC-33`, `FR-7-01`..`FR-7-11`, `#144` | 10 |
| Flow 8 | [flow-8-admin-rbac-audit.md](flow-8-admin-rbac-audit.md) | Must | `UC-34`..`UC-36`, `FR-8-01`..`FR-8-06`, `NFR-03,04,05,10` | 7 |

**Tổng cộng:** **118 test case** chia thành 9 luồng độc lập.

## Lưu ý các điểm chưa hoàn thiện / Issue đang mở (rà lại trên `dev` @ `1cba986`)

- **Flow 0 (`FR-C-04`, `NFR-15`):** Quên mật khẩu chưa có API; trang đăng nhập không có nút quên mật khẩu (`#312`). Chưa khóa đăng nhập theo tài khoản sau nhiều lần sai và chưa có rate limit request (`#23` đã đóng nhưng chưa có code; `TC-F0-06`).
- **Flow 1 (`TC-F1-16`):** Chuyển khoản thật `5.000 đ` qua SePay chỉ do người thực hiện, không dùng nút Dev simulator khi demo giảng viên; không chạy E2E trên DB demo. Ô kho do server cấp theo loại kho, khách không chọn ô (`TC-F1-02`, `TC-F1-07`, `TC-F1-08`).
- **Flow 2 (`FR-2-02`, `FR-2-11`, `BR-OPS-02`):** Mã check-in 8 ký tự thay mã QR (`#215`); giờ đến dự kiến đã có; hạn task check-in theo giờ đóng cửa mới làm một phần. No-show chưa có code (`#161` đã đóng; `TC-F2-11`). Biên bản bàn giao chưa bắt buộc hạng mục và ảnh (`#308`; `TC-F2-09`).
- **Flow 3 (`FR-3-15`, `FR-3-16`):** Thu hồi PIN sau trả kho đã sửa (`#71`, `#131`). Ô về `available` ngay sau kiểm tra sạch, bỏ qua `cleaning`; trạng thái khi khách yêu cầu trả kho lệch SRS §6.1, §6.3 (`#321`; `TC-F3-13`, `TC-F3-17`, `TC-F3-19`). Guard chuyển trạng thái ô còn lỏng.
- **Flow 4 (`FR-4-02`):** `storage-categories` đã gỡ (`#252`); loại kho quản lý qua `api/admin/unit-types` (`TC-F4-02`). Khung giá `FR-4-03` và chính sách `move_out`: chưa kiểm lại trong đợt này.
- **Flow 5 (`FR-5-02`, `FR-5-05`, `FR-5-16`):** FM chỉ xem bảng giá, đúng SRS. Đã gỡ màn hình ca (`#184`). FM quản lý vận hành ô. Đã gỡ API tạo, xóa ô và ghi bố cục của FM. Chỉ BOM thiết kế và mở rộng kho.
- **Flow 6 (`BR-REN-02`, `BR-REN-04`):** Phí trễ hạn tính theo giá thuê ngày đã sửa (`#306`, PR `#316`). Đã cập nhật ngưỡng thanh lý `4 ngày` từ `EndDate`, tự sinh ticket gọi nhắc 5 ngày (`EndDate`..`EndDate + 4`) và tịch thu 100% cọc/hàng hóa (`#307`; `TC-F6-10`). Trả `AUTO-RNW`/`AUTO-OVD` sau `EndDate` không gia hạn (`TC-F6-11`); gia hạn thủ công trả sau `EndDate` vẫn được áp dụng (`#359`).
- **Flow 7 (`FR-7-01`):** Tạo ticket không kiểm độ dài mô tả và trạng thái hợp đồng (`#309`; `TC-F7-03`).
- **Flow 8 (`FR-8-06`):** Đã sửa: token của tài khoản bị khóa bị từ chối ở request kế tiếp (`TC-F8-03`).
