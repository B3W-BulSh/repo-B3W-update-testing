# Kế hoạch sửa các issue được gán cho ThachTheStone (14/12/2026)

**Thực hiện:** từng task do người giữ repo giao (người hoặc agent sonnet-coder/sonnet-tester), không tự chạy cả plan.

**Mục tiêu:** đóng 6 issue đang gán cho ThachTheStone (#168, #169, #170, #171, #154, #155) trước hạn nộp 18/12, không ảnh hưởng buổi demo 14/12 14:00.

**Cách làm:** mỗi issue một nhánh từ `dev` mới nhất, một PR vào `dev` ghi `Fixes #<số>`, có test chứng minh lỗi (fail trước, pass sau). Merge xong đóng issue bằng tay kèm số PR.

**Công nghệ:** .NET 8 (ASP.NET Core, EF Core, xUnit, `WebApplicationFactory`), React/Vite, SQL Server local; LiveSql chạy bằng `SqlServerCleanInstallFixture`.

**Mốc:** `dev` @ `50c6a66`.

## Ràng buộc chung

- **Không sửa gì trong 6 issue này trước demo 14:00 ngày 14/12.** #168 và #169 đổi CORS và cách phục vụ ảnh, có thể làm hỏng môi trường demo; các issue còn lại không ảnh hưởng demo.
- PR chỉ vào `dev`; không ghi công AI; không commit `appsettings.json`, `.env*`.
- Trước khi merge mỗi PR: backend `dotnet test backend/SelfStorageSystem.sln --filter "Category!=Quarantine&Category!=LiveSql"`, `Category=LiveSql`, frontend `npm test`, `npm run lint`, `npm run build`; PR đụng backend chạy thêm E2E `npx playwright test --workers=1`.
- Không chạy E2E trên DB dùng để demo (E2E tạo khoản hoàn chờ duyệt).

## Thứ tự và lịch

| # | Issue | Mức | Ước lượng | Ngày | Cần quyết trước |
|---|---|---|---|---|---|
| T1 | #168 CORS production | medium | 1 h | 14/12 tối | Không (danh sách domain lấy từ cấu hình) |
| T2 | #170 `/health` | low | 45 phút | 14/12 tối | Không |
| T3 | #171 phần 1: audit đổi cấu hình giá | low | 1 h | 15/12 | Không |
| T4 | #171 phần 2: ai được tạo voucher | low | 30 phút | 15/12 | **Có** (Q2) |
| T5 | #169 ảnh tải lên mở công khai | medium | 4–6 h | 15–16/12 | **Có** (Q1) |
| T6 | #154 loại chính sách `move_out` | low | 1 h | 16/12 | **Có** (Q3) |
| T7 | #155 test chập chờn | low | tối đa 2 h | 17/12 | Không |
| T8 (dự phòng) | #25 BR-07 chuyển ô giải phóng ô cũ quá sớm | high | 4–6 h | 17/12 | Chỉ làm nếu tối 16/12 PR #139 chưa sẵn sàng |

Lý do thứ tự: hai lỗi bảo mật mức medium làm trước; T1, T2 nhỏ và không cần quyết định nên làm ngay sau demo; T5 lớn nhất và cần chốt thiết kế nên làm sau khi đã có quyết định; T7 là điều tra, đặt cuối và giới hạn thời gian.

## Câu hỏi cần người giữ repo chốt

- **Q1 (#169):** cách bảo vệ ảnh. Đề xuất: **URL có chữ ký, hết hạn ngắn** (backend trả URL kèm `exp` và `sig` HMAC; middleware kiểm chữ ký trước khi trả file). Lý do: `<img src>` ở 8+ component (57 chỗ) không gửi được Bearer token; cách này gần như không phải sửa frontend. Cách khác: frontend tải ảnh bằng `fetch` có token rồi tạo blob URL (sửa mọi component có ảnh), hoặc chuyển sang Supabase Storage bucket private (phụ thuộc PR #1, chưa merge). Ảnh đại diện (avatar) có giữ công khai không?
- **Q2 (#171):** FM có được tạo voucher không? Code và `OperationsAuthorizationTests` cho phép; SRS mục 10 ghi chỉ BOM.
- **Q3 (#154):** bỏ loại `move_out` khỏi màn hình chính sách (giữ BR-FIN-02 là quy tắc cố định), hay giữ để xem bản seed?

---

### Task T1: CORS production chỉ tin domain được cấu hình (#168)

**Files:**
- Modify: `backend/SelfStorageSystem.Application/Settings/CorsSettings.cs` (thêm `AllowedOriginPatterns`)
- Modify: `backend/SelfStorageSystem/Program.cs:168-190`
- Create: `backend/SelfStorageSystem.Tests/CorsPolicyTests.cs`
- Modify: `docs/DEPLOY_PLAN.md` (bảng biến môi trường)

**Interfaces:**
- Produces: `CorsSettings.AllowedOriginPatterns : string[]`, mỗi phần tử dạng `https://<prefix>*.vercel.app` (đúng một dấu `*`, chỉ trong phần host). Biến môi trường `CorsSettings__AllowedOriginPatterns__0`.

- [ ] **Bước 1: Viết test fail** — `CorsPolicyTests` dùng `WebApplicationFactory` với môi trường `Production`, `AllowedOrigins = ["https://gobox.example.test"]`:
  - `Preflight_FromConfiguredOrigin_IsAllowed`: `OPTIONS` có `Origin: https://gobox.example.test` → header `Access-Control-Allow-Origin` bằng origin đó.
  - `Preflight_FromUnknownVercelApp_IsRejected`: `Origin: https://attacker.vercel.app` → không có header `Access-Control-Allow-Origin`.
  - `Preflight_FromLocalhost_InProduction_IsRejected`: `Origin: http://localhost:5173` → không có header.
  - `Preflight_FromConfiguredPattern_IsAllowed`: `AllowedOriginPatterns = ["https://selfstorage-*.vercel.app"]`, `Origin: https://selfstorage-git-dev-team.vercel.app` → có header; `https://other-app.vercel.app` → không.
  - `Preflight_FromLocalhost_InDevelopment_IsAllowed`.
- [ ] **Bước 2: Chạy** `dotnet test backend/SelfStorageSystem.Tests --filter "FullyQualifiedName~CorsPolicyTests"` → test 2, 3 fail.
- [ ] **Bước 3: Sửa `Program.cs`** — bỏ `EndsWith(".vercel.app")`; `localhost`/`127.0.0.1` chỉ khi `IsDevelopment()`; so khớp `AllowedOriginPatterns` bằng regex dựng từ mẫu (escape phần còn lại, `*` → `[a-z0-9-]+`, neo đầu/cuối, so không phân biệt hoa thường).
- [ ] **Bước 4: Chạy lại** → 5/5 pass; chạy cả bộ backend.
- [ ] **Bước 5: Cập nhật `DEPLOY_PLAN.md`** — thêm `CorsSettings__AllowedOriginPatterns__0` cho staging (mẫu domain preview của dự án Vercel), ghi rằng production chỉ dùng `AllowedOrigins`.
- [ ] **Bước 6: PR** `fix/168-cors-allowed-origins` → `dev`, `Fixes #168`. **Trước khi merge:** đặt biến môi trường mới trên Render staging, nếu không bản preview PR sẽ không gọi được API.

### Task T2: endpoint `/health` có kiểm DB (#170)

**Files:**
- Modify: `backend/SelfStorageSystem/Program.cs` (đăng ký và map)
- Modify: `backend/SelfStorageSystem/SelfStorageSystem.csproj` nếu cần gói `Microsoft.Extensions.Diagnostics.HealthChecks.EntityFrameworkCore`
- Replace: `backend/SelfStorageSystem.Tests/HealthCheckTests.cs`
- Modify: `docs/DEPLOY_PLAN.md` (Health Check Path trên Render)

- [ ] **Bước 1: Viết test fail** — `HealthCheckTests.Health_ReturnsHealthy_WhenDatabaseIsReachable`: `GET /health` (không token) → 200, body `Healthy`, không chứa tên server, connection string hay stack trace. Thêm `[Trait("Category","LiveSql")]` cho `Health_OnRealSqlServer_ReturnsHealthy` dùng `SqlServerCleanInstallFixture`.
- [ ] **Bước 2: Chạy** → 404.
- [ ] **Bước 3: Sửa** — `builder.Services.AddHealthChecks().AddDbContextCheck<SelfStorageDbContext>();` và `app.MapHealthChecks("/health").AllowAnonymous();`, không bật chi tiết lỗi. Nằm ngoài rate limiter (Render gọi định kỳ).
- [ ] **Bước 4: Chạy lại** → pass; cả bộ backend.
- [ ] **Bước 5: PR** `fix/170-health-endpoint`, `Fixes #170`. Sau merge: đặt Health Check Path `/health` trên Render.

### Task T3: ghi audit khi đổi cấu hình giá (#171 phần 1)

**Files:**
- Modify: `backend/SelfStorageSystem/Controllers/PricingConfigController.cs` (`PUT pricing-config`, `POST`/`PUT`/`DELETE storage-categories`)
- Create: `backend/SelfStorageSystem.Tests/PricingConfigAuditTests.cs`

**Interfaces:**
- Consumes: cấu trúc `AuditLog` như `BusinessOperationsService.SaveWithAuditAsync` (`EntitySchema = AdminConstants.DefaultAuditSchema`, `EntityType`, `EntityId`, `Action` = `AuditActionConstants.Create/Update/Delete`, `OldValues`, `NewValues`, `ActorUserId`).

- [ ] **Bước 1: Viết test fail** — với mỗi thao tác (đổi đơn giá/m², tạo, sửa, xoá loại phụ phí): sau khi gọi, có đúng 1 dòng `audit_logs` với `ActorUserId` của người gọi, `EntityType` = `PricingConfig` hoặc `StorageCategory`, `OldValues`/`NewValues` đúng.
- [ ] **Bước 2: Chạy** → fail (0 dòng audit).
- [ ] **Bước 3: Sửa** — ghi audit trong cùng `SaveChangesAsync` với thay đổi (một lần lưu cho cả hai).
- [ ] **Bước 4: Chạy lại** → pass; cả bộ backend.
- [ ] **Bước 5: PR** `fix/171-pricing-config-audit` (ghi `Part of #171` nếu T4 chưa xong).

### Task T4: quyền tạo voucher (#171 phần 2) — làm sau khi chốt Q2

- **Nếu chỉ BOM/Admin:** thêm `[Authorize(Roles = RoleConstants.BusinessOperationsOrAdmin)]` cho `POST` (và `PUT status`) promotions trong `ManagerController.cs`; sửa `OperationsAuthorizationTests.AllowedRoutes/ForbiddenRoutes` để FM nhận 403; kiểm trang khuyến mại của FM không còn nút tạo.
- **Nếu FM được tạo cho cơ sở mình:** sửa SRS mục 10 và FR-4-09; thêm kiểm tra backend: voucher do FM tạo bắt buộc có rule `facility` bằng cơ sở FM được phân công (403 nếu khác); thêm test.
- PR ghi `Fixes #171`.

### Task T5: ảnh tải lên không mở công khai (#169) — làm sau khi chốt Q1

Theo phương án đề xuất (URL có chữ ký):

**Files:**
- Create: `backend/SelfStorageSystem.Infrastructure/Services/SignedMediaUrlService.cs` (`string Sign(string relativePath, TimeSpan ttl)`, `bool Verify(string path, long exp, string sig)`, HMAC-SHA256 với khoá mới `MediaSettings__SigningKey`)
- Modify: `backend/SelfStorageSystem/Program.cs` (middleware chặn `/uploads/**` khi thiếu hoặc sai chữ ký, trước `UseStaticFiles`)
- Modify: các DTO/service trả URL ảnh (tìm bằng `graphify query "media url returned to client"`, rồi `grep -rn "/uploads/" backend`) để trả URL đã ký
- Create: `backend/SelfStorageSystem.Tests/SignedMediaUrlTests.cs`
- Frontend: chỉ sửa nếu có chỗ tự ghép `"/uploads/" + tên file` thay vì dùng URL backend trả về (`grep -rn "/uploads/" frontend/src`)

- [ ] **Bước 1: Viết test fail** — `GET /uploads/media/<file>` không chữ ký → 404 (không lộ file tồn tại); chữ ký sai → 404; hết hạn → 404; chữ ký đúng → 200; URL ký cho file A dùng cho file B → 404; đường dẫn có `..` → 404.
- [ ] **Bước 2: Chạy** → test đầu tiên fail (hiện trả 200).
- [ ] **Bước 3: Làm** `SignedMediaUrlService` + middleware; TTL mặc định 15 phút; khoá thiếu ở Production → app báo lỗi khi khởi động (giống `CorsSettings`).
- [ ] **Bước 4: Sửa nơi trả URL ảnh** sang URL đã ký; nếu Q1 chốt avatar công khai thì để avatar ở thư mục riêng không cần ký.
- [ ] **Bước 5: Kiểm giao diện** (Playwright DOM, local): ảnh bàn giao, ảnh kiểm tra, ảnh ticket, avatar vẫn hiện; mở URL ảnh trong trình duyệt không đăng nhập sau khi bỏ tham số → 404.
- [ ] **Bước 6: PR** `fix/169-signed-media-urls`, `Fixes #169`. Ghi biến `MediaSettings__SigningKey` vào `DEPLOY_PLAN.md` và đặt trên Render trước khi merge.

### Task T6: loại `move_out` trên màn hình chính sách (#154) — làm sau khi chốt Q3

- **Nếu bỏ:** `frontend/src/domain/usecases/adminPolicies.js` bỏ `move_out` khỏi `POLICY_TYPE_LABELS`; backend `NormalizePolicyType` từ chối `move_out` khi tạo (đọc bản seed vẫn được); sửa test `BusinessOperationsServiceTests` đang dùng `move_out` làm loại "bị khoá" sang một loại giả không hợp lệ; SRS FR-4-05 ghi rõ trả kho không có phiên bản chính sách.
- **Nếu giữ:** chỉ sửa SRS và nhãn "Chỉ xem — quy tắc cố định BR-FIN-02" trên màn hình.
- PR `fix/154-move-out-policy`, `Fixes #154`.

### Task T7: test chập chờn `Flow3_FullCustomerAndStaffWorkflow` (#155)

- [ ] **Bước 1:** chạy cả bộ backend lặp tới 50 lần trên `dev` mới, dừng ở lần fail đầu tiên, lưu đủ `Error Message` + `Stack Trace` vào issue.
- [ ] **Bước 2:** nếu bắt được: sửa nguyên nhân trong test (thời gian, thứ tự, dữ liệu dùng chung) hoặc code; thêm test tái hiện nếu là lỗi code.
- [ ] **Bước 3:** nếu 50 lần không fail: comment kết quả vào #155 và đóng với lý do *not planned* (không tái hiện được), ghi rõ số lần chạy.
- Giới hạn 2 giờ; không chạy lại CI cho qua, không đánh dấu `Quarantine` nếu chưa ghi lý do vào issue.

### Task T8 (dự phòng): tiếp quản PR #139 cho #25 (BR-07)

Bối cảnh: đã chốt 14/12 không sửa #25 trước demo (comment trên #25 và #139). HTnguyen91 hoàn thiện #139 trước 16/12. Chỉ làm task này nếu tối 16/12 #139 vẫn conflict hoặc CI đỏ.

- [ ] **Bước 1:** tạo nhánh `fix/25-transfer-on-dev` từ `dev`, merge nhánh của #139 (`--merge`, giữ commit của tác giả) như đã làm với #131/#165.
- [ ] **Bước 2:** giải conflict: bỏ phần #20/#46 đã có trên `dev`, giữ logic hoàn tiền của #135.
- [ ] **Bước 3:** kiểm tra lỗi gốc đã hết: `CustomerRentalService.cs` (chuyển miễn phí) và `CustomerPaymentService.ExecutePaidUnitTransferAsync` (chuyển có phí) không còn đặt ô cũ `Available`/allocation `Released` trước khi bàn giao thực tế. Có test LiveSql chứng minh (fail trên `dev`, pass sau khi sửa).
- [ ] **Bước 4:** chạy đủ backend, LiveSql, FE test/lint/build, E2E (cổng 5181).
- [ ] **Bước 5:** PR → `dev`, `Fixes #25`; comment trên #139 rằng PR mới thay thế.

## Review Focus

- Origin có chữ hoa, có `/` cuối, có cổng (`https://x.vercel.app:443`) phải được so đúng như trình duyệt gửi (T1).
- `/health` không được lộ chi tiết lỗi DB khi DB chết (trả 503, body ngắn) (T2).
- Audit ghi cùng lần lưu với thay đổi: thay đổi lỗi thì không có audit (T3).
- URL ký: đường dẫn có `..`, mã hoá `%2e%2e`, chữ hoa/thường khác nhau phải bị từ chối (T5).
- Sau T5, ảnh cũ đã lưu trong DB dạng `/uploads/...` vẫn hiện (ký lúc trả về, không sửa dữ liệu) (T5).
