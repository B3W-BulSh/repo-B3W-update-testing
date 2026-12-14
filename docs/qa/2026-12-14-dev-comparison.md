# Đối chiếu GoBox với dev ngày 14/12/2026

> Báo cáo trước khi gộp nhánh. Xem [kết quả sau khi gộp và kiểm thử #167](2026-12-14-dev-sync-revenue.md).

Nhánh làm việc `codex/customer-booking-billing` tại `9cec1c8`, gồm cả thay đổi local. Nhánh [dev tại fed5983](https://github.com/ThachTheStone/repo-B3W-update-testing/tree/fed5983) có 9 commit riêng tính cả merge, nhánh làm việc có 1 commit riêng. Đối chiếu thay đổi từ tổ tiên chung, so nội dung trên đĩa và kiểm tra danh sách file chưa theo dõi. Không merge, reset hay push.

## Phần cần đồng bộ

| Ưu tiên | Khác biệt | Hệ quả và việc cần kiểm tra |
|---|---|---|
| Cao | [#164](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/164), ffb76a7 | Thiếu bước chuyển hóa đơn phạt từ draft sang open trong FacilityStaffService.Flow3And6V1 và StorageLifecycleService. Đi thẳng đến overdue có thể bị SQL 51053 khi phí hư hỏng vượt cọc. Chạy MoveOutDamageOverDepositLiveSqlTests sau đồng bộ. Bản sửa này không xử lý webhook SePay 401. |
| Cao | [#165](https://github.com/ThachTheStone/repo-B3W-update-testing/pull/165), quyền ra vào | Thiếu AccessCredentialRevoker và các điểm gọi trong thanh toán, hoàn tiền, kết thúc hợp đồng và bàn giao của Staff, Manager. Thiếu kiểm tra trạng thái hợp đồng trong CustomerRentalService khi mở kho. Cần thử hợp đồng hoàn tất, chấm dứt và đã hẹn trả. |
| Cao | #165, chuyển kho | TransferExpiryWorker trên dev kiểm tra lại trạng thái từng yêu cầu trong giao dịch để tránh hủy nhầm khi vừa nhận tiền. Cần bổ sung cả kiểm thử TransferWebhookRegressionTests. |
| Vừa | #165, trạng thái ô kho | Thiếu chặn nhân viên chuyển thủ công sang occupied hoặc reserved trong FacilityStaffService.ShiftsAndLegacy. |
| Vừa | [#172](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/172), 761ca19 | Local đã loại dòng discount trước khi trừ tổng giảm, tương đương dev. Cần giữ cả kiểm thử voucher và giảm theo kỳ. Không thay đổi cách hoàn bảo hiểm nếu chưa chốt BR-INS-06. |
| Tài liệu | [#175](https://github.com/ThachTheStone/repo-B3W-update-testing/pull/175) | Thiếu docs/plans/2026-12-14-thach-assigned-issues-plan.md. SRS 1.5 đã có trong file local, thêm bảng demo ở local. |

Từ tổ tiên chung, dev thay đổi 12 file backend nghiệp vụ, 4 file test và 2 tài liệu. Không có thay đổi ròng bên frontend hoặc database từ dev. Các khác biệt UI, bảng booking_terms và booking_contacts thuộc nhánh làm việc.

## Rủi ro tích hợp

- Mô phỏng `git merge-tree --write-tree --name-only HEAD origin/dev` trên hai commit báo xung đột tại CancellationRefundPolicy.cs. Ba file cùng sửa nhưng Git ghép tự động là CustomerPaymentService.cs, StorageLifecycleService.cs và CancellationRefundPolicyTests.cs. Cần soát lại sau ghép. docs/SRS.md có thêm thay đổi chưa commit nên cần giữ bản demo riêng trước khi đồng bộ.
- File mới cần đi cùng phần liên quan gồm BookingContact.cs, Migration_Booking_Contacts.sql, BookingTerms.jsx, EmptyRental.jsx, bookingProtection.js, booking-terms.css và customer-regression.spec.js. Không gom thư mục .agents hoặc tài liệu bàn giao riêng vào commit tính năng.
- Máy có dữ liệu cần chạy Migration_Booking_Terms.sql và Migration_Booking_Contacts.sql trước khi cập nhật API. Giữ dữ liệu hiện tại, không chạy CleanInstall lên DB đang dùng.
- Thông tin nhập khác trên đơn chỉ là liên hệ. Tài khoản, người được xác thực, quyền truy cập và luồng thông báo tài khoản vẫn theo nghiệp vụ cũ. Giá trị giấy tờ đầy đủ lưu trong bảng riêng, API chứng từ trả bốn ký tự cuối. Cần chốt thời hạn lưu chứng từ và thông tin cá nhân trước khi dùng dữ liệu thật.
- Các chênh lệch BR-INS về hoàn phí và gia hạn vẫn còn. Hai ô cam kết được kiểm tra ở giao diện, chưa có bằng chứng lưu phiên bản đồng ý tại BE.

## Phạm vi kiểm tra

Đã chạy nhóm backend theo bộ lọc CI bỏ Quarantine và LiveSql, thêm riêng BookingTermsLiveSqlTests trên DB tạm. Đã chạy unit test frontend, build, lint và các kịch bản Chrome chọn lọc. Không chạy toàn bộ LiveSql, giao dịch thật hay toàn bộ luồng từng vai trò. Kết quả local không xác nhận các sửa đổi chưa tích hợp từ dev.

Kết quả local ngày 14/12/2026 gồm 623 bài backend đạt (622 theo bộ lọc CI và 1 tích hợp SQL riêng), 120 unit test frontend đạt, build thành công. Lint trả mã 0 và còn cảnh báo. 3/8 kịch bản Chrome quá thời gian chuyển trang đăng nhập khi chạy song song, cả 8 đạt khi chạy tuần tự. Đã chạy lại kiểm thử kho trống sau khi dùng chung bảng thao tác của kho thật.
