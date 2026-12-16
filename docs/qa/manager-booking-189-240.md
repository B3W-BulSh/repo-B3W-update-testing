# GoBox · Kiểm tra local ngày 17/12/2026

Nhánh codex/home-feedback, thay đổi chưa commit. Không giao dịch, không gửi thư hoặc tin nhắn tới khách thật.

## #189 · Manager

- FB12. Đã rà dashboard, bảng việc, bàn giao, nhân sự, ô kho, đơn, hỗ trợ, hợp đồng, phí và hoàn tiền. Các dịch vụ Manager dùng /api/v1/manager, giữ route cũ để tương thích. GET và POST /api/v1/manager/tickets/{ticketId}/messages có trong Swagger local. Manager gửi qua quyền quản lý cơ sở. Đã bỏ thông tin liên hệ, địa chỉ, giờ, tầng và kích thước mẫu khi thiếu dữ liệu hợp đồng. Ảnh mô hình thay thế trong chi tiết ô là hình minh họa.
- FB13. Menu mở bằng nhấn, giữ trạng thái khi đi qua khoảng trống, đóng khi chọn, nhấn Escape hoặc nhấn ra ngoài. Dùng font hệ thống cho Manager. Nhãn dùng từ điển src/locales. Tên riêng và nội dung nhập không dịch. Một số hộp thoại dùng cặp nhãn động VI/EN.
- FB14–16. Bảng việc liệt kê nhận kho chưa giao. Bảng việc và Đơn đặt kho dùng cùng hộp thoại. Chọn ô thay thế qua bản đồ 3D, giới hạn ô trống cùng loại. Sau khi giao thành công thì làm mới và ẩn việc chưa phân công.
- Chrome, tài khoản Manager local. Chuyển VI → EN, tải lại, đi qua 14 màn hình và tab, chuyển lại VI. Không phát hiện lỗi HTTP từ lượt kiểm tra. Không kiểm hết trường hợp dữ liệu và thao tác ghi ở mỗi trang.

## #240 · Đặt kho và hỗ trợ

- FB11, FB13. Giữ máy in theo duyệt lại. Đồng bộ font với khu vực khách hàng, bảng thông tin và màu chữ ở bước thanh toán.
- FB28. Khi backend xác nhận đã trả tiền, tra hợp đồng theo ID đơn hoặc mã đơn khi thiếu ID. Nếu chưa đồng bộ, thử lại có giới hạn và cho tải lại. Không lấy hợp đồng đầu danh sách. Dùng email xác nhận sẵn có, không gửi lần hai.
- FB29, FB30. Trích dẫn mô tả và đặt trao đổi bên trái trên màn hình rộng. Khách có thể trả lời. Manager tách ghi chú với phản hồi khách. Giới hạn 255 ký tự theo cột dữ liệu. Chỉ lấy tin công khai cho khách.
- Playwright dùng dữ liệu giả lập cho thanh toán và trao đổi. Kết quả thử thêm với API và SQL ở phần dưới.

## Kết quả

- Frontend build thành công, lint exit 0 còn cảnh báo, 152/152 unit test.
- Chromium 4/4 manager-overview và 4/4 manager-language-support. Chạy lại nhóm sau khi chuyển POST sang Manager. Biên nhận thử ở 375px.
- Backend build thành công. 156/157 test chọn lọc thuộc FacilityManagerServiceTests, ManagerReservationListTests, ManagerRound2Tests, CustomerSupportTicketServiceTests, CustomerRentalServiceTests và CheckInAppointmentTests. Test quản lý gửi tin kiểm tra đúng quyền, giới hạn độ dài, tin riêng, công khai và khóa phiếu đã đóng.
- Lỗi cũ đã có trên HEAD. CustomerRentalServiceTests.cs dòng 965 yêu cầu pending, CustomerRentalService.ChangePinAsync trả synced. Chưa thay đổi quy tắc PIN.
- #241. Đã thử chuyển ô thực tế trên tài khoản khách có bốn ô cùng cơ sở ở 1440px và 390px. Trên điện thoại danh sách cuộn ngang trong khung. #184 và #263 xem manager-dashboard-ui.md và check-in-reservation-263.md.

## #240 · Kiểm thử trực tiếp ngày 17/12/2026

Chrome, API Development 51284, bản sao SQL GoBoxQA240_1217. Không chặn hay thay phản hồi API. SMTP tắt. Không chuyển tiền thật, chưa kiểm tra webhook ngân hàng hoặc nhận email.

- Đặt kho thường vừa tại Thủ Đức qua UI. Trước thanh toán chưa có hợp đồng trên biên nhận. Dùng nút SePay Dev để tạo sự kiện thanh toán 6.000 đồng. SQL xác nhận RSV-20261216-01011 confirmed, payment succeeded, invoice paid. Bước 3 hiện AGR-HCM-TD-20261216-0011, Gobox1-B1, 17/12/2026 – 17/01/2027, tiền thuê mỗi tháng 2.500 đồng, cọc 2.500 đồng. Hợp đồng draft chờ bàn giao.
- Khôi phục dữ liệu phiên QR từ hai đơn cũ. Trước sửa, bộ đếm về 0 hủy xử lý kết quả succeeded và hiện hết hạn. Sau sửa, trang chờ API trước khi kết luận. Đơn 01008 hiện đúng hợp đồng 0008, ô Gobox2-A2. Đơn 01005 hiện đúng hợp đồng 0005, ô Gobox2-B2. Đã thêm ca hồi quy cho phiên hết hạn.
- Hai phiên Customer và Facility Manager trên cùng phiếu TCK-20261216-57154D. Tạo phiếu HTTP 201. Khách gửi, quản lý thêm ghi chú riêng và trả lời công khai, khách gửi lại. Bốn lần gửi HTTP 200, SQL lưu ba tin công khai và một ghi chú nội bộ. API và giao diện khách chỉ hiện ba tin công khai. Hai phía tự cập nhật sau tối đa khoảng 15 giây trong lần thử.
- Đối chiếu GoBox chính không có mã đơn và phiếu thử. Chạy lại manager-language-support đạt 5/5, npm test đạt 152/152, build thành công. Ảnh local trong .local/240-new.png, .local/240-customer.png và .local/240-manager.png.
