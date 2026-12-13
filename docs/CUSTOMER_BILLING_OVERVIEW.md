# Thanh toán và trả kho

Trang chính `/customer/billing` dùng chung thanh điều hướng với tab `/customer/billing?tab=returns`. Liên kết cũ `/customer/returns` chuyển sang tab thứ hai. Dashboard dùng cùng số dư với trang thanh toán.

## Backend

Bổ sung `GET /api/v1/payments/my-overview` cho vai trò Customer. Controller lấy mã khách hàng từ token. Endpoint chỉ đọc và không nhận mã khách từ trình duyệt.

- `PaymentsV1Controller.GetOverview` gọi `ICustomerPaymentService.GetBillingOverviewAsync`.
- `CustomerPaymentService.GetBillingOverviewAsync` kết hợp lịch sử, số dư hóa đơn, các khoản hoàn, chi tiết hóa đơn và đối soát khi trả kho.
- `PaymentDtos.cs` bổ sung BillingOverview, BillingRefund, BillingLine và BillingDeduction. Không trả về lý do hoàn dạng thô vì trường này có thể chứa dữ liệu ngân hàng.
- `CustomerReservationAndPaymentTests.cs` kiểm tra số thu từng phần, đối soát nội bộ, hoàn tiền và phạm vi khách hàng.

Không cần migration, seed, thay đổi webhook, cấu hình SePay hoặc thay đổi bảng giá. Triển khai backend trước frontend. Bản frontend mới cần API này trên trang thanh toán và dashboard. Hai API lịch sử và hóa đơn chưa thanh toán cũ vẫn còn.

## Cách đọc số liệu

- Đã thanh toán là tổng tiền thu thành công trước hoàn tiền. Mỗi payment thật được tính một lần, kể cả khi một hóa đơn có nhiều lần trả. Loại giao dịch đối soát cọc nội bộ, các yêu cầu gia hạn tổng hợp và các khoản chờ đối chiếu.
- Đã hoàn và chờ hoàn là hai nhóm trạng thái của refund. Khoản bị từ chối không tính vào hai nhóm.
- Cần thanh toán được frontend tính từ số dư hóa đơn còn hiệu lực và yêu cầu gia hạn chưa có hóa đơn còn thời gian giữ chỗ. Ẩn nút trả tiền cho khoản đang đối chiếu. Các dòng phí khi trả kho thể hiện thiệt hại và tiền cọc bù nợ thuê, không cộng trực tiếp vào tiền đã thu hoặc số dư phải trả.
- Số liệu trên thẻ tính cho toàn bộ lịch sử. Lọc ngày theo giờ Việt Nam. API hiện tải toàn bộ lịch sử của một khách và phân trang tại trình duyệt.
- Nút trả tiền mở checkout hiện hữu. Hóa đơn dùng invoiceId, gia hạn chưa có hóa đơn dùng renewalId. Không thay đổi API tạo checkout, mã QR, webhook xác nhận, đặt kho, check-in, thao tác trả kho hoặc chi hoàn tiền.

## Kiểm tra local

Frontend kiểm tra thẻ lọc, biên lai, tab trả kho và nội dung request checkout với phản hồi mô phỏng. Không chuyển tiền thật. Bài kiểm thử tích hợp Cum1_FullFlow gọi webhook bị HTTP 401 ở môi trường local nên chưa xác nhận trọn vòng thanh toán qua webhook. Bài này có thể tạo tài khoản và giữ chỗ trong DB đang cấu hình. Nên chạy trên DB test riêng.
