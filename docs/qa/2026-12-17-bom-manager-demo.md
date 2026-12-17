# Demo BOM và Bảng việc của quản lý cơ sở

Mốc đối chiếu ngày 17/12/2026 là dev tại 9111bd7 sau PR #246. Tài liệu này phân biệt chức năng đã có với tiêu chí đang kiểm tra. Các mã FR tham chiếu [SRS](../SRS.md).

## Flow 4 trên dev

| Nội dung | Có thể trình bày | Lưu ý khi demo |
|---|---|---|
| Khung giá và giá thuê (FR-4-03, FR-4-14, FR-5-05) | BOM thay đổi khung giá và giá thuê theo ngày hiệu lực. Admin xem toàn hệ thống, FM xem cơ sở phụ trách. | Chọn ngày không xung đột với đơn đã đặt theo giá cũ. |
| Bảo toàn giá (FR-4-04) | So sánh giá đã lưu trên đơn cũ với báo giá mới. Hệ thống xét ngày bắt đầu thuê cho đơn mới và giá đang hiệu lực khi tạo yêu cầu gia hạn. | Không sửa hóa đơn đã lập. Bảy ca kiểm thử backend về giá cũ và gia hạn đã đạt trên bản có cùng nội dung với dev. |
| Voucher (FR-4-09, #250) | Chỉ BOM tạo và đổi trạng thái. Ba điều kiện gồm cơ sở, loại kho và số tháng tối thiểu. | Trên dev, danh sách còn thiếu chi tiết điều kiện, thời hạn, số lượt dùng và thông báo lỗi theo trường. |
| Biểu phí (FR-4-08, #276) | API giới hạn quyền ghi cho BOM. Phí trễ hạn là 150% tiền thuê ngày từ ngày quá hạn đầu tiên. | Khối giao diện biểu phí bị ẩn trong ManagerPricing.jsx. Không trình diễn thao tác lưu trên giao diện này khi chưa kiểm chứng. |

### Kịch bản kiểm tra voucher

1. Kiểm tra hai cơ sở còn trống cùng loại kho trong kỳ định đặt. Dữ liệu local ngày 17/12 có kho thường vừa (STD-M) ở cả hai cơ sở. Cần kiểm tra lại sau khi nạp dữ liệu mẫu.
2. BOM chọn Hà Nội, tạo mã mới giảm 10% cho STD-M, tối thiểu 3 tháng. Chọn khoảng hiệu lực bao gồm hôm nay.
3. Khách thử ở Thủ Đức trong 3 tháng, rồi tại Hà Nội trong 1 tháng. Cả hai báo giá phải từ chối mã.
4. Tại Hà Nội, chọn STD-M trong 3 tháng. Kiểm tra mã được áp dụng và tiền giảm trên báo giá. Tạm ngưng mã rồi yêu cầu báo giá mới để kiểm tra mã không còn hiệu lực.

## Bảng việc FM (FR-5-09, FR-5-10, FR-5-14)

Trên dev, bảng tổng hợp việc chưa xong đến hạn hôm nay và việc tồn. FM có thể giao nhận kho trực tiếp. Khi có lịch nghiệm thu, yêu cầu trả kho chuyển sang nhóm kiểm tra.

Tiêu chí bổ sung cho #271 gồm lọc chưa phân công trên mọi loại việc, giữ bộ lọc ngày và trạng thái, mở đúng hồ sơ theo mã hợp đồng trong cơ sở đang chọn. Nếu hồ sơ không còn khả dụng, trang phải thông báo thay vì mở hồ sơ khác.
