# Cập nhật GoBox ngày 13/12/2026

## Voucher và thanh toán

- Thêm thẻ Voucher của tôi trên Dashboard và đường dẫn từ menu tài khoản tới `/customer/vouchers`. Khách có thể xem trạng thái, chọn Áp dụng ngay, chọn kho rồi nhận báo giá với mã đã điền theo tài khoản.
- Thêm `GET /api/v1/customer/vouchers` cho vai trò Customer. API trả hai chiến dịch mẫu và phân biệt mã khả dụng, đang giữ, đã dùng, hết lượt và hết hạn.
- Với hai chiến dịch này, tính ưu đãi một lần trên tổng thanh toán đầu tiên gồm tiền thuê tháng đầu, cọc, phí đặt chỗ và thuế. Nếu API từ chối mã khi chuyển sang báo giá, hiện lỗi và lấy lại báo giá gốc. Bổ sung kiểm thử mã hết hạn, mức giảm và cách tính của mã thông thường.

## Chuẩn bị dữ liệu demo

Hai script chạy thủ công trên cơ sở dữ liệu local. Không đưa vào quy trình triển khai production.

1. Sau khi có danh mục V2 và bảng giá cơ sở, chạy `database/Local_Demo_Pricing.sql` để thiết lập số tiền thanh toán lần đầu trước ưu đãi cho cả kho thường và kho lạnh. Các mức S, M, L lần lượt là 5.000, 6.000 và 7.000 đồng khi VAT bằng 0. Đây là số tiền đầu kỳ, không phải đơn giá thuê tháng.
2. Chạy `database/Local_Customer_Vouchers.sql` để thêm CHAOMUNG giảm 10% và CHIENTHANG đã hết hạn. Mỗi mã giới hạn một lần mỗi khách. Chạy lại không đặt lại thời hạn hoặc lịch sử sử dụng.

## Kho của tôi và hỗ trợ

- Đặt biên bản bàn giao phía trên navbar, giới hạn khung theo màn hình và cho cuộn phần nội dung riêng. Giữ nút đóng trên và dưới, phím Escape và chức năng in.
- Thêm viền chuyển động cho nhãn loại kho, bông tuyết chỉ hiện ở kho lạnh. Tôn trọng cài đặt giảm chuyển động.
- Đồng bộ giao diện hỗ trợ, cơ sở theo hợp đồng đang chọn, nhóm trạng thái và ngày giờ theo ngôn ngữ. Loại hợp đồng đã kết thúc. Làm rõ quyền kiểm tra kho bằng chìa khóa tổng khi khách vắng mặt và bỏ chọn khi đổi kho.
- Chặn gửi khi ảnh đang tải. Chỉ hiện form đánh giá khi phiếu đủ điều kiện theo backend.

## Trang chủ và footer

- Đồng bộ tiêu đề lớn ở độ đậm 700, cập nhật tiêu đề danh mục đồ lưu trữ bằng tiếng Việt và tiếng Anh.
- Bổ sung logo Trường Đại học FPT dưới GoBox. Thêm biểu tượng gọi điện, email, Facebook và giờ hỗ trợ, có hiệu ứng khi trỏ chuột hoặc dùng bàn phím. Liên kết Facebook trỏ tới tài khoản zaris.01 theo yêu cầu.

## Đăng nhập và đăng ký

- Dùng chung cách trình bày menu ngôn ngữ với Home. Tách mỗi ngôn ngữ thành một dòng có cờ và dấu chọn. Nút “← Quay lại” (Back) ở bên trái luôn dẫn về /home. Căn giữa logo GoBox, giữ bộ chọn ngôn ngữ bên phải và hiển thị nhãn nút cả trên điện thoại.
- Dùng chung bốn biểu tượng liên hệ và hiệu ứng của footer, giữ đường dẫn Bảng giá và Trung tâm trợ giúp. Không thay đổi xác thực hay OTP.
- Đã kiểm tra đổi ngôn ngữ, đường dẫn về Home và bố cục ở chiều rộng 320, 375, 376, 390 và 1280 px.

## Điểm cần kiểm tra khi review

- Thử tài khoản chưa dùng mã với kho S. Đối chiếu 5.000 đồng trước giảm và 4.500 đồng sau giảm trên báo giá và QR. Thử gỡ mã và kiểm tra không thể áp dụng CHIENTHANG. Chưa xác minh chuyển tiền thật.
- Mở biên bản trên màn hình hẹp, cuộn và đóng. Từ Báo sự cố kỹ thuật, đối chiếu mã kho trên form và kiểm tra phiếu đang chờ chưa cho đánh giá. Đã kiểm tra danh sách và chi tiết bằng API local, mô phỏng thao tác tạo phiếu để không ghi dữ liệu thật.
- Kiểm tra Home ở hai ngôn ngữ và footer trên nền sáng, tối. Kết quả CI theo commit được ghi tại PR #144.
