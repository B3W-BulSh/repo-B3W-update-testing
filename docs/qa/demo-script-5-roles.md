# Kịch bản demo theo luồng & câu trả lời hội đồng

**Buổi demo:** chủ nhật 20/12/2026. **Liên kết tài liệu:** [SRS.md](../SRS.md) · [database/README.md](../../database/README.md) · [real-payment-demo.md](real-payment-demo.md) · [TESTING.md](TESTING.md)

---

## 1. Chuẩn bị trên máy demo

1. **Dựng lại `GoBox_Demo` vào sáng 20/12, trước giờ demo.** Seed vận hành tính mọi ngày theo ngày chạy script: đơn nhận kho hôm nay, hợp đồng hết hạn sau 4 ngày, ca quá hạn. Dựng từ hôm trước thì các mốc này lệch một ngày. Dừng API trước, rồi chạy:
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts/build-demo-db.ps1 -DropExisting
   ```
   Script xoá và dựng lại `GoBox_Demo` (không đụng `GoBox`), rồi chạy seed vận hành. Chi tiết: [database/README.md](../../database/README.md), mục "Dựng database cho buổi demo".
   Không chạy `-SeedOperationalFlows` trên `GoBox` vì script ghi đè trạng thái ô ([database/README.md](../../database/README.md), [AGENTS.md](../../AGENTS.md) mục 1).
2. **Trỏ API sang `GoBox_Demo`** bằng biến môi trường trong cửa sổ chạy API, không sửa `appsettings.json`:
   ```powershell
   $env:ConnectionStrings__DefaultConnection = "Server=localhost;Database=GoBox_Demo;Trusted_Connection=True;TrustServerCertificate=True;MultipleActiveResultSets=True"
   dotnet run --project backend/SelfStorageSystem --launch-profile http
   ```
3. **Thanh toán thật cho Flow 1:** mở tunnel và cập nhật URL webhook SePay theo [real-payment-demo.md](real-payment-demo.md) mục 3.3. Sau khi dựng DB, diễn tập một lần theo mục 3.4.
4. **Tài khoản:** mật khẩu như tài khoản test ([TESTING.md](TESTING.md)). Trên máy demo, 4 tài khoản mẫu (Customer, Staff HCM, FM HCM, BOM) dùng hộp thư thật của nhóm để nhận được email thông báo: `build-demo-db.ps1` đổi email theo file `database/private/demo-mailboxes.psd1` của máy đó (mẫu: `database/demo-mailboxes.example.psd1`). File này bị git bỏ qua; email thật không ghi vào repo vì repo public. Người trình bày hỏi Tester email đăng nhập. Dữ liệu mẫu đi theo tài khoản, nên bảng ở mục 1.1 vẫn đúng.

| Vai trò | Tài khoản mẫu | Cơ sở |
|---|---|---|
| Customer | `customer.one@example.test` (máy demo: email thật) | — |
| Facility Staff | `staff.hcm@example.test` (máy demo: email thật). Dự phòng: `staff.hcm3@example.test` | HCM-TD |
| Facility Manager | `manager.hcm@example.test` (máy demo: email thật) | HCM-TD |
| Business Operations Manager (BOM) | `operations@example.test` (máy demo: email thật) | Toàn hệ thống |
| System Admin | `administrator@example.test` | Toàn hệ thống |

Toàn bộ phần demo chạy trên cơ sở **`HCM-TD` — Kho Lê Lợi - Chi nhánh Thủ Đức**, để màn hình của Customer, Staff và FM khớp nhau (`FB14`). Cơ sở `HN-CG` chỉ dùng khi hội đồng hỏi thêm.

### 1.1 Dữ liệu mẫu dùng trong demo

Đã kiểm tra trên `GoBox_Demo` dựng ngày 18/12/2026. "Hôm nay" là ngày dựng DB. Sau khi API chạy, tác vụ nền có thể đổi trạng thái các đơn giữ chỗ quá 15 phút.

| Mã | Khách | Ô | Tình trạng | Dùng ở |
|---|---|---|---|---|
| — | — | `Gobox1-COLD-A2` (Kho đông lạnh Nhỏ) | trống | Flow 1: đặt mới 1 tháng, gói bảo hiểm Cơ bản = 2.000 thuê + 2.000 cọc + 1.000 phí đặt chỗ = **5.000 đ**. Gói Nâng cao cộng thêm 2.000 đ |
| `RES-DEMO-001` | `customer.one` | `Gobox1-A1` | đã thanh toán, ngày nhận kho là hôm nay, đã giao `staff.hcm` | Flow 2 |
| `AGR-DEMO-008` | `customer.one` | `Gobox1-B2` | đang thuê, hết hạn sau 4 ngày | Flow 3 (PIN, văn bản hợp đồng dạng tra cứu, xem trước trả kho), Flow 5 (sắp hết hạn), Flow 6 (gia hạn), Flow 7 (gửi ticket) |
| `AGR-DEMO-009` | `customer.two` | `Gobox1-COLD-B2` | đã hẹn trả kho hôm nay | Flow 3: Staff nghiệm thu, FM duyệt hoàn cọc |
| `AGR-DEMO-003` | `customer.five` | `Gobox1-COLD-A1` | đã hẹn trả kho hôm nay, cọc 2.000 đ | Flow 3: thiệt hại vượt cọc (không bắt buộc), hoặc dự phòng |
| `AGR-DEMO-001` | `customer.three` | `Gobox1-B1` | có yêu cầu nâng cấp ô đang chờ duyệt | Flow 3: FM duyệt chuyển ô |
| `AGR-DEMO-011` | `customer.four` | `Gobox1-COLD-C1` | quá hạn, đang ân hạn | Flow 6 |
| `AGR-DEMO-010` | `customer.five` | `Gobox1-C2` | quá hạn, đã hết ân hạn | Flow 6 |
| `AGR-DEMO-006` | `customer.three` | `Gobox1-C1` | ca nợ đã giải quyết | Flow 6 |
| `TKT-DEMO-001` | `customer.three` | — | ticket tại HCM-TD đang xử lý | Flow 7: dự phòng |
| — | — | `Gobox1-COLD-C2` | bảo trì | Flow 5 |

---

## 2. Phân công và thứ tự trình bày (`FB25`)

Mỗi người demo trực tiếp trên app phần mình phụ trách và tự đăng nhập ở đầu phần (Flow 0). Thứ tự theo số flow trong SRS.

| # | Flow (SRS) | Người trình bày | Đăng nhập | Thời lượng |
|---|---|---|---|---|
| 1 | Flow 1 — Đặt kho & thanh toán | Ngọc Hân (`ngochan0120`) | Customer | ~3 phút |
| 2 | Flow 2 — Nhận kho & bàn giao | DungShunNguyen | FM HCM, rồi Staff HCM | ~3 phút |
| 3 | Flow 3 — Quản lý kho đang thuê, chuyển ô, trả kho | HTnguyen (`HTnguyen91`) | Customer, Staff HCM, FM HCM | ~3 phút |
| 4 | Flow 4 — Giá, voucher, chính sách, doanh thu | zaris (`zaris0406`) | BOM | ~2,5 phút |
| 5 | Flow 5 — Quản lý cơ sở, ô kho, nhân viên | Thạch (`ThachTheStone`) | FM HCM | ~2,5 phút |
| 6 | Flow 6 — Gia hạn & quá hạn | Thạch | Customer, FM HCM | ~2 phút |
| 7 | Flow 7 — Hỗ trợ & sự cố | DungShunNguyen | Customer, FM HCM, Staff HCM | ~2,5 phút |
| 8 | Flow 8 — Quản trị hệ thống | Thạch | Admin | ~1,5 phút |

Tổng khoảng 20 phút. Mỗi phần chỉ dùng dữ liệu ghi ở dưới, để phần sau không bị ảnh hưởng.

### Flow 1 — Ngọc Hân (Customer)

1. Mở `/storage`, bấm **Đặt kho ngay** ở Kho đông lạnh Nhỏ, rồi bấm **Thuê tại đây** ở "Kho Lê Lợi - Chi nhánh Thủ Đức" (cơ sở `HCM-TD`).
2. Bước chi tiết: chọn ngày nhận, giữ thời hạn 1 tháng, rồi:
   - khai báo giá trị hàng không quá 100.000 đ và giữ gói bảo hiểm **Cơ bản** (miễn phí). Chọn gói Nâng cao thì tổng thành 7.000 đ;
   - tải 1 tệp chứng từ giá trị hàng (ảnh hoặc PDF, 1–5 tệp). Chuẩn bị sẵn tệp này trên máy demo;
   - chọn loại hàng gửi, chọn "Tự mang đến kho", đánh dấu cam kết không gửi hàng cấm;
   - đánh dấu "Đồng ý điều khoản thuê kho". Popup điều khoản mở ra; cuộn tới cuối thì nút **Tôi đồng ý** mới bấm được.

   Bấm **Kiểm tra & thanh toán**.
3. Bước báo giá: bấm **Thông tin chính xác →** để mở bảng chi phí, chỉ vào dòng "Tổng hợp đồng 5.000 đ".
4. Nếu trình bày voucher: áp `CHAOMUNG` ở ô **Mã giảm giá** để thấy báo giá giảm, rồi gỡ mã để số tiền chuyển đúng 5.000 đ. Phải làm trước khi bấm **Hoàn tất**, vì sau đó ô mã giảm giá không còn hiện.
5. Bấm **Hoàn tất**, rồi **Xem trước hợp đồng**. Popup "Hợp đồng thuê kho · Xem trước" hiện số tiền, gói bảo hiểm và điều khoản theo ngôn ngữ đang chọn (Việt hoặc Anh); bản xem trước chưa có dấu mộc. Đánh dấu "Tôi đã đọc và đồng ý…", rồi bấm **Xác nhận và thanh toán** để tạo mã QR.
6. Thanh toán VietQR. Một người trong nhóm chuyển khoản thật đúng số tiền, giữ nguyên nội dung `DH<invoiceId>`. Trang QR chuyển sang "Đã ghi nhận thanh toán".
7. Ở khối "Hợp đồng thuê kho" trên trang đó, bấm **Xem & in hợp đồng**: hợp đồng chứa nội dung khách đã đồng ý ở bước 5 và có dấu mộc.
- **Điểm nhấn:** khách chọn cơ sở và loại kho, không tự chọn ô; hệ thống giữ ô 15 phút và chống đặt trùng; giá tính ở server; khách đọc và đồng ý hợp đồng trước khi có mã QR, và hệ thống lưu đúng nội dung đã đồng ý.

### Flow 2 — DungShunNguyen (FM HCM → Staff HCM)

1. FM: `/manager/reservations`, mở `RES-DEMO-001` (`Gobox1-A1`), đơn đã giao `staff.hcm`. Có thể trình bày đổi Staff, hoặc đổi sang ô trống cùng loại trên bản đồ.
2. Staff: `/staff/dashboard`, mở việc nhận kho `RES-DEMO-001`, đối chiếu CCCD `079200000001`, bấm **Bàn giao**. PIN 6 số được kích hoạt.
3. Tuỳ chọn: chỉ ra đơn vừa đặt ở Flow 1 trong danh sách của FM.
- **Điểm nhấn:** Staff chỉ thấy việc được giao; PIN chỉ có hiệu lực sau khi Staff xác nhận bàn giao.

### Flow 3 — HTnguyen (Customer → Staff HCM → FM HCM)

1. Customer: `/customer/my-units`, hợp đồng `AGR-DEMO-008` (`Gobox1-B2`): xem PIN và mã QR cổng; đổi PIN (thử `123456` bị từ chối vì là dãy tuần tự).
2. Customer: bấm **Văn bản hợp đồng** của `AGR-DEMO-008`. Hợp đồng mẫu này có từ trước khi hệ thống lưu bản đã đồng ý, nên chỉ hiện "Bản tra cứu hợp đồng cũ" và không áp điều khoản hiện tại cho hợp đồng cũ. Hợp đồng đầy đủ có dấu mộc đã xem ở Flow 1, bước 7.
3. Customer: mở trả kho, xem trước tiền hoàn cọc, rồi **không gửi**, vì `AGR-DEMO-008` còn dùng cho Flow 6 và 7.
4. FM: `/manager/move-outs`, tab "Chờ phân công": phân công Staff cho ca trả kho `AGR-DEMO-009`. Bước này bắt buộc: Staff chỉ thấy ca đã được phân công, còn dữ liệu mẫu để `AGR-DEMO-009` và `AGR-DEMO-003` ở trạng thái chưa phân công.
5. Staff: `/staff/move-outs`, nghiệm thu `AGR-DEMO-009` (`Gobox1-COLD-B2`): checklist, ảnh, ghi hư hỏng nếu có. Nộp xong thì tải lại trang: khi chưa sửa `#314`, ca có hư hại hiện sai "Kho nguyên vẹn" ngay sau khi nộp.
6. FM: `/manager/refund-approvals`, duyệt hoàn cọc và nhập mã giao dịch chuyển khoản thủ công.
7. FM: `/manager/transfer-requests`, duyệt yêu cầu nâng cấp ô của `AGR-DEMO-001`.
8. Không bắt buộc, trình bày thiệt hại vượt cọc:
   - Staff nghiệm thu `AGR-DEMO-003` (`Gobox1-COLD-A1`, cọc 2.000 đ) như bước 5, ghi hư hỏng lớn hơn 2.000 đ (ví dụ mục mẫu "Móp méo / Kẹt ray cửa cuốn", 3.000 đ), kèm biên bản và ảnh. FM phải phân công ca này trước, như bước 4. Nộp xong thì tải lại trang (`#314`).
   - Hệ thống trừ hết cọc và lập hóa đơn phần còn thiếu, hạn thanh toán 7 ngày kể từ ngày lập.
   - Đăng nhập `customer.five@example.test`, mở `/customer/billing?tab=returns`: thấy phí còn phải trả, hạn thanh toán và ghi chú. Bấm **Biên bản nghiệm thu #…** để mở số thiệt hại, số cọc đã trừ và ảnh.
- **Điểm nhấn:** công thức hoàn cọc hiện trước khi khách gửi; duyệt hoàn cọc xong thì PIN bị thu hồi; thiệt hại vượt cọc thì có hóa đơn phần thiếu kèm chứng từ, không để số dư âm.

### Flow 4 — zaris (BOM)

1. `/ops/pricing`: đổi giá một loại kho với ngày hiệu lực trong tương lai; giải thích hợp đồng đang chạy giữ giá đã chốt.
2. Cùng trang: tạo voucher (loại kho, số tháng tối thiểu, hạn dùng, giới hạn lượt); thử nhập ngày kết thúc trước ngày bắt đầu để thấy lỗi.
3. `/ops/policies`: chính sách cọc, hủy, gia hạn, quá hạn theo phiên bản.
4. `/ops/revenue`: báo cáo doanh thu, tìm khoản thu từ Flow 1.
- **Điểm nhấn:** BOM quản lý giá và chính sách toàn hệ thống; FM không sửa giá.

### Flow 5 — Thạch (FM HCM)

1. `/manager/dashboard`: số ô theo trạng thái và việc trong ngày; chỉ có dữ liệu `HCM-TD`.
2. `/manager/units`: bản đồ ô, ô bảo trì `Gobox1-COLD-C2`, đổi trạng thái một ô.
3. `/manager/facility-users`: tạo tài khoản Staff mới cho `HCM-TD` (mật khẩu ít nhất 6 ký tự), khoá rồi mở lại.
4. `/manager/expiring-contracts`: hợp đồng sắp hết hạn (`AGR-DEMO-008`) và các ca trả kho.
- **Điểm nhấn:** FM chỉ thao tác trong cơ sở được gán.

### Flow 6 — Thạch (Customer → FM HCM)

1. Customer: `/customer/my-units`, `AGR-DEMO-008` sắp hết hạn: gia hạn theo số tháng chính sách cho phép, xem hóa đơn gia hạn. Không chuyển khoản thật lần hai.
2. FM: `/manager/delinquent-cases`: `AGR-DEMO-011` (đang ân hạn), `AGR-DEMO-010` (hết ân hạn), `AGR-DEMO-006` (đã giải quyết); ghi một hành động nhắc nợ.
3. Giải thích quy tắc theo SRS `BR-REN-02..04`: phí trễ là 0 đồng nếu không có biểu phí áp dụng. Quy tắc 150% giá thuê ngày chỉ áp dụng khi được cấu hình và có hiệu lực. Khóa truy cập từ `D+1`, hệ thống tự tạo ticket hỗ trợ để FM giao Staff gọi nhắc trong 5 ngày (`EndDate` đến `EndDate + 4`), thanh lý sau 4 ngày kể từ `EndDate` (tịch thu 100% cọc và quyền xử lý hàng hóa).

### Flow 7 — DungShunNguyen (Customer → FM HCM → Staff HCM)

1. Customer: `/customer/support`, tạo ticket cho `AGR-DEMO-008`, đính kèm ảnh.
2. FM: `/manager/tickets`, gán ticket cho Staff HCM.
3. Staff: `/staff/support-tickets`, trả lời; tuỳ chọn đề xuất phí bồi thường; hoàn tất ticket.
4. FM: `/manager/charge-proposals`, duyệt hoặc từ chối đề xuất phí.
5. Customer: xác nhận đã khắc phục và đánh giá 1–5 sao.
- **Dự phòng:** `TKT-DEMO-001` đang xử lý tại `HCM-TD`.

### Flow 8 — Thạch (Admin)

1. `/admin/users`: tìm `customer.two@example.test`, khoá rồi mở lại; mở `/admin/users/:id` để gán vai trò và cơ sở. Không khoá tài khoản đang dùng cho demo.
2. `/admin/login-history` và `/admin/audit-log`: lọc các thao tác vừa làm trong buổi demo.
- **Điểm nhấn:** tài khoản bị khoá bị từ chối ngay ở request kế tiếp, kể cả khi JWT cũ chưa hết hạn.

---

## 2.1 Chi tiết kỹ thuật BE (API, Hàm, Lý do tham số) & Câu hỏi biên từng Flow

### Flow 1 — Đặt kho & Thanh toán (`Customer`, Ngọc Hân)

- **API & Hàm BE chính:**
  - `POST /api/v1/pricing/quote` → `FacilitiesV1Controller.Quote` → `ICustomerCatalogService.GetPricingQuoteAsync(...)`
  - `POST /api/v1/reservations` → `ReservationsV1Controller.Create` → `ICustomerReservationService.CreateReservationAsync(...)`. Request mang thêm `acceptedTermsVersion`, `acceptedContract` (giá đã xem) và `acceptedPlans`; `RentalContractSnapshot.AcceptAsync` lưu nội dung đã đồng ý vào `booking_terms.accepted_terms_json`. Khi hợp đồng được tạo, `RentalContractSnapshot.CaptureAsync` chép sang `rental_agreements.contract_snapshot_json` (FR-1-16b/c).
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
  4. *Hỏi: Giá hoặc điều khoản đổi trong lúc khách đang đọc bản xem trước thì sao?*
     → Server so giá, phiên bản điều khoản và danh sách gói bảo hiểm khách gửi lên với báo giá hiện tại. Lệch thì trả `409 Reservation.TermsChanged` và khách phải xem lại; không tạo đơn với điều khoản cũ.
  5. *Hỏi: Sau này đổi điều khoản thì hợp đồng đã ký có đổi theo không?*
     → Không. Hợp đồng hiển thị từ `contract_snapshot_json`, được ghi một lần khi tạo hợp đồng. Hợp đồng tạo trước khi có bản lưu chỉ hiện bản tra cứu, không áp hồi tố.

### Flow 2 — Điều phối & Nhận kho (`Facility Manager` + `Facility Staff`, DungShunNguyen)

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

### Flow 3 — Quản lý ô đang thuê, Trả kho & Hoàn cọc (`Customer` + `Staff` + `Manager`, HTnguyen)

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
     → Phí hư hỏng trừ hết vào tiền cọc (`refund = 0`). Phần vượt được lập hóa đơn thiếu hụt `INV-PEN-…`, hạn thanh toán 7 ngày kể từ ngày lập (FR-3-13a). Metadata hóa đơn lưu biên bản, số thiệt hại, số cọc đã trừ và ảnh. Khách nhận thông báo trong app "[CẢNH BÁO CÔNG NỢ] …", không có email; FR-3-13a tính hạn từ lúc hóa đơn và biên bản có trên nền tảng, không phụ thuộc email. Hợp đồng có bản lưu mà thiếu biên bản hoặc ảnh thì bị từ chối với `Inspection.MissingEvidence`.
  3. *Hỏi: Chuyển kho (`transfer`) giữa chừng thì ô cũ nhả ra khi nào?*
     → Ô cũ chỉ nhả sau khi Staff hoàn tất bàn giao nhận lại ô cũ và bàn giao ô mới (`#25`), tránh tình trạng khách vẫn còn đồ ở ô cũ mà hệ thống đã bán cho người khác.

### Flow 4 — Giá, Voucher & Chính sách (`Business Operations Manager`, zaris)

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

### Flow 5 — Quản lý cơ sở, ô kho & nhân viên (`Facility Manager`, Thạch)

- **API & Hàm BE chính:**
  - `GET/POST /api/v1/manager/facilities/{facilityId}/units` → `ManagerController`: xem và tạo ô kho của cơ sở.
  - `GET/POST /api/v1/manager/staffs`, `PUT /api/v1/manager/staffs/{staffUserId}`, `PATCH /api/v1/manager/staffs/{staffUserId}/status` → `ManagerController`: tạo, sửa, khoá/mở tài khoản Staff của cơ sở.
  - `GET /api/v1/manager/agreements/expiring-cases` → `ManagerController`: hợp đồng sắp hết hạn và ca trả kho.
- **Vì sao dùng các tham số này?** `facilityId` luôn được đối chiếu với cơ sở FM được gán, nên FM `HCM-TD` không xem hay sửa được `HN-CG`.

### Flow 6 — Gia hạn & quá hạn (`Customer` + `Facility Manager`, Thạch)

- **API & Hàm BE chính:**
  - `POST /api/v1/rentals/{agreementId}/renew`, `POST /api/v1/renewals/{renewalId}/cancel` → `RentalsV1Controller`.
  - `GET /api/v1/manager/facilities/{facilityId}/delinquent-cases`, `POST /api/v1/manager/delinquent-cases/{id}/actions` → `ManagerController`.
  - `POST /api/v1/manager/agreements/{agreementId}/liquidate` → `ManagerV1Controller`.
  - `POST /api/v1/staff/agreements/{agreementId}/lock-access` → `StaffV1Controller`.

### Flow 7 — Hỗ trợ & sự cố (`Customer` + `Facility Manager` + `Facility Staff`, DungShunNguyen)

- **API & Hàm BE chính:**
  - `POST /api/customer/support-tickets`, `POST /api/customer/support-tickets/{id}/messages`, `POST /api/customer/support-tickets/{id}/confirm-and-rate` → `CustomerSupportTicketsController`.
  - `GET /api/v1/manager/tickets`, `GET /api/v1/manager/tickets/{ticketId}/charge-proposals`, `PUT /api/v1/manager/charge-proposals/{id}/decide` → `ManagerController`.
  - `PUT /api/staff/tickets/{id}/assign`, `POST /api/staff/tickets/{id}/messages`, `POST /api/staff/tickets/{id}/propose-charge`, `PUT /api/staff/tickets/{id}/complete` → `StaffController`.

### Flow 8 — Quản trị: Phân quyền, Cơ sở & Audit Log (`System Admin`, Thạch)

- **API & Hàm BE chính:**
  - `AdminController` (`/api/admin/...` — quản lý tài khoản, gán role `Customer / Staff / Manager / Operations / Admin`, gán `facilityId`, khóa/mở khóa tài khoản, xem login history & audit log).
- **Vì sao dùng các tham số này?**
  - Tách `role` (làm được hành động gì) và `facilityId` (làm ở chi nhánh nào) để một Staff/FM chỉ thao tác đúng chi nhánh `HCM-TD` hoặc `HN-CG`, còn BOM/Admin có phạm vi toàn hệ thống.
- **Câu hỏi biên / ngoài lề:**
  1. *Hỏi: Tài khoản bị Admin khóa khi đang giữ JWT còn hạn thì sao?*
     → Ở mỗi request, `Program.cs` (`OnTokenValidated`) đọc lại trạng thái tài khoản; khác `active` thì trả `401`, kể cả khi JWT cũ chưa hết hạn. Đăng nhập mới cũng bị chặn.
  2. *Hỏi: Làm sao truy vết nếu có người sửa giá hoặc duyệt hoàn cọc sai?*
     → Mọi thao tác thay đổi dữ liệu (đổi giá, tạo voucher, bàn giao, đổi ô, duyệt hoàn tiền, khóa tài khoản) đều ghi `audit_logs` kèm `userId`, thời gian, hành động và đối tượng tác động (`FR-C-07`).

---

## 2.2 Chi tiết kỹ thuật FE (Page, Component, API/Usecase, Lý do thiết kế) & Câu hỏi biên từng Flow

### Flow 1 — Đặt kho & Thanh toán (`Customer`, Ngọc Hân)

- **Page, Component & Service FE chính:**
  - `CustomerStorageBooking.jsx` / `StorageCatalog.jsx` / `BookingFlow.jsx` (chọn cơ sở, loại kho, ngày nhận, thời hạn, loại hàng gửi, voucher, bảo hiểm)
  - `CustomerQrPayment.jsx` & `CustomerPaymentCheckout.jsx` (hiển thị VietQR, đếm ngược giữ chỗ, lắng nghe SignalR / polling trạng thái thanh toán)
  - `RentalContractDialog.jsx`, `RentalContractDocument.jsx`, `CompanySeal.jsx`, `PaidAgreement.jsx` (xem trước, đồng ý, xem và in hợp đồng), usecase `rentalContract.js`, `rentalTerms.js`
  - Service & Usecase: `customerReservationService.js`, `customerPaymentService.js`, `pricingService.js`, `liveBookingQuote.js`, `pricingBookingFlow.js`, `paymentRealtime.js`, `sepayQr.test.js`
- **Vì sao thiết kế UI/State như vậy?**
  - `liveBookingQuote.js` chỉ dùng kết quả báo giá trả về từ `POST /api/v1/pricing/quote` thay vì tự cộng trừ tiền ở client để đảm bảo **con số trên nút Thanh toán khớp 100% với hóa đơn BE**.
  - `CustomerQrPayment.jsx` dùng `paymentRealtime.js` kết hợp SignalR + fallback polling có giới hạn để khi SePay bắn webhook, màn hình tự chuyển sang biên nhận (`#240`) mà khách không cần F5 và không gửi email trùng.
  - `BookingFlow.jsx` ẩn bước chọn ô cụ thể của khách, chỉ cho chọn `facilityId + unitTypeId` (`D6`).
  - Nút thanh toán ở bước báo giá mở bản xem trước hợp đồng; mã QR chỉ được tạo sau khi khách đồng ý. Khóa xem trước gồm báo giá, thông tin liên hệ và ngôn ngữ: đổi một trong số đó thì phải xem lại.
- **Câu hỏi biên / ngoài lề FE:**
  1. *Hỏi: Khách F5 lại trang QR giữa chừng hoặc mất mạng tạm thời thì có mất đơn hay tạo 2 đơn trùng không?*
     → Đơn & `paymentId` giữ trên URL/route (`CustomerReservationDetail.jsx` / `CustomerQrPayment.jsx`), tải lại trang vẫn lấy đúng trạng thái hóa đơn hiện tại từ `customerPaymentService.js`, không tạo đơn thứ hai.
  2. *Hỏi: Khách nhập mã voucher sai định dạng, hết hạn hoặc chưa đủ số tháng tối thiểu thì FE xử lý thế nào?*
     → Báo lỗi inline ngay bước báo giá mà không làm mất dữ liệu form đã nhập (ngày nhận, loại hàng gửi, bảo hiểm).
  3. *Hỏi: Trên màn hình điện thoại (375px–390px), bảng báo giá và biên nhận thanh toán có bị vỡ khung không?*
     → Đã chuẩn hóa responsive cho bảng thông tin & biên nhận ở `375px` (`#240`), danh sách ô cuộn ngang gọn trong khung (`#241`).

### Flow 2 — Điều phối & Nhận kho (`Facility Manager` + `Facility Staff`, DungShunNguyen)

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

### Flow 3 — Quản lý ô đang thuê, Trả kho & Hoàn cọc (`Customer` + `Staff` + `Manager`, HTnguyen)

- **Page, Component & Service FE chính:**
  - **Customer:** `CustomerMyUnits.jsx`, `CustomerStorageDetail.jsx`, `CustomerStoragePass.jsx`, `CustomerReturns.jsx`, `CustomerBilling.jsx` (`customerRentalService.js`, `earlyMoveOut.js`, `transferPayment.js`, `storageEntryAccess.js`)
  - **Staff & Manager:** `StaffInspectionsPage.jsx`, `InspectionFormModal.jsx`, `MoveOutInspection.jsx`, `ManagerRefundApprovals.jsx`, `ManagerTransferRequests.jsx`, `ManagerAgreementDetailPage.jsx` (`moveOutSettlement.js`, `refundPayout.js`, `managerMoveOut.js`, `managerTransfers.js`)
- **Vì sao thiết kế UI/State như vậy?**
  - `CustomerReturns.jsx` dùng `earlyMoveOut.js` hiển thị trước cảnh báo **"Trả kho sớm không hoàn tiền thuê chưa sử dụng"** và preview số tiền hoàn cọc trước khi khách bấm gửi yêu cầu.
  - `CustomerStoragePass.jsx` hiển thị rõ trạng thái PIN (chưa kích hoạt / đang hoạt động / bị khóa tạm thời) theo `storageEntryAccess.js`.
  - `InspectionFormModal.jsx` & `MoveOutInspection.jsx` tính trực tiếp phí hư hỏng trừ vào cọc để Manager kiểm tra một màn hình duy nhất ở `ManagerRefundApprovals.jsx` (`D17`).
  - `RentalWorkspace.jsx` thêm thao tác **Văn bản hợp đồng** mở `RentalContractDialog.jsx`; hợp đồng thiếu bản lưu hiện bản tra cứu. `CustomerReturns.jsx` hiện hạn thanh toán và biên bản nghiệm thu (thiệt hại, cọc đã trừ, ảnh) khi thiệt hại vượt cọc.
- **Câu hỏi biên / ngoài lề FE:**
  1. *Hỏi: Khách đổi ngôn ngữ VI ↔ EN ở giữa luồng (ví dụ đang mở modal nghiệm thu hoặc chi tiết hợp đồng) thì có bị trắng trang hay mất nhãn không?*
     → Tất cả nhãn dùng từ điển `src/locales` (không dịch tên riêng/dữ liệu nhập), và các hộp thoại song ngữ fallback an toàn (`#189`).
  2. *Hỏi: Khách mở tab `CustomerBilling.jsx` hoặc `CustomerSupport.jsx` và bấm nút nhiều lần khi mạng chậm thì có tạo request trùng không?*
     → Các nút submit (gửi yêu cầu trả kho, đổi PIN, gửi phản hồi hỗ trợ, duyệt hoàn tiền) đều khóa `isSubmitting` trong khi request đang chạy.
  3. *Hỏi: Khi Manager gõ ghi chú nội bộ trên ticket hỗ trợ (`ManagerTicketsPage.jsx`), khách ở `CustomerSupport.jsx` có thấy nhầm không?*
     → FE tách riêng tab/loại tin **Ghi chú nội bộ** và **Phản hồi khách** (`#240`), giới hạn 255 ký tự theo cột DB và chỉ render tin công khai bên phía Customer.

### Flow 4 — Giá, Voucher & Chính sách (`Business Operations Manager`, zaris)

- **Page, Component & Service FE chính:**
  - `ManagerPricing.jsx`, `AdminPoliciesPage.jsx`, `AdminUnitTypesPage.jsx`
  - Mặt bằng 3D (UC-37) dùng `WarehouseBuilder.jsx`, `warehousePlan.js`, `WarehouseRateDialog.jsx` và `warehousePlanService.js`. BOM chọn số lượng từng loại, tạo nhanh, kiểm tra giá và xuất bản. Chọn ô để xem. Chỉ xóa mềm sau khi xác nhận ô khả dụng chưa có lịch sử nghiệp vụ. Mỗi khu có 12 vị trí.
  - Khi demo trên dữ liệu dùng chung, thêm khu và thử Ctrl+Z trước khi lưu. Chỉ thử xóa nháp trên cơ sở riêng vì thao tác áp dụng cho toàn cơ sở. Giá nhanh có hiệu lực ngay, kể cả khi bỏ nháp. Muốn xuất bản phải có giá hiệu lực cho từng loại tại cơ sở đích.
  - Service & Usecase: `facilityRates.js`, `voucherErrors.js` (`#250`), `pricingService.js`, `adminPoliciesService.js`
- **Vì sao thiết kế UI/State như vậy?**
  - `ManagerPricing.jsx` gom đầy đủ các field kiểm soát voucher (`code`, `validFrom`, `validTo`, `discountValue`, `maxDiscountAmount`, `usageLimit`, `perCustomerLimit`, `rules[].unitTypeId`, `rules[].minimumMonths`) và hiển thị cột `usedCount / usageLimit`, `unit_type`, `minimum_months` ngay ở bảng danh sách (`#250`).
  - Dùng `voucherErrorText(err, fallback, lang)` (`voucherErrors.js`) và `rateErrorText(...)` (`facilityRates.js`) để dịch lỗi BE (`Operations.*`, `Validation.Failed`) sang tiếng Việt/Anh dễ hiểu theo từng field thay vì hiện raw error code.
- **Câu hỏi biên / ngoài lề FE:**
  1. *Hỏi: BOM để trống `maxDiscountAmount` (với voucher giảm theo %) hoặc nhập `validTo` trước `validFrom` thì FE phản ứng sao?*
     → Validation phía FE + `voucherErrorText` chỉ rõ lỗi từng trường (`Ngày kết thúc phải sau ngày bắt đầu`, `Giá trị giảm không hợp lệ`) ngay trên form tạo voucher.
  2. *Hỏi: Khi BOM bật/tắt trạng thái voucher (`Active ↔ Inactive`) trong lúc có lỗi mạng hoặc lỗi quyền thì UI có bị lệch trạng thái nút gạt không?*
     → Chỉ cập nhật state danh sách sau khi API `PUT /api/v1/manager/promotions/{id}/status` trả về thành công; nếu lỗi sẽ giữ nguyên trạng thái cũ và hiện thông báo lỗi.

### Flow 8 — Quản trị: Phân quyền, Cơ sở & Audit Log (`System Admin`, Thạch)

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
