# Phân loại sáu test Quarantine trên dev

Ngày 14/12/2026 · [Mốc kiểm tra fed5983](https://github.com/ThachTheStone/repo-B3W-update-testing/tree/fed598357eecb88c8d635902fea3c59911ed42b1) · [SRS 1.5](https://github.com/ThachTheStone/repo-B3W-update-testing/blob/fed5983/docs/SRS.md)

## Phương pháp và kết quả

Xuất backend và database từ Git sang thư mục tạm, giữ nguyên mã sản phẩm. Dùng cấu hình mẫu cùng SqlServerWebFactory và DB tạm cho Cum1. Chạy 5 test còn lại với EF InMemory như bộ gốc. Kết quả ban đầu 0/6. Chỉ sửa dữ liệu, cách gọi và kỳ vọng trong bản sao kiểm thử, kết quả 6/6. Tách thêm một phép thử SQL Server cho chi tiền mặt đã duyệt và tái hiện lỗi ghi dữ liệu. Sáu test gốc vẫn giữ nguyên nhãn Quarantine. Các ca đối chứng không chứng minh toàn bộ yêu cầu của từng flow đã được triển khai.

Đã kiểm tra 75 issue mở và đóng cùng 109 bình luận của các issue qua GitHub API, loại PR. Bảng dưới phân biệt lỗi đã được nhắc trong bình luận với yêu cầu sửa có issue còn mở. Đã mở [#177 cho BE](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/177) và [#178 cho QA](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/178) sau khi rà soát. Cột GitHub bên dưới mô tả tình trạng trước khi mở hai issue này.

## Ma trận truy vết

| Ca và vị trí trên dev | Quy tắc | Đối chứng và hướng xử lý | GitHub |
|---|---|---|---|
| FacilityManagerServiceTests.cs dòng 1840, GetFacilityStaffsAsync | FR-5-12 | Test đếm luôn FM đang đăng nhập. FacilityManagerService.StaffAndCustomers.cs dòng 68–80 loại FM, admin và chính người gọi. Đổi hai số đếm 3 thành 2, giữ kiểm tra cả nhân viên hoạt động và đã nghỉ, đều đạt. Nên khẳng định thêm ID 10 vắng mặt. SRS không quy định phải đưa FM vào danh sách Staff. | Không thấy issue riêng |
| FacilityStaffServiceTests.cs dòng 977, LookupReservationsAndGetMoveOuts | FR-2-04, FR-3-10, FR-5-13 | Hai assert tra cứu reservation đã đạt. Thất bại ở danh sách trả kho. Hai hợp đồng 401, 402 thiếu ReservationId bắt buộc. Gắn lần lượt 81, 82 thì cả lọc đúng cơ sở và chặn truy cập chéo đều đạt. Xem FacilityStaffService.ShiftsAndLegacy.cs dòng 488–503. | [#136](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/136) đã đóng, liên quan phân công của bộ LiveSql khác |
| CustomerRentalServiceTests.cs dòng 965, ChangePinAsync | FR-3-03, BR-ACC-01 | Đổi PIN sau bàn giao. Test mong pending, 60 giây và credential pending. CustomerRentalService.cs dòng 657–672 lưu active và trả synced, 0 giây. SRS mô phỏng khóa, không yêu cầu đợi 60 giây. Cập nhật ba kỳ vọng thì đạt, giữ nguyên kiểm tra mã hóa và băm. Cum1 cũng kiểm tra synced. | [#57](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/57#issuecomment-7489089183) đã đóng, xử lý PIN trước bàn giao |
| FacilityStaffServiceTests.cs dòng 1071, SubmitInspectionReport | FR-3-12/13, BR-FIN-02 | Cọc 1 triệu, thiệt hại 1,5 triệu. Các assert hoàn 0, thu thêm 500.000 và có hóa đơn đều đạt. SRS không bắt buộc cách lưu số dư. Cả hai đường nghiệm thu giữ −500.000 để báo nợ. AuthService.cs dòng 711–730 ưu tiên số nợ hóa đơn, CustomerPaymentService.cs dòng 1002–1003 xóa cảnh báo khi xử lý thanh toán. Test đổi kỳ vọng số dư sang âm đạt. Bổ sung kiểm tra sau thanh toán và tránh cộng hai lần. | [Bình luận #164](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/164#issuecomment-7676641856) đã nêu. Issue đã đóng về chuyển trạng thái hóa đơn |
| Cum1E2ETests.cs dòng 146 | NFR-18, FR-1-10, FR-2-05, FR-3-10 | Token khách gửi webhook trả 401 đúng yêu cầu. Dùng Apikey từ factory riêng cho webhook rồi phục hồi token khách thì qua thanh toán. Check-in trả 403 trước bước kiểm tra CCCD vì chưa phân công. FM giao đúng Staff thì qua kiểm tra CCCD và PIN. Trả kho gặp 422 do thuê từ ngày mai nhưng trả hôm nay. Dùng startDate cho ngày trả thì qua cả kiểm tra cảnh báo nợ. Dùng BusinessDate khi sửa test chính thức. Không thử chuyển khoản thật. | [#164 có ghi 401](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/164#issuecomment-7676641856), [#56](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/56) và [#136](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/136) đã đóng |
| FacilityStaffServiceTests.cs dòng 1618, ProcessCounterCashPayout | FR-3-14, BR-FIN-02, FR-5-15 | Test dừng ở Assert.Single(moveOuts) trước lúc chi. Thêm reservation và liên kết hợp đồng 801 thì InMemory cho chi refund pending không có phê duyệt. Đây là kỳ vọng sai của test và lỗ hổng kiểm tra nghiệp vụ. Phép thử SQL độc lập với refund đã duyệt lỗi CHECK. | Chưa thấy issue trực tiếp. [#154](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/154) đang mở về cấu hình move_out, [#134](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/134) đã đóng về hoàn không có hợp đồng |

## BE · #177 · Ưu tiên cao

**[BE][Flow 3] Chi hoàn cọc tiền mặt tại quầy vi phạm CHECK refund_approvals và thiếu kiểm tra phê duyệt của FM**

- API liên quan `POST /api/v1/staff/refunds/{refundId}/counter-cash-payout`. Đã tái hiện trực tiếp ở service do controller gọi, chưa đo HTTP trả về từ endpoint.
- [Service trên dev](https://github.com/ThachTheStone/repo-B3W-update-testing/blob/fed5983/backend/SelfStorageSystem.Infrastructure/Services/FacilityStaffService.TicketsAndInspections.cs#L1466-L1574) chỉ chặn một số trạng thái, có thể tạo hoặc ghi đè quyết định bằng completed và gán người chi làm người duyệt. [CleanInstall](https://github.com/ThachTheStone/repo-B3W-update-testing/blob/fed5983/database/SelfStoragePRN222_SQLServer_CleanInstall.sql#L1078-L1085) chỉ cho phép approved hoặc rejected. Ràng buộc trên SQL local cũng tương ứng.
- Tái hiện bằng phần chuẩn bị của RefundPayoutLiveSqlTests đến khi lưu refund trên SQL Server tạm. Dùng provider cash, trạng thái approved, payment đã thu, hợp đồng checkout_pending và move-out settlement_pending. Gọi ProcessCounterCashPayoutAsync với Staff đúng cơ sở, refund ID thật và mã biên nhận. SaveChangesAsync dòng 1568 lỗi DbUpdateException do INSERT vi phạm CHECK decision. Chưa có bằng chứng chi tiền thật trái phép.
- Tiêu chí sửa theo BR-FIN-02 và FR-3-14. Chỉ cho chi sau khi có quyết định FM hợp lệ. Giữ nguyên người duyệt và thời điểm duyệt. Ghi completed ở refund, lưu tham chiếu chi và người thực hiện riêng. Không nới CHECK để chấp nhận completed. Bảo đảm không chi trùng, sai cơ sở, sai phương thức hoặc ghi dở dang. Tách test tra cứu move-out, kiểm thử chi hợp lệ trên SQL, từ chối pending/rejected/đã chi và các trường hợp thiếu tham chiếu.
- BA cần xác nhận ranh giới giữa FR-5-15 (giao nhiệm vụ cho FM) và FR-3-14 (Staff hoặc FM ghi nhận chi). Hai quy tắc đều không cho phép bỏ phê duyệt FM. Rà soát thêm đường chi dùng chung tại FacilityStaffService.TicketsAndInspections.cs dòng 1410–1445 trước khi chốt.

## QA · #178

Cập nhật dữ liệu test, kiểm tra các điều kiện âm và bỏ Quarantine từng ca khi đạt trên môi trường phù hợp. Không lấy kết quả InMemory của chi tiền mặt làm tiêu chí chấp nhận. Chưa thay đổi mã sản phẩm hoặc bộ test trong nhánh làm việc.

Log cục bộ trong `.local` gồm dev-isolated.log, probe6.log, probe6assigned.log, probe6date.log và counter167.log. Các tệp này không thuộc Git.
