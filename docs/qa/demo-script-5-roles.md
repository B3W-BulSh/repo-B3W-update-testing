# Kịch bản Demo 5 Vai Trò & Câu Trả Lời Hội Đồng

**Liên kết tài liệu:** [SRS.md](../SRS.md) · [database/README.md](../../database/README.md) · [real-payment-demo.md](real-payment-demo.md)

---

## 1. Chuẩn bị môi trường & Khớp cụm cơ sở (`FB14`)

Trước khi chạy demo, dựng database demo riêng có dữ liệu vận hành mẫu. Không chạy `-SeedOperationalFlows` trên `GoBox` vì script ghi đè trạng thái ô ([database/README.md](../../database/README.md), [AGENTS.md](../../AGENTS.md) mục 1):

```powershell
.\scripts\sync-team-db.ps1 -DatabaseName GoBox_Demo -Fresh -SeedOperationalFlows
```

Sau đó trỏ `DefaultConnection` của máy demo sang `GoBox_Demo`.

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

## 2.2 Chi tiết kỹ thuật FE (Page, Component, API/Usecase, Lý do thiết kế) & Câu hỏi biên từng Flow

### Flow 1 — Đặt kho & Thanh toán (`Customer`, Thành viên 1)

- **Page, Component & Service FE chính:**
  - `CustomerStorageBooking.jsx` / `StorageCatalog.jsx` / `BookingFlow.jsx` (chọn cơ sở, loại kho, ngày nhận, thời hạn, loại hàng gửi, voucher, bảo hiểm)
  - `CustomerQrPayment.jsx` & `CustomerPaymentCheckout.jsx` (hiển thị VietQR, đếm ngược giữ chỗ, lắng nghe SignalR / polling trạng thái thanh toán)
  - Service & Usecase: `customerReservationService.js`, `customerPaymentService.js`, `pricingService.js`, `liveBookingQuote.js`, `pricingBookingFlow.js`, `paymentRealtime.js`, `sepayQr.test.js`
- **Vì sao thiết kế UI/State như vậy?**
  - `liveBookingQuote.js` chỉ dùng kết quả báo giá trả về từ `POST /api/v1/pricing/quote` thay vì tự cộng trừ tiền ở client để đảm bảo **con số trên nút Thanh toán khớp 100% với hóa đơn BE**.
  - `CustomerQrPayment.jsx` dùng `paymentRealtime.js` kết hợp SignalR + fallback polling có giới hạn để khi SePay bắn webhook, màn hình tự chuyển sang biên nhận (`#240`) mà khách không cần F5 và không gửi email trùng.
  - `BookingFlow.jsx` ẩn bước chọn ô cụ thể của khách, chỉ cho chọn `facilityId + unitTypeId` (`D6`).
- **Câu hỏi biên / ngoài lề FE:**
  1. *Hỏi: Khách F5 lại trang QR giữa chừng hoặc mất mạng tạm thời thì có mất đơn hay tạo 2 đơn trùng không?*
     → Đơn & `paymentId` giữ trên URL/route (`CustomerReservationDetail.jsx` / `CustomerQrPayment.jsx`), tải lại trang vẫn lấy đúng trạng thái hóa đơn hiện tại từ `customerPaymentService.js`, không tạo đơn thứ hai.
  2. *Hỏi: Khách nhập mã voucher sai định dạng, hết hạn hoặc chưa đủ số tháng tối thiểu thì FE xử lý thế nào?*
     → Báo lỗi inline ngay bước báo giá mà không làm mất dữ liệu form đã nhập (ngày nhận, loại hàng gửi, bảo hiểm).
  3. *Hỏi: Trên màn hình điện thoại (375px–390px), bảng báo giá và biên nhận thanh toán có bị vỡ khung không?*
     → Đã chuẩn hóa responsive cho bảng thông tin & biên nhận ở `375px` (`#240`), danh sách ô cuộn ngang gọn trong khung (`#241`).

### Flow 2 — Điều phối & Nhận kho (`Facility Manager` + `Facility Staff`, Thành viên 2 & 3)

- **Page, Component & Service FE chính:**
  - **Manager:** `ManagerReservations.jsx`, `ManagerUnits.jsx`, `ManagerUnitMap.jsx`, `FacilityIsometricMap.jsx`, `AssignStaffModal.jsx`, `AssignTaskDialog.jsx`, `StaffAssignUnit.jsx`
  - **Staff:** `StaffDashboard.jsx`, `staffReservationService.js`, `staffTaskService.js`, `staffAssignment.js`, `managerReservations.js`, `unitLocationMap.js`
- **Vì sao thiết kế UI/State như vậy?**
  - `ManagerReservations.jsx` và bảng việc dùng chung `AssignTaskDialog.jsx` (`#189`): khi giao việc xong sẽ tự refresh và ẩn đơn chưa phân công để Manager không bấm giao trùng.
  - `FacilityIsometricMap.jsx` / `ManagerUnitMap.jsx` lọc sẵn chỉ cho chọn các ô `available` **cùng loại** với đơn khi đổi ô thay thế (`#189`), đồng thời dùng `unitLocationMap.js` cho cả Customer (`RentalMapPanel.jsx`, `UnitLocationMapDialog.jsx`) và Manager để đồng nhất tọa độ.
  - `StaffDashboard.jsx` tách rõ trạng thái `assigned` vs `confirmed`, bắt buộc tích xác nhận đã kiểm tra CCCD trước khi nút **Bàn giao** được bật.
- **Câu hỏi biên / ngoài lề FE:**
  1. *Hỏi: Nếu Manager bấm đổi sang ô đang `occupied` hoặc khác loại trên bản đồ 3D thì sao?*
     → UI khóa lựa chọn các ô không phải `available` hoặc khác `unitTypeId`, chỉ hiển thị tooltip trạng thái xem chi tiết.
  2. *Hỏi: Danh sách Staff ở cơ sở chưa có nhân viên nào (hoặc đang tải) thì hộp thoại phân công hiện gì?*
     → `AssignInspectionModal.jsx` / `AssignTaskDialog.jsx` hiển thị trạng thái rỗng rõ ràng và disable nút Submit thay vì cho gửi `staffId = null`.
  3. *Hỏi: Người dùng thao tác bàn phím (nhấn `Escape`, tab) trên các modal của Staff/Manager thì sao?*
     → Các modal như `InspectionFormModal.jsx` (`#230`) và menu điều hướng (`#189`) đều hỗ trợ `role="dialog"`, `aria-modal="true"`, đóng bằng `Escape` hoặc click ra ngoài.

### Flow 3 — Quản lý ô đang thuê, Trả kho & Hoàn cọc (`Customer` + `Staff` + `Manager`, Thành viên 1, 2, 3)

- **Page, Component & Service FE chính:**
  - **Customer:** `CustomerMyUnits.jsx`, `CustomerStorageDetail.jsx`, `CustomerAccessControl.jsx`, `CustomerStoragePass.jsx`, `CustomerReturns.jsx`, `CustomerBilling.jsx` (`customerRentalService.js`, `earlyMoveOut.js`, `transferPayment.js`, `storageEntryAccess.js`)
  - **Staff & Manager:** `StaffMoveOuts.jsx`, `StaffInspectionsPage.jsx`, `InspectionFormModal.jsx`, `MoveOutInspection.jsx`, `ManagerRefundApprovals.jsx`, `ManagerTransferRequests.jsx`, `ManagerAgreementDetailPage.jsx` (`moveOutSettlement.js`, `refundPayout.js`, `managerMoveOut.js`, `managerTransfers.js`)
- **Vì sao thiết kế UI/State như vậy?**
  - `CustomerReturns.jsx` dùng `earlyMoveOut.js` hiển thị trước cảnh báo **"Trả kho sớm không hoàn tiền thuê chưa sử dụng"** và preview số tiền hoàn cọc trước khi khách bấm gửi yêu cầu.
  - `CustomerStoragePass.jsx` / `CustomerAccessControl.jsx` hiển thị rõ trạng thái PIN (chưa kích hoạt / đang hoạt động / bị khóa tạm thời) theo `storageEntryAccess.js`.
  - `InspectionFormModal.jsx` & `MoveOutInspection.jsx` tính trực tiếp phí hư hỏng trừ vào cọc để Manager kiểm tra một màn hình duy nhất ở `ManagerRefundApprovals.jsx` (`D17`).
- **Câu hỏi biên / ngoài lề FE:**
  1. *Hỏi: Khách đổi ngôn ngữ VI ↔ EN ở giữa luồng (ví dụ đang mở modal nghiệm thu hoặc chi tiết hợp đồng) thì có bị trắng trang hay mất nhãn không?*
     → Tất cả nhãn dùng từ điển `src/locales` (không dịch tên riêng/dữ liệu nhập), và các hộp thoại song ngữ fallback an toàn (`#189`).
  2. *Hỏi: Khách mở tab `CustomerBilling.jsx` hoặc `CustomerSupport.jsx` và bấm nút nhiều lần khi mạng chậm thì có tạo request trùng không?*
     → Các nút submit (gửi yêu cầu trả kho, đổi PIN, gửi phản hồi hỗ trợ, duyệt hoàn tiền) đều khóa `isSubmitting` trong khi request đang chạy.
  3. *Hỏi: Khi Manager gõ ghi chú nội bộ trên ticket hỗ trợ (`ManagerTicketsPage.jsx`), khách ở `CustomerSupport.jsx` có thấy nhầm không?*
     → FE tách riêng tab/loại tin **Ghi chú nội bộ** và **Phản hồi khách** (`#240`), giới hạn 255 ký tự theo cột DB và chỉ render tin công khai bên phía Customer.

### Flow 4 — Giá, Voucher & Chính sách (`Business Operations Manager`, Thành viên 4)

- **Page, Component & Service FE chính:**
  - `ManagerPricing.jsx`, `AdminPoliciesPage.jsx`, `AdminUnitTypesPage.jsx`
  - Service & Usecase: `facilityRates.js`, `voucherErrors.js` (`#250`), `pricingService.js`, `adminPoliciesService.js`
- **Vì sao thiết kế UI/State như vậy?**
  - `ManagerPricing.jsx` gom đầy đủ các field kiểm soát voucher (`code`, `validFrom`, `validTo`, `discountValue`, `maxDiscountAmount`, `usageLimit`, `perCustomerLimit`, `rules[].unitTypeId`, `rules[].minimumMonths`) và hiển thị cột `usedCount / usageLimit`, `unit_type`, `minimum_months` ngay ở bảng danh sách (`#250`).
  - Dùng `voucherErrorText(err, fallback, lang)` (`voucherErrors.js`) và `rateErrorText(...)` (`facilityRates.js`) để dịch lỗi BE (`Operations.*`, `Validation.Failed`) sang tiếng Việt/Anh dễ hiểu theo từng field thay vì hiện raw error code.
- **Câu hỏi biên / ngoài lề FE:**
  1. *Hỏi: BOM để trống `maxDiscountAmount` (với voucher giảm theo %) hoặc nhập `validTo` trước `validFrom` thì FE phản ứng sao?*
     → Validation phía FE + `voucherErrorText` chỉ rõ lỗi từng trường (`Ngày kết thúc phải sau ngày bắt đầu`, `Giá trị giảm không hợp lệ`) ngay trên form tạo voucher.
  2. *Hỏi: Khi BOM bật/tắt trạng thái voucher (`Active ↔ Inactive`) trong lúc có lỗi mạng hoặc lỗi quyền thì UI có bị lệch trạng thái nút gạt không?*
     → Chỉ cập nhật state danh sách sau khi API `PUT /api/v1/manager/promotions/{id}/status` trả về thành công; nếu lỗi sẽ giữ nguyên trạng thái cũ và hiện thông báo lỗi.

### Flow 5 & Quản trị — Phân quyền, Cơ sở & Audit Log (`System Admin`, Thành viên 5)

- **Page, Component & Service FE chính:**
  - `AdminDashboard.jsx`, `AdminUsers.jsx`, `AdminUserDetail.jsx`, `AdminAuditLog.jsx`, `AdminStaffAssignmentForm.jsx`
  - Service & Usecase: `adminUserService.js`, `adminFacilityService.js`, `adminStaffAssignmentService.js`, `adminAuditLogService.js`, `loginDestination.js`, `roleRoutes.test.js`, `portalRouting.test.js`
- **Vì sao thiết kế UI/State như vậy?**
  - `loginDestination.js` & route guard tự động điều hướng đúng dashboard theo vai trò (`/customer/dashboard`, `/staff/dashboard`, `/manager/dashboard`, `/ops/dashboard`, `/admin/dashboard`) và chặn truy cập chéo portal ngay ở router.
  - `AdminAuditLog.jsx` cung cấp bộ lọc theo user, hành động, thời gian để kiểm chứng nhanh mọi thao tác vừa diễn ra trong buổi demo.
- **Câu hỏi biên / ngoài lề FE:**
  1. *Hỏi: Người dùng đã đăng nhập với vai trò `Customer` nhưng tự gõ URL `/manager/dashboard` hoặc `/admin/users` trên thanh địa chỉ thì sao?*
     → Route guard kiểm tra role từ auth context; nếu không đúng vai trò sẽ chặn render trang quản trị và chuyển hướng về dashboard hợp lệ của tài khoản đó (`roleRoutes.test.js`).
  2. *Hỏi: Khi đăng nhập một tài khoản khác trên cùng trình duyệt để demo nối tiếp 5 vai trò, có bị dính cache/token cũ của vai trò trước không?*
     → Luồng logout xóa sạch token/session của phiên cũ; `loginDestination.js` đọc lại profile mới nhất để điều hướng đúng portal của vai trò tiếp theo.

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
