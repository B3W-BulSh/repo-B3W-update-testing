## Cập nhật #211 theo SRS ngày 15/12/2026

FR-2-01 và FR-2-02 dùng giờ dự kiến để xếp việc và liên hệ khách. Khách được đến khác giờ trong ngày nhận, trong giờ mở cửa. FR-5-14 cho phép FM phân công lại cho Staff đang hoạt động tại cùng cơ sở. Kiểm tra nhân sự theo giờ hẹn như đề xuất ban đầu sẽ chặn nhầm khách đến muộn.

Nhánh codex/flow2-checkin-215 cập nhật cả API và SQL Server.
- API kiểm tra tài khoản, trạng thái nhân viên, vai trò Staff và cơ sở tại lúc phân công. Kiểm tra lại quyền khi xác minh mã và bàn giao.
- Trigger core.trg_appointments_validate_scope kiểm tra hiệu lực hiện tại cho check-in. Các loại lịch khác vẫn kiểm tra theo giờ hẹn. Database cũ cần chạy database/Migration_CheckIn_Assignment_Time.sql.
- Mẫu HN mới dùng mốc 01/01/2026. Đã thử riêng cả trường hợp Staff thực sự bắt đầu sau giờ hẹn.

**Kết quả SQL Server riêng tại HN-CG, thanh toán mô phỏng**
- Hẹn 09:00, Staff B bắt đầu lúc 12:00. FM giao cho A rồi đổi sang B đều trả 200. B xác minh mã thành công.
- Tạm kết thúc phân công tại cơ sở của B. B bị chặn bàn giao (403), FM bị chặn gán lại B (422). Khôi phục quyền, bàn giao thành công (200) lúc 14:52. Lịch giữ 09:00, trạng thái completed, hợp đồng active.
- Sau khi đồng bộ dev tại bf76670, Playwright kiểm tra FM phân công trên giao diện. Hẹn 09:00, Staff bắt đầu làm tại cơ sở lúc 12:00, bàn giao lúc 15:02:16 theo UTC+7. SQL giữ nguyên giờ hẹn, lịch completed, hợp đồng active và không còn mã của đơn. Xem [kết quả kiểm thử chung](flow2-check-in-215.md).

Tái hiện bằng scripts/sync-team-db.ps1 -Fresh trên database kiểm thử riêng. Đặt đơn HN-CG trong ngày, giữ giờ mặc định và mô phỏng thanh toán bằng simulate-paid. Đặt starts_at của nhân viên B trong staff_facility_assignments lúc 12:00 cùng ngày theo UTC+7. Kiểm tra appointments.starts_at và rental_agreements.checked_in_at sau khi bàn giao. Không chỉnh dữ liệu cơ sở thật.

Chưa mô phỏng thay đổi quyền đồng thời trong cùng một giao dịch.
