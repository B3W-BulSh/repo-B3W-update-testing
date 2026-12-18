# Tài liệu dự án GoBox

Mục lục duy nhất của tài liệu. Tìm dòng mô tả điều cần biết, rồi mở file ở cột bên phải. Quy trình làm việc nằm ở thư mục gốc: [AGENTS.md](../AGENTS.md) (checklist mỗi phiên), [WORKFLOW.md](../WORKFLOW.md), [SOUL.md](../SOUL.md).

## Hệ thống làm gì

| Cần biết | Mở |
|---|---|
| Yêu cầu chức năng, phi chức năng, quy tắc nghiệp vụ | [SRS.md](SRS.md) |
| Thứ tự và tiêu chí nghiệm thu BR-01 → BR-07 | [BUSINESS_RULES_ROADMAP.md](BUSINESS_RULES_ROADMAP.md) |
| Quyết định nghiệp vụ D1–D16 (06/12) | [srs/brainstorm/2026-12-06-demo-prd-design.md](srs/brainstorm/2026-12-06-demo-prd-design.md) |
| Kỳ thuê, bảo hiểm hàng hoá, cách tính tiền đặt kho | [BOOKING_TERMS_AND_COVERAGE.md](BOOKING_TERMS_AND_COVERAGE.md) |
| Trang thanh toán và trả kho của khách | [CUSTOMER_BILLING_OVERVIEW.md](CUSTOMER_BILLING_OVERVIEW.md) |
| Bộ tài liệu nộp (Word) theo mẫu SWP391 FA25: 01 Business Rules, 04 NFR, 05 Architecture, 06 Data Model, 07 API, 08 OpenAPI (YAML), 10 SRS; sinh từ markdown, SQL và code | [deliverables/](deliverables/) (sinh lại: `python scripts/docs/build_docx.py`; kiểm tra còn khớp nguồn: `--check`; xuất lại OpenAPI: `python scripts/docs/export_openapi.py`) |

## Xây dựng thế nào

| Cần biết | Mở |
|---|---|
| API: endpoint, request, response | [API_CONTRACT.md](API_CONTRACT.md) |
| Bảng và cột database | [DB_SCHEMA.md](DB_SCHEMA.md) |
| Vai trò nào được làm gì | [ROLES_AND_PERMISSIONS.md](ROLES_AND_PERMISSIONS.md) |
| Chuẩn giao diện | [design/HOME_CORE.md](design/HOME_CORE.md) |
| Sơ đồ kiến trúc tương tác | [architecture/interactive/architecture.md](architecture/interactive/architecture.md) |
| Database local: cài mới, đồng bộ, seed, đặt lại | [database/README.md](../database/README.md) |
| Chạy frontend, biến môi trường | [frontend/README.md](../frontend/README.md) |
| Tách site công khai và app (`/home`, `app.`) | [frontend/PORTALS.md](../frontend/PORTALS.md) |

## Kiểm thử

| Cần biết | Mở |
|---|---|
| Tài khoản test, smoke test tay | [qa/TESTING.md](qa/TESTING.md) |
| Cổng chất lượng PR, script `qa-pr.ps1` | [qa/pr-quality-gate.md](qa/pr-quality-gate.md) |
| E2E Playwright | [frontend/e2e/README.md](../frontend/e2e/README.md) |
| Kịch bản demo 5 vai trò, câu hỏi hội đồng | [qa/demo-script-5-roles.md](qa/demo-script-5-roles.md) |
| Demo chuyển khoản thật với giảng viên | [qa/real-payment-demo.md](qa/real-payment-demo.md) |
| Test case theo luồng (Flow 0–8, 112 TC) | [qa/test-cases/README.md](qa/test-cases/README.md) |
| Test case chi tiết (Excel) | [qa/test-cases/SelfStorage_Test_Case_Detailed.xlsx](qa/test-cases/SelfStorage_Test_Case_Detailed.xlsx) |

## Lưu trữ

| Cần biết | Mở |
|---|---|
| Lỗi trước 05/12/2026 (lưu trữ, không thêm mục mới) | [ERROR_STATUS.md](ERROR_STATUS.md) |
| Lỗi và task hiện tại | [GitHub Issues](https://github.com/ThachTheStone/repo-B3W-update-testing/issues) |

## Quy tắc

- Mỗi chủ đề một file. Sửa ở file đó, không tạo bản sao.
- Thêm file tài liệu mới thì thêm một dòng vào mục lục này trong cùng PR.
- Đổi API, schema hay phân quyền: cập nhật `API_CONTRACT.md`, `DB_SCHEMA.md` hoặc `ROLES_AND_PERMISSIONS.md` trong cùng PR, hoặc mở issue.
- Không tạo file báo cáo, ghi chú QA hay kế hoạch theo ngày hoặc theo PR; kết quả ghi vào PR hoặc issue ([WORKFLOW.md](../WORKFLOW.md) mục 10).

## Đường dẫn cũ (đổi ngày 18/12/2026)

| Trước | Nay |
|---|---|
| `docs/upstream/API_CONTRACT.md`, `DB_SCHEMA.md`, `ROLES_AND_PERMISSIONS.md` | `docs/API_CONTRACT.md`, `docs/DB_SCHEMA.md`, `docs/ROLES_AND_PERMISSIONS.md` |
| `docs/TESTING.md` | `docs/qa/TESTING.md` |
| `docs/ROADMAP.md` (đổi ngày 18/12/2026) | `docs/BUSINESS_RULES_ROADMAP.md` |
| `docs/DEPLOY_PLAN.md`, `docs/SUPABASE_MIGRATION_PLAN.md` | Đã xoá ngày 18/12/2026: nhóm không deploy, chỉ chạy local với SQL Server. Xem lại tại commit `9b2c7eb` |
| `docs/API_CONTRACT.md` (bản nháp 05/12 cho luồng đặt kho), `docs/TECH_STACK_ASSESSMENT.md`, `docs/BASELINE_VERIFICATION.md`, `docs/reports/`, `docs/plans/`, `frontend/docs/`, ghi chú trong `docs/qa/` | Đã xoá. Xem lại trong lịch sử git tại commit `9111bd7` |
