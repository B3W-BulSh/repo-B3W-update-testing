# GoBox: mô hình kho V2 — 07/12/2026

## Quyết định và giá tháng

Khách chọn cơ sở, loại bảo quản và kích thước. Không chọn mã ô vật lý; BE tự phân bổ ô đúng cơ sở/loại, còn trống trong kỳ thuê. Chọn theo thứ tự ID ổn định, không bốc ngẫu nhiên. Mã ô được trả về sau khi tạo đơn.

| Size | Dài × rộng × cao | Diện tích / thể tích | Kho thường | Kho đông lạnh |
|---|---|---|---:|---:|
| Nhỏ | 2 × 2 × 2,5 m | 4 m² / 10 m³ | 100.000 đ | 200.000 đ |
| Vừa | 5 × 4 × 3 m | 20 m² / 60 m³ | 1.000.000 đ | 2.000.000 đ |
| Lớn | 12 × 10 × 4 m | 120 m² / 480 m³ | 10.000.000 đ | 20.000.000 đ |

Áp dụng cùng giá cho Cầu Giấy và Thủ Đức ở local. Hiểu mức nhỏ người dùng ghi “100,000k” là 100.000 đồng. Giá đông lạnh gấp đôi **tiền thuê**, không nhân đôi toàn bộ tổng thanh toán. Giữ chính sách cọc một tháng; phí đặt chỗ 50.000 đồng thường / 75.000 đồng đông lạnh. Thuế, khuyến mại và tiền phải trả lấy từ BE, không tính giá dự phòng ở FE. Đây là mức giá sản phẩm người dùng chọn, không phải khảo sát thị trường.

## SQL và bảo toàn lịch sử

- `database/Migration_Storage_Model_V2.sql`: thêm `storage_mode`, `size_code`, `is_bookable`; tạo STD-S/M/L và FRZ-S/M/L. Tám mã cũ ngừng bán mới, vẫn giữ active để tra cứu lịch sử. Không đổi ID/kích thước/giá/ô kho của đơn cũ.
- `database/Local_Storage_Model_V2_Seed.sql`: chỉ local SelfStoragePRN222, thêm 6 khung giá, 12 giá theo cơ sở và 24 ô giả lập (2 ô/loại/cơ sở). Không cập nhật bản ghi đã có; chạy lại không nhân đôi. **Các ô V2 không chứng minh có thiết bị đông lạnh thực tế.**
- `database/GoBox_SQLServer_CleanInstall.sql`: có ba cột mới. Cài mới vẫn chạy migration danh mục sau clean install; chỉ chạy local seed ở môi trường thử. Không chạy clean install lên DB đang có đơn.
- Triển khai: sao lưu → migration SQL → BE mới → FE mới; cấu hình đơn giá và ô thực tế trước khi mở bán ở môi trường thật. SQL manual là đường triển khai của thay đổi này.
- Backup local trước thay đổi: `C:\Program Files\Microsoft SQL Server\MSSQL15.MSSQLSERVER\MSSQL\Backup\GoBox_before_storage_v2_20261207.bak` (COPY_ONLY, CHECKSUM).
- Kiểm tra trước/sau và sau chạy lại migration: reservations 3 / checksum -313629904; rental_agreements 2 / -542811189; storage_units ID ≤ 6 / -62323838; facility_rates ID ≤ 5 / 612834687. Không thay đổi dữ liệu các nhóm này.
- Không xóa loại cũ hoặc gán lại hợp đồng. Không tự restore backup khi đã phát sinh đơn mới; phải đối chiếu các phát sinh trước khi lập kế hoạch rollback.

## BE / FE

- Catalog chỉ bán `is_bookable`; hiển thị các loại thực sự có ô tại cơ sở, phân biệt hết chỗ với chưa có giá. Giá danh mục/luồng thuê lấy facility rate. Các giá riêng trên ô cũ vẫn giữ cho lịch sử.
- Bước 2: chọn Kho thường/Kho đông lạnh, đúng 3 size lấy thông số từ API. Đổi loại bảo quản xóa lựa chọn size. Bỏ công tắc điều hòa/phụ phí điều hòa. Thể tích nhập chỉ gợi ý size, không dùng làm thể tích ô đã thuê.
- Bước 4 kiểm tra tồn theo ngày thuê rồi gọi báo giá. API lỗi thì không hiện giá mẫu/không thanh toán. Tạo đơn gửi tổng tiền kỳ vọng; nếu giá thay đổi BE trả conflict để khách xem lại, không tạo đơn theo giá mới âm thầm. Trường kỳ vọng là optional để tương thích caller cũ.
- BE tự chọn ô với cơ chế khóa SQL hiện có; với loại V2 bỏ qua mã ô client gửi. Không cấp nhầm ô thường cho yêu cầu đông lạnh. Tạo đơn giữ ô trước thanh toán; luồng thanh toán/check-in hiện có giữ nguyên.
- Chưa khai báo nhiệt độ vận hành, tải trọng hay số pallet: không suy ra sức chứa tấn hàng từ m³. Không đổi các ô cũ thành ô đông lạnh thực tế.

## Kiểm thử

- FE: 39/39 unit tests; build thành công; lint không có error (vẫn có warnings của repo).
- Browser: 6 loại ở bảng giá, 12 báo giá thật (6 × 2 cơ sở), 6 luồng từ chọn loại đến báo giá; thay đổi mode xóa size, không còn nút điều hòa. Mobile 390 px/tiếng Anh: ba size, đổi mode và không tràn ngang đạt. Không tạo đơn/thanh toán thật bằng browser.
- Browser regression Việt/Anh: báo giá tải/lỗi/thử lại/vào lại, không dùng giá cũ; link catalog và reload; goods dropdown/search/chọn nhiều/scroll/Khác/Escape/mobile đạt.
- BE: 19/19 DemoUatReservationFlowTests, gồm tự phân bổ đúng loại, từ chối loại nghỉ bán nhưng đọc được đơn cũ, chặn giá thay đổi trước khi cấp ô/tạo invoice.
- Toàn bộ BE: **371 pass, 7 fail / 378**. Đối chiếu checkout HEAD độc lập ở thư mục TEMP, với cùng cấu hình local, tái hiện cả 7 lỗi tương ứng. Không sửa ngoài phạm vi và không coi toàn suite xanh: Cum1 E2E trả 500; SQL E2E race trên unit A-101 nhận hai 409; PIN pending/synced; danh sách staff inactive; lookup move-out; số dư deposit âm; fallback cash payout. SQL test tự chọn ô và concurrency riêng vẫn đạt.
- Không commit/push. FE local 5174 và API 51283 chạy từ GoBox_Release_Thach_20261207, không phải SWP391_3.

## Bổ sung: tab không hiện size

API local trả đủ 6 loại, 3 size/mode. Tab giữ danh mục cũ hoặc lần tải lỗi chưa tự phục hồi. Bước 2 bổ sung nút Thử lại để tải lại catalog, giữ draft; không chuyển bước trong lúc lỗi tải. Chỉ cảnh báo vượt sức chứa khi dữ liệu đã tải và thể tích thực sự lớn hơn mọi size, không cảnh báo khi trống danh mục hoặc các ô phù hợp đang hết chỗ. Browser regression mô phỏng danh mục cũ, nhập 2 m³, thử lại và xác nhận hiện đủ ba size.

## Bố cục bước 2 và bước 4

- Bước 2: theo điều chỉnh cuối, khôi phục khung xem trước lớn bên phải (ảnh, mô tả, thể tích và kích thước); ba thẻ size ở trái. Ô thể tích rộng 160px ở trái và loại bảo quản ở phải trên hàng điều khiển; mobile đưa khung xem trước xuống dưới.
- Bước 4 ghép Hàng dự kiến gửi vào thẻ Chi tiết kho, ngăn bằng đường kẻ; thêm icon kiện hàng, nhãn loại hàng và giữ Chỉnh sửa quay về bước 3. Không đổi giá hay API.
- Build đạt; browser kiểm tra 6 loại, đổi mode, hiển thị mobile và nút Chỉnh sửa từ thẻ gộp đạt.

- Ghi chú UI kho đông lạnh: chỉ hiện khi chọn frozen, chữ tím nhỏ và icon bông tuyết; giải thích chi phí cao hơn/phù hợp bảo quản đông lạnh 24/7, có Việt/Anh.

- Ghi chú đông lạnh giữ sẵn diện tích bằng visibility; nhóm nút có chiều rộng ổn định. Chuyển thường/đông lạnh không đổi vị trí ngang nhóm nút hoặc vị trí dọc danh sách size; có kiểm tra tọa độ bằng browser.

- Hiệu ứng tuyết: chỉ bước chọn size + frozen; lớp fixed toàn màn hình không nhận pointer, không đổi layout; 24 bông desktop/14 mobile, CSS transform/opacity, tắt với prefers-reduced-motion. Chọn thường hoặc sang bước khác sẽ gỡ hiệu ứng.

- Rút gọn mô tả: bỏ câu hướng dẫn bấm thẻ đề xuất và câu thể tích hình học; vẫn giữ badge đề xuất, kích thước và cảnh báo vượt sức chứa.
