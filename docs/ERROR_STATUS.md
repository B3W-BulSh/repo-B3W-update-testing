# ERROR_STATUS — Lưu trữ lỗi trước 05/12/2026

> **Lưu trữ, không cập nhật.** Từ 05/12/2026 lỗi và task nằm ở [GitHub Issues](https://github.com/ThachTheStone/repo-B3W-update-testing/issues) ([WORKFLOW.md](../WORKFLOW.md) mục 6). Không thêm mục mới vào file này. Từ 18/12/2026 nhóm không deploy, chỉ chạy local với SQL Server; các mục về Render, Vercel, Supabase và `feat/postgres` dưới đây chỉ còn giá trị lịch sử.

File này từng là danh sách lỗi chung của cả nhóm (trước đây là `INITIAL_ISSUES.md`).

Lần kiểm tra lại toàn bộ gần nhất: **03/12/2026**, trên `dev` (`cec1c70`) và `feat/postgres` (`962b353`, PR #1 chưa merge). Mỗi trạng thái đều có bằng chứng (file:dòng, lệnh đã chạy).

## Từ 05/12/2026: lỗi và việc cần làm quản lý bằng GitHub Issues

**Lỗi mới không ghi vào file này nữa. Mở issue trên repo A:** <https://github.com/ThachTheStone/repo-B3W-update-testing/issues>. Mỗi issue là một task: có người nhận (Assignee), nhãn và trạng thái đóng/mở. Chi tiết quy trình ở [WORKFLOW.md](../WORKFLOW.md) mục 4.4.

- **Lỗi mới:** mở issue, tiêu đề ngắn, ghi các bước tái hiện, kết quả mong đợi/thực tế, vị trí `file:dòng`, hướng sửa. Gắn một nhãn `sev:*` và ít nhất một nhãn `area:*`. Gán người nhận nếu biết phần đó của ai.
- **Bắt đầu sửa:** tự gán mình vào issue. **Sửa xong:** PR vào `dev` ghi `Fixes #<số>` trong mô tả, PR merge vào `dev` thì người merge **đóng issue bằng tay** (nhánh mặc định là `main` nên GitHub không tự đóng).
- **Nhãn:** `sev:high`, `sev:medium`, `sev:low` (định nghĩa mức độ ở dưới); `area:be`, `area:fe`, `area:deploy`, `area:ci`, `area:docs`, `area:qa`, `area:repo`; `business-rule` (BR-01 → BR-07, xem [BUSINESS_RULES_ROADMAP.md](BUSINESS_RULES_ROADMAP.md)); `lecturer-req` (thiếu so với yêu cầu giảng viên).
- **Không** ghi secret, mật khẩu, connection string, token hay dữ liệu cá nhân thật vào issue hay file này. Repo đang public.

**Vai trò của file này từ nay:** lưu trữ các mục cũ (E-01 → E-70, BR-xx, 1.x, 2.x, 4.x) và ghi chú cho team. Mục đã chuyển sang issue có ghi `→ #<số>` ở cột trạng thái: **trạng thái lấy theo issue**, không sửa ở đây nữa. Mục chưa có issue vẫn mở; sẽ chuyển dần sau demo 08/12. Ai sửa một mục chưa có issue thì mở issue cho nó trước.

**Mức độ:** **Cao** = chặn chức năng bắt buộc hoặc buổi demo, mất tiền, sai dữ liệu, lỗ hổng bảo mật. **Trung bình** = chức năng chưa hoàn chỉnh hoặc sai quy tắc nghiệp vụ. **Thấp** = chất lượng code, bảo trì.

**Trạng thái:** **Mở** · **Đang sửa** · **Một phần** · **Đã sửa** · **Không còn đúng** · **Chưa xác minh** · **Chờ quyết định**. Nếu trạng thái khác nhau giữa hai nhánh thì ghi `dev: … / pg: …` (`pg` = `feat/postgres`).

## Các lỗi mức Cao đã chuyển sang issue (05/12/2026)

Người nhận chia theo phần code mỗi người đã làm (theo bảng phân công repo B): BE 1 `Domain/`, `Contracts/`, `Application/`; BE 2 `Infrastructure/` (`Services/`, `BackgroundJobs/`); Tester tài liệu, test, deploy. Ai thấy chia chưa hợp lý thì đổi Assignee trên issue và báo nhóm.

| Mã | Issue | Phần | Vấn đề | Người nhận |
|---|---|---|---|---|
| E-01 | [#20](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/20) | BE | Worker hết hạn chuyển ô có thể huỷ lần chuyển ô đã trả tiền và mở ô cho người khác thuê | BE 2 |
| E-15 | [#21](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/21) | BE | Đối chiếu tiền SePay so khớp chuỗi con; chống xử lý trùng dựa vào `GetHashCode()` (đang sửa ở PR #10) | BE 1 |
| E-07 | [#22](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/22) | BE | Khoá mã hoá PIN viết cứng trong code public, vẫn được thử khi giải mã ở Production | BE 2 |
| E-04 | [#23](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/23) | BE | Không giới hạn số lần đăng nhập sai | BE 1 |
| E-02 | [#24](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/24) | BE | Đơn đặt chỗ hết hạn sau khi khách đã trả một phần không được hoàn tiền | BE 1 |
| BR-07 | [#25](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/25) | BE | Chuyển ô giải phóng ô cũ trước ngày dọn đi thực tế | BE 2 |
| E-68 | [#16](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/16) | BE | Đặt chỗ không chọn ô cụ thể trả 500 (Serializable + `READPAST`) | BE 2 |
| 1.1 | [#26](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/26) | BE/FE | Thiếu vai trò Business Operations Manager | BE 1, FE 2 |
| 1.2 | [#27](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/27) | BE/FE | Không quản lý được chính sách thuê | BE 1, FE 2 |
| E-57 | [#28](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/28) | Repo/FE | GoBox chưa vào `dev` (chỉ ở PR #9 và repo B); chưa chốt bản FE để demo | FE 1 |
| E-58 | [#29](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/29) | Docs | Hai nguồn SRS: `docs/SRS.md` v1.2 và `SRS_Self_Storage_System.docx` v3.0 trên repo B | Tester, BE 1 |
| E-19 | [#30](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/30) | Deploy | Render staging thiếu `PIN_PROTECTION_KEY` và tham số pool | Tester |
| E-20 | [#31](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/31) | BE/Docs | `scripts/setup-local.ps1` trên `feat/postgres` vẫn dựng SQL Server | Tester |
| 2.1 | [#32](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/32) | QA | Chưa có sandbox hoặc quy trình giả lập thanh toán, không test trọn được Flow 2, 3, 6, 7 | Tester |

Mục mức Cao **chưa** có issue: 4.8 (5 test `Quarantine` nhóm C), 4.9 và 4.10 (chỉ còn trên `dev`, sẽ hết khi PR #1 `feat/postgres` merge).

## 1. Thiếu sót so với yêu cầu của giảng viên

| # | Vấn đề | Yêu cầu bị ảnh hưởng | Vị trí | Ưu tiên | Trạng thái (03/12) |
|---|---|---|---|---|---|
| 1.1 | **Không có vai trò Business Operations Manager (BOM).** Vai trò này đã bị gộp vào Facility Manager (hằng số bị đánh dấu `[Obsolete]`). Chức năng của BOM bị chia ra giữa Manager và Admin. | Vai trò 4, Flow 4 | `Domain/Constants/RoleConstants.cs:15-16` | Cao | **→ #26** (trạng thái theo issue). **Mở** |
| 1.2 | **Không quản lý được chính sách thuê.** Quy tắc cọc, gia hạn, hủy, trả kho, quá hạn chỉ nằm trong cấu hình (`RentalSettings`, `ReservationSettings`), hằng số (`RentalPolicyConstants`) hoặc các dòng `PolicyVersion` seed sẵn. Không có API hay màn hình tạo/sửa. Ngoại lệ: danh mục phí sửa được qua `PUT pricing/fees` (`ManagerPricing.jsx`), nhưng phí trễ hạn bị khóa (1.3). | Vai trò 4, Flow 4 | `Application/Settings/RentalSettings.cs`, `Domain/Constants/RentalConstants.cs`, `Domain/Entities/PolicyVersion.cs` | Cao | **→ #27** (trạng thái theo issue). **Mở**. Không controller nào nhắc tới `PolicyVersion`/`RentalSettings` |
| 1.3 | **Phí trễ hạn cố định trong code** (bắt buộc 150% tiền thuê ngày). | Vai trò 4 "quản lý phí quá hạn" | `Domain/Errors/OperationsErrors.cs:29` | Trung bình | **Mở** |
| 1.4 | **Xuất báo cáo hạn chế.** Chỉ có một nút xuất CSV trên dashboard Admin; chưa lọc/xuất theo loại kho hay trạng thái thuê. | Vai trò 4 "xuất báo cáo" | `frontend/src/pages/AdminDashboard.jsx:27,50,223` | Trung bình | **Mở** |
| 1.5 | **Chưa có lịch hẹn check-in.** Entity `Appointment` không service nào dùng (xem BR-05). | Flow 2 | `Domain/Entities/Appointment.cs` | Trung bình | **Mở** |
| 1.6 | **"Danh sách hằng ngày" của staff không lọc theo ngày.** | Staff "theo dõi danh sách hằng ngày" | `frontend/src/pages/StaffDashboard.jsx` | Thấp | **Mở** |

## 2. Giới hạn môi trường làm chặn việc test

| # | Vấn đề | Ảnh hưởng | Ưu tiên | Trạng thái (03/12) |
|---|---|---|---|---|
| 2.1 | **Chưa có sandbox thanh toán (SePay / VietQR) hay quy trình giả lập webhook.** | Không test trọn Flow 2, 3, 6 và phần lớn Flow 7. | Cao | **→ #32** (trạng thái theo issue). **Mở**. `scripts/` chỉ có `setup-local.ps1`; không có endpoint hay script giả lập |
| 2.2 | **Chưa cấu hình email OTP và Google login** cho môi trường test chung. | Không test được đăng ký bằng OTP. | Trung bình | **Chưa xác minh**: cấu hình thật nằm ngoài repo. Kiểm tra lại khi dựng xong Render staging |
| 2.3 | **Không có dữ liệu seed cho hợp đồng đang thuê, quá hạn, sắp hết hạn.** | Flow 6 phụ thuộc thời gian; dễ bị sửa tay database. | Trung bình | **Mở**. `DbSeeder.cs` không tạo `RentalAgreement` nào |

## 3. Lỗi quy tắc nghiệp vụ (BR)

| ID | Vấn đề | Vị trí | Ưu tiên | Trạng thái (03/12) |
|---|---|---|---|---|
| BR-07 | Chuyển ô miễn phí hoàn tất ngay, **giải phóng ô cũ** (`Available`, allocation `Released`) bỏ qua `MoveOutDate`, trong khi hàng của khách có thể vẫn còn bên trong. Nhánh trả phí xem E-03. | `Services/CustomerRentalService.cs:1941-1961` | Cao | **→ #25** (trạng thái theo issue). **Mở** |
| BR-06 | Không có luồng đánh giá, duyệt và chi trả đền bù hàng hư hỏng. | — | Trung bình | **Mở** |
| BR-05 | Reservation không gắn với khung giờ có nhân sự trực. | `Domain/Entities/Reservation.cs` | Trung bình | **Mở** |
| BR-04 | Hàng lưu kho chỉ do khách tự khai; staff không xác nhận được. | `Domain/Entities/StoredItem.cs`, `CustomerRentalsController.cs:149` | Trung bình | **Mở** |
| BR-03 | Staff không gửi được yêu cầu đổi ca; manager không duyệt được. | `ManagerController.cs:215,255,297` | Thấp | **Mở** |
| BR-02 | Có access log nhưng không có thống kê theo giờ để xếp ca. | `RentalsV1Controller.cs:102` | Thấp | **Mở** |
| BR-01 | Giới hạn số lần chuyển kho (mặc định 2) chỉ đổi được trong cấu hình. | `RentalSettings.cs:23`, `RentalConstants.cs:240` | Thấp | **Mở** |

## 4. Vấn đề kỹ thuật và chất lượng code (đợt rà soát đầu, 01/12)

| # | Vấn đề | Vị trí | Ưu tiên | Trạng thái (03/12) |
|---|---|---|---|---|
| 4.1 | **Cột decimal không khai báo precision** (`PricingConfig.PricePerSquareMeter`, `StorageCategory.SurchargeAmount`, `StorageUnit.BasePricePerSqm`, `CategorySurcharge`, `CustomAreaM2`, `CustomHeightM`, `CustomLengthM`, `CustomWidthM`, `CustomMonthlyRate`). | `Infrastructure/Persistence` | Trung bình | **dev: Mở** (EF cảnh báo "No store type was specified"). **pg: Một phần**: các cột là `numeric` không giới hạn nên không bị làm tròn, nhưng vẫn chưa có `HasPrecision` |
| 4.2 | npm báo lỗ hổng mức high. | `frontend/package.json` | Thấp | **Đã sửa**: `npm audit` 0 lỗ hổng. CI chưa chạy `npm audit` (E-23) |
| 4.3 | **Hai phiên bản API song song** `/api/...` và `/api/v1/...` (Staff 36/19 endpoint, Manager 57/7), có route trùng. | `backend/SelfStorageSystem/Controllers` | Trung bình | **Mở** |
| 4.4 | **Tên vai trò trùng**: kiểm tra bằng cả mã (`facility_manager`) lẫn tên (`Manager`). | `RoleConstants.cs:18-20`, `JwtTokenService.cs` | Thấp | **Mở** |
| 4.5 | **Thông báo lỗi trộn tiếng Việt và tiếng Anh.** | `Domain/Errors/AuthErrors`, `RentalErrors`, `ManagerErrors`, `StaffErrors` | Thấp | **Mở** |
| 4.6 | **Cảnh báo CS8602** khi build. | `FacilityManagerService.Agreements.cs:211` | Thấp | **Mở** (cả hai nhánh) |
| 4.7 | **Log SQL quá nhiều khi chạy Development**: thiếu mục `Logging` trong file example. | `backend/SelfStorageSystem/appsettings.example.json` | Thấp | **Mở** (cả hai nhánh) |
| 4.8 | **13 test tự động fail** (01/12). Chi tiết bên dưới. | `backend/SelfStorageSystem.Tests` | Cao | **Một phần**: nhóm B đã sửa; nhóm A bị loại khỏi CI (`LiveSql`); 5 test nhóm C còn trong `Quarantine` trên nhánh hiện tại |
| 4.9 | **Model EF và migration lệch nhau.** | `Infrastructure/Persistence/Migrations` | Cao | **dev: Mở** (`has-pending-model-changes` báo có thay đổi; snapshot thiếu `PricingConfig`). **pg: Đã sửa** ("No changes have been made"). CI chưa có bước kiểm tra (E-22) |
| 4.10 | **35 trigger chỉ có trong script SQL, không có trong migration EF.** | `database/GoBox_SQLServer_CleanInstall.sql` | Cao | **dev: Mở. pg: Đã sửa**: migration `20261202091815_AddBusinessTriggers` + `Migrations/Sql` (37 trigger PL/pgSQL) |
| 4.11 | **.NET 8 hết hỗ trợ** từ 10/11/2026. | `backend/*/*.csproj` | Thấp | **Mở**: cả 6 csproj vẫn `net8.0` |

### 4.8 chi tiết: các test fail

Số test hiện tại: trên `feat/postgres`, CI chạy 1040 test với bộ lọc `Category!=Quarantine&Category!=LiveSql`, pass hết. Trên `dev`, CI chạy 329 test, pass hết.

**Nhóm A: 3 test `LiveSqlServer_*`.** Trạng thái: **Một phần**. Đường dẫn script đã đúng (`database/`, `Phase3Group1SkepticVerificationTests.cs:474-477`); mô tả cũ "fixture tìm trong `DB/`" không còn đúng. Các test mang `[Trait("Category","LiveSql")]` (`Phase3Group1SkepticVerificationTests.cs:597`, `Phase3Group2Flow3And6Tests.cs:576`) nên CI bỏ qua. Trên `feat/postgres` chúng vẫn chạy script SQL Server, nên phải viết lại cho PostgreSQL hoặc xoá (E-21).

**Nhóm B: 4 test cũ theo mô hình 3 vai trò.** Trạng thái: **Đã sửa** (commit `3e6b0c6`, test đã đổi tên và cập nhật cho 4 vai trò).

**Nhóm C: còn 5 test cách ly.** Trong 6 test ban đầu, `FacilityManagerServiceTests.GetFacilityStaffsAsync_IncludesInactiveStaff_WithUserStatusInactive` đã đạt và quay lại bộ kiểm thử chính. Bốn test nghiệp vụ và một test tích hợp có bước gọi webhook SePay vẫn mang `[Trait("Category","Quarantine")]`.

| Test | Lỗi | Vị trí trait |
|---|---|---|
| `FacilityStaffServiceTests.SubmitInspectionReport_WhenDamageExceedsDeposit_ZerosOutAgreementDepositBalance` | Số dư cọc `-500000`, mong `0`. Đối chiếu số dư âm theo `DB_SCHEMA.md` và BR-FIN-02. | `FacilityStaffServiceTests.cs:992` |
| `Cum1E2ETests.Cum1_FullFlow_RegisterProfile_ReservePay_CheckInSwapCccd_Pin_AutoTransfer_MoveOutNegativeDebt` | Webhook SePay trả `401` trong môi trường QA. Kiểm tra xác thực của test riêng với [cấu hình máy demo](qa/real-payment-demo.md#3-việc-phải-làm-trước-khi-demo). | `Cum1E2ETests.cs:35` |
| `CustomerRentalServiceTests.ChangePinAsync_ShouldSucceedAndReturnPendingSyncStatus_WhenValid` | Mong `"pending"`, nhận `"synced"` | `CustomerRentalServiceTests.cs:919` |
| `FacilityStaffServiceTests.LookupReservationsAndGetMoveOuts_FiltersByStaffFacilityAndBlocksCrossFacility` | Danh sách rỗng | `FacilityStaffServiceTests.cs:935` |
| `FacilityStaffServiceTests.ProcessCounterCashPayout_WithMoveOutRequestIdFallback_Succeeds` | Danh sách rỗng | `FacilityStaffServiceTests.cs:1580` |

## 5. Lỗi phát hiện từ đợt rà soát 02–03/12/2026

| Mã | Mức | Phần | Vấn đề | Vị trí | Hướng sửa | Trạng thái |
|---|---|---|---|---|---|---|
| E-01 | **Cao** | BE | `TransferExpiryWorker` tải yêu cầu chuyển ô `PendingPayment`/`Paid` rồi ghi đè thành huỷ và trả ô đích về `Available`, không kiểm tra lại trạng thái lúc ghi. Webhook thanh toán hoặc staff thao tác xen giữa thì lần chuyển ô đã trả tiền bị huỷ và ô đích mở cho người khác. `ReservationHoldExpiryService` có kiểm tra lại trong transaction nhưng không khoá dòng nên còn khe hở nhỏ | `BackgroundJobs/TransferExpiryWorker.cs:84-112`, `Services/ReservationHoldExpiryService.cs:42-63` | Cập nhật có điều kiện (`ExecuteUpdate ... WHERE status = <cũ>`) hoặc khoá dòng (`SELECT ... FOR UPDATE`); thêm test đồng thời | **→ #20** (trạng thái theo issue). **Mở** |
| E-02 | Cao | BE | Đơn đặt chỗ hết hạn sau khi khách đã trả một phần thì không được hoàn tiền hay ghi có | Luồng hết hạn giữ chỗ (`ReservationHoldExpiryService`) | Tạo khoản hoàn tiền/ghi có khi đơn hết hạn có tiền đã trả | **→ #24** (trạng thái theo issue). **Mở** |
| E-03 | Trung bình | BE | Chuyển ô trả phí: ô cũ được giải phóng ngay; trạng thái `Paid`/`MovedOutInTransit` không bao giờ được dùng (cùng gốc với BR-07) | Luồng chuyển ô, `CustomerRentalService` | Thống nhất máy trạng thái chuyển ô | **Mở** |
| E-04 | **Cao** | BE | Không giới hạn số lần đăng nhập sai | `Program.cs` (không có `AddRateLimiter`) | ASP.NET Core rate limiting cho endpoint đăng nhập, OTP | **→ #23** (trạng thái theo issue). **Mở** |
| E-05 | Trung bình | BE/FE | Google Client ID viết cứng | `Services/GoogleAuthService.cs:50`, `frontend/src/pages/AuthScene.jsx:88` | Lấy từ cấu hình (`GoogleAuthSettings__ClientId`, biến `VITE_*`) | **Mở** |
| E-06 | Trung bình | BE | CORS chấp nhận mọi `*.vercel.app` và mọi cổng `localhost` kèm credentials | `Program.cs:160-185` | Chỉ nhận origin trong `CorsSettings.AllowedOrigins`; bỏ credentials nếu không dùng cookie (E-13) | **Mở** |
| E-07 | **Cao** | BE | Hai khoá mã hoá PIN viết cứng trong code public. Ngoài Production, thiếu khoá thì mã hoá bằng khoá cứng; khi giải mã, code thử cả hai khoá cứng ở mọi môi trường, kể cả Production | `Services/PinProtectionHelper.cs:20`, `:24`, `:66`, `:135` | Bỏ khoá cứng khỏi danh sách giải mã ở Production; chuyển dữ liệu cũ sang khoá mới | **→ #22** (trạng thái theo issue). **Mở** |
| E-08 | Trung bình | BE | `GET api/v1/pricing-config` không cần đăng nhập nhưng có thể ghi dữ liệu (`Add` + `SaveChanges`) | `Controllers/PricingConfigController.cs:17-27` | GET chỉ đọc; tạo mặc định trong seeder | **Mở** |
| E-09 | Trung bình | FE | Ngày bắt đầu mặc định khi tính giá lấy theo UTC (`toISOString`), sai một ngày từ 00:00 đến 07:00 giờ Việt Nam | `frontend/src/api/pricingService.js:9` | Lấy ngày theo giờ địa phương | **Mở** |
| E-10 | Trung bình | BE | Nhiều service lấy "hôm nay" theo ngày UTC thay vì giờ của cơ sở | `AuthService.cs:747`; `FacilityManagerService.Agreements.cs:474,702,1024`; `FacilityManagerService.Financials.cs:215`; `FacilityManagerService.UnitsAndMap.cs:1046`; `FacilityStaffService.ShiftsAndLegacy.cs:854`; `FacilityStaffService.TicketsAndInspections.cs:380,1187` | Một helper "hôm nay theo cơ sở" dùng chung (`TimeZoneHelper`) | **Mở** |
| E-11 | Trung bình | BE | `POST api/v1/pricing/quote` tính giảm giá khác `PricingEngine` | `Controllers/FacilitiesV1Controller.cs:68` | Gọi chung `PricingEngine` | **Mở** |
| E-12 | Trung bình | FE | SignalR không kết nối lại sau khi `withAutomaticReconnect` bỏ cuộc: `onclose` không gọi `scheduleRetry()` | `frontend/src/services/signalrService.js:86` | Gọi `scheduleRetry()` trong `onclose` khi không phải người dùng chủ động ngắt | **Mở** |
| E-13 | Thấp | FE | `withCredentials: true` không cần (xác thực bằng JWT trong header) | `frontend/src/api/apiClient.js:11` | Bỏ, rồi bỏ `AllowCredentials` ở backend (E-06) | **Mở** |
| E-14 | Thấp | FE | Lint cảnh báo: tạo component trong lúc render; thiếu dependency `useEffect` | `frontend/src/pages/ManagerShifts.jsx:242,261,323` | Đưa component ra ngoài; sửa dependency | **Mở** |
| E-15 | **Cao** | BE | Đối chiếu giao dịch SePay với hoá đơn có bước dự phòng so khớp chuỗi con hai chiều (`Contains`), có thể gắn tiền nhầm hoá đơn. Khoá chống xử lý trùng có lúc dùng `string.GetHashCode()`, giá trị đổi sau mỗi lần khởi động lại app | `Services/CustomerPaymentService.cs:674`, `:686`, `:1658` | So khớp chính xác mã; khoá trùng bằng mã giao dịch SePay hoặc hash cố định (SHA-256) | **→ #21** (trạng thái theo issue). **Mở** |
| E-16 | Thấp | Deploy | Gói free Render có thể chặn SMTP; ảnh upload lưu trên ổ đĩa nên mất sau mỗi lần deploy | Hạ tầng; GĐ8 trong `DEPLOY_PLAN.md` | Kiểm tra SMTP trên staging; làm GĐ8 (Supabase Storage) | **Mở** |
| E-17 | Thấp | QA/Docs | Tài liệu nhắc tới test Playwright (E2E) nhưng repo chưa có | `docs/` | Viết test E2E hoặc sửa tài liệu | **Mở** |
| E-18 | Trung bình | CI | Ruleset `protect-main` bật "branch phải cập nhật" + merge commit, nên sau mỗi release phải merge PR `main` → `dev`, nếu không PR release sau bị chặn | GitHub ruleset `protect-main` | Nhóm quyết: giữ bước đồng bộ (`WORKFLOW.md` 4.5) hoặc admin tắt strict | **Chờ quyết định** |
| E-19 | Cao | Deploy | Render staging phải có `PIN_PROTECTION_KEY` (thiếu thì check-in, đổi PIN, đổi ô trả 500) và connection string có tham số pool | Biến môi trường Render | Đặt biến theo `DEPLOY_PLAN.md` | **→ #30** (trạng thái theo issue). **Mở** |
| E-20 | **Cao** | BE/Docs | Trên `feat/postgres`, `scripts/setup-local.ps1` vẫn dựng SQL Server (`SqlConnectionStringBuilder`, chạy script `.sql` của SQL Server) và ghi chuỗi kết nối SQL Server vào `appsettings.json`, trong khi app cần chuỗi Npgsql. Làm theo README sau khi PR #1 merge sẽ không chạy được | `scripts/setup-local.ps1:9-41` (nhánh pg) | Viết lại script cho PostgreSQL (`dotnet ef database update` + `--seed`) trước khi merge PR #1 | **→ #31** (trạng thái theo issue). **Mở** (chỉ pg) |
| E-21 | Trung bình | BE/QA | Phần SQL Server còn sót trên `feat/postgres`: script trong `database/`, package `Microsoft.EntityFrameworkCore.SqlServer` trong project test, 3 test `LiveSql` chạy trên schema SQL Server | `database/`, `SelfStorageSystem.Tests.csproj:16` (nhánh pg) | Xoá hoặc viết lại cho PostgreSQL | **Mở** (chỉ pg) |
| E-22 | Trung bình | CI | CI không chạy `dotnet ef migrations has-pending-model-changes`, nên model và migration có thể lệch lại mà không ai biết (4.9) | `.github/workflows/backend-ci.yml` | Thêm bước kiểm tra vào job `build-test` | **Mở** |
| E-23 | Thấp | CI | CI frontend không chạy `npm audit` | `.github/workflows/frontend-ci.yml` | Thêm `npm audit --audit-level=high` | **Mở** |
| E-41 | Thấp | Docs | Luồng đọc tài liệu: (1) `docs/upstream/ROLES_AND_PERMISSIONS.md` có 2 link `file:///d:/SWP391/...` trỏ vào máy cá nhân và 1 link mục lục sai anchor; (2) báo cáo rà soát 03/12 chép lại lỗi mà không ghi mã `E-xx`, không link về ERROR_STATUS, và mô tả E-01 theo bản cũ (cho thuê trùng ô, mức Cao); (3) README mới (trên `feat/postgres`) không liệt kê `docs/reports/`, `SOUL.md` và vẫn ghi Playwright (E-17) | `docs/upstream/ROLES_AND_PERMISSIONS.md:15,88`; `docs/reports/2026-12-03-bao-cao-ra-soat-he-thong.md`; `README.md` trên `feat/postgres` | (1), (2) sửa trên nhánh `docs/fix-doc-links`; (3) sửa trên `feat/postgres` vì README đã được viết lại ở PR #1 | **Đang sửa (AI agent, `docs/fix-doc-links` + `feat/postgres`)** |
| E-42 | Trung bình | FE | PR #9 (`codex/separate-storage-booking`, chưa merge): danh sách ô kho chuyển từ `/home` sang `/unknown-storage`, nhưng các nút "Thuê kho" vẫn `navigate("/home")`, đưa khách về trang giới thiệu không có danh sách ô | `frontend/src/pages/CustomerMyUnits.jsx:260,332`, `CustomerPaymentCheckout.jsx:95,255,273` (trên nhánh PR) | Trỏ về route trang đặt kho, dùng hằng route chung | **Mở** (đã báo trong review PR #9). **Đã tái hiện** 03/12/2026: chạy nhánh `beaaedf` trên máy, đăng nhập khách, vào "Kho của tôi", bấm "Thuê kho" thì bị đưa về `/home` |
| E-43 | Trung bình | FE | PR #9: trang chủ mới bỏ spinner và thông báo lỗi; API danh mục lỗi thì trang chỉ còn chữ tĩnh, không báo gì (`error` chỉ dùng để ẩn số ô trống) | `frontend/src/pages/CustomerHome.jsx:11-19` (trên nhánh PR) | Hiện trạng thái loading và lỗi, kèm nút thử lại hoặc link sang trang đặt kho | **Mở** (đã báo trong review PR #9). **Đã tái hiện** 03/12/2026: chạy nhánh `beaaedf` trên máy (SQL Server local), tắt backend rồi tải lại `/home`, trang không hiện thông báo lỗi nào |
| E-44 | Trung bình | FE | PR #9: route `/unknown-storage` render `CustomerStorageBooking` trực tiếp, không qua `RoleAwareHome`, nên Staff/Manager/Admin vào được giao diện đặt kho của khách (trước đây `/home` tự chuyển họ về dashboard) | `frontend/src/routes/AppRoutes.jsx:101` (trên nhánh PR) | Áp cùng logic chuyển hướng theo role hoặc guard chỉ cho khách; cân nhắc bọc cả `/storage-detail` (route này cũng không có guard trên `dev`) | **Mở** (đã báo trong review PR #9). **Còn** ở `22ee0e4` (05/12/2026) và lan sang `/dashboard`, route mặc định mới của app host (`AppRoutes.jsx:108-110`, `RequireAuth` không có `allowedRoles`). **Đã tái hiện** 03/12/2026: chạy nhánh `beaaedf` trên máy, đăng nhập `staff.hcm@example.test`, gõ `/unknown-storage` thì vẫn thấy danh sách ô của khách. Chưa kiểm tra backend có chặn staff khi đặt kho thật |
| E-45 | Thấp | FE/Docs | PR #9, các điểm nhỏ: (1) dòng nhật ký mới trong ERROR_STATUS có dòng trống phía trước nên tách khỏi bảng; (2) số ô trống trên thẻ kích thước đếm theo `sizeCategory` nhưng thẻ gắn ảnh và loại kho cụ thể; (3) chữ "Unknown" tiếng Anh viết cứng ở ảnh thiếu (`coverflow-carousel.tsx:370`, `CustomerStorageDetail.jsx`); (4) path `/unknown-storage` không mô tả trang; (5) đổi tên GoBox nhưng `SUPPORT_EMAIL`, `SUPPORT_HOTLINE` vẫn là VaultSpace (`frontend/src/constants/brand.js:5`); (6) PR gộp nhiều việc, trái WORKFLOW 4.2 | Nhánh `codex/separate-storage-booking` | Sửa trong PR #9 hoặc tách PR | **Mở** (đã báo trong review PR #9) |
| E-46 | Thấp | CI/FE | PR #9 thêm script `npm test` (`node --test src/domain/usecases/*.test.js`, 2 file test) nhưng CI frontend không chạy nó; test có thể hỏng mà PR vẫn xanh | `frontend/package.json` (trên nhánh PR), `.github/workflows/frontend-ci.yml` | Thêm bước `npm test` vào job `lint-build` | **Mở** |
| E-47 | Thấp | FE | Có từ trước PR #9 (PR chỉ đổi tên thương hiệu): trang hồ sơ hiện tên cơ sở giả `Kho Thủ Đức - ... Hồ Chí Minh` khi người dùng chưa được gán cơ sở, thay vì để trống hoặc ghi "Chưa phân công" | `frontend/src/pages/Profile.jsx:452` | Bỏ giá trị giả, hiện "Chưa phân công" | **Mở** |
| E-57 | **Cao** | Repo/FE | Giao diện "GoBox" chưa vào `dev`: trên repo A chỉ có ở nhánh PR #9 (`codex/separate-storage-booking`, head `22ee0e4`, CI xanh, chờ review, còn lỗi review E-42 → E-45); trên repo B đã nằm ở `fe/` của `main` (FE push ngoài bảng phân công ngày 1–4). `frontend/src` của PR #9 và `fe/src` của repo B khác nhau 33 file (khoảng 150 dòng). Chưa kiểm tra GoBox gọi API thật hay dữ liệu tĩnh. Chặn việc chọn bản FE demo 08/12 | PR #9; `daily/main:fe/src` | Chốt bản FE demo; nếu chọn GoBox: sửa E-42 → E-45, đồng bộ phần khác với repo B, merge PR #9 vào `dev` trước giờ đóng băng | **→ #28** (trạng thái theo issue). **Chờ quyết định** |
| E-58 | **Cao** | Docs | Hai nguồn SRS: `docs/SRS.md` v1.2 (repo A, 03/12) và `SRS_Self_Storage_System.docx` v3.0 (gốc repo B, commit 02/12 "docs: add SRS_Self_Storage_System.docx (v3.0)"). Chưa so nội dung; `docs/README.md` coi `SRS.md` là nguồn duy nhất. File `.docx` nằm ngoài `be/`/`fe/`, không có trong ánh xạ WORKFLOW mục 2 | `docs/SRS.md`; `daily/main:SRS_Self_Storage_System.docx` | Chốt bản chính trước demo; bản còn lại ghi rõ là bản cũ hoặc gộp vào | **→ #29** (trạng thái theo issue). **Chờ quyết định** |
| E-59 | Trung bình | Repo B | Backend repo B chưa có project API `be/backend/SelfStorageSystem/` và `SelfStorageSystem.sln` (phần ngày 4 của BE 2), nên chưa build/chạy được backend từ repo B; bước "Cuối ngày 4 — xác nhận code đã lên đủ" chưa đạt | `daily/main:be/backend/` | BE 2 push phần ngày 4; Tester chạy build/test trên bản clone mới của repo B | **Mở** |
| E-60 | Trung bình | FE | PR #9 (`codex/separate-storage-booking`, head `22ee0e4`): luồng đặt kho 5 bước (`/dashboard`, `/unknown-storage`) là **tính năng FE làm trước, BE nối sau** (theo nhóm, 05/12/2026). Trong lúc chưa nối, luồng không gọi backend nhưng vẫn hiện "Thanh toán 1.768.000 đ" rồi "Cảm ơn bạn đã đặt chỗ!" (`setCompleted(true); go(4)`), và là điểm đến sau khi customer đăng nhập, của nút "Thuê kho", CTA "Đặt kho ngay". Luồng thật (`/storage-detail` → `/checkout`) vẫn còn | `frontend/src/pages/CustomerStorageBooking.jsx:61-66` | Nối theo [API_CONTRACT.md](API_CONTRACT.md) giai đoạn 1 (API có sẵn); trước khi nối, ghi rõ "bản xem trước" ở màn hình cuối và khi demo | **Mở** (tính năng chờ BE nối theo API_CONTRACT.md) |
| E-61 | Trung bình | FE | PR #9 (`codex/separate-storage-booking`, head `22ee0e4`): báo giá cố định (850.000 đ tiền kho, tổng 1.768.000 đ) bất kể kích thước, máy lạnh, thời hạn; nút thời hạn ghi "Tiết kiệm 10/15/20%" nhưng báo giá không áp dụng. `getBookingQuotePreview` không đọc lựa chọn của người dùng | `frontend/src/data/bookingQuotePreview.js:2-10` | Truyền kích thước, thời hạn vào hàm báo giá, hoặc ẩn giá và nhãn giảm giá tới khi BE trả báo giá | **Mở** (dữ liệu giả có chủ đích, chờ BE; thay bằng `POST /api/v1/pricing/quote` theo API_CONTRACT.md §3.1) |
| E-62 | Trung bình | FE | PR #9 (`codex/separate-storage-booking`, head `22ee0e4`): trên host không phải `localhost`/`gobox.com` (ví dụ Vercel), `getPortalOrigins` trả `site === app === origin`, nên `/` và mọi URL gõ sai đều chuyển sang `/dashboard` (cần đăng nhập). Khách chưa đăng nhập không vào được trang chủ | `frontend/src/config/portalOrigins.js:6-7`, `frontend/src/routes/AppRoutes.jsx:97` | Chỉ chuyển sang `/dashboard` khi `portals.app !== portals.site`, hoặc đặt `VITE_SITE_ORIGIN`/`VITE_APP_ORIGIN` cho bản deploy | **Mở** |
| E-63 | Thấp | FE | PR #9 (`codex/separate-storage-booking`, head `22ee0e4`): trang chi tiết kho khi không tìm thấy ô có nút "Xem danh sách kho trống" dẫn tới `/unknown-storage` (luồng đặt kho preview, cần đăng nhập), không phải danh sách ô; khách chưa đăng nhập bị đưa sang trang đăng nhập | `frontend/src/pages/CustomerStorageDetail.jsx:100` | Trỏ về danh mục kho (`/home#sizes`) hoặc đổi nhãn | **Mở** |
| E-64 | Thấp | FE | PR #9 (`codex/separate-storage-booking`, head `22ee0e4`): với host local không ghi cổng, origin được ghép cổng mặc định `80` kể cả khi dùng `https`, ra `https://app.localhost:80` | `frontend/src/config/portalOrigins.js:6-7` | Bỏ cổng khi `url.port` rỗng | **Mở** |
| E-65 | Thấp | FE | PR #9 (`codex/separate-storage-booking`, head `22ee0e4`): route `/session-status` không còn được dùng nhưng vẫn được mount; nó ghi họ tên người dùng vào hash URL của site, nằm lại trong lịch sử trình duyệt. `config/publicSession.js` và test của nó cũng không còn dùng | `frontend/src/App.jsx:12`, `frontend/src/routes/AppRoutes.jsx:90`, `frontend/src/components/PortalSessionStatus.jsx:24` | Xoá `PortalSessionStatus`, nhánh xử lý riêng trong `App.jsx`/`AppRoutes`, ngoại lệ trong apiClient và `publicSession.js` | **Mở** |
| E-66 | Thấp | Docs | PR #9 (`codex/separate-storage-booking`, head `22ee0e4`) sửa `docs/ERROR_STATUS.md`: (1) các dòng nhật ký mới cách nhau bằng dòng trống nên vỡ bảng (đúng lỗi E-45 (1) mà PR báo đã sửa), dòng 03/12 nằm sau dòng ngày sau; (2) thêm mục **E-48** trùng mã với E-48 trên `feat/postgres` (hai lỗi khác nhau); (3) E-48 của PR ghi đã sửa bằng cách đưa tên hiển thị về trang chủ, nhưng code cuối không hiện thông tin tài khoản ở trang chủ | `docs/ERROR_STATUS.md` trên nhánh PR #9 | Bỏ dòng trống, xếp theo ngày; đổi mã mục của PR sang mã chưa dùng; sửa mô tả cho đúng code | **Mở** |
| E-67 | Thấp | Quy trình | PR #9 (`codex/separate-storage-booking`, head `22ee0e4`) gộp nhiều việc trong một PR (đổi thương hiệu, tách site/app, đổi menu admin, route báo cáo admin, luồng đặt kho preview, đổi ảnh, nâng dependency), diff khoảng 6.250 dòng, trái WORKFLOW mục 4.2 "Mỗi PR chỉ làm một việc" | PR #9 | Tách ít nhất: routing site/app, luồng đặt kho preview, menu admin, đổi thương hiệu | **Mở** |
| E-68 | **Cao** | BE | `POST /api/v1/reservations` **không** gửi `storageUnitId` (để hệ thống tự chọn ô) trả **500** `System.InternalError` trên SQL Server: transaction mở với `IsolationLevel.Serializable` nhưng câu chọn ô dùng hint `WITH (UPDLOCK, ROWLOCK, READPAST)`; SQL Server báo "You can only specify the READPAST lock in the READ COMMITTED or REPEATABLE READ isolation levels". Unit test dùng InMemory nên không bắt được. Luồng `/storage-detail` hiện tại không bị vì FE gửi `storageUnitId`; luồng đặt kho 5 bước theo `API_CONTRACT.md` (không chọn ô) sẽ bị. Report: [qa/bugs/E-68](https://github.com/ThachTheStone/repo-B3W-update-testing/blob/9111bd767297b387c611ac9d4b1d3f97ff979373/docs/qa/bugs/E-68-reservation-auto-select-500.md) | `backend/SelfStorageSystem.Infrastructure/Services/CustomerReservationService.cs:101` (Serializable), `:692` (READPAST) | Smoke test local 05/12 trên `dev` `e3aa527`: đăng nhập `customer.one@example.test`, gọi `POST /api/v1/reservations` với `facilityId=1, unitTypeId=1, durationMonths=3`, không có `storageUnitId` → 500; thêm `storageUnitId=1` → 201 | Bỏ `READPAST` (giữ `UPDLOCK, ROWLOCK`) hoặc mở transaction `ReadCommitted`/`RepeatableRead` cho nhánh tự chọn ô; thêm test `LiveSql` cho nhánh không có `storageUnitId` | **→ #16** (trạng thái theo issue). **Mở** (đã báo BE qua issue #16, cần sửa trước code freeze 07/12) |
| E-69 | Trung bình | Dữ liệu demo | DB local sau `setup-local.ps1` chỉ có giá (`core.facility_rates`) cho 5/16 cặp cơ sở × loại kho (HCM-TD: loại 1–3; HN-CG: loại 1–2) và 6 ô listed; danh mục vẫn trả đủ 8 loại kho. Chọn cặp chưa có giá thì báo giá trả 404 `Reservation.NoPublishedRate`. Chưa có promotion, rental, ticket nào nên màn hình manager/staff/admin trống khi demo | `database/GoBox_SQLServer_CleanInstall.sql` (seed) | Smoke test local 05/12: `POST /api/v1/pricing/quote` với `facilityId=2, unitTypeId=5` → 404 | Viết script seed demo (giá cho các loại hiển thị, vài ô mỗi loại, 1 promotion, 1 hợp đồng đang thuê) hoặc chỉ demo các cặp có giá; ghi trong `DEMO_SCRIPT.md`. Report: [qa/bugs/E-69](https://github.com/ThachTheStone/repo-B3W-update-testing/blob/9111bd767297b387c611ac9d4b1d3f97ff979373/docs/qa/bugs/E-69-demo-seed-missing-rates.md) | **Một phần** (danh mục: PR #17 `database/Demo_Catalog_Seed.sql`, đã merge vào `dev` `cefb043`; hợp đồng, ticket: BE 1 theo plan demo) |
| E-70 | Trung bình | Repo | Sau release PR #11 (`dev` → `main`, merge 05/12, merge commit `2970583`), bước đồng bộ `main` → `dev` (WORKFLOW 4.5 bước 2) bị bỏ qua. Ruleset `protect-main` bật `strict_required_status_checks_policy`, nên PR release `dev` → `main` tiếp theo bị chặn vì nhánh nguồn chưa cập nhật với `main` | `main` ↔ `dev` | `git log --oneline origin/dev..origin/main` → `2970583`; `gh api repos/.../rulesets/28575138` → `strict_required_status_checks_policy: true` | Merge PR #19 (`main` → `dev`) bằng **Create a merge commit**. Nội dung không đổi: `git diff --stat e3aa527 origin/main` rỗng. Sau mỗi release phải đồng bộ ngay. Cùng gốc với E-18 | **Mở** (PR #19 chờ duyệt) |

## 6. Đã sửa trong đợt rà soát 02–03/12/2026

| Mã | Phần | Vấn đề | Sửa ở |
|---|---|---|---|
| E-24 | BE/Deploy | Backend crash ngay khi khởi động trên Render vì thiếu `appsettings.json` | `3282028` (pg) |
| E-25 | BE | Dashboard Manager so mốc thời gian không phải UTC với cột `timestamptz` | `bf46ed6` (pg) |
| E-26 | BE | Mã khuyến mãi, voucher phân biệt hoa thường | `bf46ed6` (pg) |
| E-27 | BE/Deploy | Không có endpoint health check cho Render | `bf46ed6` (pg), `GET /health` |
| E-28 | BE | Gửi mail không có timeout, request có thể treo | `bf46ed6` (pg), timeout 15 giây |
| E-29 | QA | Test chuyển ô đồng thời lúc pass lúc fail | `09be76c` (pg) |
| E-30 | QA | Test `DemoUatReservationFlowTests` fail khi chạy từ 00:00 đến 07:00 giờ Việt Nam | `4c362c4` (pg), PR #4 (dev) |
| E-31 | CI | Bước lọc thay đổi lỗi thì job build bị skip và GitHub tính là pass | PR #4 |
| E-32 | CI | Check `source-branch` chấp nhận nhánh `dev` từ fork | PR #4 |
| E-33 | CI | Run bị huỷ khi push liên tiếp hiện thành check lỗi trên PR | PR #4, `feat/postgres` |
| E-34 | Docs | `DEPLOY_PLAN.md` sai so với code (thiếu `PIN_PROTECTION_KEY`, sai route webhook, biến thừa) | PR #4 |
| E-35 | Docs | README, `TESTING.md`, `SUPABASE_MIGRATION_PLAN.md` sai tài khoản seed, trigger CI, CORS | `0742f52` (pg) |
| E-36 | FE | Thiếu `VITE_API_URL` thì frontend gọi vào backend production | PR #3 |
| E-37 | FE | SignalR không thử lại khi lần kết nối đầu thất bại | PR #5 |
| E-38 | FE | Sau khi deploy, trang đang mở lỗi vì file JS cũ đã bị xoá; `vercel.json` trả HTML cho file `/assets/` không tồn tại | PR #5 |
| E-39 | FE | Callback đăng nhập Google giữ hàm cũ | PR #5 |

## 7. Ghi chú cho team Backend và Frontend

Gộp từ `docs/reports/BACKEND_REPORT.md` và `docs/reports/FRONTEND_REPORT.md` (viết ngày 03/12/2026, đã xoá ngày 05/12/2026). Bảng "lỗi mở" của hai báo cáo không chép lại vì trùng mục 5 ở trên; lỗi mở hiện tại xem trên Issues, lọc theo nhãn `area:be` hoặc `area:fe`.

### 7.1. Backend

**Trước khi push:** CI `build-test` chạy `dotnet build` và `dotnet test` khi PR có sửa `backend/`, bỏ qua test `Category=Quarantine` (đang fail, đã biết, mục 4.8) và `Category=LiveSql` (cần SQL Server thật). Chạy ở máy:

```powershell
cd backend
dotnet build SelfStorageSystem.sln
dotnet test SelfStorageSystem.sln --filter "Category!=Quarantine&Category!=LiveSql"
```

Thiếu `backend/SelfStorageSystem/appsettings.json` thì một số test HTTP fail ở máy (`FileNotFoundException`). Chạy `scripts/setup-local.ps1` để tạo file này từ `appsettings.example.json`.

**PostgreSQL (`feat/postgres`, PR #1, chưa merge):** `dev` vẫn dùng SQL Server. Nhánh `feat/postgres` đã chuyển sang Npgsql, đưa 35 trigger thành PL/pgSQL, CI chạy test trên PostgreSQL thật bằng Testcontainers (cần Docker ở máy). Khi PR #1 merge: cài Docker hoặc PostgreSQL local, tạo lại `appsettings.json` từ file example mới. Tới lúc đó tránh sửa migration, `SelfStorageDbContext` hay `Persistence/` trên `dev`; cần sửa thì báo Tester trước.

**Thay đổi đã có (tới 03/12):**

| Ở đâu | Thay đổi |
|---|---|
| PR #2 (`dev`) | Flow nhánh `dev`; CI là check bắt buộc; workflow `branch-policy` kiểm tra nhánh nguồn của PR vào `main` |
| PR #4 (`dev`) | CI không còn "pass giả" khi bước lọc thay đổi lỗi; nhánh nguồn phải cùng repo; `DEPLOY_PLAN.md` khớp code; `DemoUatReservationFlowTests` dùng ngày theo giờ cơ sở |
| `3282028` (pg) | `appsettings.json` thành tuỳ chọn; trên Render mọi cấu hình lấy từ biến môi trường |
| `bf46ed6` (pg) | `GET /health`; dashboard Manager đổi mốc sang UTC; mã khuyến mãi không phân biệt hoa thường; `SmtpClient` timeout 15 giây |
| `09be76c`, `f546e8f`, `962b353` (pg) | Sửa test chuyển ô đồng thời; khoá SePay mẫu `CHANGE_ME` bị coi là chưa cấu hình (webhook trả 503); gộp `dev`, 1040/1040 test pass |

**Deploy Render, những điểm hay sai** (chi tiết: [DEPLOY_PLAN.md, đã xoá](https://github.com/ThachTheStone/repo-B3W-update-testing/blob/9b2c7eb2fdf58c6e8f40ea48dffeac6360782296/docs/DEPLOY_PLAN.md)):

- Biến môi trường dùng `__` thay cho `:`, ví dụ `JwtSettings__Secret`, `CorsSettings__AllowedOrigins__0`.
- `PIN_PROTECTION_KEY` bắt buộc trên Production; đặt rồi thì giữ cố định, đổi khoá thì PIN cũ không giải mã được.
- Connection string Supabase: Session pooler cổng 5432, thêm `;SSL Mode=Require;Maximum Pool Size=10;Timeout=15;Keepalive=30`.
- Backend không tự chạy migration khi khởi động: chạy `dotnet ef database update` trước khi deploy bản có migration mới.
- Không chạy `--seed` lên production: mật khẩu demo nằm công khai trong `DbSeeder.cs`.

**Thứ tự sửa đề xuất:** E-01 (#20) và E-15 (#21) trước, vì có thể cho thuê trùng ô hoặc ghi nhận sai tiền; rồi E-07 (#22), E-04 (#23); rồi E-10 (sửa một lần bằng helper "hôm nay theo cơ sở" dùng chung). Mỗi lỗi một PR, kèm test tái hiện lỗi trước khi sửa.

### 7.2. Frontend

**Trước khi push:** CI `lint-build` chạy `npm ci`, `npm run lint`, `npm run build` trong `frontend/` khi PR có sửa thư mục đó. Chạy cả ba ở máy trước.

**Chạy local:**

```powershell
cd frontend
npm ci
npm run dev        # cổng mặc định 5174 (vite.config.js)
```

- Đăng nhập Google chỉ chạy trên origin đã khai báo (`http://localhost:5173`): `npm run dev -- --port 5173`.
- Backend local mặc định `http://localhost:51283`. Trỏ chỗ khác thì tạo `frontend/.env.local` với `VITE_API_URL=...` (không commit file này).
- Tài khoản demo sẽ đổi sang `*@selfstorage.local` sau khi PR #1 merge (xem `docs/TESTING.md`).

**Thay đổi đã có (tới 03/12):**

| PR | Thay đổi | Ảnh hưởng |
|---|---|---|
| #3 | `src/config/appConfig.js` bỏ URL backend production dự phòng; thiếu `VITE_API_URL` thì gọi `http://localhost:51283/api`. `vite.config.js` báo lỗi build trên Vercel nếu `VITE_API_URL` trống hoặc sai dạng `https://<host>/api` | Không viết cứng URL backend ở file nào; luôn lấy từ `appConfig` |
| #5 | `signalrService.js` thử lại khi kết nối đầu thất bại (2s, 5s, 10s, 30s), có `onConnectionChange` | Màn hình cần trạng thái kết nối thì lấy từ `SignalRContext`, không tự tạo kết nối mới |
| #5 | `main.jsx` tự tải lại một lần khi gặp `vite:preloadError`; `vercel.json` không rewrite thư mục `/assets/`; sửa callback Google trong `AuthScene.jsx`; bỏ URL dự phòng trong `staffSupportService.js`, `managerUserService.js` | — |

**Deploy Vercel (đang tạm dừng):** Root Directory = `frontend`; `VITE_API_URL` = `https://<render-staging>.onrender.com/api`, đặt cho Preview, mọi nhánh. Biến `VITE_*` gắn vào bundle lúc build: đổi biến xong phải Redeploy. Tắt Vercel Authentication trong Deployment Protection để cả nhóm mở được preview.

**Thứ tự sửa đề xuất:** E-12 và E-09 trước (ảnh hưởng người dùng thật), rồi E-14; E-05 và E-13 làm cùng backend vì phải đổi cả hai phía.

## Nhật ký cập nhật

| Ngày | Người cập nhật | Nội dung |
|---|---|---|
| 01/12/2026 | Tester | Tạo danh sách ban đầu (`INITIAL_ISSUES.md`) |
| 03/12/2026 | Tester + AI agent | Đổi tên thành `ERROR_STATUS.md`. Kiểm tra lại trạng thái mọi mục cũ trên `dev` và `feat/postgres`. Thêm E-01…E-23 (mở) và E-24…E-39 (đã sửa). Sửa mô tả sai ở 4.8 nhóm A: fixture đã dùng thư mục `database/` |
| 03/12/2026 | AI agent | Thêm E-41 (luồng đọc tài liệu). Sửa link trong `ROLES_AND_PERMISSIONS.md`, gắn mã `E-xx` và link ERROR_STATUS cho báo cáo rà soát 03/12, sửa mô tả E-01 trong báo cáo cho khớp ERROR_STATUS trên `feat/postgres` |
| 03/12/2026 | AI agent | Thêm E-42 → E-45 từ review PR #9 (`codex/separate-storage-booking`): 3 lỗi mức Trung bình (nút Thuê kho trỏ sai trang, trang chủ không báo lỗi API, `/unknown-storage` không chặn theo role) và các điểm nhỏ |
| 03/12/2026 | Tester + AI agent | E-43: tái hiện bằng tay trên nhánh PR #9 (`beaaedf`), tắt backend thì trang chủ không báo lỗi |
| 03/12/2026 | Tester + AI agent | E-42: tái hiện bằng tay trên nhánh PR #9 (`beaaedf`), nút "Thuê kho" ở "Kho của tôi" đưa về `/home` |
| 03/12/2026 | Tester + AI agent | E-44: tái hiện bằng tay trên nhánh PR #9 (`beaaedf`), tài khoản staff vào được `/unknown-storage` |
| 03/12/2026 | AI agent | Thêm E-46, E-47 khi rà tiếp phần logic còn lại của PR #9 (CI không chạy `npm test`; tên cơ sở giả trên trang hồ sơ, có từ trước) |
| 05/12/2026 | Tester + AI agent | So repo A với repo B (`git log daily/main`, `git ls-tree`) khi lập kế hoạch demo 08/12: thêm E-57 (GoBox chưa vào `dev`, chỉ ở PR #9 và repo B), E-58 (hai nguồn SRS), E-59 (repo B thiếu project API và `.sln`). E-56 đã được PR #12 dùng |
| 05/12/2026 | Tester + AI agent | Review lại PR #9 tại `22ee0e4` (sau 4 commit mới): thêm E-60 → E-67 (E-60, E-61 là tính năng FE chờ BE, ghi rõ là tính năng chờ BE, nối theo `docs/API_CONTRACT.md`), cập nhật E-44 (còn và lan sang `/dashboard`). Đã đối chiếu E-60, E-61, E-62, E-64 và E-44 trực tiếp trong code; chưa chạy app |
| 05/12/2026 | Tester + AI agent | Thêm `docs/API_CONTRACT.md` (thỏa thuận BE–FE cho luồng đặt kho 5 bước); đối chiếu route và DTO trên `dev` (`FacilitiesV1Controller`, `ReservationsV1Controller`, `PaymentsV1Controller`, `PricingQuoteDtos.cs`, `PricingEngine.cs`, `AppExceptionMiddleware.cs`) |
| 05/12/2026 | Tester + AI agent | Smoke test API trên local (`dev` `e3aa527`, SQL Server): 38 request theo 5 vai trò bằng script gọi HTTP (không có trình duyệt). Đăng nhập, danh mục, báo giá, voucher sai (422), đặt chỗ có `storageUnitId` (201), checkout chuyển khoản, trạng thái thanh toán, các trang đọc của staff/manager/operations/admin và phân quyền (403/401) đều đúng. Thêm E-68 (đặt chỗ không chọn ô trả 500), E-69 (thiếu dữ liệu giá/demo). Charter và kết quả: `docs/qa/exploratory/2026-12-05-pre-demo-smoke.md`. Mật khẩu `customer.one` trên DB local bị đổi từ một lần test tay ngày 02/12; đã chạy lại `Local_Test_Accounts.sql` (chạy bằng `sqlcmd` phải thêm `-I`) |
| 05/12/2026 | Tester + AI agent | Gửi E-68 cho BE qua issue #16. E-69 chuyển sang **Một phần**: PR #17 thêm `database/Demo_Catalog_Seed.sql` (khung giá, giá, ô kho, promotion demo); đã chạy 2 lần trên DB local và kiểm tra báo giá, voucher qua API. Phần hợp đồng demo vẫn do BE 1 làm |
| 05/12/2026 | Tester + AI agent | Cập nhật phần đầu `docs/ROADMAP.md` (bỏ nhánh `codex/business-rule-fixes` không còn tồn tại, trỏ trạng thái BR về mục 3 của file này, ghi cách làm qua `fix/*` → PR vào `dev`). Đánh dấu `docs/BASELINE_VERIFICATION.md` là ảnh chụp 01–02/12, không cập nhật tiếp. Giữ cả hai file vì WORKFLOW, SRS, README và API_CONTRACT còn dẫn tới |
| 05/12/2026 | Tester + AI agent | Kiểm tra khả năng release `dev` → `main`: thêm E-70 (thiếu bước đồng bộ `main` → `dev` sau PR #11), mở PR #19 để đồng bộ. `dev` hơn `main` chỉ có PR #18 (tài liệu) |
| 05/12/2026 | Tester + AI agent | Chuyển sang quản lý lỗi bằng GitHub Issues: tạo nhãn `sev:*`, `area:*`, `business-rule`, `lecturer-req`; tạo issue #20 → #32 cho các mục mức Cao (E-01, E-15, E-07, E-04, E-02, BR-07, 1.1, 1.2, E-57, E-58, E-19, E-20, 2.1), gắn nhãn và người nhận cho #16 (E-68); ghi `→ #số` vào cột trạng thái các mục đó. Gộp phần riêng của `docs/reports/BACKEND_REPORT.md`, `FRONTEND_REPORT.md` vào mục 7 rồi xoá hai file. Ghi chú E-70 cùng gốc E-18 |
| 06/12/2026 | FE | PR #9: đồng bộ bản FE được duyệt (Customer dashboard, sidebar 3 tab, Trello light/dark) từ nền fc42b8d. Khi đối chiếu phát hiện source local thiếu các sửa E-36–E-39; đã giữ appConfig an toàn, validation Vercel, SignalR retry, preload reload, asset rewrite và Google callback từ nhánh tích hợp. E-60/E-61 vẫn mở: wizard là preview, không xác nhận thanh toán thật. |

## Ghi chú tích hợp GoBox 07/12/2026

Issue #28 là nguồn trạng thái release. Báo cáo code/test: [2026-12-07-customer-release.md](https://github.com/ThachTheStone/repo-B3W-update-testing/blob/9111bd767297b387c611ac9d4b1d3f97ff979373/docs/reports/2026-12-07-customer-release.md). Giữ nguyên danh mục lưu trữ và liên kết issue bên trên; không cấp thêm mã E-xx cho các sửa cuối. PR #9 cần CI head mới, một người duyệt và merge dev trước khi đóng #28.
