# Rà soát Manager sau đồng bộ dev ngày 15/12/2026

## Phạm vi và tiêu chí

Từ 7d11af3 lên cb7482f (#203, #183, #200). Đối chiếu SRS luồng đặt kho, nhận kho, hoàn tiền, quản lý cơ sở và hỗ trợ. Không thay đổi quy tắc nghiệp vụ khi ghép code.

- Giữ giao diện Manager và đường dẫn hồ sơ Staff riêng. AdminSidebar và AdminTopbar nhận cả phần điều hướng Manager lẫn profilePath của Staff. Profile dùng hook tài khoản mới từ dev.
- ManagerDashboard giữ appointmentStartsAt. ManagerHandovers hiển thị expectedArrivalTime khi API có dữ liệu ở dòng danh sách và chi tiết. Không tự đặt giờ cho đơn cũ.
- SRS tự ghép. Đã kiểm tra 42 file tracked còn lại khớp snapshot trước đồng bộ. Toàn bộ đường dẫn untracked ban đầu còn trên máy.
- Ba sửa đổi cho kiểm thử trình duyệt gồm kiểm tra lời chào mới, chọn đúng link bản đồ ở sidebar khi có thêm link trên navbar, và mở trực tiếp trang thanh toán để tránh đọc response đã bị hủy của dashboard.

## Kết quả local

- npm test đạt 141/141. npm run lint thành công, còn cảnh báo. npm run build thành công.
- dotnet test backend/SelfStorageSystem.sln -c Debug với bộ lọc Category!=Quarantine&Category!=LiveSql đạt 669/669. Category=LiveSql đạt 16/16 với SQL Server cục bộ. Bản Release đang chạy giữ khóa DLL nên dùng Debug để kiểm thử.
- Trình duyệt trên DB local có 6 ca cần ô thường nhỏ tại Gobox 1 bị chặn vì hết chỗ. Không xóa đơn trên DB người dùng. Chạy lại trên DB QA mới từ scripts/sync-team-db.ps1 và API build mới. Chỉ dùng SePay giả lập.
- Kiểm tra mở 16 đường dẫn Manager tĩnh và hồ sơ bằng Chromium. Xác minh riêng hồ sơ Staff điều hướng về dashboard Staff và hồ sơ Customer ở /account/profile. Có log lỗi kết nối khi chuyển trang trong bộ Playwright. Kiểm tra độc lập trên /manager/tickets nhận được khung dữ liệu từ /hubs/notifications.
- Chưa kiểm tra thủ công toàn bộ thao tác ghi của từng vai trò, thanh toán thật hay đồng bộ nhiều thiết bị. Các vấn đề Support Inbox được ghi ở [#207](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/207).

## 5 ca Quarantine vẫn thất bại

Bộ mở rộng Category!=LiveSql có 670/675 ca qua. Các ca dưới đây đều có nhãn Quarantine từ trước. Cần xác minh lại nghiệp vụ và dữ liệu kiểm thử trước khi kết luận nguyên nhân.

| Test | Quan sát |
|---|---|
| FacilityStaffServiceTests.ProcessCounterCashPayout_WithMoveOutRequestIdFallback_Succeeds | Không có kết quả khi tìm giao dịch hoàn tiền theo yêu cầu trả kho |
| FacilityStaffServiceTests.SubmitInspectionReport_WhenDamageExceedsDeposit_ZerosOutAgreementDepositBalance | Số dư cọc -500.000 thay vì 0 |
| FacilityStaffServiceTests.LookupReservationsAndGetMoveOuts_FiltersByStaffFacilityAndBlocksCrossFacility | Kết quả trống khi kiểm tra phạm vi cơ sở |
| Cum1E2ETests.Cum1_FullFlow_RegisterProfile_ReservePay_CheckInSwapCccd_Pin_AutoTransfer_MoveOutNegativeDebt | HTTP 401 trong kịch bản xuyên luồng |
| CustomerRentalServiceTests.ChangePinAsync_ShouldSucceedAndReturnPendingSyncStatus_WhenValid | Nhận synced thay vì pending |


## Playwright trên DB QA riêng

36/36 ca đạt trên Chromium với 2 worker và timeout 65 giây mỗi ca. Bao gồm đăng nhập, báo cáo doanh thu, trang khách, đặt kho tại hai cơ sở, xác nhận thanh toán giả lập, tổng quan, hồ sơ Manager và bản đồ khi có hoặc không có WebGL. Đây là kết quả local, chưa chạy GitHub Actions.
