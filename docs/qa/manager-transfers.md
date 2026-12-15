# Chuyển ô kho · Manager

## Phạm vi và tiêu chí nghiệm thu

FR-3-08, FR-3-09 và UC-28. Trang dùng danh sách chuyển kho, danh sách ô và quyết định hiện có. Không đổi điều kiện nghiệp vụ. Manager xem được ô nguồn và đích, ngày trả và nhận, chênh lệch tiền thuê và cọc. Không dùng totalPaidAmount để suy luận thanh toán. Không mô phỏng lịch sử bàn giao.

## Kết quả

- API local Gobox 1 trả danh sách trống. Chrome hiển thị 0 yêu cầu, bộ lọc và thời điểm cập nhật.
- Playwright trên Chrome với dữ liệu chặn ở trình duyệt gồm 10 yêu cầu, một cho mỗi trạng thái. Đếm nhóm 10/1/5/4, lọc từng trạng thái, tìm mã, lọc chuyển đến, ẩn xét duyệt khi chuyển đến, mở chi tiết, chọn ô đích, kiểm tra mã ô cập nhật và đóng bằng Escape đều đạt.
- Kiểm tra payload duyệt có targetUnitId và reviewNotes, từ chối có xác nhận. Chặn PUT, không ghi quyết định thật.
- Không tràn ngang trang hoặc dialog khi thử chiều rộng 1280, 820, 375, 320 px.
- Build thành công. 9/9 test của managerTransfers và managerReservations đạt.

## Giới hạn cần kiểm tra tiếp

- Sidebar đếm pending, pending_payment và paid theo context cũ. Chờ duyệt chỉ đếm pending. Các nút xét duyệt giữ điều kiện cũ.
- Hướng chuyển dựa vào mã ô nguồn trong danh sách cơ sở. Nếu thiếu mã hoặc danh sách không đầy đủ, có thể phân loại sai. Cần xác nhận với hai cơ sở thật.
- Kiểm thử tích hợp riêng các luồng quyền liên cơ sở, chọn ô theo thời gian, thanh toán, duyệt và xác nhận bàn giao của Staff. Chưa xác nhận BR-TRF-03 qua thao tác ghi.
- Kiểm tra thủ công giao diện tối, tiếng Anh và thông báo khi phát sinh yêu cầu mới.
