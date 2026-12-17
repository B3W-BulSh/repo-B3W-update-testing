# Hướng dẫn cho AI agent

Khi sửa giao diện, đọc [docs/design/HOME_CORE.md](docs/design/HOME_CORE.md) trước. Home hiện tại là chuẩn thiết kế mới, thay thế chỉ dẫn hình ảnh Genesis/Trello. Không hồi phục UI cũ. Customer/Staff áp dụng chuẩn mới; Manager/Admin chỉ đổi logo đến khi được duyệt tiếp.

Khi sửa thanh toán (SePay, VietQR, webhook, giá thuê demo), đọc [docs/qa/real-payment-demo.md](docs/qa/real-payment-demo.md) trước: giảng viên yêu cầu demo chuyển khoản thật 5.000–10.000 đ, webhook SePay xác nhận tự động. Agent không quét QR, không chuyển tiền, không nhập thông tin ngân hàng.

Trước khi làm việc, đọc và tuân theo:

- [SOUL.md](SOUL.md): vai trò cố vấn, nói đúng sự thật, không khen nịnh, bắt buộc mở GitHub Issue khi bắt được lỗi.
- [WORKFLOW.md](WORKFLOW.md): quy trình nhánh, PR vào `dev`, CI, và quy tắc repo nộp bài.

## Chuẩn bị database trước khi chạy project

Trước khi chạy `backend`/`frontend` để kiểm thử hoặc demo local, **bắt buộc** đồng bộ database `GoBox` và nạp dữ liệu vận hành mẫu bằng:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/sync-team-db.ps1 -SeedOperationalFlows
```

(Thêm `-Fresh` nếu máy chưa có database `GoBox`; xem [database/README.md](database/README.md) nếu cần thay thế database cũ. Đảm bảo `DefaultConnection` trong `appsettings.json` trỏ đúng `localhost` / `GoBox`.)

## Tiêu đề PR

Trước khi push, chuẩn bị hoặc kiểm tra tiêu đề PR theo mẫu `[DD/MM][Tên] - Loại(phạm vi): Nội dung tổng quát`. Dùng `Fix` hoặc `Feature` với phạm vi `fe`, `be` hoặc `srs`. Xem ví dụ ở mục 4.2 của [WORKFLOW.md](WORKFLOW.md).

## Đối chiếu yêu cầu và kiểm thử sau thay đổi

Khi có hai bộ hướng dẫn `02-ba-requirements` và `05-qa-testing` do người dùng cung cấp, áp dụng `requirements-traceability-starter` và `regression-test-plan` cho các lần sửa tiếp theo. Đối chiếu SRS, ghi rõ tiêu chí chấp nhận và phạm vi ảnh hưởng. Chạy kiểm thử hồi quy theo rủi ro, ghi kết quả, lỗi còn mở và các ca cần thử tay trong tài liệu QA. Phân biệt dữ liệu giả lập với kiểm tra trực tiếp.
