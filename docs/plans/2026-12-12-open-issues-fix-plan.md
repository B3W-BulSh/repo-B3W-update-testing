# Kế hoạch sửa 16 issue đang mở (12/12/2026)

**Thực hiện:** từng task do người dùng giao (người hoặc agent sonnet-coder/sonnet-tester), không tự chạy cả plan.

**Mục tiêu:** đóng 16 issue đang mở trên repo A, ưu tiên các lỗi ảnh hưởng tiền thật và bảo mật trước buổi demo chuyển khoản thật.

**Cách làm:** mỗi task là một issue, một nhánh `fix/<số>-…` tách từ `dev`, một PR vào `dev` ghi `Fixes #<số>`. Lỗi code thì viết test tái hiện trước (test phải fail), sửa, rồi chạy lại cả bộ test. Sau khi merge, người merge đóng issue bằng tay (WORKFLOW 4.4).

**Công nghệ:** .NET 8 + EF Core (SQL Server), React/Vite, xUnit + Moq + EF InMemory, `node --test`, Playwright.

**Nguồn:** GitHub Issues repo A; kết quả rà soát trên `dev` @ `f5e75b0` (12/12/2026). Backend test tại commit này: 469/469 pass (bỏ `Quarantine`, `LiveSql`). Frontend `npm test`: 92/92 pass.

> **Lưu ý giai đoạn:** `CLAUDE.local.md` mục 2 vẫn ghi "giai đoạn tài liệu, tạm dừng code". Ngày 12/12 người dùng đã yêu cầu sửa code (#107, PR #124). Task có code (đánh dấu 🔒) chỉ bắt đầu khi người dùng xác nhận đã quay lại code. Task tài liệu (#102, #105) làm được ngay.

## Ràng buộc chung

- PR chỉ vào `dev`. Không merge vào `main`, không dùng quyền admin trừ khi người dùng yêu cầu cho đúng PR đó.
- Commit theo Conventional Commits, không có dòng `Co-Authored-By` hay ghi công AI.
- Không ghi secret, số tài khoản, connection string vào code, test, issue hay PR (repo public).
- Không xoá test, không nới assert, không đánh `Quarantine` mà không ghi lý do vào issue.
- Lệnh test backend: `dotnet test backend/SelfStorageSystem.sln --filter "Category!=Quarantine&Category!=LiveSql"`. Worktree mới cần copy `backend/SelfStorageSystem/appsettings.json` từ cây chính (không commit).
- Lệnh frontend: trong `frontend/`: `npm test`, `npm run lint`, `npm run build`.
- Luật hoàn tiền và chuyển ô là luật nghiệp vụ: task nào đổi luật phải có quyết định của nhóm ghi trong issue trước khi code.

## Điểm cần soát khi review

1. **Webhook và job chạy cùng lúc** (#20, #24): SePay báo thanh toán đúng lúc job hết hạn chạy. Mong đợi: không vừa xác nhận đơn vừa hủy, không tạo hai khoản hoàn tiền cho cùng một payment. Test nằm ở Task 3 và Task 2.
2. **Khách trả một phần, rồi trả nốt sau khi hết hạn** (#24): payment đầu được hoàn theo Task 2; payment sau đi đường `REFUND-LATE-` đã có. Mong đợi: hai khoản hoàn riêng, tổng bằng tổng đã trả. Test ở Task 2.
3. **Khóa đăng nhập bị lạm dụng để khóa người khác** (#23): kẻ xấu nhập sai mật khẩu của email người khác. Mong đợi: chỉ khóa tạm (15 phút), không đổi `users.status` sang `locked`, thông báo không lộ email có tồn tại hay không. Test ở Task 4.
4. **Hợp đồng kết thúc theo đường khác** (#71): ngoài trả kho bình thường còn thanh lý, hủy khẩn cấp, hoàn cọc qua quầy. Mong đợi: mọi đường kết thúc đều thu hồi PIN. Test ở Task 1 bao các điểm kết thúc đã liệt kê.
5. **Giờ địa phương** (#114, #71): test và kiểm tra giờ mở cửa dùng múi giờ cơ sở `Asia/Ho_Chi_Minh`, máy CI chạy UTC. Test ở Task 13 phải pass ở mọi giờ trong ngày.

---

## Thứ tự và người phụ trách

| Ưu tiên | Task | Issue | Mức | Người nhận (theo issue) | Loại |
|---|---|---|---|---|---|
| P0 | 1 | #71 PIN mở cửa sau khi trả kho | high | HTnguyen91 | 🔒 code BE |
| P0 | 2 | #24 Hết hạn giữ chỗ sau khi trả một phần không hoàn tiền | high | DungShunNguyen | 🔒 code BE |
| P0 | 3 | #20 Worker hủy chuyển ô đã trả tiền | high | HTnguyen91 | 🔒 code BE |
| P0 | 4 | #23 Không giới hạn đăng nhập sai | high | DungShunNguyen | 🔒 code BE |
| P1 | 5 | #79 Tên loại kho V2 lỗi font | high | (trống) | 🔒 SQL + script |
| P1 | 6 | #25 Chuyển ô giải phóng ô cũ quá sớm (BR-07) | high | HTnguyen91 | 🔒 code BE, cần chốt luật |
| P1 | 7 | #62 FM không thấy đơn đặt kho chưa thanh toán | medium | (trống) | 🔒 code BE + FE |
| P1 | 8 | #73 Mã khuyến mại sai khóa nút thanh toán | medium | zaris0406 | 🔒 code FE |
| P1 | 9 | #48 Dữ liệu kho V2 | medium | zaris0406 | 🔒 SQL + FE |
| P1 | 10 | #27 BOM quản lý chính sách thuê | high | DungShunNguyen, ngochan0120 | 🔒 tính năng BE + FE, cần chốt phạm vi |
| P2 | 11 | #46 Không build với SDK 8.0.1xx | low | HTnguyen91 | 🔒 code BE |
| P2 | 12 | #40 Test LiveSql dùng chung DB | low | ThachTheStone | 🔒 test (PR #49) |
| P2 | 13 | #114 Test giờ mở cửa fail lúc 03:00 | low | ThachTheStone | 🔒 test |
| P2 | 14 | #99 E2E Flow 1 chập chờn | low | DungShunNguyen, ThachTheStone | 🔒 test E2E |
| P2 | 15 | #105 SRS FR-3-12 mâu thuẫn D17 | low | ThachTheStone | docs |
| P2 | 16 | #102 README E2E ghi sai | low | (trống) | docs |

P0 nên xong trước buổi demo chuyển khoản thật (xem `docs/qa/real-payment-demo.md`).

---

### Task 1 🔒: Thu hồi PIN khi hợp đồng kết thúc (#71)

**Files:**
- Modify: `backend/SelfStorageSystem.Infrastructure/Services/CustomerRentalService.cs` (hàm `UnlockUnitAsync`, khoảng dòng 712–790)
- Create: `backend/SelfStorageSystem.Infrastructure/Services/AccessCredentialRevoker.cs`
- Modify (gọi helper tại các điểm đặt hợp đồng sang `completed`/`terminated`): `CustomerPaymentService.cs:1018`, `FacilityManagerService.Flow6V1.cs:142`, `FacilityManagerService.Tickets.cs:1949`, `FacilityStaffService.Flow3And6V1.cs:640,644`, `FacilityStaffService.TicketsAndInspections.cs:1270,1552`, `FacilityStaffService.UnitsAndHandovers.cs:1169`
- Test: `backend/SelfStorageSystem.Tests/CustomerRentalServiceTests.cs`, `backend/SelfStorageSystem.Tests/FacilityStaffServiceTests.cs`

**Interfaces:**
- Produces: `internal static class AccessCredentialRevoker { static int RevokeActive(RentalAgreement agreement, DateTimeOffset now); }`: đặt mọi credential `active` của hợp đồng thành `CredentialStatusConstants.Revoked`, `RevokedAt = now`, trả số credential đã thu hồi. Yêu cầu `agreement.AccessCredentials` đã được load.
- Dùng lỗi có sẵn `RentalErrors.AgreementNotActive`.

- [ ] **Bước 1: Viết test fail:** `UnlockUnitAsync_ShouldThrowAgreementNotActive_WhenAgreementCompleted`. Hợp đồng `completed`, credential PIN `active`, PIN đúng. Assert ném `AppException` với mã `RentalErrors.AgreementNotActive.Code`.
- [ ] **Bước 2: Viết test fail:** `InspectMoveOut_ShouldRevokeAllActiveCredentials_WhenAgreementCompletes` trong `FacilityStaffServiceTests.cs`. Sau khi nghiệm thu làm hợp đồng `completed`, mọi `AccessCredentials` có `Status == "revoked"` và `RevokedAt != null`.
- [ ] **Bước 3: Chạy hai test**, mong đợi FAIL:
  `dotnet test backend/SelfStorageSystem.sln --filter "FullyQualifiedName~AgreementNotActive_WhenAgreementCompleted|FullyQualifiedName~ShouldRevokeAllActiveCredentials"`
- [ ] **Bước 4: Sửa `UnlockUnitAsync`:** ngay sau bước "Must be checked in", nếu `agreement.Status` không thuộc `{active, expiring_soon, overdue}` thì ném `RentalErrors.AgreementNotActive`. Hợp đồng `overdue` vẫn đi tiếp tới kiểm tra nợ hiện có.
- [ ] **Bước 5: Tạo `AccessCredentialRevoker.RevokeActive`** và gọi ở từng điểm kết thúc liệt kê ở mục Files, sau dòng đổi trạng thái, trước `SaveChangesAsync`. Điểm nào chưa `Include(AccessCredentials)` thì thêm `Include`.
- [ ] **Bước 6: Chạy lại hai test**, mong đợi PASS. Chạy cả bộ test backend, mong đợi 0 fail.
- [ ] **Bước 7: Commit:** `fix(be): revoke access credentials when an agreement ends (#71)`

### Task 2 🔒: Hoàn tiền khi giữ chỗ hết hạn sau khi khách trả một phần (#24)

**Files:**
- Modify: `backend/SelfStorageSystem.Infrastructure/Services/ReservationHoldExpiryService.cs` (khối hủy hóa đơn, khoảng dòng 113–120)
- Modify: `backend/SelfStorageSystem.Infrastructure/Services/FacilityManagerService.Financials.cs:482` (`ResolveRefundType`)
- Test: `backend/SelfStorageSystem.Tests/CustomerReservationAndPaymentTests.cs`

**Interfaces:**
- Produces: khóa idempotency mới `REFUND-EXPIRED-{payment.Id}`. `ResolveRefundType` trả `payment_adjustment` cho khóa này.

- [ ] **Bước 1: Viết test fail:** `ReleaseExpiredHolds_ShouldCreatePendingRefund_WhenInvoicePartiallyPaid`. Reservation `awaiting_deposit`, `HoldUntil` đã qua, invoice `partially_paid` với `PaidAmount = 100000`, một payment `succeeded` 100000. Sau `ReleaseExpiredHoldsAsync`: reservation hết hạn, invoice `voided`, đúng **một** `Refund` có `Amount = 100000`, `Status = pending`, `IdempotencyKey = "REFUND-EXPIRED-<paymentId>"`.
- [ ] **Bước 2: Viết test fail:** `ReleaseExpiredHolds_RunTwice_ShouldNotDuplicateRefund`. Gọi hai lần, vẫn đúng một `Refund`.
- [ ] **Bước 3: Viết test fail:** `ResolveRefundType_ExpiredPrefix_IsPaymentAdjustment`.
- [ ] **Bước 4: Chạy test**, mong đợi FAIL.
- [ ] **Bước 5: Sửa service:** với invoice của reservation hết hạn có `PaidAmount > 0`, hủy invoice và tạo một `Refund` cho mỗi payment `succeeded` (Provider, Currency lấy từ payment; Reason: "Reservation hold expired after partial payment."). Bỏ qua payment đã có refund cùng khóa. Thêm prefix `REFUND-EXPIRED-` vào nhánh `payment_adjustment` của `ResolveRefundType`.
- [ ] **Bước 6: Chạy test**, mong đợi PASS. Chạy cả bộ test backend.
- [ ] **Bước 7: Commit:** `fix(be): refund partial payments when a reservation hold expires (#24)`

### Task 3 🔒: Không để worker ghi đè chuyển ô vừa thanh toán (#20)

**Files:**
- Modify: `backend/SelfStorageSystem.Infrastructure/BackgroundJobs/TransferExpiryWorker.cs:84-112`
- Test: `backend/SelfStorageSystem.Tests/TransferWebhookRegressionTests.cs`

**Interfaces:**
- Produces: hủy có điều kiện bằng `ExecuteUpdateAsync` trên `UnitTransferRequests` với `WHERE Id = @id AND Status = @expectedStatus`. Chỉ khi số dòng cập nhật bằng 1 mới trả ô đích về `available` và hủy hóa đơn.

- [ ] **Bước 1: Viết test fail:** `Sweep_ShouldNotCancel_WhenTransferBecamePaidAfterLoad`. Dựng transfer `pending_payment` quá hạn giữ; giả lập webhook đổi sang `paid` giữa lúc tải và lúc ghi (tách logic hủy thành method `internal Task<bool> TryCancelUnpaidAsync(SelfStorageDbContext db, long transferId, DateTimeOffset now, CancellationToken ct)` để test gọi trực tiếp sau khi đổi trạng thái). Assert trả `false`, transfer vẫn `paid`, ô đích vẫn `reserved`.
- [ ] **Bước 2: Chạy test**, mong đợi FAIL.
- [ ] **Bước 3: Cài `TryCancelUnpaidAsync`** và tương tự `TryCancelOverdueMoveOutAsync(db, transferId, today, ct)` cho nhánh `paid` quá ngày dọn, dùng cập nhật có điều kiện như trên. EF InMemory không hỗ trợ `ExecuteUpdateAsync`: nếu test dùng InMemory thì dùng SQLite in-memory cho test này, hoặc kiểm tra lại trạng thái trong transaction `Serializable` (chọn một cách, ghi lý do trong PR).
- [ ] **Bước 4: Chạy test**, mong đợi PASS. Chạy cả bộ test backend.
- [ ] **Bước 5: Commit:** `fix(be): cancel expired transfers only if their status is unchanged (#20)`

### Task 4 🔒: Giới hạn đăng nhập sai (#23)

**Files:**
- Modify: `backend/SelfStorageSystem.Infrastructure/Services/AuthService.cs` (`LoginAsync`, dòng 48–92)
- Create: `backend/SelfStorageSystem.Infrastructure/Services/LoginAttemptTracker.cs`
- Modify: `backend/SelfStorageSystem/Program.cs` (bật `AddRateLimiter` với `RateLimitingSettings.AuthPolicyName`; settings đã đăng ký ở `DependencyInjection.cs:39` nhưng chưa có limiter nào dùng)
- Modify: `backend/SelfStorageSystem/Controllers/AuthController.cs` (`[EnableRateLimiting(RateLimitingSettings.AuthPolicyName)]` cho login)
- Modify: `backend/SelfStorageSystem.Domain/Errors/AuthErrors.cs` (thêm `LoginTemporarilyLocked(long remainingMinutes)`)
- Test: `backend/SelfStorageSystem.Tests/LoginHistoryFlowTests.cs`

**Interfaces:**
- Produces: `public interface ILoginAttemptTracker { bool IsLocked(string email, out TimeSpan remaining); int RecordFailure(string email); void Reset(string email); }`, cài bằng `IMemoryCache` (giống `OtpService`). Giá trị: tối đa **5** lần sai trong **15 phút**, khóa **15 phút**.
- Không đổi `users.status`. Khóa theo email đã chuẩn hóa, áp cả khi email không tồn tại (không lộ email có hay không).

- [ ] **Bước 1: Viết test fail:** `Login_ShouldReturnTemporarilyLocked_AfterFiveWrongPasswords`. 5 lần sai → lần 6 với **mật khẩu đúng** vẫn bị `LoginTemporarilyLocked`; `LoginHistory` có dòng kết quả `Blocked`.
- [ ] **Bước 2: Viết test fail:** `Login_ShouldResetCounter_AfterSuccess`. 4 lần sai, 1 lần đúng, 4 lần sai nữa → chưa khóa.
- [ ] **Bước 3: Viết test fail:** `Login_UnknownEmail_IsLockedTheSameWay`.
- [ ] **Bước 4: Chạy test**, mong đợi FAIL.
- [ ] **Bước 5: Cài `LoginAttemptTracker`**, gọi trong `LoginAsync`: kiểm tra khóa trước khi verify mật khẩu; sai thì `RecordFailure`; đúng thì `Reset`. Đăng ký DI singleton.
- [ ] **Bước 6: Bật rate limiter** cố định theo IP: `AuthPermitLimit`/`AuthWindowSeconds` cho endpoint login, trả 429.
- [ ] **Bước 7: Chạy test**, mong đợi PASS. Chạy cả bộ test backend. Chạy E2E đăng nhập (`frontend/e2e`) vì E2E đăng nhập nhiều lần liên tiếp; nếu vượt giới hạn 10 lần/phút thì tăng giới hạn qua cấu hình Development, không tắt limiter.
- [ ] **Bước 8: Commit:** `fix(be): lock login temporarily after repeated failures (#23)`

### Task 5 🔒: Sửa font tên loại kho V2 (#79)

**Files:**
- Modify: `scripts/setup-local.ps1:27` (đọc bằng `Get-Content -Raw -Encoding UTF8`)
- Modify: `database/Migration_Storage_Model_V2.sql`, `database/Demo_Catalog_Seed.sql` (lưu lại dạng UTF-8 **có BOM**)
- Create: `database/Fix_Unit_Type_Names_Encoding.sql` (cập nhật lại 6 tên `core.unit_types` bằng chuỗi `N'…'`, chạy nhiều lần được)
- Modify: `README.md` (ghi `sqlcmd -f 65001` khi chạy tay)

- [ ] **Bước 1: Kiểm tra trước:** `for f in database/*.sql; do head -c3 "$f" | od -An -tx1; done`. Mọi file có ký tự tiếng Việt phải bắt đầu bằng `ef bb bf`. Hiện 2 file không có BOM.
- [ ] **Bước 2:** Thêm BOM cho 2 file, sửa `setup-local.ps1`, viết script sửa dữ liệu.
- [ ] **Bước 3: Kiểm tra:** dựng DB mới bằng `scripts/setup-local.ps1` trên một DB tên khác; `SELECT name FROM core.unit_types` hiện đúng dấu. Mở trang QR và "Kho của tôi" xem tên loại kho.
- [ ] **Bước 4: Commit:** `fix(db): save Vietnamese seed files as UTF-8 with BOM and read them as UTF-8 (#79)`

### Task 6 🔒: Chuyển ô không giải phóng ô cũ trước ngày dọn đi (#25, BR-07)

**Cần nhóm chốt trước khi code** (ghi vào issue): trạng thái của chuyển ô miễn phí trước ngày dọn (`scheduled` hay `paid`), và ai xác nhận đã dọn xong (staff hay khách).

**Files:**
- Modify: `backend/SelfStorageSystem.Infrastructure/Services/CustomerRentalService.cs:1937-1990`
- Modify: bước xác nhận dọn ô theo quyết định trên (`FacilityStaffService.Flow3And6V1.cs`)
- Test: `backend/SelfStorageSystem.Tests/Phase3Group2Flow3And6Tests.cs`

- [ ] **Bước 1: Viết test fail:** `FreeTransfer_ShouldKeepOldUnitOccupied_UntilMoveOutConfirmed`. Chuyển ô với `total == 0`, `MoveOutDate` ở tương lai. Ngay sau yêu cầu: allocation cũ vẫn `active`, ô cũ vẫn `occupied`, transfer chưa `completed`.
- [ ] **Bước 2: Viết test fail:** `ConfirmMoveOut_ShouldReleaseOldUnit_AndActivateNewAllocation`.
- [ ] **Bước 3: Chạy test**, mong đợi FAIL.
- [ ] **Bước 4: Sửa:** chuyển ô miễn phí không hoàn tất ngay; giải phóng ô cũ và kích hoạt allocation mới tại bước xác nhận dọn. Nhánh trả phí giữ nguyên.
- [ ] **Bước 5: Chạy test**, mong đợi PASS. Chạy cả bộ test backend.
- [ ] **Bước 6: Commit:** `fix(be): keep the old unit until the transfer move-out is confirmed (#25)`

### Task 7 🔒: Danh sách đơn đặt kho ở cổng Manager (#62)

**Files:**
- Modify: `backend/SelfStorageSystem.Application/Interfaces/IFacilityManagerService.cs`
- Create: `backend/SelfStorageSystem.Infrastructure/Services/FacilityManagerService.Reservations.cs`
- Create: `backend/SelfStorageSystem.Contracts/Manager/ManagerReservationDtos.cs`
- Modify: `backend/SelfStorageSystem/Controllers/ManagerController.cs`
- Create: `frontend/src/pages/ManagerReservationsPage.jsx`; Modify: `frontend/src/api/managerCoreService.js`, routes và sidebar Manager
- Test: `backend/SelfStorageSystem.Tests/FacilityManagerServiceTests.cs`

**Interfaces:**
- Produces: `Task<PagedResult<ManagerReservationItemDto>> GetFacilityReservationsAsync(long facilityId, string? status, DateOnly? from, DateOnly? to, int pageNumber, int pageSize, long currentUserId, bool isSystemAdmin, CancellationToken cancellationToken = default);`
- `ManagerReservationItemDto`: `ReservationId`, `ReservationCode`, `CustomerName`, `UnitTypeName`, `StartDate`, `Status`, `InvoiceStatus`, `PaidAmount`, `TotalAmount`, `HoldUntil`.
- Route: `GET api/manager/facilities/{facilityId:long}/reservations?status=&from=&to=&pageNumber=&pageSize=`. Kiểm tra quyền cơ sở như các route `facilities/{facilityId}` khác.

- [ ] **Bước 1: Viết test fail:** `GetFacilityReservations_ShouldReturnOnlyOwnFacility_IncludingUnpaid`. Hai cơ sở, mỗi cơ sở một reservation `awaiting_deposit`. FM cơ sở 1 chỉ thấy đơn của cơ sở 1, có `InvoiceStatus = "open"`.
- [ ] **Bước 2: Viết test fail:** `GetFacilityReservations_ShouldThrowForbidden_ForOtherFacility`.
- [ ] **Bước 3: Chạy test**, mong đợi FAIL. Cài service, DTO, route. Chạy lại, mong đợi PASS.
- [ ] **Bước 4: FE:** trang "Đơn đặt kho" có lọc trạng thái và ngày; gọi API trên. `npm run lint`, `npm run build` đạt.
- [ ] **Bước 5: Commit:** `feat(be,fe): list facility reservations in the manager portal (#62)`

### Task 8 🔒: Mã khuyến mại sai không khóa nút thanh toán (#73)

**Files:**
- Modify: `frontend/src/components/BookingQuote.jsx:9` (`SHOW_PROMO_CODE = true`), `frontend/src/pages/CustomerStorageBooking.jsx` (hàm gọi quote, khoảng dòng 170–230)
- Test: `frontend/src/domain/usecases/` (test mới cho hàm xử lý lỗi voucher), `frontend/e2e/booking/` (ngoại lệ 3a)

**Interfaces:**
- Produces: `export async function fetchQuoteWithVoucherFallback(fetchQuote, params) -> { quote, voucherError }`: gọi quote có voucher; nếu lỗi voucher (mã lỗi bắt đầu `Promotion.` hoặc `Voucher.`) thì gọi lại không voucher và trả `voucherError` là thông báo tiếng Việt.

- [ ] **Bước 1: Viết test fail (`node --test`):** `voucher error keeps the quote and returns a Vietnamese message`. `fetchQuote` giả ném lỗi voucher ở lần đầu, trả quote ở lần hai. Assert `quote` khác null, `voucherError` là chuỗi tiếng Việt.
- [ ] **Bước 2: Chạy `npm test`**, mong đợi FAIL. Cài hàm, dùng trong `CustomerStorageBooking.jsx`, hiện lỗi dưới ô mã, nút thanh toán vẫn bật. Bật lại `SHOW_PROMO_CODE`.
- [ ] **Bước 3: Chạy `npm test`, `npm run lint`, `npm run build`**, mong đợi đạt. Chạy E2E Flow 1.
- [ ] **Bước 4: Commit:** `fix(fe): keep the quote and payment button when a voucher is invalid (#73)`

### Task 9 🔒: Dữ liệu kho V2 (#48)

**Files** (theo hướng sửa trong issue): Create `database/Migration_Storage_Model_V2_Sizing.sql`; Modify `database/Migration_Storage_Model_V2.sql`, `database/Local_Storage_Model_V2_Seed.sql`, `database/GoBox_SQLServer_CleanInstall.sql` (2 CHECK cho `unit_types.size_code`, `unit_types.storage_mode` và 6 loại kho V2), `frontend/src/data/storageCatalog.js:25` (`SIZE_GROUPS`).

**Phụ thuộc:** làm sau Task 5 (cùng file seed). Giá V2 mới phải nằm trong `price_ranges` và không phá giá demo 5.000 đ (`docs/qa/real-payment-demo.md` mục 3.1).

- [ ] **Bước 1:** Nhóm chốt bảng kích thước và giá trong issue.
- [ ] **Bước 2:** Viết migration chạy được nhiều lần (`SET XACT_ABORT ON`, trong transaction).
- [ ] **Bước 3: Kiểm tra:** chạy CleanInstall + migration trên DB mới; `INSERT` một `size_code` sai phải bị CHECK chặn; chạy migration lần hai không lỗi. Backend test và E2E Flow 1 đạt.
- [ ] **Bước 4: Commit:** `fix(db,fe): correct V2 unit sizes and prices and add CHECK constraints (#48)`

### Task 10 🔒: BOM quản lý chính sách thuê (#27)

**Cần nhóm chốt phạm vi trước khi code:** các loại chính sách và miền giá trị (SRS FR-4-05, FR-4-06).

**Files:**
- Modify: `backend/SelfStorageSystem.Application/Interfaces/IBusinessOperationsService.cs`, `backend/SelfStorageSystem.Infrastructure/Services/BusinessOperationsService.cs`, `backend/SelfStorageSystem/Controllers/AdminController.cs`
- Create: `backend/SelfStorageSystem.Contracts/Operations/OperationsPolicyDtos.cs`, `frontend/src/pages/AdminPoliciesPage.jsx`
- Test: `backend/SelfStorageSystem.Tests/BusinessOperationsServiceTests.cs`

**Interfaces:**
- Produces: `GetPolicyVersionsAsync(string? policyType, CancellationToken)`, `CreatePolicyVersionAsync(OperationsCreatePolicyVersionRequest request, long actorUserId, CancellationToken)`, `ActivatePolicyVersionAsync(long id, long actorUserId, CancellationToken)`. Bảng có sẵn `PolicyVersion` (`PolicyType`, `Version`, `Content` JSON, `ValidFrom`, `ValidTo`).
- Routes: `GET/POST api/admin/policies`, `PUT api/admin/policies/{id}/activate`, role `BusinessOperationsOrAdmin`.

- [ ] **Bước 1: Viết test fail:** `CreatePolicyVersion_ShouldCloseCurrentVersion_AndKeepAgreementsOnOldVersion`. Tạo bản mới cho `overdue`: bản cũ có `ValidTo` = ngày trước `ValidFrom` mới; hợp đồng đang tham chiếu bản cũ không đổi.
- [ ] **Bước 2: Viết test fail:** `CreatePolicyVersion_ShouldRejectValueOutOfRange` (theo miền giá trị nhóm chốt).
- [ ] **Bước 3: Viết test fail:** `CreatePolicyVersion_ShouldWriteAuditLog`.
- [ ] **Bước 4:** Cài, chạy test, mong đợi PASS. Kiểm tra `StorageLifecycleService.LoadOverduePolicyAsync` đọc đúng bản đang hiệu lực.
- [ ] **Bước 5: FE:** trang chính sách cho BOM; `npm run lint`, `npm run build`.
- [ ] **Bước 6: Commit:** `feat(be,fe): let the BOM version and activate rental policies (#27)`

### Task 11 🔒: Build được với SDK 8.0.1xx (#46)

**Files:** Modify `backend/SelfStorageSystem.Infrastructure/Services/PricingEngine.cs:258,283`.

- [ ] **Bước 1:** Đổi `Split([',', ';', ' '], StringSplitOptions.RemoveEmptyEntries)` thành `Split(new[] { ',', ';', ' ' }, StringSplitOptions.RemoveEmptyEntries)` ở cả hai dòng.
- [ ] **Bước 2: Kiểm tra:** `dotnet build backend/SelfStorageSystem.sln` đạt. Nếu có SDK 8.0.1xx thì build bằng nó (`global.json` tạm, không commit). Chạy cả bộ test backend.
- [ ] **Bước 3: Commit:** `fix(be): avoid ambiguous Split overload on .NET SDK 8.0.1xx (#46)`

### Task 12 🔒: Tách DB cho test LiveSql (#40)

**Files:** PR #49 (`test/e40-isolate-livesql-e68`) đã có thay đổi.

- [ ] **Bước 1:** Gộp `dev` vào nhánh PR #49, gỡ xung đột.
- [ ] **Bước 2: Kiểm tra:** `dotnet test backend/SelfStorageSystem.sln --filter "Category=LiveSql"` trên SQL Server local, chạy hai lần liền, cả hai đều 0 fail. Chạy bộ test thường.
- [ ] **Bước 3:** Push lên nhánh PR #49; nhờ người duyệt.

### Task 13 🔒: Test giờ mở cửa không phụ thuộc giờ chạy (#114)

**Files:** Modify `backend/SelfStorageSystem.Tests/CustomerRentalServiceTests.cs:529-530, 570-571`.

- [ ] **Bước 1:** Thêm helper trong file test: `private static (TimeOnly open, TimeOnly close) ClosedWindowNow()`: lấy giờ hiện tại theo `Asia/Ho_Chi_Minh`; nếu giờ < 12 thì trả `13:00–14:00`, ngược lại trả `01:00–02:00`. Dùng ở cả hai test thay cho `03:00–03:01`.
- [ ] **Bước 2: Kiểm tra:** chạy hai test; đặt tạm giờ máy (hoặc tạm sửa helper nhận `DateTimeOffset`) để thử lúc 03:00 và 13:30, cả hai đều pass. Chạy cả bộ test backend.
- [ ] **Bước 3: Commit:** `test(be): pick a closed window relative to now in business-hours tests (#114)`

### Task 14 🔒: E2E Flow 1 chập chờn (#99)

**Files:** `frontend/e2e/booking/` (test "Kho thường: mỗi size có giá và số ô còn trống"), page object `BookingPage`.

- [ ] **Bước 1: Tái hiện:** chạy test này 10 lần: `npx playwright test -g "mỗi size có giá" --repeat-each=10 --workers=1`. Ghi số lần fail vào issue.
- [ ] **Bước 2:** Dùng skill `pw-fix`. Thay chờ cứng bằng chờ response API báo giá / số ô (`page.waitForResponse`) trước khi `toBeEnabled`.
- [ ] **Bước 3: Kiểm tra:** chạy lại 10 lần, 10/10 pass. Chạy cả bộ E2E.
- [ ] **Bước 4: Commit:** `test(e2e): wait for availability data before checking size cards (#99)`

### Task 15: SRS FR-3-12 theo D17 (#105)

**Files:** Modify `docs/SRS.md:333`.

- [ ] **Bước 1:** Sửa FR-3-12: staff ghi phí vệ sinh/hư hại kèm bằng chứng khi nghiệm thu; hệ thống trừ thẳng vào cọc; không có bước FM duyệt riêng (D17). Phí phát sinh từ ticket vẫn theo FR-7-10.
- [ ] **Bước 2: Kiểm tra:** `grep -n "FR-3-12\|D17" docs/SRS.md docs/srs/brainstorm/2026-12-06-demo-prd-design.md`; không còn câu "Facility Manager approves or rejects" ở FR-3-12.
- [ ] **Bước 3: Commit:** `docs(srs): align FR-3-12 damage charge with decision D17 (#105)`

### Task 16: README E2E (#102)

**Files:** Modify `frontend/e2e/README.md` (dòng 9 và 43).

- [ ] **Bước 1:** Bỏ ghi chú `test.fail` ở dòng 9. Sửa dòng 43: seed đã có `manager.hn`, `staff.hn`, `staff.hn2` cho Cầu Giấy (#92, PR #100); Flow 2 ở Cầu Giấy chưa có spec.
- [ ] **Bước 2: Kiểm tra:** `grep -rn "test.fail" frontend/e2e` chỉ còn khớp nếu có test thật dùng nó; `grep -n "#92" frontend/e2e/README.md` không còn câu "Seed chưa có".
- [ ] **Bước 3: Commit:** `docs(e2e): update README for current Cau Giay seed and tests (#102)`

---

## Ngoài phạm vi plan này

- PR #111 (chính sách hoàn tiền theo %) và PR #108 (gỡ nút giả lập): chờ nhóm chốt luật (xem review trên #111).
- Xoá số tài khoản khỏi lịch sử git (#107 đã sửa cây file ở PR #124): cần cả nhóm quyết vì phải viết lại lịch sử `dev`/`main`.
- 7 yêu cầu ○ mới trong SRS 4.4–4.7 (PR #121): chưa có issue; mở khi nhóm chấp nhận.
