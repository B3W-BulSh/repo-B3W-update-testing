# Bộ Test Case theo từng luồng — GoBox Self Storage (SWP391)

- **Baseline:** `dev` @ `206fe44` (`feat: cập nhật luồng khách hàng, voucher, thanh toán QR và hỗ trợ (#144)`)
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
| Flow 4 | [flow-4-rules-fees-revenue.md](flow-4-rules-fees-revenue.md) | Must | `UC-17`..`UC-21`, `FR-4-01`..`FR-4-13`, `BR-FIN-01,03,04`, `#150`, `#156`, `#158`, `#159` | 12 |
| Flow 5 | [flow-5-facility-units-staff.md](flow-5-facility-units-staff.md) | Must | `UC-22`..`UC-27`, `FR-5-01`..`FR-5-16`, `BR-OPS-01..03` | 11 |
| Flow 6 | [flow-6-renewal-overdue.md](flow-6-renewal-overdue.md) | Nice | `UC-29`..`UC-30`, `FR-6-01`..`FR-6-11`, `BR-REN-01..04`, `#156`, `#160` | 10 |
| Flow 7 | [flow-7-support-issues.md](flow-7-support-issues.md) | Nice | `UC-31`..`UC-33`, `FR-7-01`..`FR-7-11`, `#144` | 10 |
| Flow 8 | [flow-8-admin-rbac-audit.md](flow-8-admin-rbac-audit.md) | Must | `UC-34`..`UC-36`, `FR-8-01`..`FR-8-06`, `NFR-03,04,05,10` | 7 |

**Tổng cộng:** **112 test case** chia thành 9 luồng độc lập.

## Lưu ý các điểm chưa hoàn thiện / Issue đang mở trên `dev` @ `206fe44`

- **Flow 0 (`FR-C-04`, `#23`):** Quên mật khẩu chưa có backend API hoàn chỉnh; rate limit đăng nhập mặc định `10`/phút/IP có thể gây `429` khi nhiều người test/demo chung Wi-Fi (PR `#128` nâng lên `60`).
- **Flow 1 (`TC-F1-16`):** Chuyển khoản thật `5.000 đ` qua SePay chỉ do người thực hiện, không dùng nút Dev simulator khi demo giảng viên; không chạy E2E trên DB demo.
- **Flow 2 (`FR-2-01`, `FR-2-02`, `#161`):** Chưa có E2E cho Flow 2; giờ đến dự kiến, task check-in tự động hạn `21:00` và tự động đánh dấu `no_show` chưa hoàn thiện.
- **Flow 3 (`#71`, `#25`, `FR-3-16`):** PR `#131` (thu hồi PIN sau trả kho `#71`) và PR `#139` (không giải phóng ô cũ trước khi bàn giao trả ô `#25`) chưa merge vào `dev` @ `206fe44`; guard chuyển trạng thái ô (`FR-3-16`) còn lỏng.
- **Flow 4 (`FR-4-03`, `FR-4-10`, `FR-4-12`):** Chưa có màn hình BOM sửa khung giá `core.price_ranges`; chính sách `move_out` vẫn đang khóa.
- **Flow 5 (`FR-5-05`, `FR-5-09`..`16`):** FM chưa có quyền `PUT pricing/rates`; màn hình ca trực (`ManagerShifts.jsx`) vẫn còn trong code.
- **Flow 8 (`FR-8-06`):** Tài khoản bị khóa vẫn giữ JWT cũ cho đến khi hết hạn 8 giờ.
