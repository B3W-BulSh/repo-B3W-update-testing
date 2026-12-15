# Kiểm thử Support Inbox của Manager

Đối chiếu [SRS Flow 7](../SRS.md) FR-7-02 đến FR-7-06 và FR-7-09 đến FR-7-11. Các câu hỏi nghiệp vụ được gom tại [issue #207](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/207).

- Local /manager/tickets với tài khoản FM. Đăng nhập, tải danh sách trống, mở form tạo, kiểm tra danh sách hợp đồng và nhân viên của cơ sở. Form hiện yêu cầu liên kết hợp đồng để tránh chọn nhầm khách.
- Playwright trên Chrome với 5 yêu cầu giả lập. Kiểm tra hai cột ở 1440 px, mở và quay về danh sách ở 390 px, tìm khách không dấu, tách riêng hai bản nháp và kiểm tra cờ isInternal trong dữ liệu gửi.
- Chặn các API ghi bằng phản hồi mô phỏng. Kiểm tra tạo yêu cầu có customerId, phân công, duyệt phụ phí, chỉ đọc sau xử lý và nút đóng. Chưa kiểm tra việc lưu xuống DB, quyền gửi thực tế hay thông báo đến khách.
- Mở hộp thoại chuyển kho với trạng thái severe_need_relocation, kiểm tra ảnh và mã của hai ô, thoát bằng Escape. Chưa thực hiện đổi ô, hủy hoặc hoàn tiền.
- npm run build thành công. Node test của Manager đạt 16/16, gồm các trường hợp phân trang, tìm kiếm, ưu tiên, trạng thái kết thúc và chuyển ô.
