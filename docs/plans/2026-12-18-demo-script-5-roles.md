# Kịch bản Demo 5 Vai Trò & Câu Trả Lời Hội Đồng (#244)

**Liên kết tài liệu:** [SRS.md](../SRS.md) · [database/README.md](../../database/README.md) · [real-payment-demo.md](../qa/real-payment-demo.md)

---

## 1. Chuẩn bị môi trường & Khớp cụm cơ sở (`FB14`)

Trước khi chạy demo, chạy script đồng bộ database chuẩn của nhóm:

```powershell
.\scripts\sync-team-db.ps1 -SeedOperationalFlows
```

Để tránh lệch dữ liệu khi chuyển màn hình giữa Customer, Staff và Facility Manager (`FB14`), toàn bộ phần demo live Flow 1–3 chạy thống nhất trên **cùng cụm cơ sở `HCM-TD` (`Kho Lê Lợi - Chi nhánh Thủ Đức`)**:

| Vai trò | Tài khoản demo (`password: 1`) | Cụm cơ sở | Dữ liệu trọng tâm |
|---|---|---|---|
| **Customer** | `customer.one@example.test` | `HCM-TD` — Kho Lê Lợi - Chi nhánh Thủ Đức | Đặt kho mới + đơn đã xác nhận (`Gobox1-A1`) + hợp đồng đang thuê (`Gobox1-B1`) + yêu cầu trả kho (`Gobox1-COLD-A1`) |
| **Facility Staff** | `staff.hcm@example.test` (dự phòng: `staff.hcm3@example.test`) | `HCM-TD` — Kho Lê Lợi - Chi nhánh Thủ Đức | Bảng việc nhận kho (`Gobox1-A1`), nghiệm thu trả kho (`Gobox1-COLD-A1`), cập nhật trạng thái ô |
| **Facility Manager** | `manager.hcm@example.test` | `HCM-TD` — Kho Lê Lợi - Chi nhánh Thủ Đức | Phân công Staff nhận kho/trả kho, đổi ô trên bản đồ 3D minh họa, duyệt hoàn cọc, xử lý ticket |
| **Business Ops Manager (BOM)** | Tài khoản BOM (`operations@example.test`) | Toàn hệ thống (`HCM-TD` & `HN-CG`) | Cấu hình giá theo loại kho, voucher/khuyến mãi, chính sách cọc/hủy/quá hạn, báo cáo doanh thu |
| **System Admin** | Tài khoản Admin (`administrator@example.test`) | Toàn hệ thống | Quản lý người dùng, phân quyền vai trò, gán cơ sở, lịch sử đăng nhập & audit log |

> **Lưu ý cụm `HN-CG` (`Kho Ngô Quyền - Chi nhánh Hà Nội`):** Dùng cho case quá hạn/nhắc nợ (`manager.hn@example.test`, `staff.hn@example.test`) nếu hội đồng hỏi thêm Flow 6; không dùng chung trong lượt demo Flow 1–2 của `customer.one@example.test` để đảm bảo khớp cơ sở tuyệt đối.

---

## 2. Phân vai demo 5 người (`FB25`)

Mỗi thành viên phụ trách **ít nhất 1 case trực tiếp trên ứng dụng** (không dồn 1 người nói hết):

| Thành viên | Vai trò trình bày | Case phụ trách | Thời lượng | Điểm nhấn cần nói |
|---|---|---|---|---|
| **Thành viên 1** | **Customer** | Flow 1: Tìm kho tại `Kho Lê Lợi - Chi nhánh Thủ Đức` (`HCM-TD`), chọn loại kho + ngày nhận + loại hàng gửi + áp voucher, xem báo giá, xác nhận & thanh toán VietQR (SePay) | ~3 phút | Khách chọn **cơ sở + loại kho** (không tự chọn ô lẻ để tránh mảnh hóa tồn kho); hệ thống giữ ô 15 phút và khóa chống đặt trùng. |
| **Thành viên 2** | **Facility Manager** | Flow 5 & điều phối Flow 2: Kiểm tra đơn mới của `customer.one@example.test` tại `HCM-TD`, gán việc nhận kho cho `staff.hcm@example.test`, minh họa đổi ô trên bản đồ 3D cùng loại | ~2.5 phút | Chỉ hiển thị dữ liệu của cơ sở `HCM-TD`; đổi ô giới hạn đúng các ô `available` cùng loại; bắt buộc phân công Staff cho nhận kho & nghiệm thu. |
| **Thành viên 3** | **Facility Staff** | Flow 2 & Flow 3 (nghiệm thu): Đăng nhập `staff.hcm@example.test`, mở bảng việc tại `HCM-TD`, đối chiếu CCCD, bấm **Bàn giao** (kích hoạt PIN 6 số), kiểm tra case nghiệm thu trả kho (`Gobox1-COLD-A1`) | ~2.5 phút | PIN chỉ có hiệu lực sau khi Staff xác nhận bàn giao; nghiệm thu trả kho cập nhật trạng thái ô sang `cleaning`/`damaged` trước khi cho thuê lại. |
| **Thành viên 4** | **Business Ops Manager (BOM)** | Flow 4: Cấu hình bảng giá cơ sở, tạo/kiểm soát voucher (quy tắc theo loại kho, số tháng tối thiểu, hạn dùng, giới hạn lượt), xem báo cáo doanh thu & chính sách | ~2 phút | Tách bạch quyền vận hành kinh doanh (BOM) khỏi quyền vận hành hiện trường (FM); thay đổi giá áp dụng theo hiệu lực ngày mà không làm sai lệch hợp đồng cũ. |
| **Thành viên 5** | **System Admin + QA/Tổng kết** | Quản trị hệ thống & Flow 3/7 kết thúc: Mở khóa/gán vai trò & cơ sở cho nhân sự, xem Audit Log ghi nhận thao tác trong buổi demo, kết hợp giải đáp luồng Support/Overdue | ~2 phút | Chứng minh kiểm soát truy cập theo vai trò & cơ sở (`FR-C-03`), audit log minh bạch (`FR-C-07`) và tổng kết kiến trúc. |

---

## 3. Câu trả lời phòng thủ trước Hội đồng (`FB8`, `FB21`, `FB33`)

### Câu hỏi 1 (`FB8`): Vì sao nhóm chưa làm đầy đủ các tính năng phụ (IoT khóa thông minh thật, thanh lý tự động phức tạp, đa kênh SMS/App Mobile) mà tập trung vào Flow 1–5?
- **Trả lời chốt:**
  > Trong khung thời gian **3 tuần** của đồ án, nhóm áp dụng nguyên tắc ưu tiên **Core Flow trước (Must-have: Flow 1–5)** để đảm bảo chuỗi nghiệp vụ xương sống — *Đặt kho → Thanh toán VietQR/SePay → Nhận kho & cấp PIN → Quản lý thuê & trả kho/hoàn cọc → Cấu hình giá/chính sách* — chạy khép kín, đúng tiền, đúng trạng thái và có kiểm thử tự động (869+ unit/integration tests + E2E).
  > Các phần nâng cao (Flow 6–7 chi tiết, bảo hiểm hàng hóa, tích hợp phần cứng khóa vật lý/SMS) được thiết kế sẵn giao diện mở rộng (`INotification`, trạng thái `pending_inspection`/`cleaning`/`damaged`, bảng `audit_logs`) để bổ sung ở giai đoạn sau mà không phá vỡ luồng lõi.

### Câu hỏi 2 (`FB21`): Bản đồ 3D trên hệ thống có đồng bộ dữ liệu CAD/cảm biến phần cứng thời gian thực không?
- **Trả lời chốt:**
  > Bản đồ 3D hiện tại đóng vai trò **visual minh họa vị trí ô kho** theo tầng/khu (`zone/floor/unit code`), lấy trạng thái trực tiếp từ database (`available`, `reserved`, `occupied`, `maintenance`, `out_of_service`) để giúp Customer định vị ô đã thuê và giúp Facility Manager chọn ô thay thế trực quan khi điều phối.
  > Nhóm cố ý không đi sâu vào dựng mô hình CAD/BIM hay kết nối cảm biến IoT phần cứng ở giai đoạn này để tập trung nguồn lực vào tính đúng đắn của quy trình cho thuê, khóa chống trùng lịch và tính toán tài chính.

### Câu hỏi 3 (`FB33`): Khi mở rộng nhiều chi nhánh và hàng trăm ô kho/bảng giá, BOM nhập tay từng mục có bất tiện không? Hướng mở rộng là gì?
- **Trả lời chốt:**
  > Hiện tại màn hình BOM hỗ trợ cấu hình trực tiếp từng cơ sở, loại kho, voucher và chính sách để đảm bảo validate chặt chẽ từng rule nghiệp vụ.
  > Hướng mở rộng tiếp theo đã được chuẩn hóa ở tầng dữ liệu là **BOM Excel Generator / Bulk Import**: cho phép BOM tải file mẫu `.xlsx` (chứa danh sách ô kho, khung giá theo loại kho, mã voucher hàng loạt), hệ thống validate hàng loạt trước khi commit vào DB trong một transaction — phù hợp khi chuỗi mở rộng sang nhiều chi nhánh mới mà không cần nhập tay lặp lại.
