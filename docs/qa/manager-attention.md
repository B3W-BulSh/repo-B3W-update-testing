# Cần xử lý của Facility Manager

Rà soát ngày 14/12/2026 trên nền 7d11af3 cùng thay đổi local, đối chiếu [SRS 1.6](../SRS.md) và API đang chạy. Chỉ kiểm tra đọc. Ba nhóm ưu tiên là đề xuất giao diện, SRS không ấn định bố cục hoặc hạn duyệt chung.

## Kết quả kiểm tra tại Gobox 1

Đăng nhập bằng Manager TP.HCM, quan sát GET qua giao diện. Các đường dẫn bên dưới trả HTTP 200. F là `/api/manager/facilities/1/`, V là `/api/v1/manager/facilities/1/`. Khi triển khai, thay 1 bằng cơ sở được phân công.

- F dashboard, units (12), agreements (3), staff (1), shift-roster (1). Dashboard có số ticket khẩn, không có danh sách alerts.
- V check-ins?status=confirmed có 2 đơn. Có startDate, assignedUnitId, assignedStaffId, availableBackupUnits. Không có giờ đến dự kiến trong phản hồi.
- F transfer-requests, charge-proposals, refund-approvals, V expiring-cases, delinquency-cases và `/api/manager/tickets?facilityId=1` đều rỗng. Các nhận định về hồ sơ có dữ liệu dựa trên mã nguồn và DTO. Chưa thử duyệt, phân công, thanh toán hay đổi trạng thái.

## Đối chiếu từng đề xuất

| Việc | SRS | API và xử lý hiện tại | Kết luận cho giao diện |
|---|---|---|---|
| Sự cố khẩn đang mở | FR-7-02, 04, 06 | F dashboard đếm urgent trừ resolved và closed. API tickets có priority, category, status, agreementId, unitCode. | Dùng được. Mở ticket theo cơ sở. Đang mở không đồng nghĩa chưa có Staff. Kiểm tra thêm loại khẩn theo SRS nếu priority khác category. |
| Sắp nhận kho chưa có ô phù hợp | FR-2-06, FR-5-01, 07 | V check-ins cho biết thiếu assignedUnitId. Danh sách thay thế dựa vào trạng thái hiện tại, chưa kiểm tra đủ kỳ. | Chỉ khẳng định chưa gán ô. Thiếu kiểm tra khả dụng toàn kỳ để kết luận hết ô phù hợp. |
| Xung đột lịch, ô bảo trì ảnh hưởng đơn | BR-RSV-03, FR-5-18, 19 | F units có nextReservation và hasAllocation. Có kiểm tra chồng lịch ở luồng ghi, chưa thấy API Manager liệt kê mọi khoảng phân bổ và đơn chuyển bị ảnh hưởng. | Thiếu nguồn tổng hợp. Không suy từ một lịch kế tiếp. |
| Sự cố kỹ thuật ở ô đang thuê | FR-7-08, 09 | Ghép tickets với F units hoặc agreements theo hợp đồng và ô. | Một phần. Chỉ hiện riêng khi cần FM can thiệp. Không mặc định ô mất khả năng sử dụng hoặc khách được đổi miễn phí. Loại trùng theo ticket. |
| Chuyển kho | FR-3-09, BR-TRF-03 | F transfer-requests. ManagerFacilityContext tính pending, pending_payment và paid cùng là chờ duyệt. DecideTransferRequestAsync có nhánh duyệt đưa thẳng sang completed. | Có danh sách. Cần đối chiếu bước duyệt, thanh toán và bàn giao trước khi gắn nhãn. Chưa coi cả ba trạng thái là việc duyệt. |
| Hoàn cọc | FR-3-14, BR-FIN-02 | F refund-approvals. Dashboard gộp pending với pending_manager_payout, pending_counter_payout. Trang hoàn tiền còn lấy requested và approved. | Tách chờ duyệt và chờ chi. Kiểm tra nguồn hoàn do trả kho hay hủy đơn trước khi gọi là hoàn cọc. |
| Đề xuất phí của Staff | FR-7-10, FR-3-12 | F charge-proposals theo ticket, có ticketId và status pending. | Dùng được cho phí từ ticket. Chi phí kiểm tra trả kho được xem khi duyệt hoàn cọc, không mở lượt duyệt riêng. |
| Xác nhận khác | FR-7-12 đến 18 | Chưa thấy API Manager duyệt yêu cầu bồi thường thiệt hại hàng hóa. | Không tạo nhóm Khác chung chung hoặc suy ra yêu cầu bồi thường chỉ từ ticket. |
| Hết ô theo loại | FR-5-01, FR-4-11 | F units. Giao diện cảnh báo từ 90%, chỉ lấy hai nhóm. | Có thể báo 0 ô khả dụng hiện tại. Ngưỡng 90% là cấu hình UI. Để tại Số liệu nếu chưa ảnh hưởng đơn cụ thể. |
| Công nợ quá ngưỡng | FR-6-05 đến 08, BR-REN-04 | V delinquency-cases có overdueDays, currentDebt, status và actions. UI dùng trên 30 ngày. | Có dữ liệu. Mốc 30 ngày không tự động là ngưỡng thanh lý. Chỉ báo hồ sơ còn nợ cần can thiệp theo chính sách. |
| Quá ngày trả, chưa hoàn tất | FR-5-01, 08, FR-6-05 | V expiring-cases và F agreements. Dashboard loại days âm. overdue có thể do nợ hóa đơn. | Cần so ngày hẹn trả hoặc hết hạn với tình trạng bàn giao, gia hạn, kiểm tra và kết thúc. Không dùng riêng overdue hay ngày hết hạn. |
| Việc quá hạn hoặc chưa có người | FR-5-09, 10, 13, 16, BR-OPS-01 | UI ghép ca làm, nhận và trả kho. Chưa có bảng công việc chung với dueAt và trạng thái theo SRS. | Chỉ xác định được một số việc chưa phân công. Không dùng ca làm để kết luận quá hạn. Hạn công việc là lúc đóng quầy theo quy tắc FR-5-10. |
| Nhận kho chưa giao Staff | FR-2-02, FR-5-08, 10 | V check-ins có ngày và nhân viên. Hiện đếm mọi đơn confirmed chưa giao, có thể lặp với việc hôm nay. | Giữ danh sách tại Chờ bàn giao. Đề xuất chỉ nhắc đơn đến hôm nay hoặc đã qua ngày mà vẫn chờ, cần chốt ngưỡng. Không tự đặt mốc theo giờ. |
| Trả kho chưa giao kiểm tra | FR-5-08, 09 | V expiring-cases gồm cả hợp đồng sắp hết hạn và đã kết thúc. UI lấy mọi dòng trong 0–7 ngày thiếu assignedStaffId. | Lọc yêu cầu trả còn hiệu lực, chưa kiểm tra và chưa phân công. Không coi sắp hết hạn là đã yêu cầu trả. |

## Điều kiện trước khi thay giao diện

1. Số liệu nêu tối đa ba việc nổi bật. Cần xử lý gom việc cần can thiệp. Chờ bàn giao giữ lịch và thao tác phân công. Mỗi hồ sơ tính một lần theo loại và ID, gộp các lý do của cùng một đơn. Phân biệt số nhóm và số hồ sơ.
2. Liên kết hiện chủ yếu mở trang danh sách. Cần hỗ trợ chọn đúng hồ sơ theo ID và kiểm tra phạm vi cơ sở. Trước khi bỏ bảy tab cũ, đổi đích các liên kết từ Số liệu, nhất là doanh thu, việc hôm nay và công nợ. Giữ các chỉ số FR-5-01 và danh sách FR-5-08 có nơi truy cập.
3. Đọc đủ trang hoặc lấy tổng từ API. Phân biệt tải lỗi với không có việc. Không báo đã xử lý hết nếu một nguồn bị lỗi. Đọc lại sau khi xử lý. Chưa có hạn duyệt chung để xếp theo hạn gần nhất.
4. Cần thử thêm hồ sơ thật ở từng trạng thái, đơn vừa thiếu ô vừa thiếu người, ticket khẩn ở ô đang thuê, đơn đã hủy, trả xong còn chờ chi, dữ liệu hơn 100 dòng và hai tài khoản khác cơ sở.

## Mã đối chiếu

- [Tạo cảnh báo](../../frontend/src/pages/ManagerDashboard.jsx#L543), [đếm chuyển kho](../../frontend/src/context/ManagerFacilityContext.jsx#L107), [ngưỡng giao diện](../../frontend/src/config/businessConfig.js).
- [ManagerController](../../backend/SelfStorageSystem/Controllers/ManagerController.cs), [ManagerV1Controller](../../backend/SelfStorageSystem/Controllers/ManagerV1Controller.cs).
- [Nhận kho](../../backend/SelfStorageSystem.Infrastructure/Services/FacilityManagerService.CheckIns.cs#L47), [chuyển kho](../../backend/SelfStorageSystem.Infrastructure/Services/FacilityManagerService.UnitsAndMap.cs#L929), [ticket và trả kho](../../backend/SelfStorageSystem.Infrastructure/Services/FacilityManagerService.Tickets.cs#L1106), [phí và hoàn tiền](../../backend/SelfStorageSystem.Infrastructure/Services/FacilityManagerService.Financials.cs), [công nợ](../../backend/SelfStorageSystem.Infrastructure/Services/FacilityManagerService.Agreements.cs#L1011).
