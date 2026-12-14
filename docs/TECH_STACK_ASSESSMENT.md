# Đánh giá công nghệ — Hệ thống quản lý và cho thuê kho lưu trữ tự phục vụ

Ngày đánh giá: 01/12/2026, kiểm tra lại 02/12/2026 · Bản code: nhánh `main`, commit `c3bab26`.

Mọi nhận định trong file này đều kèm **bằng chứng**: đường dẫn file, lệnh đã chạy hoặc số liệu đo được. Danh sách vấn đề cụ thể và mức ưu tiên nằm ở [ERROR_STATUS.md](ERROR_STATUS.md); file này giải thích **vì sao** các vấn đề đó xuất hiện, nhìn từ góc độ công nghệ. Mã `#x.y` trỏ tới mục tương ứng trong ERROR_STATUS.

**Kết luận ngắn:** bộ công nghệ đã chọn **phù hợp** với bài toán, không cần đổi. Rủi ro nằm ở **cách dùng**: schema database có hai nguồn, logic nghiệp vụ nằm rải rác ở cả trigger lẫn C#, test chạy trên database giả, và API có hai phiên bản song song.

---

## 1. Tổng quan công nghệ

| Tầng | Công nghệ | Phiên bản | Bằng chứng |
|---|---|---|---|
| Backend | ASP.NET Core Web API | .NET 8 (LTS, **đã hết hỗ trợ từ 10/11/2026**) | `<TargetFramework>net8.0</TargetFramework>` trong 6 file `backend/*/*.csproj` |
| Kiến trúc backend | Clean Architecture, 6 project | Domain / Application / Infrastructure / Contracts / API / Tests | [backend/SelfStorageSystem.sln](../backend/SelfStorageSystem.sln) |
| ORM | Entity Framework Core | 8.0.11 | `Microsoft.EntityFrameworkCore.SqlServer` 8.0.11 |
| Xác thực | JWT Bearer, Google Sign-In, BCrypt | JwtBearer 8.0.11, Google.Apis.Auth 1.68, BCrypt.Net-Next 4.0.3 | `Program.cs` dòng 209–240 |
| Realtime | SignalR | 8.0 | [Hubs/NotificationHub.cs](../backend/SelfStorageSystem/Hubs/NotificationHub.cs) |
| Tác vụ nền | `BackgroundService` chạy chung tiến trình với API | 3 tác vụ | `Infrastructure/BackgroundJobs/ReservationHoldExpiryWorker.cs`, `TransferExpiryWorker.cs`, `StorageLifecycleBackgroundService.cs` |
| Kiểm tra dữ liệu / Gửi mail | FluentValidation 12, MailKit 4.18 | | các file `.csproj` |
| Test backend | xUnit 2.9, Moq 4.20, EF InMemory, WebApplicationFactory | 28 file test, 338 test case | `backend/SelfStorageSystem.Tests` |
| Database | SQL Server 2019+ | 58 bảng, 35 trigger, 181 ràng buộc `CHECK` | [database/GoBox_SQLServer_CleanInstall.sql](../database/GoBox_SQLServer_CleanInstall.sql) |
| Frontend | React + Vite | React 19.2, Vite 8.3, React Router 7 | [frontend/package.json](../frontend/package.json) |
| Giao diện | Tailwind CSS 4, Ark UI, lucide | | `package.json` |
| Hiệu ứng | framer-motion, motion, GSAP, lenis, three.js | | `package.json` |
| Kiểm tra code frontend | oxlint | 1.81 | script `"lint": "oxlint"` |
| Thanh toán | Webhook SePay + ảnh VietQR | | `Domain/Constants/PaymentConstants.cs` |
| Host frontend | Vercel | | [frontend/vercel.json](../frontend/vercel.json) |
| CI | GitHub Actions, tách backend/frontend theo đường dẫn | | `.github/workflows/backend-ci.yml`, `frontend-ci.yml` |

Quy mô code: backend khoảng **63.000 dòng C#** (không tính migration), frontend **175 file JS/JSX** và **11 file TS/TSX**.

---

## 2. Backend — ASP.NET Core 8 + Clean Architecture

### Ưu điểm

| Ưu điểm | Bằng chứng |
|---|---|
| Phù hợp bài toán có tiền, trạng thái và phân quyền: kiểu dữ liệu chặt, `decimal` cho tiền, transaction qua EF | Các máy trạng thái trong `Domain/Enums/DomainStateMachine.cs`; tiền dùng `decimal` trong `Domain/Entities/Invoice.cs` |
| Tách lớp rõ ràng, tầng Domain không phụ thuộc hạ tầng | Domain chỉ chứa `Entities`, `Enums`, `Constants`, `Errors`, không tham chiếu EF |
| Có sẵn những gì hệ thống cần: realtime (SignalR), tác vụ nền, DI, cấu hình | `Program.cs`, `Infrastructure/Extensions/DependencyInjection.cs` |
| Bộ test khá lớn: 338 test | `dotnet test` chạy xong trong khoảng 12 giây |
| Dùng mẫu `Result`/`Error` thay cho exception khi xử lý lỗi nghiệp vụ | `Domain/Common/Result.cs`, `Domain/Errors/*.cs` |

### Nhược điểm

| Nhược điểm | Bằng chứng | Hậu quả | Liên quan |
|---|---|---|---|
| **.NET 8 đã hết hỗ trợ** | Microsoft ngừng hỗ trợ .NET 8 từ 10/11/2026; bản LTS hiện tại là .NET 10. Máy dev đã có sẵn SDK 10 (`dotnet --list-sdks` → 10.0.400, 10.0.401) | Không còn bản vá bảo mật. Với đồ án thì chưa gấp, nhưng nếu deploy công khai thì nên nâng cấp | #4.11 |
| **Service quá lớn, ôm quá nhiều việc** | `CustomerRentalService.cs` 2.609 dòng; `FacilityManagerService.Tickets.cs` 2.008 dòng; `CustomerPaymentService.cs` 1.678 dòng | Khó đọc lại, khó test, dễ xung đột khi nhiều người cùng sửa | — |
| **API có hai phiên bản song song** | Có cả `[Route("api/manager")]` và `[Route("api/v1/manager")]`, cũng như `api/staff` và `api/v1/staff`. Có 18 controller: 13 khai báo route ở cấp controller, 5 khai báo route ở từng hàm. Chỉ trùng một phần: `ManagerController` có 57 endpoint, `ManagerV1Controller` có 7; `StaffController` có 36, `StaffV1Controller` có 19 | Lỗi ở phần trùng phải sửa hai nơi; hai nơi dễ lệch nhau | #4.3 |
| **Tên vai trò bị trùng** | `RoleConstants.cs`: `Staff = "facility_staff"` và `StaffDisplay = "Staff"`; `StaffOrManager = "Staff,Manager,facility_staff,facility_manager"` | Kiểm tra quyền dựa trên chuỗi, dễ sai khi thêm vai trò BOM | #4.4, #1.1 |
| **Tác vụ nền chạy chung tiến trình với API** | 3 `BackgroundService` đăng ký bằng `AddHostedService` trong `Infrastructure/Extensions/DependencyInjection.cs` (dòng 72–74); không có khóa phân tán nào giữa các bản chạy | Không chạy được 2 bản backend cùng lúc: tác vụ sẽ chạy trùng (hủy giữ chỗ hai lần, cộng phí trễ hạn hai lần) | — |
| **Chính sách nằm trong hằng số/cấu hình, không nằm trong database** | `RentalPolicyConstants` (giới hạn chuyển kho 2 lần, phí vệ sinh 50.000đ, voucher 10%…), `OperationsConstants.DefaultLateFeeRatePercent = 150m` | BOM không chỉnh được chính sách khi hệ thống đang chạy | #1.2, #1.3 |
| **Clean Architecture 6 project nặng so với quy mô** | 18 controller nhưng mỗi luồng phải đi qua Contracts → Application → Infrastructure | Nhiều code trung gian; người mới khó tìm logic. Không cần đổi, chỉ cần biết đây là cái giá phải trả | — |
| **Cột `decimal` chưa khai báo precision** | EF cảnh báo khi chạy `dotnet ef`: `No store type was specified for the decimal property 'CustomHeightM'...` | Giá trị bị làm tròn âm thầm | #4.1 |

---

## 3. Database — SQL Server

### Ưu điểm

| Ưu điểm | Bằng chứng |
|---|---|
| Dữ liệu quan hệ, cần giao dịch: dùng cơ sở dữ liệu quan hệ là đúng | 58 bảng, khóa ngoại giữa hợp đồng, hóa đơn, thanh toán, phân bổ kho |
| Ràng buộc toàn vẹn rất kỹ ở tầng database | 181 ràng buộc `CHECK`; trigger chống đặt trùng lịch như `trg_unit_allocation_no_overlap`, chặn chuyển trạng thái sai như `trg_agreement_status_transition` |
| Đi cùng .NET tự nhiên (provider của EF, công cụ SSMS) | `Microsoft.EntityFrameworkCore.SqlServer` |

### Nhược điểm

| Nhược điểm | Bằng chứng | Hậu quả | Liên quan |
|---|---|---|---|
| **Schema có hai nguồn: migration EF và script SQL viết tay** | Thư mục `Persistence/Migrations/` (1 migration) **và** `database/*.sql` (3 script). `dotnet ef migrations has-pending-model-changes` báo: *"Changes have been made to the model since the last migration"*. `PricingConfig` có trong `SelfStorageDbContext` nhưng không có trong model snapshot | Hai nguồn đã lệch nhau. Mỗi máy dựng database theo một cách thì ra một schema khác | #4.9 |
| **35 trigger chỉ có trong script SQL, không có trong migration** | File migration `20261117111419_InitialCleanBaseline.cs` có **0** chỗ nhắc tới trigger; script cài đặt có 35 lệnh `CREATE OR ALTER TRIGGER`. EF chỉ biết tên trigger qua `HasTrigger(...)` (ví dụ `InvoiceConfiguration.cs`) | Database tạo bằng `dotnet ef database update` **không có trigger nào**: không chặn đặt trùng kho, không chặn chuyển trạng thái sai, và **tổng tiền hóa đơn không được tính lại** (`trg_invoice_lines_refresh_totals`, `trg_payments_refresh_invoices`) | #4.10 |
| **Logic nghiệp vụ nằm ở cả trigger lẫn C#** | Trigger kiểm tra chuyển trạng thái, trong khi C# cũng có `DomainStateMachine.cs` | Không rõ nơi nào thật sự quyết định. Sửa một nơi, dễ quên nơi kia | — |
| **Chi phí host** | SQL Server trên cloud (Azure SQL) đắt hơn PostgreSQL | Chỉ là vấn đề chi phí khi deploy bản demo | — |

---

## 4. Kiểm thử

| Vấn đề | Bằng chứng | Hậu quả | Liên quan |
|---|---|---|---|
| **Test chạy trên EF InMemory, không phải SQL Server** | 22/28 file test dùng `UseInMemoryDatabase` | InMemory không chạy trigger, không kiểm tra ràng buộc, không có transaction thật. Test pass nhưng trên SQL Server thật vẫn có thể sai | #4.8 |
| **10 test đang fail** | `dotnet test` (01/12/2026, chạy lại 02/12/2026 cùng kết quả): *Failed 13, Passed 325, Total 338*. Trong đó 3 test cần SQL Server thật (`LiveSqlServer_*`), **10 là lỗi thật**, ví dụ `ChangePinAsync_...` (mong đợi `pending`, nhận `synced`), `EnumDbMapper_RoleCode_...`, `SelfStorageDbContext_ModelMatchesClean58TableSchemaAndConstraints` | CI backend có bước `dotnet test`, nên sẽ báo đỏ ngay lần push đầu tiên | #4.8 |
| **Frontend không có test** | `package.json` không có script `test`; `playwright` được cài nhưng không dùng | Lỗi giao diện chỉ phát hiện được bằng test tay | — |

---

## 5. Frontend — React 19 + Vite

### Ưu điểm

| Ưu điểm | Bằng chứng |
|---|---|
| React + Vite là lựa chọn chuẩn cho ứng dụng quản trị một trang (SPA); không cần render phía server hay SEO | `vite build` chạy xong trong khoảng 0,5 giây |
| Tailwind 4 + Ark UI giúp làm giao diện nhanh và đồng nhất | `package.json` |
| Biến môi trường được tách đúng cách | [src/config/appConfig.js](../frontend/src/config/appConfig.js) đọc `VITE_API_URL`; có `.env.example`; `.env*` nằm trong `.gitignore` |
| Không còn lỗ hổng bảo mật trong thư viện | `npm audit` (01/12 và 02/12/2026): **found 0 vulnerabilities** |

### Nhược điểm

| Nhược điểm | Bằng chứng | Hậu quả | Liên quan |
|---|---|---|---|
| **Gần như không dùng TypeScript** | 175 file JS/JSX, 11 file TS/TSX, dù đã cài `typescript` 7 | DTO và trạng thái không có kiểu; backend đổi API thì frontend hỏng mà không ai biết | — |
| **Thư viện hiệu ứng chồng chéo** | Cài cả `framer-motion` (3 file dùng) **và** `motion` (1 file); `motion` là tên mới của `framer-motion`. Thêm GSAP (2 file), lenis (2 file), three.js (1 file) | File build lớn, phong cách hiệu ứng không thống nhất | — |
| **File build lớn** | `vite build`: `index.js` 798 KB (gzip 246 KB), `StaffDashboard.js` 490 KB; cả thư mục `dist/` khoảng 2,7 MB | Trang tải chậm trên điện thoại, đúng loại thiết bị staff dùng để quét QR | — |
| **File component quá lớn** | `ManagerShifts.jsx` 1.621 dòng, `ManagerUnits.jsx` 1.569, `StaffDashboard.jsx` 1.406, `AdminCrudPage.jsx` 1.305 | Khó đọc lại, dễ xung đột khi gộp code | — |
| **Cảnh báo lint về component được tạo trong lúc render** | `npm run lint`: nhiều cảnh báo `react(static-components)` trong `ManagerShifts.jsx`, và `exhaustive-deps` | State bị reset mỗi lần render, dễ sinh lỗi giao diện khó tìm | — |

---

## 6. Tích hợp bên ngoài

| Thành phần | Đánh giá | Bằng chứng |
|---|---|---|
| SePay + VietQR | Phù hợp thị trường Việt Nam, chi phí thấp. Nhưng **chưa cấu hình**, nên không test được các luồng sau bước thanh toán | `appsettings.example.json` chỉ có `PaymentSettings:SePay:ApiKey` với giá trị giữ chỗ `GENERATED_BY_SETUP_SCRIPT`, chưa có tài khoản SePay thật; #2.1 |
| Email OTP / Google | Đã có code, chưa cấu hình | #2.2 |
| Khóa cửa thông minh | Chỉ mô phỏng (đồng bộ PIN giả lập) | `RentalPinMessages.PinSyncPending` |

---

## 7. Kết luận và khuyến nghị

**Không đổi công nghệ.** Đổi lúc này tốn nhiều công sức mà không giải quyết được các rủi ro thật. Thứ tự xử lý đề xuất:

1. **Chọn một nguồn schema duy nhất (migration EF).** Đưa 35 trigger và các ràng buộc `CHECK` vào migration bằng `migrationBuilder.Sql(...)`, thêm `HasPrecision` cho các cột decimal, tạo migration bù phần lệch. Từ đó trở đi, script SQL chỉ được sinh ra từ migration (`dotnet ef migrations script`). Thêm bước `has-pending-model-changes` vào CI — #4.9, #4.10, #4.1.
2. **Sửa 10 test đang fail** và chuyển các test liên quan tới tiền, trạng thái sang chạy trên **SQL Server thật** (Testcontainers hoặc service container trong CI) — #4.8.
3. **Gộp API về một phiên bản** (`/api/v1`) và dùng một bộ hằng số vai trò; việc này cần làm trước khi thêm vai trò BOM — #4.3, #4.4, #1.1.
4. **Đưa chính sách vào database** (`PolicyVersion`) thay cho hằng số — #1.2, #1.3.
5. **Frontend:** bỏ `framer-motion` (giữ `motion`), bỏ three.js/GSAP/lenis ở các trang nội bộ, tách các file trên 1.000 dòng, sinh kiểu TypeScript từ Swagger (`openapi-typescript`).
6. **Tác vụ nền:** giữ nguyên khi chỉ chạy 1 bản backend; nếu cần nhiều bản thì thêm khóa phân tán hoặc chuyển sang Hangfire/Quartz.
7. **Nâng .NET 8 → .NET 10 (LTS)** sau khi CI đã xanh, làm trong một PR riêng; đây là việc nâng phiên bản, ít phải sửa code — #4.11.
