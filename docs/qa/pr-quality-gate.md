# Cổng chất lượng PR vào `dev`

Tài liệu này quy định khi nào một PR được merge vào `dev`, ai kiểm tra gì và bằng công cụ nào. Áp dụng cho PR do người hay agent (Claude Code, Codex…) viết. Quy trình Git và nhánh xem [WORKFLOW.md](../../WORKFLOW.md); ràng buộc cho agent xem [SOUL.md](../../SOUL.md).

## 1. Nguyên tắc

PR chỉ vào `dev` khi qua đủ bốn cổng, theo thứ tự:

1. **CI xanh** trên commit đầu PR, và commit đó đã chứa `dev` mới nhất.
2. **Review độc lập**: một agent hoặc người không viết PR đã review; không còn lỗi nghiêm trọng chưa xử lý.
3. **QA theo mức rủi ro** (mục 2) chạy trên kết quả merge `dev` vào PR, có QA report đăng trên PR.
4. **Tester quyết định**: đọc review và QA report, thử tay khi cần, duyệt UX nếu PR có cờ U, rồi merge.

Agent không merge, không duyệt thay Tester, không dùng quyền admin để vượt cổng.

Lý do: CI hiện chỉ build và chạy unit test. Các lỗi sau đã lọt qua CI và chỉ bị bắt khi QA:

- #232: lỗi chỉ xuất hiện khi gộp hai PR;
- #235: script DB lỗi khi chạy lại trong cùng ngày.

## 2. Phân loại PR

### Mức rủi ro

PR chạm nhiều loại thì lấy mức cao nhất.

| Mức | Khi nào | QA bắt buộc |
|---|---|---|
| **D** – tài liệu | Chỉ `docs/`, `*.md`, SRS | Kiểm link, đối chiếu nguồn (`docs/API_CONTRACT.md`, `docs/DB_SCHEMA.md`, `docs/ROLES_AND_PERMISSIONS.md`, issue, quyết định) |
| **T** – test | Chỉ test xUnit, e2e, script QA | Chạy test mới 3 lần liên tiếp trên `dev`; mutation check (mục 6) |
| **A** – frontend | `frontend/` | `qa-pr.ps1`: lint, unit test, build, e2e và API smoke; không lỗi console ở màn hình bị đổi |
| **B** – backend | `backend/`, không đổi schema | `qa-pr.ps1`: `dotnet test` gồm LiveSql trên DB tạm, e2e và API smoke |
| **C** – rủi ro cao | `database/`, thanh toán, check-in, auth, phân quyền, tiền | Như B, thêm `-Scope All`: DB cài mới, chạy lại lần hai, nâng cấp từ `dev`. Thử gộp với các PR khác đang mở cùng vùng. Tester thử tay luồng chính |

### Cờ U: thay đổi UI/UX

PR có cờ U khi thay đổi điều người dùng nhìn thấy hoặc cách họ thao tác:

- bố cục;
- thứ tự, cách nhóm, ẩn hay hiện dữ liệu;
- nhãn và câu chữ;
- số bước của luồng;
- điều hướng;
- màu hoặc kiểu hiển thị trạng thái.

Sửa logic mà màn hình không đổi, hay sửa lỗi không động tới bố cục (ví dụ #230: thêm `role=dialog`, phím Esc), thì không có cờ U.

Cờ U **cộng thêm** vào mức rủi ro. Ví dụ: đổi bố cục trang đặt kho là A + U; đổi cả luồng thanh toán là C + U. PR có cờ U phải có **kết quả duyệt UX của Tester** (mục 4).

Cách nhận diện:

- tác giả tick ô U trong template PR;
- reviewer gắn nhãn `ux-review` khi diff đổi cấu trúc JSX, `className`, thứ tự hoặc nhãn trong `frontend/src/pages/`, `components/`, `layouts/`, `styles/`, `locales/`;
- [`.github/CODEOWNERS`](../../.github/CODEOWNERS) tự gửi yêu cầu review cho Tester khi PR đổi các thư mục đó.

Ruleset của `dev` không bật "Require review from Code Owners", nên `CODEOWNERS` chỉ thông báo, không chặn merge.

## 3. Quy trình

| Bước | Ai | Việc | Đầu ra |
|---|---|---|---|
| 0 | Tác giả | Nhánh từ `dev`, một việc. Điền template PR: mức rủi ro, cờ U, `Fixes #n`, bằng chứng đã tự kiểm | PR (Draft nếu có cờ U) |
| 1 | Tác giả | Merge `dev` mới nhất vào nhánh PR (nút **Update branch** hoặc `git merge origin/dev`, không rebase, không force push) | Commit đầu PR chứa `dev` |
| 2 | GitHub | CI: `build-test` khi đổi `backend/`, `lint-build` khi đổi `frontend/` | Xanh hoặc đỏ |
| 3 | Tester | **Chỉ PR có cờ U:** duyệt UX trên bản chạy thật (mục 4), rồi PR chuyển sang Ready for review | Comment `UX: Duyệt` hoặc yêu cầu sửa |
| 4 | Agent review (phiên khác tác giả) | Claude Code: `/code-review high --comment`. Đụng auth, thanh toán, check-in, upload, phân quyền thì thêm `/security-review`. PR test thì review chất lượng test. Agent khác dùng công cụ review tương đương | Comment trên PR. Lỗi nghiêm trọng được sửa trong PR, hoặc mở issue |
| 5 | Agent QA (phiên khác nữa) | `scripts/qa/qa-pr.ps1 -Pr <số>` (thêm `-Scope All` với mức C) và các kiểm tra riêng của mức rủi ro. Mỗi lỗi tìm thấy là một GitHub Issue | Comment QA report (mục 5) |
| 6 | Tester | Đọc review và QA report. Kiểm commit trong report khớp commit đầu PR. Mức C thì thử tay. Approve (nếu được), **Squash and merge**, đóng issue | PR vào `dev` |
| 7 | Agent QA | Chạy smoke trên `dev` (`npm run test:api`, e2e). PR có đổi `database/` thì nhắc nhóm chạy `scripts/sync-team-db.ps1` | Đỏ thì mở issue `sev:high`; chặn demo thì revert |

**Khi nào phải merge lại `dev` vào PR:**

- Luôn làm trước bước 5. QA report chỉ có giá trị khi commit đã test là commit đầu PR và không thiếu commit nào của `dev`.
- Nếu sau QA có PR khác vào `dev`: CI chạy lại khi nhánh được cập nhật. Chỉ chạy lại QA khi PR mới vào `dev` đụng cùng vùng (cùng thư mục, hoặc cùng `backend/` hay `database/`).

**Tester là tác giả trên GitHub:** PR do agent làm dưới tài khoản Tester thì Tester không tự Approve được. Một thành viên khác phải duyệt ([WORKFLOW.md](../../WORKFLOW.md) mục 5). Tài liệu này không cho phép dùng quyền admin để vượt bước duyệt.

## 4. Duyệt UX (PR có cờ U)

Tester duyệt UX **trước** QA, để QA không phải chạy lại khi bố cục bị yêu cầu sửa. Commit đẩy lên sau khi đã duyệt mà có đổi UI thì phải duyệt lại.

### Phiếu UX

Tác giả hoặc agent điền vào mô tả PR:

- vai trò người dùng và màn hình (route) bị đổi; issue hoặc feedback gốc (FBxx);
- bảng **trước → sau** của dữ liệu hiển thị: trường thêm, bỏ, đổi chỗ, đổi nhãn. Agent trích từ DOM của hai phiên bản, không tạo ảnh `.png`; người viết PR có thể tự đính kèm ảnh hoặc video;
- đã kiểm:
  - không tràn khung ở 375 px và 1440 px;
  - không lỗi console;
  - đủ tiếng Việt và tiếng Anh;
  - có trạng thái đang tải, rỗng và lỗi;
- cách mở: link preview hoặc lệnh chạy local, tài khoản `@example.test`, dữ liệu cần có.

### Tiêu chí duyệt UX

1. Giải quyết đúng vấn đề của người dùng trong issue hoặc feedback; không thêm thứ không ai yêu cầu.
2. Không mất thông tin người dùng cần để quyết định: giá, hạn, trạng thái, mã đơn… Ví dụ #263: hộp thoại mã check-in thiếu mã đơn nên khách và staff không đối chiếu được.
3. Thông tin quan trọng nhất đứng trước. Nhóm hợp lý. Nhãn, đơn vị, định dạng ngày và tiền giống các màn hình khác.
4. Luồng không dài thêm. Hành động chính dễ thấy. Hành động nguy hiểm (huỷ, xoá) tách riêng và có xác nhận.
5. Dùng component và theme chung; đủ tiếng Việt và tiếng Anh.
6. Dùng được trên điện thoại và bằng bàn phím: thấy focus, Esc đóng hộp thoại.
7. Đổi hành vi (thêm bước, thêm trường bắt buộc) thì SRS và test case được cập nhật, hoặc có issue.

### Ghi kết quả

Tester comment một trong ba kết quả: `UX: Duyệt`, `UX: Duyệt, sửa sau ở #<issue>`, hoặc `UX: Yêu cầu sửa` kèm lý do. Khi duyệt, Tester đổi nhãn `ux-review` thành `ux-approved`.

Agent QA chỉ báo "sẵn sàng merge" khi có kết quả duyệt trên commit hiện tại.

### Phạm vi PR UX

- Một PR cho một màn hình hoặc một luồng, hoặc một nhóm feedback nhỏ.
- Không trộn với thay đổi logic hay backend. Màn hình cần dữ liệu mới từ backend thì PR backend vào trước.
- Đổi bố cục làm hỏng selector e2e thì sửa test trong cùng PR. Assert vẫn phải kiểm đúng yêu cầu cũ.

## 5. Chạy QA và QA report

```powershell
# Từ thư mục gốc repo A, PowerShell
./scripts/qa/qa-pr.ps1 -Pr 262              # phạm vi tự xác định từ file PR đổi
./scripts/qa/qa-pr.ps1 -Pr 262 -Scope All   # mức C: chạy mọi bước
./scripts/qa/qa-pr.ps1 -Pr 262 -Scope Api   # kiểm lại nhanh: DB, dotnet test, Playwright API, không Vite
./scripts/qa/qa-pr.ps1 -Pr 262 -KeepEnv     # giữ backend và Vite để thử tay
./scripts/qa/qa-cleanup.ps1 -Name pr262     # dọn môi trường đã giữ
```

Script không push, không merge, không sửa nhánh PR. Các bước:

1. Tạo worktree tạm từ commit đầu PR và merge `dev` vào đó; dừng nếu có conflict.
2. Xác định phạm vi bằng `-Scope`:
   - `Auto` (mặc định): theo file PR đổi so với `dev`;
   - `All`: `database/`, `backend/`, `frontend/` và e2e đầy đủ;
   - `Database`: chỉ bước 3;
   - `Backend`: chỉ bước 4, trên một DB tạm mới;
   - `BackendDb`: bước 3 và 4;
   - `Api`: bước 3, 4 và Playwright project `api`; không chạy Vite, Chromium.

   `Database`, `Backend`, `BackendDb`, `Api` dùng để kiểm lại nhanh. Cổng chất lượng của từng mức (mục 2) vẫn chạy `Auto` hoặc `All`.
3. `database/`: cài mới, chạy lại lần hai, và nâng cấp từ DB dựng bằng script của `dev`.
4. `backend/`: `dotnet test` gồm LiveSql (bỏ `Quarantine`). Đã chạy bước 3 thì dùng lại DB vừa cài mới và chạy lại lần hai, không dựng DB thứ ba.
5. `frontend/`: `npm ci`, lint, unit test, build.
6. Có `backend/` hoặc `frontend/`: chạy backend (cổng 51393) và Vite (cổng 5181), rồi chạy Playwright project `chromium` và `api` với 4 worker (đổi bằng `-Workers`). Không chụp ảnh, không quay video. Khi Vite vừa khởi động mà chạy nhiều worker (16 worker trên máy 32 luồng), mỗi lần lại có test khác bị timeout. Với 4 worker, hai lần chạy từ Vite nguội đều pass.
7. Dọn môi trường:
   - chỉ dừng process do script tạo (khớp cả PID và thời điểm khởi động);
   - chỉ xoá DB tên `GoBox_QA_<32 hex>`;
   - chỉ gỡ thư mục mà git ghi nhận là worktree của repo.

DB tạm không dùng tiền tố `GoBox_Test_`, vì test LiveSql tự xoá các DB tên đó sau 30 phút. Khi đang giữ môi trường bằng `-KeepEnv`, DB đó có thể bị xoá giữa chừng.

Trước khi chạy, script dọn lần chạy cũ cùng `-Name` nếu còn sót. Biến môi trường script đặt và thư mục hiện tại được trả lại như cũ khi script kết thúc.

Mã thoát:

- `0`: mọi bước tự động pass;
- `1`: có bước fail, hoặc merge `dev` bị conflict;
- `2`: script dừng vì lỗi của chính nó, ví dụ không fetch được PR hay không tạo được worktree. Report ghi `Result: ERROR` kèm lý do.

**Cấu hình backend:** script dựng `appsettings.json` từ `appsettings.example.json` của PR, với `JwtSettings:Secret` và SePay `ApiKey` sinh ngẫu nhiên. Mail trong file mẫu là placeholder, nên ở môi trường Development backend chỉ ghi log mail, không gửi. Script không dùng `appsettings.json` thật của máy.

**Cần có:** git, .NET 8 SDK, Node 22.12+, SQL Server với Windows authentication và `sqlcmd`, trình duyệt Playwright (`npx playwright install chromium`) hoặc biến `PW_CHROMIUM_PATH`.

Test LiveSql mặc định kết nối `Server=localhost` bằng Windows authentication; có thể đổi qua các biến môi trường `LIVESQL_SERVER`, `LIVESQL_USER`, `LIVESQL_PASSWORD` (ví dụ trên CI Linux với SQL Server container). Máy chạy QA ở local cần SQL Server ở `localhost`.

**Biến môi trường tuỳ chọn:**

- `QA_OUT`: thư mục report và log (mặc định `%TEMP%\gobox-qa\<Name>`);
- `QA_APPSETTINGS`: file `appsettings.json` của bạn, dùng thay file mẫu. Mail và thanh toán trong file này được dùng nguyên trạng, nên **không** truyền file có key thật. Script không in nội dung file này.

**QA report:** script ghi `qa-report.md` gồm commit đầu PR, commit `dev`, số commit PR thiếu so với `dev`, phạm vi, và bảng kết quả từng bước. Agent dán nội dung đó vào comment PR và bổ sung:

- các kiểm tra riêng của mức rủi ro: mutation check, thử tay, kiểm DOM màn hình bị đổi;
- số issue của mỗi lỗi tìm thấy;
- những bước đã bỏ qua và lý do.

## 6. PR theo loại nội dung

### PR SRS (`docs/srs/`, `docs/SRS.md`), mức D

- Một PR cho một thay đổi yêu cầu, link issue hoặc quyết định (ví dụ #227).
- **Không trộn với code.** PR code thực hiện thay đổi đó đi riêng và ghi `Implements FR-x-yy`.
- Viết tiếng Anh theo Simplified Technical English.
- Giữ ID FR/BR cũ: không đánh số lại; mục bỏ đi thì đánh dấu deprecated thay vì xoá.
- Cập nhật revision history.
- Mô tả PR có phần trước/sau. Liệt kê test case trong `docs/qa/test-cases/` bị ảnh hưởng: sửa trong cùng PR hoặc mở issue.
- Kiểm nhất quán với `docs/API_CONTRACT.md`, `docs/DB_SCHEMA.md`, `docs/ROLES_AND_PERMISSIONS.md` và các FR liên quan. Tester duyệt nội dung. Thay đổi làm đổi hành vi backend hay frontend thì mời thêm người phụ trách phần đó.

### PR test (xUnit, e2e, API smoke, script QA), mức T

- **Ai cũng chạy được:**
  - một lệnh duy nhất, ghi trong README;
  - không có đường dẫn của riêng một máy (dùng biến môi trường);
  - chỉ dùng tài khoản `@example.test`, không có secret;
  - ghi rõ cần backend hay DB nào, và test chỉ đọc hay có ghi dữ liệu. Test ghi dữ liệu thì tự dọn.
- **Ổn định:** chạy 3 lần liên tiếp đều xanh, ví dụ `npx playwright test <spec> --repeat-each=3`. Không phụ thuộc giờ thật (dùng clock giả như #234). Không chờ bằng `sleep` cố định.
- **Có giá trị:** mutation check, tức là bỏ bản sửa hoặc đổi logic được kiểm thì test phải đỏ. Ghi kết quả vào PR. Tên test hoặc comment ghi FR/BR được kiểm.
- **Lỗi đã biết:** `test.fail` hoặc `[Trait("Category", "Quarantine")]` kèm số issue (ví dụ #249 với #247, #222). Không xoá test, không nới assert.
- PR test không sửa code sản phẩm. Test làm lộ bug thì mở issue riêng.

## 7. Tiêu chí đánh giá PR

### Chặn merge

1. **Phạm vi:**
   - một việc; base là `dev`; có `Fixes #n`;
   - không có file ngoài phạm vi: file nháp, `.playwright-mcp/`, secret.
2. **CI xanh** trên commit đầu PR, và commit đó chứa `dev` mới nhất.
3. **Review độc lập**: không còn lỗi về tính đúng đắn hay bảo mật chưa xử lý (đã sửa, hoặc đã có issue).
4. **QA đúng mức rủi ro**, có QA report: commit, lệnh, số pass/fail. Mọi lỗi tìm thấy đã có issue.
5. **PR có cờ U** có kết quả duyệt UX của Tester trên commit hiện tại.
6. **Không nới test**: không xoá test, không nới assert; `Quarantine` hay `test.fail` phải kèm số issue.
7. **Database:** script chạy được khi cài mới, khi nâng cấp từ `dev`, và chạy lại lần hai không lỗi.
8. **Bảo mật và dữ liệu:**
   - không có secret hay dữ liệu cá nhân thật;
   - quyền đúng theo vai trò và cơ sở (`docs/ROLES_AND_PERMISSIONS.md`).
9. **Tài liệu:** đổi API hoặc hành vi thì cập nhật `docs/API_CONTRACT.md`, `docs/DB_SCHEMA.md`, `docs/ROLES_AND_PERMISSIONS.md` hoặc SRS, hoặc mở issue.

### Nên có

10. Không quá khoảng 400 dòng thay đổi, không tính lockfile và file sinh tự động. Lớn hơn thì tách PR hoặc giải thích lý do.
11. Mô tả có mục "Cách kiểm tra lại" để người khác tái hiện được.

## 8. Vai trò

| Vai trò | Làm | Không làm |
|---|---|---|
| **Tester** (người giữ cổng) | Quyết định merge. Xếp lại mức rủi ro khi bị xếp sai. Duyệt UX. Thử tay PR mức C. Đóng issue sau merge. Ưu tiên issue. Đổi ruleset. Chạy smoke trước demo | Viết code sản phẩm. Bấm chạy lại test cho qua. Merge khi chưa có QA report |
| Tác giả (người hoặc agent) | Viết PR đúng mục 6 và 7. Merge `dev` vào nhánh. Sửa theo review và QA | Tự review hay tự QA PR của mình |
| Agent review | Review độc lập, comment trên PR | Sửa code trong PR của người khác khi không được giao |
| Agent QA | Chạy `qa-pr.ps1` và kiểm tra theo mức rủi ro. Đăng QA report. Mở issue cho lỗi tìm thấy | Merge, Approve, đổi ruleset |

## 9. Giới hạn hiện tại

CI hiện đã chạy:

- cài mới `database/` (`sync-team-db.ps1 -Fresh`), chạy lại lần hai (idempotency) và test LiveSql (`db-check`);
- API smoke `npm run test:api` trên DB tạm `GoBox_QA_*` (`api-smoke`).

CI chưa chạy:

- nâng cấp từ `dev`;
- e2e giao diện (Playwright `chromium`);
- kiểm tra Markdown và link cho PR mức D.

Các phần còn lại dựa vào bước QA (mục 5). Hướng bổ sung tiếp (#265):

- thêm `db-check` và `api-smoke` vào required checks của `dev` sau khi chạy ổn định;
- bổ sung kiểm tra nâng cấp từ `dev`, e2e giao diện và kiểm Markdown/link.
