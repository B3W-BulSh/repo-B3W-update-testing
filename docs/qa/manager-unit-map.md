# Bản đồ ô kho Manager và Customer

Kiểm tra local ngày 14/12/2026 trên Chrome, API .NET và SQL Server GoBox.

## Hành vi cần giữ

| Phạm vi | Tiêu chí nghiệm thu | Kiểm thử |
| --- | --- | --- |
| Manager, /manager/units | Mở thẳng vào sơ đồ. Không tự chọn ô, không có bảng, bộ lọc, thanh tab hoặc cột chi tiết cố định. Bấm vào mô hình hoặc nhãn mới mở thông tin. Esc đóng và giữ nguyên góc nhìn. | manager-unit-map.spec.js |
| Customer, Kho của tôi → Vị trí kho | Cùng vị trí và mã mẫu với Manager cho 12 ô niêm yết. Chỉ đánh dấu ô thuộc hợp đồng. Không chuyển dữ liệu người thuê hoặc nhân viên khác vào bản đồ Customer. | CustomerLocationMapAndInvoicePeriodTests và kiểm tra hai tài khoản local |
| Mô hình | Dùng chung sáu ảnh STD/FRZ cỡ S, M, L với Kho của tôi. Ảnh cung cấp mặt cửa, hình khối, mái và cụm lạnh được dựng trong Three.js. Ảnh Manager tải lên hiển thị trong chi tiết của riêng ô. | unitLocationMap.test.js, rentalModelCode.test.js |
| Điều khiển | Kéo xoay ngang 360°, đổi góc cao, cuộn thu phóng, đặt lại góc nhìn. Thả sau khi kéo không mở ô. Khi thiếu WebGL2 dùng sơ đồ SVG 2.5D với bước xoay 90°. | manager-unit-map.spec.js |
| Người phụ trách | Chỉ khi đã check-in và còn phân bổ hiệu lực. Mặc định lấy nhân viên nhận đơn, dự phòng người bàn giao. Manager được chọn nhân viên hoạt động tại cơ sở hoặc trả về mặc định. Ghi đè chỉ áp dụng cho lượt phân bổ đó. Khi trả hoặc chuyển kho, lượt mới không kế thừa ghi đè. | CurrentRental_StaffOverrideBelongsToAllocationAndPreservesCheckIn |
| Chỉnh sửa | Đầu hộp chi tiết có thao tác bảo trì hoặc đổi người phụ trách theo trạng thái. Form đổi người chỉ gửi allocationId và responsibleEmployeeId. Form sửa ảnh và ghi chú lưu riêng. Trạng thái do hệ thống quản lý có biểu tượng khóa. Giá cả ô lấy từ biểu giá cơ sở theo loại, diện tích chỉ để xem. | FacilityManagerServiceTests, manager-unit-map.spec.js |

Cổng chung “Lối ra vào” nằm ở cạnh trái gần dãy giữa trong góc nhìn ban đầu. Cổng 3D có hai mũi tên ngược chiều. Khi xoay, nhãn đi theo cổng và không nhận thao tác chọn ô. Vị trí này dùng để định hướng trên sơ đồ minh họa.

## Đối chiếu [SRS](../SRS.md)

- SRS 1.6 dùng bản đồ chung trong FR-1-04, FR-5-02 và FR-5-04. Trang Manager chỉ mở chi tiết khi chọn ô. Các API tạo, xóa và lưu mặt bằng cũ vẫn tồn tại ngoài giao diện này.
- Sơ đồ lấy thứ tự mã ô rồi ID, không dùng tọa độ bản vẽ thực tế. Customer giữ điều kiện đúng 12 ô niêm yết, nếu sai số lượng sẽ báo thiếu dữ liệu. Manager hiển thị các ô niêm yết trước, sau đó là ô ẩn, tối đa 12 ô trên một sơ đồ.
- FR-5-03 cho phép chuyển giữa khả dụng và bảo trì khi ô không có phân bổ hiệu lực. Lý do vào bảo trì cần 10–500 ký tự và lưu lịch sử. Đọc lý do bằng cách bấm vào ô. Hệ thống quản lý trạng thái giữ chỗ và đang thuê.
- FR-5-19 mới chặn bảo trì khi có phân bổ hiệu lực và hiển thị ngày đặt tiếp theo nếu có. Chưa có danh sách để phân bổ lại toàn bộ đơn và yêu cầu chuyển kho tương lai.

## Triển khai

Máy đã có GoBox cần sao lưu trước khi áp dụng migration một lần rồi chạy API mới và frontend cùng phiên bản. Không cần reset. Bộ cài mới đã chứa thay đổi.

```powershell
sqlcmd -S localhost -E -b -d GoBox -i database/Migration_Unit_Responsibility.sql
```

Migration thêm khóa ngoại nullable `core.unit_allocations.responsible_employee_id` và mở rộng `core.unit_status_history.reason` lên 500 ký tự. Không ghi lại lịch sử bàn giao. Máy local đã sao lưu và áp dụng migration, giữ 24 ô.

## Kết quả và phạm vi

- 64/64 bài backend trong FacilityManagerServiceTests, CustomerLocationMapAndInvoicePeriodTests và ManagerRound2Tests. Đã thử gán người khác, từ chối sai cơ sở, trả về mặc định và kết thúc phân bổ bằng dữ liệu kiểm thử trong bộ nhớ.
- 122/122 bài frontend đạt. Build và lint thành công, còn cảnh báo. Playwright đạt 3/3 ca trong manager-profile.spec.js và manager-unit-map.spec.js, bao gồm chế độ thiếu WebGL2 giả lập.
- Trên GoBox 1, so trực tiếp 12 mã, ID, vị trí theo thứ tự và mẫu trên Manager và Customer. Đã thử xoay, phóng, định vị lại, đổi 3D/2.5D, theme sáng và tối, khung hình 390 px. Đã kiểm tra điều kiện bật nút xác nhận bảo trì mà không gửi.
- Cơ sở demo chỉ có một nhân viên phù hợp. Chưa thử ghi thay đổi người, ảnh hay trạng thái trên dữ liệu demo. Khi có môi trường thử riêng, dùng hai nhân viên cùng cơ sở để lưu, tải lại, chuyển ô, trả kho và xác nhận biên bản ban đầu không đổi. Thử thêm tải và gỡ ảnh, kiểm tra lịch sử bảo trì và thao tác chạm trên điện thoại thật.
