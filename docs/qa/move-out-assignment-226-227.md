# Phân công nghiệm thu trả kho (#226 và #227)

Kiểm tra ngày 15/12/2026 trên nền dev `bf76670` cùng thay đổi check-in `8af5687` (#211 và #215). SRS 1.8 cập nhật FR-5-08, FR-5-09, FR-5-13–15 và ma trận quyền. Quy tắc nhận ticket hỗ trợ ở FR-7-04 giữ nguyên.

## Tiêu chí nghiệm thu

FM giao việc cho một Staff tại cơ sở. Chỉ người đang được giao mới được nộp biên bản. Quy tắc áp dụng cho cả hai tiền tố `/api/staff` và `/api/v1/staff`.

| Ca kiểm tra | Kết quả quan sát |
| --- | --- |
| Chưa giao, gọi POST `move-outs/{moveOutId}/inspect` | Cả hai trả 403 `Staff.MoveOutNotAssigned`. Không tạo biên bản, thay đổi số dư cọc, trạng thái yêu cầu hoặc tạo hóa đơn, hoàn cọc. |
| Đã giao A, B cùng cơ sở gọi inspect hoặc POST `inspections/{inspectionId}/submit` | Cả bốn đường trả 403. Biên bản vẫn thuộc A. |
| Nhân viên khác cơ sở | Cả bốn đường trả 403 `Staff.NotAssignedToFacility`. |
| FM đổi từ A sang B | Giữ ID biên bản. A nhận 403 trên cả bốn đường. B có thể hoàn tất. |
| B gửi đồng thời qua submit v1 và inspect cũ | Quan sát một 200 và một 403. SQL ghi một biên bản trả kho hoàn tất và một yêu cầu hoàn tiền cho hợp đồng. |
| Hư hại vượt tiền cọc sau khi giao | LiveSql xác nhận phát hành hóa đơn phạt ở trạng thái open và không tăng số yêu cầu hoàn tiền. |

## Cách kiểm tra

- Trước bản sửa, chạy ca từ `MoveOutDamageOverDepositLiveSqlTests` trên dev với yêu cầu chưa giao. Đường inspect cũ trả 200 thay vì 403. Sau sửa chạy lại cùng ca trên SQL Server cài mới và kiểm tra cả hai phiên bản.
- `Phase3Group2Flow3And6Tests` có ca HTTP `MoveOut_OnlyCurrentFmAssigneeCanSubmit_OnBothApiVersions` chạy trong CI. Các ca quyết toán gọi API FM giao nghiệm thu trước khi Staff nộp.
- Tạo riêng database bằng `scripts/sync-team-db.ps1 -Fresh -DatabaseName <tên database kiểm thử mới>`. Dùng Playwright APIRequestContext với API local, tài khoản demo HN-CG và SePay mô phỏng. Lượt hợp nhất giữ nguyên tài khoản, giờ làm và dữ liệu mẫu. Đặt đơn hẹn 09:00, FM giao cho A, khách cấp lại mã. Mã cũ và mã đã dùng trả 422, B xác minh mã của A nhận 403. A hoàn tất lúc 15:37 UTC+7. SQL giữ lịch 09:00, trạng thái completed và không còn mã. Tiếp tục tạo yêu cầu trả kho trên cùng hợp đồng, kiểm tra theo bảng trên.
- SQL Server có 63 bảng. DBCC CHECKDB và DBCC CHECKCONSTRAINTS không báo lỗi. Backend Release đạt 699/699 ngoài Quarantine. Frontend đạt 141/141, lint và build thành công. Playwright trên Edge đạt 36/36 trong 7,1 phút khi chạy tuần tự trên một database mới riêng.
- Nhóm Quarantine riêng đạt 1/6. Các lỗi còn lại liên quan đồng bộ PIN, cọc khi thiệt hại vượt cọc, lọc trả kho, chi tiền mặt và HTTP 401 tại webhook SePay trong Cum1E2E trước bước check-in. Không tính ca Cum1E2E là đã xác minh nghiệm thu.

## Lưu ý khi review

- Kiểm thử trên dev riêng trước khi kết hợp #225 từng gặp 51029 của #211 ở Hà Nội. Khi đó chỉ đổi giờ bắt đầu của một tài khoản trong database tạm. Kết quả hợp nhất trên đây dùng database mới độc lập.
- Giữ cách quyết toán hiện có. Khi chờ hoàn tiền, submit có thể giữ yêu cầu ở inspection_pending đến bước chi tiền, trong khi inspect đặt completed. Cần thống nhất riêng vòng đời quyết toán. #226 chỉ đồng bộ quyền nộp, không thay đổi quy tắc tài chính.
- Thử tay thêm tình huống FM đổi người đúng lúc Staff đang gửi biên bản. Ca gửi đồng thời đã thử ở trên dùng cùng một nhân viên.
