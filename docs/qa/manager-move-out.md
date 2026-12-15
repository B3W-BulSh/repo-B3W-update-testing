# Hết hạn & trả kho · Manager

## Phạm vi

- FR-5-08 và FR-6-01…04. Tách hợp đồng sắp hết hạn trong dữ liệu 14 ngày khỏi yêu cầu trả kho. Ngày theo Asia/Ho_Chi_Minh. Quá hạn có bộ lọc riêng trong Tất cả. Không suy diễn trạng thái gia hạn.
- FR-3-10…15 và BR-OPS-02. Hiển thị các giai đoạn theo API, không dựng thời điểm lịch sử. Giao hoặc đổi nhân viên theo điều kiện cũ. Chuyển sang màn hình hoàn cọc để xử lý. Số tiền 0 và giá trị chưa có phải khác nhau.
- Giữ nguyên API expiring-cases và assign-inspection. Nếu chưa có yêu cầu trả, backend có thể tạo lịch theo hạn hợp đồng khi phân công nên có cảnh báo trước khi gửi.

## Kiểm tra

- Chrome local Gobox 1 hiện danh sách trống và thời điểm cập nhật. Chưa có hồ sơ thật để thử nghiệm thu.
- Mô phỏng 8 hồ sơ bằng Playwright. Năm tab lần lượt 8/1/1/1/4, một trường hợp quá hạn chỉ ở Tất cả. Đã thử tìm mã ô, lọc hôm nay, đổi nhân viên, cảnh báo khi chưa yêu cầu trả, liên kết hoàn cọc và số tiền hoàn 0 đồng. POST phân công đã chặn tại trình duyệt, kiểm tra employeeId và notes, không ghi DB.
- Popup và danh sách không tràn ngang ở 1280, 820, 375 và 320 px. Build đạt. 12/12 bài kiểm thử thuộc managerMoveOut, managerReservations, managerTransfers đạt.
- Cần thử thêm dữ liệu thật, giao diện tối, tiếng Anh và bước nghiệm thu thực tế. API có thể tính cả yêu cầu trả đã hủy và suy ra refunded từ hợp đồng completed. Chưa thay đổi logic đó. API này thiếu trạng thái và lịch sử gia hạn, ảnh nghiệm thu.
