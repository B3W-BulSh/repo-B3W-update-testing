# Demo BOM và Bảng việc của quản lý cơ sở

Mốc đối chiếu ngày 17/12/2026 là dev tại 9111bd7 sau PR #246. Tài liệu này phân biệt chức năng đã có với tiêu chí đang kiểm tra. Các mã FR tham chiếu [SRS](../SRS.md).

## Chốt nội dung cho slide ngày 18/12/2026

**BOM quản lý vận hành kinh doanh trên toàn hệ thống.** FM điều phối một cơ sở. Admin quản lý tài khoản, phân quyền và theo dõi nhật ký. Trong Flow 4, BOM quyết định chính sách và theo dõi kết quả kinh doanh của các cơ sở.

- **Quyền đã chốt theo SRS 1.11** — chỉ BOM sửa khung giá, giá từng cơ sở, biểu phí, voucher và phiên bản chính sách thuê. Admin chỉ xem chính sách thuê. Trên dev, Admin vẫn có thể gửi yêu cầu tạo và kích hoạt phiên bản. Cần sửa giao diện và phân quyền API sau PR tài liệu.
- **Báo cáo** — tiền cọc đang giữ không tính vào doanh thu. Tỷ lệ lấp đầy trên dashboard bằng số ô đang thuê chia cho số ô sau khi loại ô bảo trì và ngừng phục vụ. Tỷ lệ gia hạn hiện chưa lọc theo kỳ. CSV hiện chỉ xuất bảng cơ sở.
- **Bồi thường** — giữ yêu cầu trừ khoản thực chi khi tính doanh thu ròng. Bản demo chưa có sổ chi bồi thường riêng nên chưa trừ khoản này. Không dùng số hoàn tiền của hợp đồng làm bằng chứng đã bồi thường.
- **Ba màn hình cần phân biệt** — có thể tạo và sửa loại ô ở `/ops/unit-types`. Mục `/ops/delinquent` có thao tác miễn phí trễ hạn theo hồ sơ, cần lý do 5–400 ký tự. Mục `/ops/compensation` chỉ xem dữ liệu suy ra từ yêu cầu hỗ trợ và khoản hoàn. Không trình bày là quy trình duyệt và chi tiền hoàn chỉnh.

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

## Kiểm chứng và giới hạn ngày 18/12/2026

- Đối chiếu đủ 16 yêu cầu FR-4-01 đến FR-4-16. Có 108 ca backend đạt trong sáu lớp kiểm thử đã chọn về voucher, doanh thu, nghiệp vụ BOM, bảo hiểm và biểu giá. Con số này không phải tổng số test case của Flow 4.
- Trên SQL thử nghiệm riêng, tài khoản BOM gọi sáu API đọc thành công (HTTP 200) gồm loại ô, danh sách quá hạn, bồi thường, chính sách, tổng quan và biểu phí. Danh sách quá hạn và bồi thường lúc kiểm tra rỗng. Chưa thử miễn phí hoặc chi tiền thật.
- Với Admin, gửi dữ liệu rỗng để tạo chính sách trả về 422 do kiểm tra dữ liệu, trong khi cập nhật biểu phí trả về 403. Sau khi sửa phân quyền, cần kiểm tra cả tạo và kích hoạt chính sách bằng tài khoản chỉ có quyền Admin.
- #276 còn mở. Trên API QA, tạo biểu phí với `id: 0` bị từ chối vì ID phải dương. Khi bỏ ID, thử phí trễ hạn 125% nhận `Operations.InvalidRequest`. Form cần dùng đúng loại phí, cách tính, điều kiện JSON và thông báo song ngữ. Cần mã lỗi riêng cho sai quy tắc 150%.
- **Kết quả local, chưa thuộc PR tài liệu** — 159 unit test frontend đạt, lint và build thành công, còn cảnh báo. Playwright đạt 9 ca giá, voucher và đặt kho (SePay giả lập), 15 lượt Manager qua ba vòng và 6 ca giao diện gồm đăng nhập, voucher và hiệu ứng. Dữ liệu giao việc và mã PIN được mô phỏng. Luồng BOM tạo mã và khách thử sai cơ sở, sai kỳ và đúng điều kiện chạy bằng API với SQL QA. Lúc chuyển trang có cảnh báo kết nối SignalR, chưa kiểm tra riêng độ ổn định thời gian thực.
