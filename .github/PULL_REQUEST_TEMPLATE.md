## Mô tả

<!-- Thay đổi gì và vì sao. Mỗi issue một dòng "Fixes #<số>". Quy trình: docs/qa/pr-quality-gate.md -->

Fixes #

## Phân loại

Mức rủi ro (PR chạm nhiều loại thì chọn mức cao nhất):

- [ ] D: chỉ tài liệu, SRS
- [ ] T: chỉ test, e2e, script QA
- [ ] A: frontend
- [ ] B: backend, không đổi schema
- [ ] C: `database/`, thanh toán, check-in, auth, phân quyền, tiền

- [ ] **U: có thay đổi UI/UX** (bố cục, thứ tự hay cách hiển thị dữ liệu, nhãn, số bước, điều hướng). Mở PR ở dạng Draft, điền "Phiếu UX", chờ Tester duyệt UX rồi mới chuyển sang Ready for review.

## Bằng chứng tự kiểm

<!-- Lệnh đã chạy, kết quả (số pass/fail), trên commit nào. Ví dụ: npm test 148/148, dotnet test 715/715. -->

## Cách kiểm tra lại

<!-- Tài khoản @example.test, màn hình hoặc API, dữ liệu cần có, các bước. -->

## Phiếu UX (chỉ khi có cờ U)

- Vai trò và màn hình (route):
- Issue hoặc feedback gốc:
- Trước → sau (trường thêm, bỏ, đổi chỗ, đổi nhãn):
- [ ] Không tràn khung ở 375 px và 1440 px
- [ ] Không lỗi console
- [ ] Đủ tiếng Việt và tiếng Anh
- [ ] Có trạng thái đang tải, rỗng, lỗi

## Checklist

- [ ] Một việc, base là `dev`, đã merge `dev` mới nhất vào nhánh
- [ ] Không commit secret (`appsettings.json`, `.env*`), không dữ liệu cá nhân thật
- [ ] Không xoá test, không nới assert; `Quarantine` hoặc `test.fail` có số issue
- [ ] Đổi API hoặc hành vi: đã cập nhật `docs/API_CONTRACT.md`, `docs/DB_SCHEMA.md`, `docs/ROLES_AND_PERMISSIONS.md` hoặc SRS, hoặc đã mở issue
- [ ] Đã chạy kiểm tra theo `AGENTS.md` mục 3 và ghi số pass/fail ở "Bằng chứng tự kiểm"
- [ ] Đổi `database/`: chạy được khi cài mới, khi nâng cấp, và chạy lại lần hai không lỗi; script mới đã thêm vào danh sách trong `scripts/sync-team-db.ps1`
- [ ] Không thêm file báo cáo, ghi chú QA hay kế hoạch theo ngày hoặc theo PR (kết quả ghi vào PR này)
