# E-69 — Seed local thiếu giá cho phần lớn loại kho, các màn hình demo trống

| | |
|---|---|
| Mã | E-69 (xem [ERROR_STATUS](../../ERROR_STATUS.md)) |
| Mức độ (impact) | Trung bình: không hỏng code, nhưng demo dễ chọn trúng lựa chọn báo lỗi hoặc trang trống |
| Ưu tiên (urgency) | P1 trước demo 08/12 (cần trước code freeze 12:00 ngày 07/12) |
| Phần | Dữ liệu: `database/GoBox_SQLServer_CleanInstall.sql` (seed), kịch bản demo |
| Tần suất | Luôn luôn trên DB dựng bằng `scripts/setup-local.ps1` |
| Tìm thấy | 05/12/2026, phiên 1 của [charter trước demo](https://github.com/ThachTheStone/repo-B3W-update-testing/blob/9111bd767297b387c611ac9d4b1d3f97ff979373/docs/qa/exploratory/2026-12-05-pre-demo-smoke.md) |

## Môi trường

- `dev` tại `e3aa527`.
- SQL Server local, DB `SelfStoragePRN222` dựng ngày 01/12 bằng `setup-local.ps1`.
- Tài khoản `customer.one`, `manager.hcm`, `administrator` (`@example.test`).

## Các bước tái hiện

1. Dựng DB bằng `setup-local.ps1`, chạy API.
2. `GET /api/v1/unit-types`: trả 8 loại kho. `GET /api/v1/facilities`: trả 2 cơ sở (HN-CG, HCM-TD).
3. Đăng nhập customer rồi gửi `POST /api/v1/pricing/quote` với `facilityId=2, unitTypeId=5, durationMonths=3`.
4. Đăng nhập manager và admin, mở danh sách promotion, phí, customer, refund, audit log.

## Kết quả mong đợi

- Mọi loại kho đang hiển thị cho customer đều báo giá được, hoặc loại chưa có giá thì bị ẩn.
- Mỗi màn hình trong kịch bản demo có ít nhất một dòng dữ liệu để trình bày.

## Kết quả thực tế

- Bước 3 trả `404 Reservation.NoPublishedRate`.
- `core.facility_rates` chỉ có 5 dòng: HCM-TD loại 1, 2, 3 và HN-CG loại 1, 2. 11/16 cặp cơ sở × loại kho không có giá.
- Ô listed: HCM-TD loại 1 (2 ô), loại 2 (1), loại 3 (1); HN-CG loại 1 (1), loại 2 (1). Các loại 4–8 không có ô nào.
- Các danh sách đều trống (`totalCount: 0`):
  - manager: promotion, phí, customer, refund;
  - staff: ticket, task, move-out;
  - admin: audit log; tổng quan doanh thu bằng 0.

## Bằng chứng

- Truy vấn chỉ đọc trên DB local: `SELECT facility_id, unit_type_id, monthly_rate FROM core.facility_rates` và đếm `core.storage_units` theo cặp cơ sở × loại kho.
- Output smoke test ghi trong phiên 1 của charter.

## Hướng sửa đề xuất

- **Cách 1 (khuyến nghị trước demo):** viết `database/Demo_Seed.sql`, chỉ chạy trên local, gồm:
  - giá và 2–3 ô cho mỗi loại kho sẽ hiển thị;
  - 1 promotion còn hạn;
  - 1 hợp đồng đang thuê của `customer.two`;
  - 1 ticket.

  Gọi script từ `setup-local.ps1` bằng một cờ riêng.
- **Cách 2:** FE ẩn loại kho chưa có giá. API đã có thông tin này qua báo giá; cần BE thêm cờ ở `GET /unit-types` hoặc lọc theo cơ sở.
- Trong `DEMO_SCRIPT.md`, chỉ dùng các cặp có giá cho tới khi có seed.

## Ghi chú

Đây là thiếu dữ liệu, chưa phải lỗi logic: trả 404 khi chưa có giá là hợp lý. Tuy vậy, câu hỏi "có nên hiện loại kho chưa có giá cho customer không" cần nhóm chốt, và nên đưa vào `KNOWN_ISSUES_AND_QUESTIONS.md`.
