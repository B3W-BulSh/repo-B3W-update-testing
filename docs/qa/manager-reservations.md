# Đơn đặt kho của Manager · 15/12/2026

## Tiêu chí nghiệm thu

- FR-5-17 — Tra cứu đơn trong cơ sở được cấp quyền, tìm theo mã hoặc khách, lọc trạng thái và khoảng ngày nhận kho, mở chi tiết và giữ bộ lọc khi đóng.
- FR-5-07 — Từ đơn đã xác nhận, mở đúng đơn ở Chờ bàn giao. Chỉ thực hiện phân công và đổi ô tại đó.
- Tách trạng thái đặt kho khỏi thanh toán. Chỉ hiển thị hóa đơn gần nhất do API danh sách cung cấp.

## Kiểm tra trên Chrome với API local Gobox 1

| Thao tác | Kết quả |
|---|---|
| Mở danh sách ở 1440px và 390px | 3 đơn, bảng trên desktop và bố cục hai cột trên điện thoại |
| Lọc 15–17/12/2026, thêm Không đến, xóa lọc | 2, 0, 3 đơn |
| Tìm RSV-20261214-01001, mở rồi đóng bằng Escape | Còn 1 đơn, giữ truy vấn |
| Mở hợp đồng của đơn đã nhận kho | Đúng hợp đồng, không có nút bàn giao |
| Mở bàn giao từ RSV-20261214-01003 | Popup bàn giao đúng mã đơn |
| Kiểm tra lịch ở 375px | Hiện đủ bảy ngày, không tràn ngang |

Build frontend thành công. Lệnh `node --test src/domain/usecases/managerReservations.test.js` đạt 5/5 với dữ liệu kiểm thử, gồm đối chiếu chín mã lọc, nhãn trạng thái, hạn giữ, thanh toán và khoảng ngày.

## Cần kiểm tra thêm

Dữ liệu local chỉ có confirmed và converted. Kiểm tra các trạng thái khác với đơn thực, dữ liệu trên 20 đơn để chuyển trang, chế độ tối và tiếng Anh. Chưa thử ghi thay đổi phân công hay đổi ô. Không thay đổi API và nghiệp vụ.
