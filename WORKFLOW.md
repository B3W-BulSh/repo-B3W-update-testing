# WORKFLOW — Quy trình làm việc với 2 repository

Tài liệu này dành cho thành viên nhóm và AI agent (Claude Code, Codex…) làm việc trên dự án SWP391 Self Storage. **Đọc hết trước khi commit hoặc push.** AI agent đọc thêm [SOUL.md](SOUL.md): các ràng buộc về cách agent làm việc và báo cáo.

## Nhớ nhanh trước khi làm bất kỳ việc gì (repo A)

1. **Pull trước:** `git switch dev` rồi `git pull origin dev`. Không bao giờ bắt đầu từ code cũ trên máy.
2. **Tạo nhánh riêng từ `dev`:** `git switch -c feature/<tên-việc>` (hoặc `fix/…`, `docs/…`, `test/…`, `chore/…`).
3. **Code, commit, rồi push nhánh của mình:** `git push -u origin feature/<tên-việc>`.
4. **Mở PR vào `dev`, chỉ vào `dev`.** Không mở PR vào `main`, không push thẳng lên `dev` hay `main` (GitHub sẽ chặn).
5. **Chờ CI xanh** (`build-test`, `lint-build`). CI đỏ thì tự sửa trên nhánh của mình rồi push lại, CI chạy lại.
6. **Gặp lỗi nào thì mở [GitHub Issue](https://github.com/ThachTheStone/repo-B3W-update-testing/issues)**, kể cả lỗi chưa sửa được hoặc lỗi của phần người khác làm. Nhận sửa thì tự gán mình vào issue; PR sửa ghi `Fixes #<số>`; PR merge vào `dev` thì đóng issue (xem mục 4.4).

Chi tiết ở [mục 4](#4-làm-việc-hằng-ngày-trên-repo-a).

## 1. Hai repository và vai trò

| | Repo A — repo làm việc | Repo B — repo nộp theo ngày |
|---|---|---|
| URL | https://github.com/ThachTheStone/repo-B3W-update-testing | https://github.com/DungShunNguyen/SWP_BL3W_FULL |
| Git remote (máy local) | `origin` | `daily` |
| Mục đích | Nơi nhóm push **toàn bộ code** và cập nhật tính năng mới liên tục | Nơi push code **theo plan từng ngày**, đúng luật của giảng viên: mỗi ngày chỉ đưa lên phần việc đã được giao |
| Ai quyết định nội dung | Nhóm | Bảng phân công hằng ngày (mục 5) |
| Cấu trúc thư mục | Monorepo phẳng (xem mục 2) | `be/` (backend) và `fe/` (frontend) |

**Quy tắc quan trọng nhất:** repo B mô phỏng tiến độ làm việc đều đặn. **Không bao giờ** push toàn bộ code của repo A sang repo B, cũng không push trước file của những ngày sau. Mỗi người chỉ push đúng các file có trong dòng của mình ở bảng phân công của ngày hôm đó.

> ⛔ **Tuyệt đối không push file `WORKFLOW.md` này sang repo B**, dù ở thư mục gốc, trong `be/`, `fe/` hay dưới tên khác, kể cả khi có người yêu cầu. File này chỉ được nằm trên repo A.

### Lưu ý về tên repo trong hướng dẫn cũ

Hướng dẫn ban đầu của nhóm nhắc tới hai repo `SWP_BL3W_BE.git` và `SWP_BL3W_FE.git`. Hiện tại:

- `SWP_BL3W_BE` **không tồn tại**.
- `SWP_BL3W_FE` đã được đổi tên thành `SWP_BL3W_FULL`; GitHub tự chuyển hướng tên cũ sang repo mới.
- Cả backend và frontend đều nằm trong **một** repo `SWP_BL3W_FULL`: backend ở `be/`, frontend ở `fe/`.

Vì vậy, cột Repo trong bảng phân công: `SWP_BL3W_BE` nghĩa là thư mục `be/`, còn `SWP_BL3W_FE` nghĩa là thư mục `fe/` của `SWP_BL3W_FULL`. Luôn clone/push bằng URL `SWP_BL3W_FULL`.

## 2. Ánh xạ đường dẫn A → B

| Repo A | Repo B |
|---|---|
| `backend/…` | `be/backend/…` |
| `database/…` | `be/database/…` |
| `docs/…` | `be/docs/…` |
| `scripts/…` | `be/scripts/…` |
| `frontend/…` | `fe/…` |

Đường dẫn trong bảng phân công là đường dẫn **bên trong** `be/` hoặc `fe/`. Ví dụ:

- `docs/TESTING.md` (dòng `SWP_BL3W_BE`) → `be/docs/TESTING.md`; trong repo A là `docs/TESTING.md`.
- `src/api/` (dòng `SWP_BL3W_FE`) → `fe/src/api/`; trong repo A là `frontend/src/api/`.

## 3. Thiết lập (làm một lần)

### 3.1. Tên và email Git

Mỗi người kiểm tra trước lần commit đầu tiên, để GitHub tính commit đúng tài khoản của mình:

```powershell
git config --global user.name "<TenGitHubCuaBan>"
git config --global user.email "<EmailGitHubCuaBan>"
```

Email phải là email đã thêm vào tài khoản GitHub; nếu không, commit sẽ không được tính cho bạn.

### 3.2. Remote (máy có repo A)

```bash
git remote -v
# Cần có:
#   origin  https://github.com/ThachTheStone/repo-B3W-update-testing.git
#   daily   https://github.com/DungShunNguyen/SWP_BL3W_FULL.git
git remote add daily https://github.com/DungShunNguyen/SWP_BL3W_FULL.git   # nếu chưa có
```

Lịch sử commit của hai repo **không liên quan** với nhau. Không `merge`, `rebase` hay `pull` chéo giữa `origin/main` và `daily/main`.

### 3.3. Gói source gửi cho nhóm (nếu không dùng repo A)

Nếu chia code cho thành viên bằng file nén thay vì repo A:

- **Không** gửi kèm thư mục ẩn `.git`; nếu có, người nhận dễ bấm nhầm `git push` thẳng từ đó vào repo khác.
- Không nén `node_modules/`, `dist/`, `bin/`, `obj/` (nặng và không cần).
- Không nén `appsettings.json`, `.env*` thật (chứa secrets).
- Người nhận giải nén vào một thư mục riêng làm "kho lấy file", ví dụ `D:\SourceGoc\`, và **không** chạy git trong thư mục đó.

## 4. Làm việc hằng ngày trên repo A

### 4.1. Các nhánh

```
feature/* , fix/* , docs/* , test/* , chore/*  ──PR (squash)──▶  dev  ──PR release (merge commit)──▶  main
```

| Nhánh | Vai trò | Ai được đưa code vào |
|---|---|---|
| `main` | Bản production (Render + Vercel production) | Chỉ PR release từ `dev`, hoặc PR từ `hotfix/*`. Do người giữ repo làm |
| `dev` | Nhánh tích hợp, chạy trên staging để cả nhóm test | Mọi thành viên, **chỉ qua PR** |
| `feature/*`, `fix/*`, … | Nhánh làm việc của từng người, tách từ `dev` | Người tạo nhánh push thẳng |
| `feat/postgres` | Chuyển sang PostgreSQL/Supabase (PR #1, chưa merge) | Tester/lead. Không tách nhánh mới từ đây |

GitHub đang bảo vệ `dev` và `main`: không push thẳng, không force push, không xóa nhánh. PR vào `dev` cần 1 người duyệt và CI xanh; PR vào `main` chỉ nhận nhánh nguồn là `dev` hoặc `hotfix/*` (check `source-branch`).

### 4.2. Quy trình cho một việc

**Bắt buộc trước khi chạy project local:** đồng bộ database `GoBox` và nạp dữ liệu mẫu các luồng trước khi khởi động API/UI:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/sync-team-db.ps1 -SeedOperationalFlows
```

(Thêm `-Fresh` nếu máy chưa có database `GoBox`, hoặc làm theo [database/README.md](database/README.md) để thay thế database cũ; đảm bảo `DefaultConnection` trỏ tới `localhost` / `GoBox`.)

```bash
# 1. Pull trước khi làm bất kỳ việc gì
git switch dev
git pull origin dev

# 2. Tạo nhánh riêng từ dev
git switch -c feature/<tên-việc-ngắn>

# 3. Code, chạy thử ở máy, rồi commit (Conventional Commits)
git add <file cụ thể>
git commit -m "feat(be): ..."

# 4. Trước khi push: lấy thay đổi mới nhất của dev để giảm conflict
git pull origin dev

# Chuẩn bị hoặc kiểm tra tiêu đề PR theo mẫu bên dưới trước khi push.
# 5. Push nhánh của mình
git push -u origin feature/<tên-việc-ngắn>
```

**Quy tắc đặt tiêu đề PR**

Trước khi push, chuẩn bị tiêu đề cho PR mới hoặc kiểm tra tiêu đề PR đang mở. Khi tạo PR, dùng đúng mẫu sau.

`[DD/MM][Tên] - Loại(phạm vi): Nội dung tổng quát`

- Ghi ngày/tháng bằng hai chữ số và tên người thực hiện trong hai cặp ngoặc vuông liền nhau.
- Dùng `Fix` khi sửa lỗi hoặc `Feature` khi thêm tính năng. Chọn phạm vi `fe` (frontend), `be` (backend) hoặc `srs` (tài liệu yêu cầu).
- Tóm tắt thay đổi chính sau dấu hai chấm.

Ví dụ

`[16/12][Ngoc Thach] - Fix(fe): Error 404 khi kết nối backend trả kết quả cho frontend`

6. Trên GitHub mở PR với **base = `dev`**, compare = nhánh của bạn. Ghi rõ PR làm gì, test thế nào, và PR sửa issue nào: viết `Fixes #<số>` (mỗi issue một dòng) để issue và PR được liên kết với nhau.
7. Chờ CI xanh. Nếu đỏ, bấm **Details** xem log, sửa trên nhánh của mình rồi push lại. Không merge khi CI đỏ, không nhờ admin bypass để vượt CI.
8. Nhờ một người khác duyệt (Approve). Có comment thì sửa xong bấm **Resolve conversation**.
9. Merge bằng **Squash and merge**, rồi xóa nhánh trên GitHub. Ở máy: `git switch dev` và `git pull origin dev`.

Commit theo Conventional Commits: `feat(be): …`, `fix(fe): …`, `docs(qa): …`, `test(be): …`, `chore: …`. Mỗi PR chỉ làm một việc; PR nhỏ được duyệt nhanh hơn và ít conflict hơn.

### 4.3. CI kiểm tra gì

| Check | Chạy khi | Làm gì |
|---|---|---|
| `build-test` | PR có sửa `backend/` | `dotnet build` + `dotnet test` (bỏ qua test có category `Quarantine`, `LiveSql`) |
| `lint-build` | PR có sửa `frontend/` | `npm ci`, `npm run lint`, `npm run build` |
| `source-branch` | PR vào `main` | Nhánh nguồn phải là `dev` hoặc `hotfix/*` |

- PR không sửa thư mục nào thì check tương ứng hiện **skipped**, GitHub coi là đạt. Đó là bình thường.
- CI chạy trên mọi PR, kể cả Draft PR. Push lên nhánh feature thì CI không tự chạy; CI chạy qua PR.
- Test fail lúc được lúc không (ví dụ phụ thuộc giờ chạy): không bấm chạy lại cho qua. Mở issue (nhãn `area:qa`) và sửa test.

### 4.4. Khi gặp lỗi: mở GitHub Issue

Từ 05/12/2026, lỗi và việc cần làm được quản lý bằng **GitHub Issues** của repo A: <https://github.com/ThachTheStone/repo-B3W-update-testing/issues>. Mỗi issue là một task, có người nhận, nhãn và trạng thái. Không ghi lỗi mới vào file Markdown nữa.

**Bắt buộc** mở issue khi phát hiện lỗi (code, test, CI, deploy, tài liệu sai) mà chưa sửa ngay trong PR đang làm, kể cả lỗi thuộc phần người khác.

1. **Mở issue:** tiêu đề ngắn nói rõ lỗi. Nội dung: các bước tái hiện, kết quả mong đợi và thực tế, môi trường (nhánh, commit, local/staging), vị trí `file:dòng`, hướng sửa nếu biết. Không ghi secret, mật khẩu, connection string, token hay dữ liệu cá nhân thật (repo public).
2. **Gắn nhãn:** một nhãn mức độ `sev:high` / `sev:medium` / `sev:low`, ít nhất một nhãn phần `area:be`, `area:fe`, `area:deploy`, `area:ci`, `area:docs`, `area:qa`, `area:repo`. Thêm `bug` (lỗi), `enhancement` (thiếu chức năng), `business-rule` (BR-01 → BR-07), `lecturer-req` (thiếu so với yêu cầu giảng viên) khi phù hợp.
3. **Người nhận:** gán người phụ trách phần code đó (BE 1: `Domain/`, `Contracts/`, `Application/`; BE 2: `Infrastructure/`, API project; FE 1, FE 2: `frontend/`; Tester: test, tài liệu, deploy). Không chắc thì để trống và báo nhóm. Ai bắt đầu sửa thì tự gán mình để người khác không làm trùng.
4. **Sửa xong:** PR vào `dev` ghi `Fixes #<số>` trong mô tả. Nhánh mặc định của repo A là `main`, nên GitHub **không** tự đóng issue khi PR merge vào `dev`. Người merge PR **đóng issue bằng tay** ngay sau khi merge, comment "Đã sửa ở PR #<số>, đã vào `dev`".
5. **Không phải lỗi / trùng:** đóng issue với lý do *not planned*, comment ghi lý do hoặc số issue trùng. Không xoá issue.

[docs/ERROR_STATUS.md](docs/ERROR_STATUS.md) từ nay chỉ còn là **lưu trữ** các mục cũ (E-01 → E-70, BR-xx, 1.x, 2.x, 4.x) và ghi chú cho team BE/FE (mục 7). Mục nào đã có issue thì trạng thái theo issue. Mục chưa có issue mà bạn định sửa: mở issue cho nó trước.
### 4.5. Release và hotfix (người giữ repo)

1. **Release:** khi `dev` đã test ổn trên staging, mở PR `dev` → `main`, merge bằng **Create a merge commit**.
2. **Đồng bộ ngay sau mỗi release:** mở PR `main` → `dev`, merge bằng **Create a merge commit** (không squash). `main` yêu cầu nhánh nguồn phải cập nhật với `main`, nên nếu bỏ bước này thì PR release lần sau bị chặn.
3. **Hotfix:** tách `hotfix/<tên>` từ `main`, PR vào `main`, rồi làm bước 2.

Chi tiết deploy: [docs/DEPLOY_PLAN.md](docs/DEPLOY_PLAN.md).

## 5. Bảng phân công push lên repo B (giai đoạn đưa code lên, ngày 1–4)

Nhóm 5 người: **BE 1** (DungShunNguyen, chủ repo B), **BE 2**, **Tester** (ThachTheStone), **FE 1**, **FE 2**. Commit message phải giống hệt bảng.

Đường dẫn dưới đây tính từ `be/` (BE, Tester) hoặc `fe/` (FE 1, FE 2). Thư mục con không ghi đầy đủ thì nằm trong project đứng ngay trước nó; ví dụ ở ngày 1, `Common/` của BE 1 là `backend/SelfStorageSystem.Domain/Common/`.

### Ngày 1

| Thành viên | Repo | File / thư mục cần push | Commit message |
|---|---|---|---|
| BE 1 | BE | `backend/SelfStorageSystem.Domain/SelfStorageSystem.Domain.csproj`, `Common/`, `Constants/`, `Enums/`, `Errors/`, `Exceptions/` | `feat(be): add domain base, constants, enums and error definitions` |
| BE 2 | BE | `scripts/setup-local.ps1`, `backend/SelfStorageSystem.Infrastructure/SelfStorageSystem.Infrastructure.csproj`, `Common/`, `Extensions/`, `BackgroundJobs/` | `feat(be): add local setup script, infrastructure extensions and background jobs` |
| Tester | BE | `database/Local_Test_Accounts.sql`, `docs/BASELINE_VERIFICATION.md`, `docs/ROADMAP.md`, `docs/TESTING.md` | `docs(qa): add baseline verification, testing guide, roadmap and test accounts` |
| FE 1 | FE | `src/styles/`, `src/assets/`, `src/App.css`, `src/index.css` | `style(fe): add global styles, theme tokens and static assets` |
| FE 2 | FE | `src/data/`, `src/domain/` | `feat(fe): add frontend domain models and static data helpers` |

### Ngày 2

| Thành viên | Repo | File / thư mục cần push | Commit message |
|---|---|---|---|
| BE 1 | BE | `backend/SelfStorageSystem.Domain/Entities/` | `feat(be): add core domain entities for storage, rentals and billing` |
| BE 2 | BE | `backend/SelfStorageSystem.Infrastructure/Persistence/` | `feat(be): add EF Core DbContext, configurations and database seeder` |
| Tester | BE | `backend/SelfStorageSystem.Tests/SelfStorageSystem.Tests.csproj` + 8 file test trong cùng thư mục: `HealthCheckTests.cs`, `LoginHistoryFlowTests.cs`, `OtpAntiSpamTests.cs`, `CapabilitiesServiceTests.cs`, `CustomerCatalogServiceTests.cs`, `CustomerPaymentSecurityTests.cs`, `CustomerRentalServiceTests.cs`, `CustomerReservationAndPaymentTests.cs` | `test(be): add test project and auth/customer unit tests` |
| FE 1 | FE | `src/config/`, `src/constants/`, `src/lib/`, `src/locales/` | `feat(fe): add app config, role constants, utilities and i18n locales` |
| FE 2 | FE | `src/api/` | `feat(fe): add REST API client modules for auth, customer, staff and manager` |

### Ngày 3

| Thành viên | Repo | File / thư mục cần push | Commit message |
|---|---|---|---|
| BE 1 | BE | Toàn bộ `backend/SelfStorageSystem.Contracts/` | `feat(be): add request/response DTO contracts across all portals` |
| BE 2 | BE | Toàn bộ `backend/SelfStorageSystem.Infrastructure/Services/` | `feat(be): implement application services for customer, staff, manager and admin` |
| Tester | BE | 10 file trong `backend/SelfStorageSystem.Tests/`: `CustomerStoredItemServiceTests.cs`, `CustomerSupportTicketServiceTests.cs`, `FacilityManagerServiceTests.cs`, `FacilityStaffServiceTests.cs`, `AdminManagementServiceTests.cs`, `MediaServiceTests.cs`, `OperationsAuthorizationTests.cs`, `OperationsConsumerCompatibilityTests.cs`, `BusinessOperationsServiceTests.cs`, `BillingConsistencyTests.cs` | `test(be): add staff, manager, admin and billing service unit tests` |
| FE 1 | FE | `src/components/`, `src/layouts/`, `src/context/` | `feat(fe): add shared UI components, portal layouts and React contexts` |
| FE 2 | FE | `src/services/`, `src/hooks/` | `feat(fe): add frontend service wrappers and custom React hooks` |

### Ngày 4

| Thành viên | Repo | File / thư mục cần push | Commit message |
|---|---|---|---|
| BE 1 | BE | Toàn bộ `backend/SelfStorageSystem.Application/` | `feat(be): add application interfaces, settings and FluentValidation validators` |
| BE 2 | BE | Toàn bộ `backend/SelfStorageSystem/` (`Controllers/`, `Filters/`, `Hubs/`, `Middlewares/`, `Properties/`, `Services/`, `wwwroot/`, `Program.cs`, `SelfStorageSystem.csproj`, `appsettings.example.json`) + `backend/SelfStorageSystem.sln` | `feat(be): add Web API controllers, SignalR hubs, middlewares and solution file` |
| Tester | BE | 10 file trong `backend/SelfStorageSystem.Tests/`: `Cum1E2ETests.cs`, `DemoUatReservationFlowTests.cs`, `CrossFlowBusinessLogicTests.cs`, `ManagerRound2Tests.cs`, `Phase2DomainAndSchemaTests.cs`, `Phase3Group1DomainLogicTests.cs`, `Phase3Group1HttpIntegrationTests.cs`, `Phase3Group1SkepticVerificationTests.cs`, `Phase3Group2Flow3And6Tests.cs`, `TransferWebhookRegressionTests.cs` | `test(be): add HTTP integration, phase regression and E2E tests` |
| FE 1 | FE | `src/pages/AuthScene.jsx`, `src/pages/Profile.jsx`, `src/pages/Customer*.jsx` (9 file) | `feat(fe): add auth, profile and customer portal pages` |
| FE 2 | FE | `src/pages/Staff*.jsx`, `src/pages/Manager*.jsx`, `src/pages/Admin*.jsx` (22 file) + `src/routes/`, `src/App.jsx`, `src/main.jsx` | `feat(fe): add staff, manager, admin pages and wire application routes` |

Ngày 4 của BE 2: **không** push `appsettings.json` thật, `bin/`, `obj/`, hay ảnh người dùng đã upload trong `wwwroot/uploads/`. Chỉ push `appsettings.example.json`.

### Cuối ngày 4 — xác nhận code đã lên đủ

Trước khi sang giai đoạn sửa nghiệp vụ, clone mới repo B và chạy:

- **Tester** (trong `be/`): `dotnet build backend/SelfStorageSystem.sln` và `dotnet test backend/SelfStorageSystem.sln`.
- **FE 1/FE 2** (trong `fe/`): `npm ci` và `npm run build`.

Lỗi build/test nghĩa là còn thiếu file: so lại bảng phân công, bổ sung bằng commit riêng (không sửa commit cũ của người khác).

### Sau ngày 4 — 10 ngày sửa nghiệp vụ

Nhóm sửa `BR-01` → `BR-07` theo thứ tự trong `docs/ROADMAP.md`. Bảng phân công cho giai đoạn này sẽ được bổ sung vào đây khi nhóm chốt.

## 6. Quy trình push phần việc trong ngày lên repo B

Đầu vào: dòng của bạn trong bảng phân công ở mục 5 (repo, danh sách file, commit message).

Kiểm tra trước những gì đã có trên repo B: `git fetch daily` rồi `git log --oneline daily/main`. Nếu commit message của bạn đã có ở đó, việc hôm nay đã được push rồi, đừng push lại.

### Cách 1 — thành viên dùng thư mục clone riêng (hướng dẫn chung của nhóm)

```powershell
# Một lần: clone vào thư mục làm việc mới, ví dụ D:\GitWork\
git clone https://github.com/DungShunNguyen/SWP_BL3W_FULL.git
cd SWP_BL3W_FULL

# Mỗi ngày:
git pull origin main --rebase
# Copy ĐÚNG file/thư mục trong bảng từ kho lấy file (D:\SourceGoc\ hoặc repo A)
# vào be\… hoặc fe\… theo ánh xạ ở mục 2
git status                                  # chỉ được thấy các file của bạn
git add .
git commit -m "<commit message theo bảng>"
git pull origin main --rebase
git push origin main
```

`git add .` chỉ an toàn khi `git status` không có file nào ngoài phần việc của bạn. Nếu có file lạ, dùng `git add <đường dẫn cụ thể>`.

### Cách 2 — máy có repo A (dùng worktree tạm)

Dựng worktree từ `daily/main` để không ảnh hưởng nhánh làm việc của repo A:

```bash
git fetch daily
git worktree add -b daily-task ../b-worktree daily/main

# Copy đúng các file được giao, theo ánh xạ ở mục 2. Ví dụ dòng SWP_BL3W_BE:
mkdir -p ../b-worktree/be/docs
cp docs/TESTING.md ../b-worktree/be/docs/

cd ../b-worktree
git add be/docs/TESTING.md          # chỉ add các file được giao
git status                          # kiểm tra không có file thừa
git commit -m "<commit message đúng như bảng phân công>"
git pull --rebase daily main
git push daily HEAD:main

cd -
git worktree remove ../b-worktree
git branch -D daily-task
```

### Kiểm tra trước khi push lên B

- [ ] Chỉ có đúng các file trong dòng của bạn ở bảng phân công, không thiếu, không thừa.
- [ ] Commit message giống hệt bảng, không thêm dòng `Co-Authored-By` hay ghi chú AI nào.
- [ ] Đường dẫn đã đổi đúng theo mục 2 (`be/…` hoặc `fe/…`).
- [ ] Không có `bin/`, `obj/`, `node_modules/`, `dist/`, `appsettings.json`, `.env*` thật.
- [ ] Không có `WORKFLOW.md` (kể cả bản copy hay đổi tên).
- [ ] Nếu file đã tồn tại trên B: xem `git diff --cached` để chắc chắn chỉ thay đổi phần được giao.
- [ ] Nếu push bị từ chối vì người khác vừa push: `git pull --rebase` rồi push lại. Không dùng `--force`.

## 7. Quy tắc chung cho cả hai repo

- **Bảo mật:** cả hai repo đều public. Không commit `appsettings.json`, `.env*` (trừ `.env.example`), file `.pfx`/`.pem`, JWT, API key, mật khẩu thật, CCCD hoặc ảnh giấy tờ thật. `.gitignore` đã chặn phần lớn, nhưng vẫn phải xem lại `git status` trước khi commit.
- Dữ liệu test chỉ dùng tài khoản giả (`@example.test`, xem `database/Local_Test_Accounts.sql`).
- Không `push --force` lên `main` của bất kỳ repo nào. Ngoại lệ duy nhất là khi cả nhóm đã đồng ý, và phải dùng `--force-with-lease`. Trên repo A, `main` và `dev` đã bị GitHub chặn force push.
- Repo A: mọi thay đổi vào `dev` đi qua PR và CI (mục 4). Lỗi phát hiện được mở thành GitHub Issue (mục 4.4).
- Agent chỉ commit/push khi được người dùng yêu cầu, và phải báo lại repo, nhánh, commit hash vừa push.
- Agent phải hỏi người dùng đang giữ vai trò nào (BE 1, BE 2, Tester, FE 1, FE 2) và đang ở ngày mấy trước khi push lên repo B, rồi chỉ push dòng tương ứng.
- Agent **không bao giờ** push `WORKFLOW.md` sang repo B, kể cả khi được yêu cầu; nếu người dùng yêu cầu, từ chối và nhắc lại quy tắc này.
- Không thêm `Co-Authored-By: Claude …` hay bất kỳ dòng ghi công AI nào vào commit message hoặc mô tả PR, trên cả hai repo.
- Agent tuân theo [SOUL.md](SOUL.md): nói đúng sự thật, không khen nịnh, và mở GitHub Issue cho mọi lỗi bắt được (mục 4.4).

## 8. Tài liệu liên quan

- `README.md`: cài đặt và chạy dự án.
- `docs/SRS.md`: đặc tả yêu cầu.
- `docs/ROADMAP.md`: thứ tự sửa các nghiệp vụ BR-01…BR-07.
- `docs/TESTING.md`, `docs/BASELINE_VERIFICATION.md`: hướng dẫn test và kết quả baseline.
- GitHub Issues của repo A: danh sách lỗi và task, trạng thái hiện tại (mục 4.4).
- `docs/reports/`: báo cáo rà soát theo ngày (`YYYY-MM-DD-*.md`). Báo cáo là ảnh chụp tại thời điểm viết; trạng thái lỗi luôn lấy theo GitHub Issues.
- `SOUL.md`: ràng buộc cho AI agent.
- `docs/TECH_STACK_ASSESSMENT.md`: đánh giá công nghệ, ưu nhược điểm kèm bằng chứng.
- `docs/DEPLOY_PLAN.md`: kế hoạch deploy Render + Vercel + Supabase, lý do chọn host, biến môi trường và danh sách kiểm tra khi deploy.
- `docs/SUPABASE_MIGRATION_PLAN.md`: kế hoạch chuyển sang PostgreSQL/Supabase.
- `docs/upstream/`: API contract, DB schema, phân quyền.
