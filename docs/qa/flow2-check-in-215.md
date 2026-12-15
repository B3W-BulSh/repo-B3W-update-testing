# Flow 2 · Mã Check-in · #215

Ngày kiểm tra 15/12/2026 trên nhánh codex/flow2-checkin-215. Phạm vi gồm FR-2-01, FR-2-03–05 và BR-RSV-04. Không thay đổi giá, phí, lịch sử bàn giao hay quyền phân công của Manager.

## Triển khai

Chạy database/Migration_CheckIn_Code.sql rồi database/Migration_CheckIn_Assignment_Time.sql trên database đích trước khi khởi động API mới. Script đầu thêm core.check_in_codes nếu chưa có, script sau cập nhật trigger kiểm tra nhân viên. Bản cài mới và scripts/sync-team-db.ps1 đã bao gồm bảng. Khi quay về ứng dụng cũ có thể giữ bảng trống. Không chạy reset để nâng cấp.

## Đối chiếu

| Điều kiện | Kiểm tra |
| --- | --- |
| Khách đã trả tiền, hợp đồng draft, đơn confirmed | GET /api/v1/rentals/my trả checkInReservationId. POST /api/customer/reservations/{id}/check-in-code cấp mã cho chủ đơn. Mã băm, hạn 5 phút. |
| Staff xác minh đúng đơn | POST /api/v1/staff/check-ins/verify-code trả tên, số định danh che và bằng chứng dùng trong form 15 phút. Thử ngoài giờ, trước ngày nhận, sai mã 5 lần, cấp lại, hết hạn và dùng lại. |
| Xác nhận tại quầy | POST /api/v1/staff/check-ins/confirm kiểm tra đối chiếu thủ công hoặc bằng chứng còn hiệu lực. Thử ngày nhận lúc 11h, khác giờ dự kiến. Kiểm tra trạng thái converted, active, occupied và PIN chỉ truy cập được sau khi nhận. |
| Không có điện thoại | Nhập tay, đối chiếu bản gốc. Sai giấy tờ phải bị chặn khi hồ sơ đã có số đăng ký. Thiếu số trên hồ sơ thì nhân viên tự chịu trách nhiệm đối chiếu. |

## Kết quả

- Trình duyệt Edge với tài khoản demo local và SQL Server thật. Xem 4 ô, 3 ô chờ có nút, ô đã nhận giữ PIN. A2 cấp mã thành công. A1 chuyển mã sang form Staff, xác minh thành công và nút hoàn tất bị khóa trước khi đối chiếu. Không hoàn tất bàn giao trên dữ liệu người dùng.
- Trước khi đồng bộ dev, backend Release đạt 696/696 kiểm thử ngoài nhóm Quarantine, gồm LiveSql. HTTP dùng database trong bộ nhớ và đồng hồ kiểm thử. BookingGoodsLiveSqlTests chạy cấp mã, xác minh, hoàn tất trên SQL Server riêng. Không chuyển tiền thật.
- Frontend build đạt, 141 test đạt. Oxlint trên 5 file JS/JSX có 6 cảnh báo React về Date.now và cập nhật state trong effect.
- Nên thử thêm khi hai máy đồng thời cấp lại mã và khi đổi người phụ trách trong lúc kiểm tra. Xem kiểm thử khách đến muộn tại [#211](assignment-211.md).
- Edge với API cấp mã và clipboard giả lập. Sao chép đúng mã, hiện thông báo có chuyển động, bấm lại tính lại 2 giây rồi tự ẩn.

## Kiểm tra sau khi đồng bộ dev tại bf76670

- SQL Server riêng được tạo bằng `scripts/sync-team-db.ps1 -Fresh`. Đã kiểm tra cài mới, đồng bộ lại, sao lưu và khôi phục qua `scripts/test-core-demo.ps1`. Thanh toán mô phỏng.
- Backend Release đạt 698/698 ngoài Quarantine, gồm 17 LiveSql. Các test dùng bộ nhớ vẫn chạy theo cấu hình của dự án. Frontend đạt 141/141, build và lint thành công. Còn 13 cảnh báo build backend và 205 cảnh báo lint frontend.
- Chạy riêng Quarantine đạt 1/6. Đổi PIN trả synced thay vì pending, tiền cọc sau nghiệm thu là -500000 thay vì 0, hai ca tra cứu trả kho và chi tiền mặt trả danh sách rỗng. Cum1E2ETests dừng ở webhook SePay với HTTP 401 trước bước check-in, khác HTTP 500 trong báo cáo cũ.
- Ca riêng trên Edge với API thật tại HN-CG kiểm tra [khách đến muộn](assignment-211.md). Khách dùng giao diện 390 × 844, sao chép mã và nhận thông báo, sau đó cấp lại mã. Staff thử mã cũ bị từ chối (422), mã mới trả hồ sơ. Phải xác nhận đối chiếu giấy tờ mới hoàn tất được. Sau khi tải lại, khách thấy PIN và nút lấy mã Check-in biến mất.
- Playwright trên Edge đạt 36/36 trong 3,9 phút khi chạy tuần tự trên database mới. Lần chạy song song trước đó có một ca đăng nhập Manager quá thời gian, chạy lại riêng đạt 2/2. Sau bộ test, DBCC CHECKDB và DBCC CHECKCONSTRAINTS không báo lỗi.
