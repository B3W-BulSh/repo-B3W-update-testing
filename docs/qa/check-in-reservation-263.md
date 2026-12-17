# #263 — Đối chiếu đơn khi nhận kho (17/12/2026)

## Tiêu chí và phạm vi

- FR-2-03. Kho của tôi hiển thị mã RSV, cơ sở và ô cùng mã Check-in. Mỗi đơn có mã riêng, một lần dùng, hiệu lực 5 phút, khóa sau 5 lần sai.
- FR-2-04. Form Staff nhắc đối chiếu mã RSV cạnh ô nhập. Sau kiểm tra quyền, phân công và giờ bàn giao, phân biệt chưa cấp, đã dùng, hết hạn và sai mã. Không tìm mã trên đơn khác.
- FR-2-05. Giữ bước đối chiếu giấy tờ và xác nhận bàn giao. Không thay đổi PIN, DB hoặc quyền truy cập.

## Kết quả

- .NET Debug, EF InMemory đạt 2/2. CheckInCode_SameCustomerSameDay_OnlyVerifiesTheMatchingReservation kiểm tra hai đơn cùng ngày của một khách, nhập nhầm đơn trước và sau khi cấp mã, xác minh thành công, dùng lại và hết hạn. EndToEnd_Flow1AndFlow2 kiểm tra thêm quyền, giờ, thay mã, khóa sau 5 lần và bàn giao.
- Playwright Chrome, E2E_APP_URL=http://localhost:5173 đạt 2/2. check-in-reservation và unit-action-motion dùng đăng nhập local, dữ liệu thuê và cấp mã giả lập. Host app.localhost chuyển về login trên cấu hình máy này.
- API local 51283 trả 200 cho danh sách thuê, 7/7 bản ghi có checkInReservationId đều có mã RSV. Không cấp hay tiêu thụ mã thật.

## Kiểm thử hai phiên Customer và Staff ngày 17/12/2026

Chrome tiếng Việt, hai phiên riêng đăng nhập qua API thật. Vite 5186, .NET 51284, SQL Server bản sao GoBoxQA263_1217. Không giả lập phản hồi. Trên bản sao, chuyển kỳ thuê đơn 01005 sang 17/12–17/01, xóa mã cũ của 01003 rồi thử ngoài giờ trước khi mở cửa từ 00:00. Khách lấy mã ở hai chi nhánh, Staff HCM mở đơn RSV-20261214-01003 (Gobox1-A2).

| Thao tác | Kết quả API và giao diện Staff |
|---|---|
| Thử trước 07:00 theo giờ gốc | 422 OutsideHours, hiện khung giờ 07:00–21:00 |
| Nhập mã RSV-20261215-01005 khi 01003 chưa cấp mã | 422 NotIssued, nhắc đúng RSV-20261214-01003 |
| Nhập mã 01005 sau khi 01003 đã cấp mã | 422 InvalidCode, chỉ 01003 tăng một lần sai |
| Nhập mã đúng của 01003 | 200, hiện Mã hợp lệ |
| Nhập lại mã vừa xác minh | 422 AlreadyUsed, yêu cầu lấy mã mới |
| Sai lần thứ 5 rồi nhập đúng mã đã khóa | Cả hai lần trả 429 Locked, hiện yêu cầu lấy mã mới |
| Lấy mã mới và đặt expires_at về quá khứ trong SQL thử nghiệm | 422 Expired, yêu cầu lấy mã mới |

Hai hợp đồng vẫn draft, checked_in_at trống. Không xác nhận bàn giao. Chưa thử giao diện tiếng Anh. Issue #263 còn mở.
