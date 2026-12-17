# SWP391 — Self Storage

> **Chuẩn UI hiện hành: [GoBox Home Core](docs/design/HOME_CORE.md)** (09/12/2026). Home là thiết kế chủ đạo thay thế Genesis/Trello; Customer và Staff áp dụng cùng phong cách. Manager/Admin tạm giữ UI, chỉ đồng bộ logo. Xem [phạm vi kiểm chứng](docs/design/HOME_CORE_VALIDATION.md).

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
├── docs/             SRS, ROADMAP, TESTING, ERROR_STATUS (lưu trữ), TECH_STACK_ASSESSMENT, DEPLOY_PLAN, SUPABASE_MIGRATION_PLAN
│   ├── design/       HOME_CORE (chuẩn UI)
│   ├── qa/           pr-quality-gate, real-payment-demo
│   └── upstream/     API_CONTRACT, DB_SCHEMA, ROLES_AND_PERMISSIONS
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
- Deploy Vercel: đặt **Root Directory** là `frontend` (đã có `vercel.json` cho SPA routing) và cấu hình biến môi trường `VITE_API_URL` trỏ về URL Backend đã deploy.

## Lưu ý cấu hình & bảo mật

- File `backend/SelfStorageSystem/appsettings.json` và `.env*` được `.gitignore` bỏ qua (chứa connection string, JWT secret, webhook key). Không commit secrets thật lên Git.
- CORS mặc định trong [appsettings.example.json](backend/SelfStorageSystem/appsettings.example.json) cho phép `http://localhost:5173` và `http://127.0.0.1:5173`. Nếu deploy FE lên domain khác (như Vercel), bổ sung domain vào `CorsSettings.AllowedOrigins`; bản preview dùng `CorsSettings.AllowedOriginPatterns` (ví dụ `https://selfstorage-*.vercel.app`). Ở môi trường Development, `localhost` và `127.0.0.1` cổng bất kỳ luôn được phép; ngoài Development thì không.
- Tài liệu kiểm thử và danh sách nghiệp vụ cần xử lý (`BR-01` → `BR-07`) xem tại [docs/ROADMAP.md](docs/ROADMAP.md) và [docs/TESTING.md](docs/TESTING.md).
