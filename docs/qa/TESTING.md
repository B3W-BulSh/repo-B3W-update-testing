# Hướng dẫn test tay: dữ liệu demo, tài khoản test, smoke test

## Ghi nhận phiên test

Chạy `git branch --show-current` và `git rev-parse --short HEAD`; ghi branch, commit, ngày giờ, trình duyệt, vai trò và cơ sở. Mỗi máy có database riêng nên dữ liệu không tự đồng bộ.

## Dữ liệu demo GoBox

Xem [hướng dẫn SQL](../../database/README.md) để cài mới hoặc chuyển từ database cũ. Bộ demo có 2 cơ sở, 6 loại kho, 12 giá, 24 ô có bản đồ và voucher CHAOMUNG, CHIENTHANG.

Kiểm tra chỉ đọc trên database demo hoặc chạy kiểm thử riêng trên database tạm `GoBox_Test_<GUID>`.

```powershell
sqlcmd -S localhost -E -d GoBox -I -b -W -i database/Verify_Core_Demo.sql
powershell -ExecutionPolicy Bypass -File scripts/test-core-demo.ps1
```

## Tài khoản test local (`database/Local_Test_Accounts.sql`, mật khẩu `1`)

| Vai trò | Email | Cơ sở |
|---|---|---|
| Customer 1 | `customer.one@example.test` | — |
| Customer 2 | `customer.two@example.test` | — |
| Staff Thủ Đức | `staff.hcm@example.test` | `HCM-TD` |
| Manager Thủ Đức | `manager.hcm@example.test` | `HCM-TD` |
| Staff Cầu Giấy | `staff.hn@example.test` | `HN-CG` |
| Staff Cầu Giấy 2 | `staff.hn2@example.test` | `HN-CG` |
| Manager Cầu Giấy | `manager.hn@example.test` | `HN-CG` |
| Business Operations Manager | `operations@example.test` | Toàn hệ thống |
| System Administrator | `administrator@example.test` | Toàn hệ thống |

## Smoke test trên dữ liệu mới

1. Login `customer.one@example.test` / `1`: vào trang khách hàng.
2. Xem cơ sở Thu Duc Self Storage, chọn A-101 nếu còn trống. Giá seed ban đầu 900.000đ/tháng; đối chiếu giá API/giao diện nếu dữ liệu đã được chỉnh.
3. Chọn ngày hợp lệ, thời hạn một tháng, không voucher; kiểm tra tiền thuê, cọc, phí, thuế và tổng.
4. Tạo reservation; ghi ID, invoice ID và trạng thái. Kiểm tra giới hạn giữ chỗ (tối đa 15 phút). Thanh toán: trên local dùng nút "Giả lập SePay (Dev)"; buổi demo với giảng viên phải chuyển khoản thật 5.000–10.000 đ, làm theo [qa/real-payment-demo.md](real-payment-demo.md). Chưa có webhook công khai thì ghi BLOCKED, không ghi PASS cho luồng thuê hoàn chỉnh.
5. Login khách 2: không được xem/sửa dữ liệu riêng của khách 1, kể cả gọi API bằng ID của khách 1.
6. Login staff và manager Thu Đức: kiểm tra danh sách/phạm vi cơ sở. Manager Cầu Giấy không được thao tác dữ liệu Thu Đức.
7. Login admin: kiểm tra dashboard tải được. Dashboard hiện tại không có thống kê lượt ra/vào theo giờ.

## Luồng nâng cao (cần dữ liệu/sandbox riêng)

- Thanh toán xác nhận → khách lấy mã Check-in trong Kho của tôi → Staff đã được giao đơn xác minh mã, đối chiếu giấy tờ gốc và kiểm tra ô → bàn giao → hợp đồng active và kho occupied.
- Thử thêm xác minh thủ công, khách đến sau giờ dự kiến và nhân viên được phân công lại. Xem [mã Check-in](https://github.com/ThachTheStone/repo-B3W-update-testing/blob/9111bd767297b387c611ac9d4b1d3f97ff979373/docs/qa/flow2-check-in-215.md) và [phân công khi khách đến muộn](https://github.com/ThachTheStone/repo-B3W-update-testing/blob/9111bd767297b387c611ac9d4b1d3f97ff979373/docs/qa/assignment-211.md).
- Với database hiện có, chạy hai migration trong database theo thứ tự Migration_CheckIn_Code.sql rồi Migration_CheckIn_Assignment_Time.sql trước khi cập nhật API. Không reset dữ liệu đang sử dụng.
- Khai báo/sửa hàng; ticket sự cố; đề xuất phí; yêu cầu đổi kho; check-out/refund.
- Ghi trạng thái trước/sau mỗi bước. Webhook gửi lặp không được tạo thanh toán/phân bổ trùng.
- Không sửa trực tiếp trạng thái database rồi kết luận luồng end-to-end đã PASS.

## Các điểm đã biết, chưa sửa trong baseline

| ID | Điểm cần test | Hiện trạng / lưu ý |
|---|---|---|
| BR-01 | Chính sách số lần đổi kho | Mặc định 2 đã qua RentalSettings; chưa có màn hình quản trị chính sách. Không kết luận toàn bộ là hardcode. |
| BR-02 | Thống kê giờ cao điểm | Có access log, chưa có tổng hợp theo giờ để phân ca. |
| BR-03 | Xin đổi ca | Có lịch và check-in/out ca, chưa có quy trình yêu cầu/duyệt đổi ca. |
| BR-04 | Xác nhận hàng | Khách khai báo trực tiếp; chưa phân biệt số lượng khai báo và staff xác nhận. |
| BR-05 | Hẹn giờ có staff | Đặt thuê chưa gắn slot có nhân sự; phân quyền cơ sở không chứng minh staff có mặt. |
| BR-06 | Đền bù hàng | Có hoàn tiền thuê/cọc và xử lý sự cố; chưa có luồng đánh giá, duyệt, chi đền bù hàng riêng. |
| BR-07 | Chuyển kho trước bàn giao | Nhánh miễn phí/thanh toán có thể hoàn tất chuyển ngay, giải phóng kho cũ trước ngày chuyển/bàn giao thực tế. Ưu tiên cảnh báo khi test. |

Chỉ thử chuyển kho bằng dữ liệu giả. Việc cho phép đổi cơ sở/upgrade/downgrade phải chốt với nhóm và giảng viên, không tự coi mọi upgrade là lỗi kỹ thuật.

## Mẫu báo lỗi

```text
Tiêu đề: [BR-xx][Vai trò] Hành vi sai cụ thể
Branch / commit:
Môi trường / thời gian:
Tài khoản test / cơ sở:
Dữ liệu liên quan: reservation / agreement / invoice / unit ID
Điều kiện trước:
Các bước tái hiện:
Kỳ vọng:
Thực tế:
Tần suất:
Mức độ: Blocker / High / Medium / Low
Bằng chứng: screenshot, HTTP status, response hoặc trace ID đã che dữ liệu nhạy cảm
Kết quả retest: PASS / FAIL / BLOCKED, commit retest
```

Không đăng mật khẩu thật, JWT, authorization header, API key, CCCD hoặc ảnh giấy tờ thật lên Issues public.
