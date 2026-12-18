# WORKFLOW — Quy trình làm việc của nhóm

Tài liệu cho thành viên nhóm SWP391 Self Storage (GoBox). Checklist của mỗi phiên làm việc nằm ở [AGENTS.md](AGENTS.md), dùng chung cho người và AI agent. AI agent đọc thêm [SOUL.md](SOUL.md).

## Nhớ nhanh

1. **Bắt đầu:** pull `dev` mới nhất, tạo nhánh từ `dev`, đồng bộ database, cập nhật graphify (mục 2).
2. **Trước khi push:** merge `origin/dev` vào nhánh, chạy test theo phần đã sửa ([AGENTS.md](AGENTS.md) mục 3), mở PR vào `dev` với tiêu đề đúng mẫu (mục 4).
3. **Merge:** CI xanh và một người khác duyệt. Squash and merge, rồi đóng issue bằng tay (mục 5).
4. **Gặp lỗi:** mở GitHub Issue, kể cả lỗi của phần người khác (mục 6).
5. **Kết thúc:** cập nhật graphify, cập nhật issue (mục 7).
6. **Không tạo file báo cáo theo ngày** trong repo. Kết quả kiểm thử ghi vào PR hoặc issue (mục 10).

## 1. Thiết lập (làm một lần)

### 1.1. Công cụ

Git, GitHub CLI (`gh`), .NET SDK 8, SQL Server 2019+ với `sqlcmd` trên PATH, Node.js 22.12+, Python 3 (cho graphify). Cài và chạy dự án: [README.md](README.md).

### 1.2. Tên, email Git và remote

```powershell
git config --global user.name "<TenGitHubCuaBan>"
git config --global user.email "<EmailGitHubCuaBan>"   # email đã thêm vào tài khoản GitHub
git remote -v   # origin = repo A; máy push repo B có thêm daily (mục 9)
```

### 1.3. Database lần đầu

```powershell
powershell -ExecutionPolicy Bypass -File scripts/setup-local.ps1 -InitializeDatabase
```

Máy còn database cũ hoặc lệch (ví dụ 121 ô): làm theo mục "Đặt lại máy demo cũ" trong [database/README.md](database/README.md).

### 1.4. graphify

graphify dựng đồ thị code để agent tìm đúng file trước khi đọc, đỡ tốn token hơn grep.

```powershell
pip install graphifyy          # hoặc: uv tool install graphifyy
graphify update .              # dựng graph lần đầu: chỉ đọc code, không gọi LLM
graphify hook install          # git tự cập nhật graph sau commit, checkout, merge
```

- Graph dựng riêng trên từng máy, khoảng 80 MB. `graphify-out/` đã nằm trong `.gitignore`; không commit.
- `graphify hook install` thêm dòng `graphify-out/graph.json merge=graphify` vào `.gitattributes`. Dòng này đã có sẵn trong repo nên cây làm việc vẫn sạch.
- Không chạy `graphify claude install` hay `graphify codex install`: hai lệnh này ghi thêm vào `CLAUDE.md`, `AGENTS.md` đã commit. Quy tắc dùng graphify đã có trong [AGENTS.md](AGENTS.md).

## 2. Bắt đầu phiên

```powershell
git switch dev
git pull --ff-only origin dev
git switch -c feature/<tên-việc>     # nhánh cũ: git switch <nhánh>; git fetch origin; git merge origin/dev
powershell -ExecutionPolicy Bypass -File scripts/sync-team-db.ps1
graphify update .
```

- **Luôn đồng bộ database sau khi pull.** Pull code không tự chạy SQL; backend mới chạy trên schema cũ sẽ lỗi. Script chạy lại được nhiều lần (QA trên `dev` `9111bd7`: chạy lần hai không lỗi).
- Thêm `-Backup` khi database local có dữ liệu cần giữ. Mỗi lần chạy với `-Backup` tạo một file `.bak` trong thư mục backup của SQL Server, nên không thêm ở mọi lần.
- **Dữ liệu vận hành mẫu** (đơn giữ chỗ, hợp đồng đang thuê, quá hạn, lịch trả kho, ticket…) chỉ nạp vào database riêng, vì seed ghi đè trạng thái ô theo mã cố định:
  ```powershell
  powershell -ExecutionPolicy Bypass -File scripts/sync-team-db.ps1 -DatabaseName GoBox_Demo -Fresh -SeedOperationalFlows
  ```
  Lần sau bỏ `-Fresh`. Muốn API dùng database này thì đổi tên database trong `DefaultConnection` sang `GoBox_Demo`, xong việc thì đổi lại.

## 3. Trong khi làm

- Một nhánh, một việc, một PR. Nhánh: `feature/`, `fix/`, `docs/`, `test/`, `chore/`. Commit theo Conventional Commits: `feat(be): …`, `fix(fe): …`, `docs(qa): …`, `test(be): …`, `chore: …`.
- Thêm script vào `database/`: script phải chạy được khi cài mới, khi nâng cấp và khi chạy lại lần hai. Thêm tên file vào danh sách theo thứ tự trong `scripts/sync-team-db.ps1`, nếu không máy khác sẽ không nhận được thay đổi.
- Đổi API hoặc hành vi: cập nhật `docs/API_CONTRACT.md`, `docs/DB_SCHEMA.md`, `docs/ROLES_AND_PERMISSIONS.md` hoặc `docs/SRS.md` trong cùng PR, hoặc mở issue.
- **Bảo mật:** repo public. Không commit `appsettings.json`, `.env*` (trừ `.env.example`), `.pfx`, `.pem`, JWT, API key, mật khẩu thật, CCCD hay ảnh giấy tờ thật. Dữ liệu test chỉ dùng tài khoản `@example.test` ([database/Local_Test_Accounts.sql](database/Local_Test_Accounts.sql)). Xem `git status` trước mỗi commit.

## 4. Trước khi push và mở PR

1. `git fetch origin` rồi `git merge origin/dev`. Có conflict thì tự giải trên nhánh của mình.
2. Chạy kiểm tra theo bảng ở [AGENTS.md](AGENTS.md) mục 3. PR mức A, B, C chạy thêm `./scripts/qa/qa-pr.ps1 -Branch <nhánh>` và dán report vào PR.
3. `git push -u origin <nhánh>`, mở PR với **base = `dev`**. Không mở PR vào `main`, không push thẳng `dev` hay `main` (GitHub chặn).
4. Tiêu đề PR: `[DD/MM][Tên] - Loại(phạm vi): Nội dung tổng quát`. `Loại` là `Fix` (sửa lỗi) hoặc `Feature` (thêm tính năng); phạm vi là `fe`, `be` hoặc `srs`. Ví dụ: `[16/12][Ngoc Thach] - Fix(fe): Error 404 khi kết nối backend trả kết quả cho frontend`.
5. Điền đủ PR template: mức rủi ro, bằng chứng tự kiểm (lệnh, số pass/fail, commit), cách kiểm tra lại, mỗi issue một dòng `Fixes #<số>`. PR có thay đổi UI/UX (cờ U): mở Draft, điền phiếu UX, chờ Tester duyệt UX ([docs/qa/pr-quality-gate.md](docs/qa/pr-quality-gate.md)).

### CI kiểm tra gì

| Check | Chạy khi | Làm gì |
|---|---|---|
| `build-test` | PR sửa `backend/` | `dotnet build`, `dotnet test` (bỏ category `Quarantine`, `LiveSql`) |
| `lint-build` | PR sửa `frontend/` | `npm ci`, `npm run lint`, `npm test`, `npm run build` |
| `source-branch` | PR vào `main` | Nhánh nguồn phải là `dev` hoặc `hotfix/*` |

Check của thư mục không bị sửa hiện **skipped**; GitHub coi là đạt. CI không chạy e2e và không chạy script SQL, nên bước 2 ở trên là bắt buộc. Test lúc pass lúc fail: không bấm chạy lại cho qua, mở issue `area:qa`.

## 5. Review và merge

- Cần CI xanh và **một người khác** duyệt. Người duyệt không được là người viết các commit đang được duyệt; PR có commit của nhiều người thì nhờ người thứ ba.
- Người duyệt đọc diff, kiểm tra bằng chứng tự kiểm. PR mức B, C: chạy `./scripts/qa/qa-pr.ps1 -Pr <số>` hoặc kiểm tra report đã dán. Tiêu chí chặn merge: [docs/qa/pr-quality-gate.md](docs/qa/pr-quality-gate.md) mục 7.
- **Không merge bằng quyền admin**, không nhờ admin vượt CI hay review. CI đỏ vì lỗi không thuộc PR: mở issue, sửa ở PR riêng.
- Merge bằng **Squash and merge**, xoá nhánh. Nhánh mặc định là `main` nên `Fixes #` **không** tự đóng issue khi PR vào `dev`: người merge đóng issue ngay, comment "Đã sửa ở PR #<số>, đã vào `dev`".

## 6. Khi gặp lỗi: mở GitHub Issue

Lỗi và task quản lý bằng [GitHub Issues](https://github.com/ThachTheStone/repo-B3W-update-testing/issues) của repo A. Bắt buộc mở issue cho lỗi (code, test, CI, deploy, tài liệu sai) chưa sửa ngay trong PR đang làm, kể cả lỗi của phần người khác.

1. **Nội dung:** bước tái hiện, kết quả mong đợi và thực tế, môi trường (nhánh, commit, local hay staging), vị trí `file:dòng`, hướng sửa nếu biết. Không ghi secret, token, connection string hay dữ liệu cá nhân thật. Tìm trùng trước: `gh issue list --search "<từ khoá>"`.
2. **Nhãn:** một nhãn `sev:high` / `sev:medium` / `sev:low`, ít nhất một nhãn `area:be`, `area:fe`, `area:deploy`, `area:ci`, `area:docs`, `area:qa`, `area:repo`. Thêm `bug`, `enhancement`, `business-rule`, `lecturer-req` khi phù hợp.
3. **Người nhận:** BE 1 (`Domain/`, `Contracts/`, `Application/`), BE 2 (`Infrastructure/`, API project), FE 1 và FE 2 (`frontend/`), Tester (test, tài liệu, deploy). Ai bắt đầu sửa thì tự gán mình.
4. **Không phải lỗi hoặc trùng:** đóng với lý do *not planned*, ghi lý do hoặc số issue trùng. Không xoá issue.

## 7. Kết thúc phiên

1. `graphify update .` (máy đã cài hook thì git tự làm sau commit).
2. Cập nhật issue đang làm: tiến độ, việc còn lại, lỗi mới gặp.
3. Việc dở dang mà người khác cần thấy: commit vào nhánh của mình, push, mở Draft PR.
4. Tắt API, Vite đang chạy; dọn môi trường QA bằng `./scripts/qa/qa-cleanup.ps1 -Name <tên>`.

## 8. Release và hotfix (người giữ repo)

```
feature/*, fix/*, docs/*, test/*, chore/*  ──PR (squash)──▶  dev  ──PR release (merge commit)──▶  main
```

1. **Release:** khi `dev` đã qua QA trên máy local (`./scripts/qa/qa-pr.ps1 -Branch dev`), mở PR `dev` → `main`, merge bằng **Create a merge commit**.
2. **Đồng bộ ngay sau release:** mở PR `main` → `dev`, merge bằng **Create a merge commit** (không squash). Bỏ bước này thì PR release lần sau bị chặn.
3. **Hotfix:** tách `hotfix/<tên>` từ `main`, PR vào `main`, rồi làm bước 2.

Không force push lên `main` hay `dev` (GitHub chặn). **Nhóm không deploy** (quyết định 18/12/2026): sản phẩm chỉ chạy local với SQL Server. Kế hoạch Render, Vercel, Supabase và PR #1 (`feat/postgres`) đã dừng; không tách nhánh từ `feat/postgres`.

## 9. Repo B — repo nộp theo ngày

Repo B ([DungShunNguyen/SWP_BL3W_FULL](https://github.com/DungShunNguyen/SWP_BL3W_FULL), remote `daily`) mô phỏng tiến độ theo luật của giảng viên: mỗi ngày chỉ đưa lên phần việc đã giao. Giai đoạn đưa code (ngày 1–4) đã xong ngày 07/12/2026; bảng phân công cũ còn trong lịch sử git của file này (commit `9111bd7`). Bảng mới do nhóm chốt trước khi push tiếp.

- **Ánh xạ:** `backend/`, `database/`, `docs/`, `scripts/` → `be/…`; `frontend/` → `fe/…`.
- Chỉ push đúng file được giao trong ngày, commit message đúng bảng. Kiểm tra trước: `git fetch daily`, `git log --oneline daily/main`.
- **Không push** `WORKFLOW.md` (kể cả bản đổi tên), `.claude/`, `CLAUDE.local.md`, `appsettings.json`, `.env*` thật, `bin/`, `obj/`, `node_modules/`, `dist/`, ảnh trong `wwwroot/uploads/`.
- Lịch sử hai repo không liên quan: không merge, rebase hay pull chéo giữa `origin` và `daily`. Không `--force`; bị từ chối thì `git pull --rebase` rồi push lại.
- Agent phải hỏi người dùng đang giữ vai trò nào và đang ở ngày mấy trước khi push lên repo B.

Cách push từ máy có repo A, dùng worktree tạm để không đụng nhánh làm việc:

```bash
git fetch daily
git worktree add -b daily-task ../b-worktree daily/main
# copy đúng file được giao theo ánh xạ, ví dụ: cp docs/SRS.md ../b-worktree/be/docs/
cd ../b-worktree
git add <đúng các file được giao>
git status                       # không có file thừa
git commit -m "<commit message theo bảng>"
git pull --rebase daily main
git push daily HEAD:main
cd -
git worktree remove ../b-worktree
git branch -D daily-task
```

## 10. Tài liệu

- Mỗi chủ đề có một file nguồn duy nhất: bảng ở [AGENTS.md](AGENTS.md) mục 6. Sửa ở đó, không tạo bản sao.
- **Không tạo file báo cáo, ghi chú QA hay kế hoạch theo ngày hoặc theo PR trong repo.** Kết quả kiểm thử, review, QA ghi vào comment PR hoặc issue, gắn với đúng commit. Các báo cáo cũ (`docs/reports/`, `frontend/docs/`, `docs/plans/`, ghi chú trong `docs/qa/`) đã xoá ngày 18/12/2026; cần xem lại thì mở lịch sử git tại commit `9111bd7`.
- [docs/ERROR_STATUS.md](docs/ERROR_STATUS.md) là lưu trữ lỗi trước 05/12/2026, không thêm mục mới.
