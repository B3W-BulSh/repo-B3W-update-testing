# Tổng kết giao diện khách hàng GoBox ngày 12–13/12/2026

Người thực hiện **zaris0406** · Nhánh `codex/booking-pc-review` · Đích `dev`

## Trang chủ khách hàng

- Dùng ảnh kho ban đêm phủ toàn màn hình. Navbar hòa vào nền ảnh, trở lại nền sáng và chữ tối khi rê chuột, dùng bàn phím hoặc mở menu.
- Đặt avatar tròn, lời chào “Chào khách quý” và tên khách ở góc trên bên trái. Tên dùng Manrope với hiệu ứng đổi độ đậm từng chữ.
- Cho chọn ảnh Mũ đỏ hoặc Chân dung. Dashboard và navbar cập nhật cùng lúc, dùng Mũ đỏ khi thiếu ảnh hoặc tải lỗi. Lựa chọn lưu theo tài khoản trên trình duyệt hiện tại.
- Xếp dọc hai thẻ “Đang thuê” và “Thông báo kho” dưới tên. Mở thẻ để quản lý kho, thuê thêm hoặc đi đến Hoàn cọc và trả kho. Giữ nhắc việc về hóa đơn và hợp đồng sắp hết hạn.
- Dùng cửa cuốn trong ảnh làm lối vào Kho của tôi, có hiệu ứng mở cửa. Khách chưa thuê được dẫn đến trang thuê kho.

## Đặt kho và báo giá

- Đưa nút điều hướng lên cạnh thanh tiến trình, bỏ tiêu đề lặp. Gom thông tin kho, thời hạn và hàng dự kiến gửi vào khung máy tính có bàn phím và hiệu ứng gõ chữ.
- Sau khi xác nhận thông tin, hiển thị tiến trình rồi bảng giá, tổng hợp đồng và số tiền thanh toán lần đầu. Có thể quay lại kiểm tra thông tin hoặc báo giá trước khi thanh toán.
- Đặt ô áp dụng và xóa mã giảm giá trong phần thanh toán lần đầu. Khi mã bị từ chối, hiển thị lỗi tại ô nhập và giữ báo giá gần nhất. Liên quan đến issue #73.
- Nút “Hoàn tất” mở bước chọn phương thức. Nút “Thanh toán” chỉ hiển thị tên hành động.

## Thanh toán QR và xác nhận

- Hiển thị mã QR, số tiền và thông tin chuyển khoản trên phiếu in có hiệu ứng máy in. Tách hướng dẫn và nhóm thao tác khỏi phiếu.
- Màn hình thành công phân biệt thanh toán với bàn giao kho, nhắc mang CCCD và email xác nhận, cung cấp đường dẫn đến hóa đơn và kho.
- Cập nhật fixture Playwright để đi qua các bước mới và đọc số tiền từ báo giá.

## Kiểm tra và phạm vi

- Frontend đạt 92/92 kiểm thử bằng `npm test`. `npm run build` thành công. `npm run lint` trả mã 0, còn cảnh báo.
- Kiểm tra dashboard bằng Playwright với dữ liệu mô phỏng ở chiều rộng 390 và 1366 px. Đã kiểm tra navbar, mở thẻ, hiệu ứng cửa kho, đổi avatar và tải lại trang.
- Cần chạy lại toàn bộ E2E đặt kho với backend, bao gồm mã sai, áp dụng và xóa mã, đối chiếu số tiền trên QR và xác nhận thanh toán ở môi trường thử nghiệm.
- Không thay đổi backend, cơ sở dữ liệu hay cấu hình SePay. Không thực hiện giao dịch ngân hàng thật.

## Cập nhật thêm ngày 13/12/2026

- **Thuê ô kho** (`/storage`) — thêm nền mờ, bỏ dòng giải thích giá và bộ lọc ngày bắt đầu. Gộp tìm kiếm vào ô địa chỉ, chuyển loại kho vào bộ lọc. Chọn là lọc ngay, dùng nút Đặt lại để xóa bộ lọc.
- **Kho của tôi** (`/customer/my-units`) — thay nền, phân biệt sáu hình kho thường và kho lạnh theo cỡ S/M/L. Bỏ nhãn mã kho trùng trên hình. Bổ sung hai kiểm thử chọn hình theo dữ liệu hợp đồng.
- **Mở kho** (`/customer/storage-pass`) — hiển thị PIN thành sáu ô, hỗ trợ dán, sửa từng số, ẩn/hiện và phản hồi khi xác thực. Chế độ `?previewUnit=<agreementId>` trên trang Kho của tôi chỉ lọc dữ liệu đã có trong môi trường dev, không xóa hợp đồng hay cấp quyền mở kho.
- **Thanh điều hướng** — gạch chân trượt giữa các tab, tôn trọng cài đặt giảm chuyển động.
- **Hồ sơ khách hàng** (`/account/profile`) — căn giữa trên nền kho đêm, thêm đường về dashboard và dùng chung bộ ảnh Mũ đỏ, Chân dung với dashboard. Giữ giao diện riêng cho nhân viên.
- **Hoàn cọc và trả kho** (`/customer/returns`) — giữ riêng biểu mẫu nhập tài khoản ở đầu trang. Gom khoản hoàn theo trạng thái, hiển thị số lượng, mã kho hoặc hợp đồng, cơ sở và số tiền. Tách khoản chờ nhận tại quầy khỏi khoản chờ chuyển khoản.

### Kiểm tra bản cập nhật

- Frontend đạt 94/94 kiểm thử. Lint trả mã 0, còn cảnh báo. Build thành công.
- Playwright với dữ liệu mô phỏng ở 390 và 1366 px cho navbar, chọn avatar và nhóm hoàn cọc. Kiểm tra thêm trang hoàn cọc ở 320 px và trường hợp thiếu thông tin ngân hàng.
- Khi review, thử lọc và đặt lại danh sách kho, chuyển giữa các loại kho, kiểm tra nhập PIN trên tài khoản thử nghiệm. Đối chiếu avatar ở hồ sơ, navbar và dashboard. Kiểm tra các nhóm hoàn cọc khi có nhiều hợp đồng.
- Chưa kiểm thử đầu cuối với backend thật trong đợt cập nhật này. Không thay đổi API, dữ liệu hay cấu hình CI.
