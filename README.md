# SWP391 — Self Storage

> **Chuẩn UI hiện hành: [GoBox Home Core](docs/design/HOME_CORE.md)** (09/12/2026). Home là thiết kế chủ đạo thay thế Genesis/Trello; Customer và Staff áp dụng cùng phong cách. Manager/Admin tạm giữ UI, chỉ đồng bộ logo.

Monorepo gồm Backend (.NET 8 + SQL Server) và Frontend (React 19 + Vite + Tailwind CSS) của hệ thống Self Storage.

> **Mỗi phiên làm việc** theo checklist ở [AGENTS.md](AGENTS.md): pull `dev`, đồng bộ database, graphify, test trước khi push. Quy trình đầy đủ (PR, review, issue, repo nộp theo ngày `SWP_BL3W_FULL`): [WORKFLOW.md](WORKFLOW.md).

## Cấu trúc

```
├── .github/          Issue/PR templates, CI (backend-ci.yml, frontend-ci.yml)
├── backend/          .NET solution: SelfStorageSystem.sln
│   ├── SelfStorageSystem/                 Web API host (Controllers, Hubs, Middlewares…)
│   ├── SelfStorageSystem.Application/     Service interfaces, Settings, Validators, DTOs
│   ├── SelfStorageSystem.Contracts/       Request/response DTOs của API
│   ├── SelfStorageSystem.Domain/          Entities, Enums, Errors, Exceptions
│   ├── SelfStorageSystem.Infrastructure/  EF Core, Services, BackgroundJobs
│   └── SelfStorageSystem.Tests/           Unit + HTTP integration + E2E tests
├── frontend/         React 19 + Vite ("vaultspace-fe")
├── database/         SQL Server scripts
├── docs/             Mục lục: docs/README.md. SRS, API_CONTRACT, DB_SCHEMA, ROLES_AND_PERMISSIONS, BUSINESS_RULES_ROADMAP…
│   ├── design/       HOME_CORE (chuẩn UI)
│   ├── qa/           TESTING, pr-quality-gate, real-payment-demo, test-cases/
│   └── srs/          Quyết định nghiệp vụ (brainstorm)
├── scripts/          setup-local.ps1, sync-team-db.ps1, qa/ (qa-pr.ps1, qa-cleanup.ps1)
├── AGENTS.md         Checklist mỗi phiên cho người và AI agent
├── SOUL.md           Ràng buộc cho AI agent
└── WORKFLOW.md       Quy trình nhóm: nhánh, PR, review, issue, release, repo B
```

## Yêu cầu

- Windows, Git, .NET SDK 8, SQL Server 2019+ đang chạy (cho phép tài khoản Windows hiện tại kết nối và tạo database).
- Công cụ `sqlcmd` (ODBC) trên PATH.
- Node.js 22.12+ cùng `npm`.

## Backend

Chạy các lệnh dưới đây từ thư mục gốc repo.

**[SQL demo chuẩn GoBox](database/README.md)** gồm 2 cơ sở, 6 loại kho, 24 ô cho thuê và 24 vị trí. Máy đang có tên hoặc số ô cũ cần làm theo mục đặt lại trong hướng dẫn. Pull code không thay dữ liệu SQL Server. Không dùng `--seed` cho bộ này.

Máy mới chưa có database GoBox hoặc SelfStoragePRN222:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\setup-local.ps1 -InitializeDatabase
```

(Nếu dùng SQL Express, thêm `-SqlServer '.\SQLEXPRESS'`.)

Máy đã có database sẵn (chỉ tạo `appsettings.json`, giữ nguyên DB):

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\setup-local.ps1
```

Khởi chạy API:

```powershell
dotnet restore .\backend\SelfStorageSystem.sln
dotnet run --project .\backend\SelfStorageSystem --launch-profile http
```

- API: `http://localhost:51283`
- Swagger (Development): `http://localhost:51283/swagger`
- Chạy unit/integration test: `dotnet test .\backend\SelfStorageSystem.sln`

### Gửi mail qua SMTP (tùy chọn)

`setup-local.ps1` chép khối `MailSettings` từ [appsettings.example.json](backend/SelfStorageSystem/appsettings.example.json) với giá trị mẫu `<email-gui>`, `<app-password>`. Khi còn giá trị mẫu hoặc để trống, API chạy ở Development không gửi mail:

- OTP đăng ký ghi ra log backend, dòng bắt đầu bằng `[DEV OTP]`.
- Để trống `Username` và `Password` thì API đăng ký trả thêm `devOtpCode` để giao diện hiện sẵn mã. Với giá trị mẫu `<...>` thì API chưa trả mã này ([#213](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/213)).

Muốn gửi mail thật:

1. Dùng tài khoản gửi mail chung của nhóm, không dùng email cá nhân. Với Gmail: bật xác minh 2 bước (Google Account → Security → 2-Step Verification), rồi vào **App Passwords** tạo mật khẩu ứng dụng cho app `GoBox SMTP`. Có thể thay bằng dịch vụ SMTP có gói miễn phí.
2. Trong `backend/SelfStorageSystem/appsettings.json` của máy mình, sửa khối `MailSettings`:
   - `SenderEmail`, `Username`: địa chỉ gửi;
   - `Password`: App Password;
   - `Host`: `smtp.gmail.com`;
   - `Port`: `587` (StartTLS) hoặc `465` (SSL ngay khi kết nối, API chọn theo cổng).
3. Chạy lại API.

Thông tin đăng nhập SMTP gửi trong nhóm qua kênh riêng. Không đưa lên GitHub, issue hay PR.

## Frontend

```powershell
cd frontend
Copy-Item .env.example .env.local   # kiểm tra VITE_API_URL (mặc định http://localhost:51283/api)
npm ci
npm run dev -- --host localhost --port 5173 --strictPort
```

Mở trình duyệt tại `http://localhost:5173` (cổng `5173` khớp cấu hình CORS mặc định của Backend).

- Lint: `npm run lint`
- Build production: `npm run build`

## Lưu ý cấu hình & bảo mật

- File `backend/SelfStorageSystem/appsettings.json` và `.env*` được `.gitignore` bỏ qua (chứa connection string, JWT secret, webhook key). Không commit secrets thật lên Git.
- CORS mặc định trong [appsettings.example.json](backend/SelfStorageSystem/appsettings.example.json) cho phép `http://localhost:5173` và `http://127.0.0.1:5173`. Nếu deploy FE lên domain khác (như Vercel), bổ sung domain vào `CorsSettings.AllowedOrigins`; bản preview dùng `CorsSettings.AllowedOriginPatterns` (ví dụ `https://selfstorage-*.vercel.app`). Ở môi trường Development, `localhost` và `127.0.0.1` cổng bất kỳ luôn được phép; ngoài Development thì không.
- Tài liệu kiểm thử và danh sách nghiệp vụ cần xử lý (`BR-01` → `BR-07`) xem tại [docs/BUSINESS_RULES_ROADMAP.md](docs/BUSINESS_RULES_ROADMAP.md) và [docs/qa/TESTING.md](docs/qa/TESTING.md).
