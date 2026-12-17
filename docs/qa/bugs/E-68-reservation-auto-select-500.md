# E-68 — Đặt chỗ không chọn ô cụ thể trả 500 trên SQL Server

| | |
|---|---|
| Mã | E-68 (xem [ERROR_STATUS](../../ERROR_STATUS.md)) |
| Mức độ (impact) | **Cao**: chức năng đặt chỗ hỏng hoàn toàn với mọi client không gửi `storageUnitId` |
| Ưu tiên (urgency) | P2 trước demo, P1 trước khi nối luồng 5 bước. Luồng `/storage-detail` đang dùng để demo không bị, vì FE gửi `storageUnitId` |
| Phần | BE: `CustomerReservationService.CreateReservationAsync` |
| Tần suất | Luôn luôn, 2/2 lần chạy |
| Tìm thấy | 05/12/2026, phiên 1 của [charter trước demo](https://github.com/ThachTheStone/repo-B3W-update-testing/blob/9111bd767297b387c611ac9d4b1d3f97ff979373/docs/qa/exploratory/2026-12-05-pre-demo-smoke.md) |

## Môi trường

- `dev` tại `e3aa527`, chạy local: `dotnet run --launch-profile http` trên cổng 51283.
- SQL Server local (dịch vụ MSSQLSERVER), DB `SelfStoragePRN222`, dựng bằng `scripts/setup-local.ps1`.
- Tài khoản `customer.one@example.test` (vai trò customer).
- Client: script Python (`urllib`) gọi thẳng API. Không qua FE.

## Các bước tái hiện

1. Dựng DB local bằng `scripts/setup-local.ps1` rồi chạy API.
2. `POST /api/v1/auth/login` với `customer.one@example.test` để lấy access token.
3. Gửi `POST /api/v1/reservations` kèm header `Authorization: Bearer <token>` và body:

   ```json
   {
     "facilityId": 1,
     "unitTypeId": 1,
     "startDate": "2026-12-07",
     "durationMonths": 3,
     "idempotencyKey": "smoke-1"
   }
   ```

   (không có `storageUnitId`)

## Kết quả mong đợi

- `201`, hệ thống tự chọn một ô trống thuộc HCM-TD loại 1. Lúc chạy có 2 ô listed.
- Hoặc `409 Reservation.NoAvailableUnits` nếu hết ô.

## Kết quả thực tế

`500`:

```json
{"success":false,"message":"An internal system error occurred. Please contact support or try again later.","data":null,"errorCode":"System.InternalError"}
```

Đối chứng: cùng request, thêm `"storageUnitId": 1` thì trả `201` (`RSV-20261205-01001`).

## Bằng chứng

- TraceId: `00-90bf5a82dd48b001abdaa621519b6986-9e088e905727ea93-00`.
- Log API (`AppExceptionMiddleware`, `CustomerReservationService`):

  ```
  Microsoft.Data.SqlClient.SqlException (0x80131904): You can only specify the READPAST lock in the READ COMMITTED or REPEATABLE READ isolation levels.
  ```

## Nguyên nhân

Đã đối chiếu log với code; **chưa thử bản sửa**.

- [CustomerReservationService.cs:100-102](../../../backend/SelfStorageSystem.Infrastructure/Services/CustomerReservationService.cs#L100-L102): trên SQL Server, transaction mở bằng `IsolationLevel.Serializable`.
- [CustomerReservationService.cs:692](../../../backend/SelfStorageSystem.Infrastructure/Services/CustomerReservationService.cs#L692): nhánh tự chọn ô dùng `WITH (UPDLOCK, ROWLOCK, READPAST)`. SQL Server không cho `READPAST` chạy ở mức `SERIALIZABLE` (lỗi 650).
- Nhánh có `storageUnitId` không đi qua câu SQL này nên không bị.
- Test hiện có dùng `UseInMemoryDatabase`, không chạy SQL thô, nên CI không bắt được.
- Chỗ tương tự trong `CustomerRentalService.cs:1893` (chuyển ô) chạy trong transaction mặc định (ReadCommitted, dòng 1879) nên không bị.

## Hướng sửa đề xuất (BE quyết)

- **Cách 1:** bỏ `READPAST` khỏi hint, giữ `UPDLOCK, ROWLOCK`. Request đến sau sẽ chờ thay vì bỏ qua ô đang bị khóa.
- **Cách 2:** mở transaction `ReadCommitted` (hoặc `RepeatableRead`) cho nhánh này, giữ `READPAST` để chọn ô khác nhanh.
- Thêm test `LiveSql` cho nhánh không có `storageUnitId`, và một test gửi 2 request song song vào loại kho chỉ còn 1 ô (charter C2).

## Ảnh hưởng

- Luồng đặt kho 5 bước theo [API_CONTRACT.md](../../API_CONTRACT.md) không có bước chọn ô, nên sẽ gặp lỗi này ngay khi nối.
- Mọi client gọi API không gửi `storageUnitId` cũng bị.
- Trên `feat/postgres` chưa kiểm tra. Nhánh đó không dùng `IsSqlServer()`, nên có thể đi đường khác.
