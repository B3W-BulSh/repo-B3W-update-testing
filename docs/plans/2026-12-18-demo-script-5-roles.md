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

## 2.1 Chi tiết kỹ thuật BE (API, Hàm, Lý do tham số) & Câu hỏi biên từng Flow

### Flow 1 — Đặt kho & Thanh toán (`Customer`, Thành viên 1)

- **API & Hàm BE chính:**
  - `POST /api/v1/pricing/quote` → `FacilitiesV1Controller.Quote` → `ICustomerCatalogService.GetPricingQuoteAsync(...)`
  - `POST /api/v1/reservations` → `ReservationsV1Controller.Create` → `ICustomerReservationService.CreateReservationAsync(...)`
  - `POST /api/v1/payments/checkout` → `PaymentsV1Controller.CreateCheckout` → tạo giao dịch VietQR.
  - `POST /api/v1/webhooks/sepay` → `WebhooksV1Controller.SepayWebhook` → `ICustomerPaymentService.ProcessSepayWebhookAsync(...)`
- **Vì sao dùng các tham số này?**
  - `facilityId` + `unitTypeId` (không bắt buộc `unitId` ở bước khách chọn): khách chọn **cụm cơ sở + loại kho**, hệ thống tự khóa & gán một ô `available` để tránh khách tự chọn làm phân mảnh ô trống hoặc kẹt tranh chấp nhiều người bấm cùng một ô.
  - `months` (1–12), `startDate`, `storedItemCategories[]`, `voucherCode`, `insurancePlanId`: tính báo giá server-side (tiền thuê + tiền cọc + bảo hiểm − giảm giá voucher) — **tuyệt đối không tin giá gửi từ FE**.
  - Webhook SePay dùng `referenceCode` (`DH<invoiceId>` / `INV-` / `RSV-`) + băm `SHA-256` khóa chống trùng (`ResolveExternalEventId`) để đảm bảo **idempotency** (SePay gửi lại webhook nhiều lần vẫn không cộng tiền 2 lần).
- **Câu hỏi biên / ngoài lề (không phải Happy Path):**
  1. *Hỏi: Hai khách cùng bấm đặt ô cuối cùng của `Gobox1` cùng 1 mili-giây thì sao?*
     → BE dùng khóa giao dịch / kiểm tra trùng khoảng thời gian (`allocations` overlap check); người chậm hơn nhận lỗi `409/400` ("ô không còn khả dụng"), không bao giờ tạo 2 đơn trùng 1 ô.
  2. *Hỏi: Khách chuyển khoản **thiếu tiền**, **sai nội dung**, hoặc **sau khi hết hạn giữ chỗ 15 phút** mới chuyển thì sao?*
     → `ReservationHoldExpiryService` nhả khóa ô sau 15 phút; tiền về muộn/lệch số tiền bị đánh dấu cờ ngoại lệ để Facility Manager xử lý thủ công (khớp hóa đơn hoặc hoàn tiền), không tự động kích hoạt hợp đồng sai tiền.
  3. *Hỏi: Khách hủy đơn đã trả tiền trước ngày nhận kho thì hoàn tiền thế nào?*
     → Gọi `GET /api/v1/reservations/{id}/cancellation-preview` rồi `POST /api/v1/reservations/{id}/cancel`, tính hoàn tiền theo bậc chính sách hủy + quy tắc hoàn bảo hiểm nếu chưa check-in (`#181`).

### Flow 2 — Điều phối & Nhận kho (`Facility Manager` + `Facility Staff`, Thành viên 2 & 3)

- **API & Hàm BE chính:**
  - `GET /api/v1/manager/facilities/{facilityId}/check-ins` → `ManagerV1Controller.GetFacilityCheckIns`
  - `POST /api/v1/manager/reservations/{reservationId}/assign-staff` → `ManagerV1Controller.AssignCheckInStaff`
  - `POST /api/v1/manager/reservations/{reservationId}/assign-unit` → `ManagerV1Controller.AssignReservationUnit` (đổi ô trên bản đồ 3D)
  - `GET /api/v1/staff/reservations/lookup` → `StaffV1Controller.LookupReservations`
  - `POST /api/v1/staff/check-ins/verify-code` & `POST /api/v1/staff/check-ins/confirm` → `StaffV1Controller.VerifyCode` / `ConfirmCheckIn`
- **Vì sao dùng các tham số này?**
  - `facilityId` luôn đối chiếu với `AssignedFacilityId` trong token/profile của Manager & Staff (`HCM-TD` không xem/sửa được `HN-CG`).
  - `assign-unit` chỉ nhận `unitId` đang `available` và **cùng `unitTypeId`** với đơn đã thanh toán để không làm lệch tiền thuê/cọc của khách.
  - `confirm` yêu cầu xác nhận CCCD trước khi chuyển `reservation → completed`, `agreement → active`, `unit → occupied` và **kích hoạt mã PIN 6 số** (trước thời điểm bàn giao, PIN đã sinh nhưng ở trạng thái chưa kích hoạt).
- **Câu hỏi biên / ngoài lề:**
  1. *Hỏi: Khách mang đơn của cơ sở `HN-CG` đến quầy `HCM-TD` đòi nhận kho hoặc chưa thanh toán đủ?*
     → `StaffV1Controller` kiểm tra phạm vi cơ sở + trạng thái `confirmed/paid`; hệ thống chặn thao tác bàn giao và báo đúng lý do.
  2. *Hỏi: Lúc dẫn khách ra mở ô `Gobox1-A1` phát hiện ô bị ẩm/hỏng thì xử lý sao?*
     → Staff chuyển trạng thái ô sang `maintenance`/`cleaning`, báo Facility Manager gọi `assign-unit` đổi sang ô `available` cùng loại khác ngay trên bản đồ; hệ thống cập nhật thông tin ô mới cho khách.
  3. *Hỏi: Một Staff chưa được Manager phân công có tự bấm nhận bàn giao đơn của người khác không?*
     → Không (`#226/#227`): bắt buộc Manager phân công `assign-staff` trước; bảng việc Staff chỉ hiển thị đúng các ca được giao.

### Flow 3 — Quản lý ô đang thuê, Trả kho & Hoàn cọc (`Customer` + `Staff` + `Manager`, Thành viên 1, 2, 3)

- **API & Hàm BE chính:**
  - `PUT /api/v1/rentals/{agreementId}/pin` & `POST /api/v1/rentals/{agreementId}/unlock` → `RentalsV1Controller.ChangePin` / `UnlockUnit`
  - `POST /api/v1/rentals/{agreementId}/transfer` → `RentalsV1Controller.RequestUnitTransfer`
  - `GET /api/v1/rentals/{agreementId}/move-out/refund-preview` & `POST /api/v1/rentals/{agreementId}/move-out` → `RentalsV1Controller.GetRefundPreview` / `RequestMoveOut`
  - `POST /api/v1/staff/inspections/{inspectionId}/submit` → `StaffV1Controller.SubmitInspection`
  - `POST /api/v1/staff/agreements/{agreementId}/lock-access` → `StaffV1Controller.LockAccess`
- **Vì sao dùng các tham số này?**
  - `agreementId` luôn kiểm tra quyền sở hữu (`userId == agreement.CustomerId` với Customer, hoặc `facilityId` với Staff/FM).
  - `move-out` tách bước `refund-preview` (hiển thị trước công thức: `Hoàn cọc = Cọc − Tiền thuê còn thiếu − Phí hư hỏng`, trả sớm không hoàn tiền thuê chưa dùng) trước khi khách xác nhận.
  - Khi duyệt tất toán cọc (`isDepositSettlement`), BE gọi `AccessCredentialRevoker.RevokeActiveAsync(...)` thu hồi ngay PIN/QR để khách không thể mở cửa lại sau khi trả kho (`#71`).
- **Câu hỏi biên / ngoài lề:**
  1. *Hỏi: Khách nhập sai PIN mở cửa liên tiếp 5 lần thì sao?*
     → Khóa truy cập tạm thời 15 phút và ghi log vào `access_logs` (`GetAccessLogs`) để chống dò PIN.
  2. *Hỏi: Khách làm hư hỏng kho nặng hơn cả tiền cọc thì sao?*
     → Phí hư hỏng trừ tối đa vào tiền cọc (`refund = 0` nếu âm), phần chênh lệch nợ được ghi nhận công nợ/ticket thu bổ sung, không tự âm số dư hệ thống.
  3. *Hỏi: Chuyển kho (`transfer`) giữa chừng thì ô cũ nhả ra khi nào?*
     → Ô cũ chỉ nhả sau khi Staff hoàn tất bàn giao nhận lại ô cũ và bàn giao ô mới (`#25`), tránh tình trạng khách vẫn còn đồ ở ô cũ mà hệ thống đã bán cho người khác.

### Flow 4 — Giá, Voucher & Chính sách (`Business Operations Manager`, Thành viên 4)

- **API & Hàm BE chính:**
  - `GET/POST /api/v1/manager/pricing/rates` & `POST /api/v1/manager/pricing/rates/bulk-sync` → `ManagerController` → `BusinessOperationsService.GetRatesAsync` / `BulkUpsertRatesAsync`
  - `GET/POST /api/v1/manager/promotions` & `PUT /api/v1/manager/promotions/{id}/status` → `ManagerController` → `BusinessOperationsService.GetPromotionsAsync` / `CreatePromotionAsync` / `UpdatePromotionStatusAsync`
- **Vì sao dùng các tham số này?**
  - Voucher truyền `rules[]` (`unitTypeId`, `minimumMonths`) kèm `validFrom`, `validTo`, `discountValue`, `maxDiscountAmount`, `usageLimit`, `perCustomerLimit`: đảm bảo BOM kiểm soát biên độ giảm giá và điều kiện áp dụng từng loại kho (đồng bộ contract BE ↔ FE ở `#250`).
  - `GetPromotionsAsync` dùng `Math.Clamp(pageNumber, 1, int.MaxValue / pageSize)` (`#273`) để tránh tràn số nguyên `Skip((pageNumber - 1) * pageSize)` khi client truyền `pageNumber` cực lớn.
- **Câu hỏi biên / ngoài lề:**
  1. *Hỏi: BOM đổi giá loại kho hôm nay thì các hợp đồng đã ký từ tháng trước có bị tăng giá theo không?*
     → Không; giá đã chốt trên hợp đồng hiện hữu giữ nguyên, bảng giá mới chỉ áp dụng cho báo giá và gia hạn mới theo ngày hiệu lực (`effectiveFrom`).
  2. *Hỏi: Client gửi `pageNumber = 999999999`, `validTo < validFrom`, hoặc `discountPercent > 100` thì sao?*
     → `pageNumber` được `Math.Clamp` an toàn không crash 500 (`#273`); các lỗi validation trả mã `Validation.Failed` / `Operations.*` và được `voucherErrorText` (`#250`) dịch rõ từng field trên UI.
  3. *Hỏi: Tại sao lại xóa `PricingConfigController` cũ?*
     → Hợp nhất về `FacilitiesV1Controller` (`/api/v1/insurance-plans`, `/api/v1/pricing/quote`) và `ManagerController` (`/api/v1/manager/...`) để tránh trùng endpoint và lệch auth (`#256`).

### Flow 5 & Quản trị — Phân quyền, Cơ sở & Audit Log (`System Admin`, Thành viên 5)

- **API & Hàm BE chính:**
  - `AdminController` (`/api/admin/...` — quản lý tài khoản, gán role `Customer / Staff / Manager / Operations / Admin`, gán `facilityId`, khóa/mở khóa tài khoản, xem login history & audit log).
- **Vì sao dùng các tham số này?**
  - Tách `role` (làm được hành động gì) và `facilityId` (làm ở chi nhánh nào) để một Staff/FM chỉ thao tác đúng chi nhánh `HCM-TD` hoặc `HN-CG`, còn BOM/Admin có phạm vi toàn hệ thống.
- **Câu hỏi biên / ngoài lề:**
  1. *Hỏi: Tài khoản bị Admin khóa khi đang giữ JWT còn hạn thì sao?*
     → Middleware/Auth check trạng thái active của user & audit log; tài khoản bị khóa không thể tiếp tục thao tác nhạy cảm hay đăng nhập mới.
  2. *Hỏi: Làm sao truy vết nếu có người sửa giá hoặc duyệt hoàn cọc sai?*
     → Mọi thao tác thay đổi dữ liệu (đổi giá, tạo voucher, bàn giao, đổi ô, duyệt hoàn tiền, khóa tài khoản) đều ghi `audit_logs` kèm `userId`, thời gian, hành động và đối tượng tác động (`FR-C-07`).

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
