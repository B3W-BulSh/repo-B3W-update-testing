# Manager • Điều hướng và Tổng quan

Ngày rà soát 14/12/2026, nền dev `7d11af3` cùng các thay đổi cục bộ. Phạm vi là frontend Manager, giữ nguyên API, SQL, phân quyền, thao tác giao nhân viên, đổi ô, công thức và CSV.

## Tiêu chí đối chiếu

| SRS | Tiêu chí giao diện | Hiện trạng và phần cần xử lý sau |
| --- | --- | --- |
| FR-5-01, FR-4-11 | Hiển thị tỷ lệ và số ô đúng phản hồi dashboard. Mở bản đồ từ mục tình trạng ô kho. | API tính cả ô giữ chỗ. Gobox 1 trả 25% với 1 ô thuê và 2 ô giữ chỗ trên 12. SRS chỉ tính 1/12 khi không có ô bảo trì hoặc ngừng hoạt động. Phần tóm tắt dùng nhóm trạng thái tổng hợp của API. Tab chi tiết cũ còn gộp sai một số trạng thái. |
| FR-5-01, FR-5-20 | Doanh thu tháng, tổng công nợ, sự cố hiển thị giá trị thật. | Tổng công nợ chưa lọc ngày đến hạn. CSV cũ chưa có đầy đủ bộ lọc và chuỗi 12 tháng. Chưa có số liệu để vẽ xu hướng doanh thu. |
| FR-2-02, FR-5-07–08 | Nhóm các đơn confirmed theo startDate, gồm cả đơn đã qua ngày nhận. Mở từng đơn để xem người thuê, đồ gửi, phân công và đổi ô. | Danh sách bàn giao gồm toàn bộ đơn confirmed đã tải. Chưa có giờ khách đến. Danh sách ô thay thế chưa đối chiếu toàn kỳ trước khi chọn. |
| FR-5-09–16, FR-5-21 | Giữ các đường dẫn nhân sự, tab công việc và nhân viên hiện hữu. | Dashboard vẫn lấy shift-roster, tự cộng 30 phút cho lịch thiếu giờ, lọc status thay vì employmentStatus. Chưa có Task Board thay ca, thu hồi việc, hạn 30 ngày và kiểm tra việc đang làm khi ngừng tài khoản. |
| FR-5-01, FR-5-18–19 | Giữ cảnh báo, danh sách sắp hết hạn, hoàn cọc và điều hướng ô kho. | Chưa tách riêng tất cả KPI mốc 7 ngày, hợp đồng quá hạn, đơn chờ gán ô và hoàn cọc. Lịch nhận kho không thể hiện lịch phân bổ từng ô. Chưa xử lý đổi ô tương lai khi bảo trì. |

Các API danh sách cũ có giới hạn trang. Một số tab còn dùng danh sách rỗng khi API lỗi. Riêng lịch nhận kho mới hiển thị thông báo khi truy vấn check-ins thất bại. Không suy ra hiệu suất nhân viên từ số ca.

## Hồi quy

Dùng tài khoản Manager demo trên local. Chạy `npm test`, `npm run build` và `npx playwright test manager-overview.spec.js manager-profile.spec.js manager-unit-map.spec.js --workers=1` trong frontend. Kiểm tra thêm hai theme, thao tác bàn phím, các cỡ màn hình, mở chi tiết đơn và điều hướng. Không gửi yêu cầu giao người, đổi ô hay thanh toán. Cần thử riêng các tình huống nhiều cơ sở, dữ liệu lớn, trạng thái hiếm và các thao tác ghi trên dữ liệu thử nghiệm.

## Kết quả local

- 122/122 kiểm thử đơn vị frontend và 4/4 Playwright Chromium đạt với API local. Production build thành công. Vite còn cảnh báo import apiClient.js và Oxlint còn cảnh báo setState trong effect tải dữ liệu cũ ở ManagerDashboard.
- Sidebar Tổng quan có Số liệu, Cần xử lý, Chờ bàn giao. Đã thử từ tab Doanh thu về cảnh báo, mở đơn nếu có, chuyển Vận hành (5 mục), Nhân sự (2), Tài chính (3) và quay lại. Đã kiểm tra chiều rộng 360, 390, 820, 1024, 1280, 1440 px, hồ sơ, bản đồ 3D và chế độ dự phòng không WebGL.
- Còn một số nội dung chi tiết cũ chỉ có tiếng Việt. Chưa chạy bộ CI toàn repo hoặc thử thao tác ghi dữ liệu.

## Ba trang trong Tổng quan

- **Số liệu** tại `/manager/dashboard` hiển thị tối đa ba việc nổi bật, doanh thu tháng và các chỉ số tóm tắt. Các liên kết mở đúng trang xử lý. Giao diện dùng màu và phông chữ chung với Customer và Guest.
- **Cần xử lý** tại `/manager/dashboard/attention` có bốn bộ lọc cảnh báo. Chi tiết doanh thu và việc hôm nay mở từ Số liệu.
- **Chờ bàn giao** tại `/manager/dashboard/handovers` nhóm đơn theo ngày tăng dần. Bấm vào dòng để mở hộp chi tiết giữa màn hình, xem hàng gửi, phân công hoặc đổi ô. Không hiển thị biểu đồ, bộ lọc hay giá tiền.

Thứ tự hiển thị ưu tiên cảnh báo nghiêm trọng, việc chờ duyệt, phân công rồi đến cảnh báo sức chứa. API chưa có hạn duyệt chung cho các nhóm nên thứ tự này không phản ánh chính xác hạn xử lý gần nhất. Chỉ số 7 ngày gộp hợp đồng sắp hết hạn và lịch trả kho theo dữ liệu hiện có.

Ngày 15/12/2026 đã chạy lại build và kiểm thử Tổng quan, gồm điều hướng, thứ tự ngày nhận, mở và đóng hộp chi tiết trên điện thoại. Không thử lưu phân công hoặc đổi ô.

## #184 · FR-5-16 · 17/12/2026

- Tiêu chí đạt trên Chrome local với Manager. Nhân sự chỉ có Nhân viên & khách thuê. Tổng quan có Số liệu và Bảng việc. Đường dẫn /manager/shifts mở /manager/dashboard?tab=tasks, không gọi API lịch ca. Dashboard trả 200, GET shifts và shift-roster trả 404.
- Đã gỡ service, DTO, quyền shift:view và test nghiệp vụ chia ca. Giữ entity, ánh xạ SQL, quan hệ StaffTask.ShiftId và kiểm thử bảo vệ bản ghi cũ. Không chạy migration. Trước và sau khi khởi động lại API Release, số dòng và checksum của core.staff_shifts và core.shift_assignments không đổi.
- Node 152/152, Playwright manager-overview 4/4. Kiểm thử phân công và hủy trên UI dùng dữ liệu mô phỏng. Đã kiểm tra riêng điều hướng và GET bằng API local thật.
- .NET Release 101/104 trong nhóm Manager, Staff, capabilities, schema và Flow 1–2. Ba ca FacilityStaffServiceTests cũng đã lỗi ở lần chạy trước đợt dọn ca gồm ProcessCounterCashPayout_WithMoveOutRequestIdFallback_Succeeds, SubmitInspectionReport_WhenDamageExceedsDeposit_ZerosOutAgreementDepositBalance và LookupReservationsAndGetMoveOuts_FiltersByStaffFacilityAndBlocksCrossFacility.
- Chưa kiểm tra thủ công menu tiếng Anh. Không thao tác ghi lên hồ sơ ca cũ.
