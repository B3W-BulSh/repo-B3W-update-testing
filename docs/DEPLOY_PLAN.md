# Kế hoạch deploy: Render + Vercel + Supabase

Ngày lập: 02/12/2026 · Hạn hoàn thành: khoảng 23/12/2026 (3 tuần)

## Quyết định đã chốt

| Thành phần | Nơi host | Ghi chú |
|---|---|---|
| Backend .NET 8 | **Render** (Docker, gói trả phí) | Dùng [`backend/Dockerfile`](../backend/Dockerfile). Root Directory = `backend`, chỉ 1 instance, không bật autoscale |
| Frontend React/Vite | **Vercel** | `frontend/vercel.json` đã có sẵn |
| Database | **Supabase (PostgreSQL)**, region Singapore | Phải chuyển từ SQL Server trước, theo [SUPABASE_MIGRATION_PLAN.md](SUPABASE_MIGRATION_PLAN.md) |
| Ảnh upload | **Supabase Storage** | Giai đoạn 8 của kế hoạch chuyển đổi |

## Vì sao chọn

### Code đòi hỏi gì ở nơi host

Tiêu chí chọn host lấy từ chính code, không phải từ sở thích. Đây là phần nên trình bày đầu tiên.

| # | Yêu cầu | Lấy từ đâu trong code | Cách đáp ứng |
|---|---|---|---|
| R1 | **Chạy liên tục, không "ngủ"** | 3 tác vụ nền chạy chung tiến trình với API: `ReservationHoldExpiryWorker`, `TransferExpiryWorker`, `StorageLifecycleBackgroundService` | Render gói trả phí (gói free ngủ sau ~15 phút không có truy cập) |
| R2 | **Chỉ chạy 1 bản backend** | Tác vụ nền không có khóa phân tán (xem [TECH_STACK_ASSESSMENT.md, lưu trữ](https://github.com/ThachTheStone/repo-B3W-update-testing/blob/9111bd767297b387c611ac9d4b1d3f97ff979373/docs/TECH_STACK_ASSESSMENT.md) mục 2) | Render 1 instance, không bật autoscale |
| R3 | **WebSockets** | SignalR `/hubs/notifications` | Render hỗ trợ sẵn |
| R4 | **Nơi lưu ảnh bền vững** | `MediaService` ghi ảnh vào ổ đĩa (`wwwroot/uploads/media`); ổ đĩa container Render bị xóa mỗi lần deploy | Supabase Storage (GĐ8) |
| R5 | **Chạy .NET 8** | 6 project `net8.0` | Render không có runtime .NET sẵn → đóng gói bằng [`backend/Dockerfile`](../backend/Dockerfile) |
| R6 | **Database đúng loại** | SQL Server: 35 trigger, 5 sequence, 181 ràng buộc `CHECK` (153 khai báo trong EF) | Chuyển sang PostgreSQL theo [SUPABASE_MIGRATION_PLAN.md](SUPABASE_MIGRATION_PLAN.md) |
| R7 | **HTTPS và URL công khai cố định** | Webhook SePay; Google Sign-In | Render và Vercel cấp HTTPS tự động |
| R8 | **Máy chủ gần Việt Nam** | Người dùng ở Việt Nam | Render và Supabase cùng region Singapore |

**Lưu ý về ảnh:** hiện `MediaService.BuildAbsoluteUrl` lưu vào database **URL đầy đủ kèm tên miền**, nên đổi tên miền là ảnh cũ hỏng link. Ảnh lại được phục vụ bằng `UseStaticFiles()`, ai có link cũng xem được mà không cần đăng nhập. GĐ8 sửa cả hai: lưu khóa file thay vì URL, ảnh riêng tư dùng link ký có hạn.

### Các phương án đã cân nhắc

| Phương án | Vì sao không chọn |
|---|---|
| Azure App Service + Azure SQL | Đáp ứng đủ R1–R8 mà không phải sửa database và có tín dụng sinh viên, nhưng giao diện phức tạp hơn; nhóm ưu tiên sự đơn giản khi vận hành của Render |
| AWS (Elastic Beanstalk/Lightsail + RDS) | Cấu hình IAM, VPC, security group khó với người mới; chưa chắc có tín dụng miễn phí |
| VPS tự quản lý (kể cả VPS tại Việt Nam) | Nhóm phải tự lo bảo mật, HTTPS, sao lưu; máy hỏng là dừng toàn bộ hệ thống, rủi ro cao trước ngày demo |
| Railway, Fly.io | Không có SQL Server được quản lý sẵn; Railway tính tiền theo mức dùng, khó dự trù; Fly.io cấu hình bằng dòng lệnh |
| MonsterASP.NET, Somee | App ngủ, WebSockets không ổn định → không đạt R1, R3 |
| Vercel cho backend | Chỉ chạy hàm serverless ngắn hạn, không có runtime .NET, không giữ được WebSockets hay tác vụ nền |
| Cloudflare Workers, Containers, D1 | Workers không chạy ASP.NET Core; Containers tự tắt và tự tăng số bản (trái R1, R2); D1 là SQLite |

### Câu trả lời ngắn khi trình bày

> Nhóm chọn host theo yêu cầu của code: tác vụ nền cần server chạy liên tục, SignalR cần WebSockets, ảnh cần nơi lưu bền. Backend chạy trên Render (gói trả phí, 1 instance) vì tự deploy từ GitHub, có HTTPS, WebSockets và máy chủ Singapore. Database chuyển sang PostgreSQL trên Supabase, ảnh lưu ở Supabase Storage nên không phụ thuộc ổ đĩa của Render. Frontend đặt trên Vercel vì dự án đã có sẵn cấu hình và CORS cho Vercel.

---

Trong tài liệu này, "GĐ" là các giai đoạn trong [SUPABASE_MIGRATION_PLAN.md](SUPABASE_MIGRATION_PLAN.md#4-các-giai-đoạn).

Phân công giả định có 3 người phụ trách hạ tầng (A, B, C). Các thành viên còn lại tiếp tục code tính năng.

---

## Phase 0: Chuẩn bị (02–03/12)

- [x] **Hỏi giảng viên** có cho đổi SQL Server sang PostgreSQL không (SRS §2.4 đang ghi SQL Server). Nếu không được: dừng kế hoạch này, chuyển sang Azure App Service + Azure SQL.
- [ ] Gắn tag `last-sqlserver` trên `main`, tạo nhánh `feat/postgres`.
- [ ] Tạo project Supabase ở Singapore: tắt Data API (hoặc không expose schema `core`/`api`/`auth_private`), tạo role riêng cho app, không dùng `anon`/`service_role` key trong backend.
- [ ] Tạo tài khoản Render (gói trả phí) và Vercel.
- [ ] **Đóng băng schema**: không thêm bảng, cột hay trigger mới cho đến hết Phase 3.
- [ ] Build thử Docker: `docker build -t selfstorage-api ./backend`.

**Xong khi:** giảng viên đồng ý, có đủ 3 tài khoản, Docker build thành công.

## Phase 1: Dựng khung deploy (03–04/12), người A + C

- [x] GĐ1: đổi provider EF Core sang Npgsql (trên nhánh `feat/postgres`, commit `4242760`). Connection string dùng **Session pooler cổng 5432**, thêm `SSL Mode=Require`.
- [ ] Deploy backend lên Render từ nhánh `feat/postgres` (tạm thời, cho đến khi PR #1 merge vào `dev`), trỏ tới database Supabase. Chạy `dotnet ef database update` lên Supabase trước, vì backend không tự chạy migration khi khởi động.
- [ ] Deploy frontend lên Vercel, trỏ API tới URL Render.
- [ ] Đặt các biến môi trường bắt buộc trên Render (xem [mục Biến môi trường](#biến-môi-trường-trên-render)).

**Xong khi:** frontend trên Vercel gọi được API trên Render không lỗi CORS, SignalR kết nối được. Mục tiêu là phát hiện lỗi hạ tầng sớm, chưa cần nghiệp vụ chạy đúng.

## Phase 2: Chuyển database và ảnh (04–09/12), 3 người song song

| Người | Việc |
|---|---|
| A | GĐ2 (cấu hình schema EF) → GĐ4 (SQL thô, khóa dòng, sequence) → GĐ5 (múi giờ, hoa/thường). Phần lớn là việc cơ học, giao Claude làm nhiều |
| B | **Viết 5 test bắt buộc trên Postgres thật trước** (GĐ6, [danh sách](SUPABASE_MIGRATION_PLAN.md#giai-đoạn-6--kiểm-thử-23-ngày)), rồi chuyển 35 trigger (GĐ3) theo từng nhóm. Mỗi nhóm trigger phải có người review |
| C | GĐ8: chuyển ảnh sang Supabase Storage, database lưu khóa file thay vì URL |

**Mốc kiểm tra thứ Tư 09/12:** nếu trigger chưa xong hoặc 5 test chưa pass thì **quay về SQL Server** (tag `last-sqlserver`) và thuê Azure SQL. Không kéo dài thêm.

## Phase 3: Kiểm thử và chuyển hẳn (10–12/12)

- [x] GĐ6: CI chạy test PostgreSQL bằng Testcontainers (không cần service `postgres:16`), xanh trên PR #1.
- [ ] Test tay Flow 1–7 theo [TESTING.md](qa/TESTING.md) với các tài khoản test.
- [ ] GĐ7: chạy migration và seed lên Supabase staging trước, merge `feat/postgres` vào `dev`, test trên staging, rồi release `dev` → `main` và chạy migration lên Supabase production.
- [ ] Cấu hình dịch vụ bên ngoài:
  - Webhook SePay trỏ về `https://<service>.onrender.com/api/v1/webhooks/sepay`
  - Google Cloud Console: thêm origin của Render và Vercel
  - Biến Mail (OTP, email) và VietQR
- [ ] **Mở lại schema**: từ đây mọi thay đổi database làm bằng EF migration trên Postgres.

**Xong khi:** 7 luồng chạy được trên URL thật, kể cả thanh toán SePay và đăng nhập Google.

## Phase 4: Làm tính năng (13–19/12), cả nhóm

- [ ] Code các tính năng còn lại trên nhánh `feature/*`, mở PR vào `dev`. Mỗi lần merge, staging tự deploy.
- [ ] Tester kiểm tra trên staging mỗi ngày, không chỉ trên máy local.
- [ ] Release `dev` → `main` ít nhất mỗi tuần một lần (xem [Nhánh và môi trường](#nhánh-và-môi-trường)).

## Phase 5: Ổn định và chuẩn bị demo (20–23/12)

- [ ] **Không thêm tính năng mới**, chỉ sửa bug.
- [ ] Chuẩn bị dữ liệu demo, diễn tập luồng demo trên URL thật ít nhất 2 lần.
- [ ] Kiểm tra Supabase không bị tạm dừng (gói free tự dừng sau khoảng 1 tuần không hoạt động) và gói Render còn hạn.
- [ ] Sao lưu database trước ngày demo.
- [ ] Cập nhật `README.md` và [SRS.md](SRS.md) (mục database).

---

## Nhánh và môi trường

```
feature/xxx ──PR (squash)──► dev ──PR release (merge commit)──► main
                              │                                   │
                              ▼                                   ▼
                          STAGING                            PRODUCTION
                  Render service "-staging"            Render service chính
                  Vercel domain nhánh dev              Vercel Production
                  Supabase project staging             Supabase project chính
```

| | `dev` (staging) | `main` (production) |
|---|---|---|
| Push thẳng, force push, xóa nhánh | Bị chặn | Bị chặn |
| PR vào từ | `feature/*`, `fix/*`, ... | **Chỉ `dev` hoặc `hotfix/*`** (check `source-branch`) |
| Approval | 1 | 1, nên là Tester |
| Check bắt buộc | `build-test`, `lint-build` | `build-test`, `lint-build`, `source-branch`; nhánh phải cập nhật với `main` |
| Kiểu merge | Squash cho PR feature; **merge commit** cho PR đồng bộ `main` → `dev` | Merge commit (không squash, để `dev` và `main` không lệch lịch sử) |

Rule được cấu hình bằng GitHub Rulesets (Settings → Rules → Rulesets): `protect-dev` và `protect-main`. Admin repo có quyền bypass **chỉ qua PR** để xử lý sự cố; không ai push thẳng được.

Check của phần không đổi (ví dụ PR chỉ sửa docs thì `build-test` không cần chạy) được đánh dấu *skipped* và GitHub tính là pass. Nếu chính bước lọc thay đổi (job `changes`) bị lỗi thì job build vẫn chạy, để lỗi của bước lọc không biến thành "pass".

### Quy trình

1. Tách `feature/<tên>` từ `dev`, mở PR vào `dev`. CI xanh và có 1 approval thì squash merge. Staging tự deploy.
2. Tester test trên staging (test case, Playwright E2E trỏ vào URL staging).
3. **Release:** mở PR `dev` → `main`, tiêu đề `Release YYYY-MM-DD`. Tester approve khi staging đã pass, merge bằng **merge commit**. Production tự deploy.
4. **Đồng bộ sau mỗi release:** merge PR release tạo ra một merge commit chỉ có trên `main`. Vì `main` yêu cầu nhánh nguồn phải cập nhật với `main`, PR release lần sau sẽ bị chặn nếu `dev` chưa có commit đó. Sau **mỗi** release, mở PR `main` → `dev` và merge bằng **Create a merge commit** (không squash: squash tạo commit mới nên `dev` vẫn thiếu commit của `main`).
5. **Hotfix:** tách `hotfix/<tên>` từ `main`, PR vào `main`. Merge xong thì làm bước 4 ngay để đưa bản sửa về `dev`, nếu không lỗi sẽ quay lại ở lần release sau.
6. Migration database chạy trên Supabase staging trước; chỉ chạy lên production sau khi PR release đã merge.

### Dựng môi trường staging

- [ ] **Supabase:** tạo project thứ 2 (ví dụ `selfstorage-staging`, region Singapore), cấu hình giống project chính (tắt Data API, role riêng cho app). Không bao giờ để staging dùng database production.
- [ ] **Render:** tạo Web Service thứ 2 (ví dụ `selfstorage-api-staging`), cùng repo, Root Directory = `backend`, Auto-Deploy bật, Health Check Path = `/health` (có từ PR #1). **Branch = `feat/postgres` cho đến khi PR #1 merge, sau đó đổi sang `dev`**: bản `dev` hiện tại vẫn dùng SQL Server và bắt buộc có `appsettings.json`, nên không khởi động được trên Render. Gói free được, nhưng service sẽ ngủ sau ~15 phút nên tác vụ nền (R1) không chạy liên tục; chấp nhận được cho staging. Gói free có thể chặn kết nối SMTP ra ngoài; nếu đăng ký (gửi OTP) lỗi trên staging thì kiểm tra điều này trước.
- [ ] Render service production đặt **Branch = `main`**.
- [ ] Biến môi trường của staging giống [bảng bên dưới](#biến-môi-trường-trên-render) nhưng: connection string trỏ Supabase staging, `JwtSettings__Secret` khác production, `PIN_PROTECTION_KEY` khác production, `CorsSettings__AllowedOrigins__0` = domain Vercel của nhánh `dev`. Nếu cần bản preview của PR gọi được API staging, đặt thêm `CorsSettings__AllowedOriginPatterns__0` = mẫu domain preview của đúng dự án Vercel (ví dụ `https://selfstorage-*.vercel.app`); không đặt biến này trên production. SePay dùng tài khoản/khóa test nếu có, không trỏ webhook thật về staging.
- [ ] **Vercel:** Settings → Domains → thêm domain (ví dụ `selfstorage-dev.vercel.app`) và gán **Git Branch = `dev`**. Settings → Environment Variables: đặt `VITE_API_URL` cho môi trường **Preview** (áp dụng cho mọi nhánh, để bản preview của PR cũng không gọi vào production) trỏ về Render staging; môi trường **Production** trỏ về Render production. Settings → Deployment Protection: tắt Vercel Authentication, nếu không cả nhóm phải đăng nhập Vercel mới mở được staging.
- [ ] Google Cloud Console: thêm origin của domain Vercel staging.
- [ ] Ghi 2 URL staging vào README để cả nhóm dùng.

**Xong khi:** merge một PR nhỏ vào `dev` thì staging tự deploy và frontend staging gọi được API staging; production không đổi.

---

## Biến môi trường trên Render

**Bắt buộc** (thiếu thì app không khởi động, không đăng nhập được hoặc không check-in được):

| Biến | Giá trị |
|---|---|
| `ConnectionStrings__DefaultConnection` | Connection string Supabase (Session pooler, cổng 5432). Nên thêm `;SSL Mode=Require;Maximum Pool Size=10;Timeout=15;Keepalive=30` vì pooler của Supabase giới hạn số kết nối |
| `JwtSettings__Secret` | Chuỗi ngẫu nhiên ≥ 32 ký tự, tạo mới, không dùng lại secret local |
| `CorsSettings__AllowedOrigins__0` | URL Vercel, không có `/` ở cuối. Ngoài Development, backend chỉ tin đúng các URL trong `AllowedOrigins` (thêm `__1`, `__2` nếu có nhiều domain) và mẫu trong `AllowedOriginPatterns`; không còn tự tin mọi `*.vercel.app` hay `localhost` (#168) |
| `PIN_PROTECTION_KEY` | Chuỗi ngẫu nhiên ≥ 32 ký tự. Trên Production, thiếu biến này thì check-in, đổi PIN và đổi ô kho trả lỗi 500 (`PinProtectionHelper`). **Giữ cố định**: đổi khóa thì PIN đã mã hóa trước đó không giải mã được |

**Nên đặt** (thiếu thì một số tính năng hỏng):

- `JwtSettings__Issuer`, `JwtSettings__Audience`: ví dụ `SelfStorage`. Để trống thì backend bỏ qua kiểm tra issuer/audience
- `PaymentSettings__SePay__ApiKey`: xác thực webhook SePay. Để trống thì webhook từ chối mọi request (503)
- `PaymentSettings__VietQr__BankCode`, `__AccountNo`, `__AccountName`: tạo mã QR
- `MailSettings__Host`, `__Port`, `__SenderEmail`, `__SenderName`, `__Username`, `__Password`, `__EnableSsl`: gửi OTP và email xác nhận/nhắc hạn. Thiếu thì đăng ký tài khoản mới lỗi trên Staging/Production (xem hướng dẫn SMTP bên dưới)
- `GoogleAuthSettings__ClientId`: đăng nhập Google
- `SecuritySettings__QrSigningKey`: khóa ký mã QR (mã Check-in 8 ký tự dùng cơ chế riêng); để trống thì dùng `JwtSettings__Secret`
- `Logging__LogLevel__Microsoft.AspNetCore`: đặt `Warning` để tránh log `Microsoft.AspNetCore.Hosting.Diagnostics` ở mức `Information` ghi kèm query string `?access_token=<JWT>` của SignalR (#259; backend đã có bộ lọc mặc định trong `Program.cs` và `appsettings.example.json`)

**Không cần:** `MediaSettings__PublicBaseUrl`. URL ảnh lấy theo host của request, và Dockerfile đã bật `ASPNETCORE_FORWARDEDHEADERS_ENABLED` nên link là `https://`.

**Không đặt:** `PORT` (Render tự cấp) và `ASPNETCORE_ENVIRONMENT` (Dockerfile đã đặt `Production`). Nếu đổi thành `Development` thì Swagger bị mở công khai và app không còn báo lỗi khi thiếu `CorsSettings__AllowedOrigins`.

Không commit `appsettings.json` thật; mọi cấu hình khai báo qua biến môi trường (dấu `__` thay cho dấu `:` của cấu hình .NET).

### Cấu hình SMTP gửi mail (Local & Render)

1. **Tạo tài khoản gửi mail chung cho dự án** (không dùng email cá nhân):
   - Với **Gmail**: bật xác minh 2 bước (Google Account → Security → 2-Step Verification), sau đó vào **App Passwords** tạo mật khẩu ứng dụng 16 ký tự cho app tên `GoBox SMTP`.
   - Hoặc dùng dịch vụ SMTP có gói miễn phí (Brevo / Resend SMTP).
2. **Cấu hình Local (`backend/SelfStorageSystem/appsettings.json` — không commit):**
   - Copy khối `MailSettings` từ `backend/SelfStorageSystem/appsettings.example.json` và thay `<email-gui>`, `<app-password>` bằng thông tin thật (gửi nội bộ qua kênh riêng, không đưa lên GitHub).
   - Nếu vẫn để nguyên giá trị mẫu `<...>` hoặc để trống, ở `Development` hệ thống tự fallback ghi `[DEV OTP]` ra log.
3. **Cấu hình trên Render (Staging & Production):**
   - Đặt đủ 7 biến môi trường: `MailSettings__Host` (`smtp.gmail.com`), `MailSettings__Port` (`587` cho StartTLS hoặc `465` cho SSL), `MailSettings__SenderEmail`, `MailSettings__SenderName` (`GoBox Self Storage`), `MailSettings__Username`, `MailSettings__Password`, `MailSettings__EnableSsl` (`true`).
   - **Lưu ý cổng outbound trên Render:** nếu gói Render đang dùng chặn kết nối SMTP ra ngoài (cổng 587/465 bị timeout khi thử đăng ký trên staging), cần chuyển `EmailService` sang gửi qua HTTP API (Brevo/Resend) thay vì SMTP.

## Biến môi trường trên Vercel

Đặt **Root Directory = `frontend`**.

| Biến | Giá trị |
|---|---|
| `VITE_API_URL` | `https://<service>.onrender.com/api` |
| `VITE_GOOGLE_CLIENT_ID` | Cùng Client ID với backend |

---

## Danh sách kiểm tra khi deploy

### Trước khi deploy

- [ ] Đã khai báo đủ biến môi trường trên Render và Vercel.
- [ ] **Không** chạy `database/Local_Test_Accounts.sql` (hoặc bản Postgres của nó) trên bản công khai, vì script đặt mật khẩu `1` cho mọi tài khoản. Tài khoản demo phải dùng mật khẩu mạnh.
- [ ] **Không** chạy `--seed` lên Supabase production, hoặc đổi mật khẩu mọi tài khoản do `DbSeeder` tạo (kể cả `admin@selfstorage.local`) ngay sau khi seed: mật khẩu demo nằm công khai trong code và README. Trên staging thì seed được.
- [ ] `npm audit` không còn lỗ hổng mức high.
- [ ] Biết rằng BR-07 (chuyển kho giải phóng kho cũ quá sớm) chưa sửa, hạn chế dùng chức năng chuyển kho trên bản công khai.

### Sau khi deploy

- [ ] Thêm tên miền frontend vào Google OAuth (Authorized JavaScript origins).
- [ ] Trỏ webhook SePay về URL API thật.
- [ ] Kiểm tra SignalR kết nối được (thông báo realtime hiện lên).
- [ ] Upload thử một ảnh, deploy lại, kiểm tra ảnh vẫn còn và link là `https://`.
- [ ] Chạy smoke test trong [TESTING.md](qa/TESTING.md) trên bản đã deploy và ghi kết quả.

---

## Rủi ro

| Rủi ro | Cách xử lý |
|---|---|
| Trigger trên Postgres chạy được nhưng sai nghiệp vụ (unit test InMemory không bắt được) | Viết test trên Postgres thật trước, review từng nhóm trigger, mốc kiểm tra 09/12 |
| Schema bị sửa trong lúc chuyển đổi | Đóng băng schema từ Phase 0 đến hết Phase 3 |
| Lỗi hạ tầng (CORS, HTTPS, webhook) lộ ra muộn | Phase 1 deploy khung ngay trong tuần đầu |
| Worker nền chạy trùng lúc Render deploy (2 bản chạy cùng lúc vài giây) | Chỉ 1 instance, không deploy trong lúc demo |
| Link ảnh hỏng khi đổi tên miền | Chốt URL Render từ Phase 1; GĐ8 chuyển sang lưu khóa file |
| Supabase gói free tự tạm dừng | Kiểm tra trước demo hoặc nâng gói Pro |
| `dev` để lâu không release, lần release quá lớn khó test | Release `dev` → `main` ít nhất mỗi tuần |
| Quên đưa hotfix về `dev` | Merge hotfix xong mở ngay PR `main` → `dev` |
