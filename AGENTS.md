# Hướng dẫn cho AI agent

Điểm vào chung cho mọi agent (Claude Code, Codex, Copilot, Qoder…) và là checklist cho người. Claude Code nạp file này và [SOUL.md](SOUL.md) qua `CLAUDE.md`. Agent khác: đọc thêm [SOUL.md](SOUL.md) (bắt buộc). [WORKFLOW.md](WORKFLOW.md) là quy trình chi tiết cho người; chỉ mở mục cần dùng.

## 1. Bắt đầu phiên (bắt buộc, theo thứ tự)

1. **Lấy `dev` mới nhất.** Việc mới: `git switch dev`, `git pull --ff-only origin dev`, rồi `git switch -c <loại>/<tên>` (`feature`, `fix`, `docs`, `test`, `chore`). Tiếp tục nhánh cũ: `git fetch origin` rồi `git merge origin/dev` trước khi sửa.
2. **Đồng bộ database** (máy có SQL Server):
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts/sync-team-db.ps1
   ```
   Máy chưa có `GoBox`: `scripts/setup-local.ps1 -InitializeDatabase`. Không chạy `-SeedOperationalFlows` trên `GoBox`; cần dữ liệu vận hành mẫu thì dựng database riêng theo [database/README.md](database/README.md). Agent không mở `appsettings.json`; người dùng tự kiểm tra `DefaultConnection`.
3. **Đọc graphify trước khi đọc code:** chạy `graphify update .` (khoảng 12 giây, không gọi LLM), rồi dùng `graphify query "<câu hỏi>"`, `graphify def <tên>`, `graphify callers <tên>`, `graphify explain "<khái niệm>"`. Chỉ grep hoặc mở file ở những dòng graph đã chỉ ra. Máy chưa cài: [WORKFLOW.md](WORKFLOW.md) mục 1.
4. Đọc issue hoặc PR của việc đang làm: `gh issue view <số>`, `gh pr view <số>`.

## 2. Trong khi làm

- Một nhánh, một việc, một PR vào `dev`.
- Sửa giao diện: đọc [docs/design/HOME_CORE.md](docs/design/HOME_CORE.md) trước. Customer/Staff theo chuẩn Home; Manager/Admin chỉ đổi logo cho tới khi được duyệt tiếp.
- Sửa thanh toán (SePay, VietQR, webhook, giá demo): đọc [docs/qa/real-payment-demo.md](docs/qa/real-payment-demo.md). Agent không quét QR, không chuyển tiền, không nhập thông tin ngân hàng.
- **Không tạo file báo cáo, ghi chú QA hay kế hoạch theo ngày hoặc theo PR trong repo.** Kết quả test, review, QA ghi vào comment PR hoặc issue. Tài liệu chỉ sửa ở file nguồn của chủ đề (mục 6); không tạo file mới khi đã có nơi chứa.
- Đổi API hoặc hành vi: cập nhật `docs/upstream/` hoặc `docs/SRS.md` trong cùng PR, hoặc mở issue.
- Khi người dùng đưa bộ hướng dẫn `02-ba-requirements` và `05-qa-testing`: đối chiếu SRS, ghi tiêu chí chấp nhận và phạm vi ảnh hưởng, chạy hồi quy theo rủi ro, phân biệt dữ liệu giả lập với kiểm tra trực tiếp. Kết quả ghi vào PR.

## 3. Trước khi push (bắt buộc)

1. `git fetch origin` rồi `git merge origin/dev`. Có thay đổi mới thì chạy lại bước 2.
2. Chạy kiểm tra theo phần đã sửa. Báo kết quả bằng số pass/fail, không viết "chắc chạy được".

| Đã sửa | Lệnh | Đạt khi |
|---|---|---|
| `backend/` | `dotnet build backend/SelfStorageSystem.sln`, rồi `dotnet test backend/SelfStorageSystem.sln --filter "Category!=Quarantine&Category!=LiveSql"` | 0 lỗi build, 0 test fail |
| `frontend/` | trong `frontend/`: `npm run lint`, `npm test`, `npm run build` | cả ba thoát mã 0 |
| `database/` | `scripts/sync-team-db.ps1` hai lần liên tiếp | cả hai lần không lỗi |
| PR mức A, B, C theo [pr-quality-gate](docs/qa/pr-quality-gate.md) (luồng người dùng, API, `database/`, thanh toán, check-in, phân quyền) | `./scripts/qa/qa-pr.ps1 -Branch <nhánh>`: cài mới, nâng cấp, test, lint, build, e2e trong môi trường tạm | mã thoát 0; dán report vào PR |
| Chỉ tài liệu | link tương đối trong file đã sửa còn trỏ tới file có thật | không link hỏng |

3. Tiêu đề PR: `[DD/MM][Tên] - Loại(phạm vi): Nội dung tổng quát`; `Loại` là `Fix` hoặc `Feature`, phạm vi `fe`, `be` hoặc `srs`. Điền đủ [PR template](.github/PULL_REQUEST_TEMPLATE.md); mỗi issue một dòng `Fixes #<số>`.

## 4. Kết thúc phiên

1. `graphify update .`. Máy đã chạy `graphify hook install` thì git tự cập nhật graph sau commit, checkout, merge.
2. Mọi lỗi gặp trong phiên đã có GitHub Issue, hoặc đã comment bằng chứng vào issue có sẵn (SOUL.md mục 3).
3. Dừng các tiến trình mình đã mở (API, Vite). Dọn môi trường QA bằng `./scripts/qa/qa-cleanup.ps1 -Name <tên>`, xoá worktree tạm.
4. Báo lại: đã làm gì, kiểm tra bằng lệnh nào và kết quả, còn gì chưa làm hoặc cần người quyết.

## 5. Luật cứng

- Chỉ commit hoặc push khi người dùng yêu cầu; báo lại repo, nhánh, commit hash.
- PR chỉ vào `dev`. Merge cần CI xanh và một người **khác** duyệt. Không merge bằng quyền admin, không vượt CI hay review, không merge vào `main`.
- Không thêm `Co-Authored-By` hay dòng ghi công AI nào vào commit hoặc PR.
- Không đọc, in, commit `appsettings.json`, `.env*` thật, token hay dữ liệu cá nhân thật. Repo public.
- Không xoá test, không nới assert, không đánh dấu `Quarantine` hay `test.fail` khi chưa có issue ghi lý do.
- Không push `WORKFLOW.md`, `.claude/`, `CLAUDE.local.md` sang repo B.

## 6. Nguồn duy nhất cho từng chủ đề

| Chủ đề | File |
|---|---|
| Nhánh, PR, review, release, repo B | [WORKFLOW.md](WORKFLOW.md) |
| Cách agent làm việc và báo cáo | [SOUL.md](SOUL.md) |
| Yêu cầu phần mềm | [docs/SRS.md](docs/SRS.md) |
| API, schema, phân quyền gốc | [docs/upstream/](docs/upstream/) |
| Database local, script, seed | [database/README.md](database/README.md) |
| Tài khoản test, smoke test tay | [docs/TESTING.md](docs/TESTING.md) |
| E2E Playwright | [frontend/e2e/README.md](frontend/e2e/README.md) |
| Cổng chất lượng PR, script QA | [docs/qa/pr-quality-gate.md](docs/qa/pr-quality-gate.md) |
| Thứ tự sửa BR-01 → BR-07 | [docs/ROADMAP.md](docs/ROADMAP.md) |
| Giao diện | [docs/design/HOME_CORE.md](docs/design/HOME_CORE.md) |
| Thanh toán demo | [docs/qa/real-payment-demo.md](docs/qa/real-payment-demo.md) |
| Deploy | [docs/DEPLOY_PLAN.md](docs/DEPLOY_PLAN.md) |
| Lỗi, task, trạng thái | [GitHub Issues](https://github.com/ThachTheStone/repo-B3W-update-testing/issues) |
