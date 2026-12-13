# Đặt kho · kỳ thuê và bảo hiểm hàng hóa

## Triển khai

- DB GoBox đang có dữ liệu cần chạy `database/Migration_Booking_Terms.sql` trước khi cập nhật BE. Script bổ sung bảng `core.booking_terms` theo mã đơn, không cập nhật giá hoặc hợp đồng đã có. Database local SelfStoragePRN222 đã chạy script này. Bản cài mới đã có DDL trong CleanInstall.
- Deploy BE trước FE. Không dùng CleanInstall trên DB đã có dữ liệu. Không thay đổi cấu hình SePay hay webhook. Các môi trường có reverse proxy cần cho phép request tạo đơn tối đa 5.000.000 byte.
- Dữ liệu ảnh nằm trong SQL Server và bản sao lưu DB. Chưa có lịch xóa ảnh riêng, cần chốt thời gian lưu trước khi dùng với chứng từ thật.

## Cách tính tiền

- Đặt mới chỉ nhận 1/3/6/12 tháng, giảm tương ứng 0/5/10/15% đơn giá thuê mỗi tháng, làm tròn đồng từng kỳ. Giá niêm yết, tiền cọc và phí đặt chỗ không bị thay đổi. Mã ưu đãi hiện có tính riêng một lần theo quy tắc voucher, sau khi xét kỳ thuê. Mức giảm thuê tối đa bằng tiền thuê còn lại. Ưu đãi ví tính trên hóa đơn đầu trước phí bảo hiểm.
- Phí bảo hiểm thu một lần cùng hóa đơn đầu, bằng phí tháng nhân số tháng chọn. Phí này không tham gia cơ sở tính VAT của tiền thuê. Bảng phí và trần dùng theo mẫu QueenKho. BASIC miễn phí, trần 20 triệu. ADVANCED 50.000 đ/tháng, trần 200 triệu. PREMIUM 120.000 đ/tháng, trần 500 triệu. Trần dự kiến lấy giá trị nhỏ hơn giữa giá trị khai báo và trần gói.
- Hóa đơn các kỳ sau dùng mức giảm và thuế suất đã lưu trong kỳ cam kết ban đầu. Không áp tiếp ưu đãi sang kỳ gia hạn. Hợp đồng cũ không có booking_terms giữ logic cũ.
- Khi hủy, tránh trừ hai lần dòng discount và tổng giảm giá. Phí bảo hiểm hiện đi cùng nhóm dịch vụ áp dụng tỷ lệ hoàn của tiền thuê. Cần xác nhận chính sách hoàn phí và thuế trước khi triển khai kinh doanh. Chưa kết nối hãng bảo hiểm hay phát hành chứng nhận bảo hiểm.

## API

- POST /api/v1/pricing/quote nhận insurancePlan, trả thêm termDiscountPercent, monthlyDiscount, termDiscountAmount, insuranceAmount. discountAmount trong quote là voucher riêng.
- POST /api/v1/reservations nhận insurancePlan, declaredValue, evidenceImages. Backend tự tính giá và kiểm tra expectedFirstPaymentAmount. discountAmount của đơn là tổng giảm cho hóa đơn đầu. Khi khai gói phải có giá trị dương và 1–5 JPEG base64, mỗi ảnh tối đa 600 KiB. Bản web Customer bắt buộc khai kể cả BASIC. Client cũ bỏ cả ba trường vẫn tạo được đơn không đăng ký gói.
- GET /api/v1/reservations/{id}/coverage chỉ trả chứng từ cho chủ đơn hoặc Staff đang được phân công tại cơ sở. Không tạo URL ảnh công khai. Trình duyệt nén tuần tự, bỏ metadata qua canvas, chỉ gửi khi tạo đơn. Quay lại từ báo giá giữ ảnh trong bộ nhớ, tải lại trang cần chọn ảnh lại.
- Kiểm thử SQL xem BookingTermsLiveSqlTests.cs. Dùng DB test riêng, kiểm tra kỳ sau, SePay mô phỏng, quyền đọc chứng từ, thu phí một lần và không tạo trùng hóa đơn khi worker chạy hai lần.
