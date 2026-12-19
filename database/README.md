# SQL demo chuẩn GoBox

Khi nâng cấp cơ sở dữ liệu cũ, chạy `Migration_Warehouse_Archive.sql` trước khi chạy backend. Script chỉ thêm cột nullable `archived_at`, chạy lại được và không seed dữ liệu.

### Nâng cấp GoBox_Demo trước khi chạy backend #320

Sao lưu DB và dừng API. Với DB đã tùy chỉnh tài khoản, chạy từ thư mục gốc trên SQL Server local bằng Windows Authentication. Kiểm tra tên máy chủ và DB trước khi chạy.

```powershell
sqlcmd -S localhost -E -C -b -d GoBox_Demo -i database/Migration_Warehouse_Archive.sql
sqlcmd -S localhost -E -C -b -d GoBox_Demo -Q "SELECT DB_NAME(), COL_LENGTH('core.storage_units', 'archived_at')"
```

Chỉ khởi động backend mới khi migration thành công và kết quả là `GoBox_Demo`, `10`. Kiểm tra lại danh sách cơ sở và mặt bằng bằng tài khoản BOM. Thiếu cột này có thể gây lỗi 500 ngay khi đọc ô kho. Nếu preflight của sync-team-db.ps1 từ chối dữ liệu demo, giữ nguyên kiểm tra và dùng migration riêng ở trên. Tránh reset hoặc nạp lại dữ liệu mẫu (#342).

### Cơ sở cũ vượt 24 ô

Khi nhận 409 `Layout.CapacityExceeded`, cả đọc mặt bằng và xóa mềm qua Builder đều bị chặn. Kiểm tra sau khi thêm cột `archived_at`. Ô ẩn vẫn chiếm vị trí.

```sql
SELECT facility_id, COUNT(*) AS live_units
FROM core.storage_units
WHERE archived_at IS NULL
GROUP BY facility_id
HAVING COUNT(*) > 24;
```

1. Dừng ghi tại cơ sở liên quan, sao lưu và phục hồi sang DB thử. Không reset hoặc chạy seed để giảm số ô.
2. Nhờ BOM và người quản trị DB đối chiếu mã, ID, lịch sử và vị trí trong bản xuất bản lẫn bản nháp. Chỉ xem xét ô khả dụng chưa từng phát sinh nghiệp vụ theo FR-4-20. Nếu không đủ ô hợp lệ, giữ dữ liệu và chuyển nhóm nghiệp vụ xử lý giới hạn sức chứa.
3. Yêu cầu bản sửa dữ liệu riêng được duyệt cho cơ sở đó. Trong một giao dịch, kiểm tra lại các điều kiện của `WarehousePlanService.Unused`, lưu trữ ô theo quy tắc `ArchiveAsync`, giải phóng đúng vị trí ở cả hai bản, đổi phiên bản và ghi audit. Không xóa vật lý hoặc chỉ sửa cột `archived_at`.
4. Thử trên bản sao trước khi áp dụng. Kiểm tra lại truy vấn trên, mở Builder, đối chiếu số ô và vị trí với Manager, kiểm tra lịch sử thuê và audit. Khôi phục bản sao lưu nếu đối soát không khớp.

`Migration_Disable_Automatic_Late_Fee.sql` bỏ phí 150% tính cứng trong thủ tục xử lý quá hạn. Phí mặc định là 0 đồng khi không có biểu phí `late_fee` đang áp dụng. Migration không thay đổi hóa đơn cũ.

Bản lưu hợp đồng dùng `Migration_Contract_Snapshots.sql` sau khi có bảng `core.booking_terms`. Script đồng bộ chạy migration này tự động. Không cần cài mới hoặc điền lại dữ liệu lịch sử. Hạn 7 ngày chỉ áp dụng cho hóa đơn thiếu hụt mới.

Dùng cho SQL Server local trên máy demo của nhóm. Chạy PowerShell tại thư mục gốc repo với Windows Authentication và sqlcmd ODBC. Không dùng cho production. Không chia sẻ bản sao lưu, appsettings hay dữ liệu khách thật qua Git.

## Chọn đúng lệnh

- Máy mới dùng `powershell -ExecutionPolicy Bypass -File scripts/setup-local.ps1 -InitializeDatabase`. Lệnh tạo database và cấu hình local nếu còn thiếu. Kiểm tra cấu hình hiện hữu vẫn trỏ đúng server và tên database.
- Máy có đúng bộ GoBox và muốn cập nhật tại chỗ dùng `powershell -ExecutionPolicy Bypass -File scripts/sync-team-db.ps1 -Backup`. Lệnh cập nhật tài khoản thử nghiệm, tên cơ sở, mã V2 cũ, giá và vị trí còn thiếu. Các bước đã commit không tự rollback nếu bước sau lỗi. Lệnh từ chối bộ kho cũ hoặc dư.
- Nếu muốn nạp thêm dữ liệu vận hành mẫu cho các luồng (khách đặt chỗ, hợp đồng đang thuê, quá hạn, lịch trả kho, hoàn tất, ticket, kiểm tra kho, thông báo), thêm cờ `-SeedOperationalFlows` vào `scripts/sync-team-db.ps1`. Trên database demo mới, ngay sau khi chạy `Local_Operational_Flows_Seed.sql` có 11/24 ô trống (2 tại HCM-TD, 9 tại HN-CG), 9 ô đang thuê, 2 ô giữ chỗ và 2 ô bảo trì. Chạy lại trong cùng ngày không nhân đôi các bản ghi mẫu. Script cập nhật trạng thái các ô theo mã cố định, nên dùng database demo riêng để tránh ghi đè trạng thái đang dùng.
- Máy có dữ liệu lệch, ví dụ 121 ô, dùng quy trình đặt lại bên dưới. Pull code không tự chạy SQL.

## Dựng database cho buổi demo

Dùng database riêng `GoBox_Demo`, không dùng `GoBox`. Chạy vào sáng hôm demo, vì seed vận hành tính mọi mốc ngày theo ngày chạy (đơn nhận kho hôm nay, hợp đồng hết hạn sau 4 ngày, ca quá hạn). Dừng API trước.

```powershell
powershell -ExecutionPolicy Bypass -File scripts/build-demo-db.ps1 -DropExisting
```

Script xoá `GoBox_Demo` nếu đã có (tên cố định, không đụng `GoBox`), rồi chạy `sync-team-db.ps1 -DatabaseName GoBox_Demo -Fresh -SeedOperationalFlows`. Không có `-DropExisting` thì script dừng khi `GoBox_Demo` đã tồn tại.

Muốn 4 tài khoản demo nhận email thật trong buổi demo: chép [demo-mailboxes.example.psd1](demo-mailboxes.example.psd1) thành `database/private/demo-mailboxes.psd1` và điền 4 địa chỉ. Thư mục `database/private/` bị git bỏ qua; không commit email thật vì repo public. Khi có file này, script chạy thêm [Local_Demo_Mailboxes.sql](Local_Demo_Mailboxes.sql): `customer.one`, `staff.hcm`, `manager.hcm`, `operations` đổi sang các địa chỉ đó và giữ nguyên dữ liệu mẫu cùng mật khẩu. Không có file thì giữ tài khoản `@example.test`.

Sau đó chạy API trỏ sang `GoBox_Demo` bằng biến môi trường, không sửa `appsettings.json`:

```powershell
$env:ConnectionStrings__DefaultConnection = "Server=localhost;Database=GoBox_Demo;Trusted_Connection=True;TrustServerCertificate=True;MultipleActiveResultSets=True"
dotnet run --project backend/SelfStorageSystem --launch-profile http
```

## Đặt lại máy demo cũ

**Thay toàn bộ database local**, bao gồm tài khoản, đơn, hóa đơn, giao dịch, chứng từ lưu trong DB và sơ đồ cũ. Chỉ thực hiện khi được phép bỏ dữ liệu thử nghiệm trên máy đó. Không ảnh hưởng tệp ngoài SQL Server. Lệnh chỉ áp dụng cho instance mặc định localhost và các tên database demo của nhóm. Không dùng với SQL Express có tên instance riêng.

1. Dừng API và các tác vụ nền. Đóng các kết nối đến database, kể cả tab SSMS. Kiểm tra đúng máy và đủ chỗ cho database mới cùng bản sao lưu.
2. Kiểm tra tên database trên localhost trong SSMS, chọn **một** lệnh tương ứng. Nếu đã có cả hai database, dừng lại và kiểm tra chuỗi kết nối. Không tự xóa database nào. Bản cũ sẽ không được chuyển đè lên một GoBox đã tồn tại.

Máy còn dùng `SelfStoragePRN222`, muốn bỏ toàn bộ dữ liệu demo cũ và chuyển sang `GoBox`:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/reset-team-demo.ps1 -ConfirmReset SelfStoragePRN222
```

Máy đã dùng `GoBox` và cần làm sạch dữ liệu demo:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/reset-team-demo.ps1 -ConfirmReset GoBox
```

3. Script dựng database tạm, kiểm tra bộ demo, chuyển database cũ sang chế độ một người dùng, chạy COPY_ONLY với CHECKSUM và RESTORE VERIFYONLY. Ghi lại đường dẫn `Verified backup`. Script đổi tên hai database rồi mới xóa bản cũ khi ID khớp. File sao lưu vẫn ở thư mục Backup của SQL Server. Không tự ngắt kết nối đang dùng.
4. Script cập nhật tên database cũ trong DefaultConnection của appsettings.json cho kết nối local mặc định. Kiểm tra các cấu hình riêng, biến môi trường `ConnectionStrings__DefaultConnection`, user secrets và script khởi động nếu có. Tất cả phải trỏ đến `GoBox`. Kiểm tra lại trước khi khởi động API. Xóa phiên đăng nhập cũ và đăng nhập lại bằng tài khoản demo. Kiểm tra màn hình thuê kho và sơ đồ của từng cơ sở.

```powershell
sqlcmd -S localhost -E -d GoBox -I -b -W -i database/Verify_Core_Demo.sql
```

Nếu có kết nối trở lại trong lúc dựng bản tạm, script dừng trước khi thay dữ liệu và dọn đúng `GoBoxStage_<guid>` của lần chạy đó. Nếu đổi tên dở dang hoặc không thể dọn, script cảnh báo để kiểm tra thủ công.

Nếu lỗi, dừng API và kiểm tra tên database trong SSMS. Hai thao tác đổi tên không cùng một giao dịch. Không xóa các bản GoBoxStage hoặc GoBoxPrevious khi chưa xác định bản đang dùng. Khi cần phục hồi, dùng Restore Database trong SSMS để mở bản sao lưu dưới tên khác với file dữ liệu riêng, kiểm tra dữ liệu trước khi đổi kết nối. VERIFYONLY không thay thế kiểm thử khôi phục thực tế.

## Chỉ đổi tên và giữ dữ liệu

Nếu cần giữ đơn và giao dịch, **không chạy reset**. Sau khi sao lưu và kiểm tra bản sao, dừng API, đóng kết nối và dùng Rename trong SSMS để đổi SelfStoragePRN222 thành GoBox khi chưa có database GoBox. Chạy `powershell -ExecutionPolicy Bypass -File scripts/setup-local.ps1 -UpdateLegacyConnection` để cập nhật cấu hình local. Thao tác đổi tên giữ nguyên nội dung và tên file vật lý. Danh mục cũ có thể chưa đạt chuẩn 24 ô.

## Dữ liệu chuẩn và kiểm thử

| Hạng mục | Kết quả mong đợi |
|---|---|
| Cơ sở | HCM-TD → Kho Lê Lợi - Chi nhánh Thủ Đức, HN-CG → Kho Ngô Quyền - Chi nhánh Hà Nội |
| Loại | STD và FRZ, mỗi loại có S, M, L. ID mới từ 9 đến 14 |
| Mã ô | Gobox1 hoặc Gobox2, dấu gạch nối, thêm COLD- cho kho đông lạnh, A/B/C tương ứng S/M/L, số 1 hoặc 2 |
| Sơ đồ | 12 ô niêm yết mỗi cơ sở tại F1-ZA. Manager và Customer dùng sơ đồ minh họa 3 hàng × 4 ô theo mã ô rồi ID. Tọa độ 2 hàng × 6 cột trong `unit_map_positions` được giữ để tương thích API cũ. Xem [SRS FR-5-04](../docs/SRS.md). |
| Giá demo | 2.000 / 2.500 / 3.000 đồng mỗi tháng. Cọc bằng một tháng, phí đặt chỗ 1.000 đồng |
| Danh mục | 6 nhóm phụ phí, giá nền 100 đồng/m², 9 tài khoản demo, CHAOMUNG và CHIENTHANG |
| Lịch sử | Cài mới và reset không mang theo ô lưu trữ cũ, hợp đồng hoặc giao dịch cá nhân |

Mỗi cơ sở có **2 ô cho từng loại và kích thước**. Ví dụ tại Kho Lê Lợi - Chi nhánh Thủ Đức (`HCM-TD`), mã loại nội bộ `STD-S` là Kho thường Nhỏ, gồm `Gobox1-A1` và `Gobox1-A2`. Nếu cả hai ô đã được giữ hoặc thuê trong cùng thời gian, hãy chọn ngày khác, hủy đơn thử còn được phép hủy hoặc chờ hết hạn giữ chỗ. Chỉ đặt lại máy demo theo hướng dẫn trên khi có thể bỏ toàn bộ dữ liệu cũ.

`scripts/sync-team-db.ps1` quy định thứ tự cài. CleanInstall chỉ khởi tạo nền. Migration_Storage_Model_V2 khai báo loại kho, Local_Storage_Model_V2_Seed tạo ô và bản đồ, Local_Demo_Pricing đặt giá. Không chạy riêng Demo_Catalog_Seed hoặc dùng API --seed. Bộ danh mục cũ chỉ dành cho LiveSql trong backend/SelfStorageSystem.Tests/LegacyCatalogFixture.sql.

Chạy `powershell -ExecutionPolicy Bypass -File scripts/test-core-demo.ps1` để thử cài mới, chuyển mã V2, chặn đồng bộ nhầm 121 ô, reset có sao lưu và chạy lại. Bài kiểm thử dùng database riêng `GoBox_Test_<guid>` trên localhost và xóa database thử khi hoàn tất.

### Dọn bản sao lưu kiểm thử

Mỗi lần reset thành công trong bài test để lại một file `GoBox_Test_<guid>_before_reset_<guid>.bak`. Ghi lại dòng `Verified backup` trong kết quả chạy. Có thể tra thư mục bằng truy vấn chỉ đọc sau trên localhost.

```sql
SELECT SERVERPROPERTY('InstanceDefaultBackupPath') AS BackupFolder;
```

Sau khi test đạt và không cần phục hồi, đối chiếu **đúng đường dẫn và cả hai GUID** với log rồi xóa riêng file QA đó bằng File Explorer trên máy SQL Server. Nếu thiếu quyền, nhờ quản trị viên máy dọn đúng file. Không xóa theo ký tự đại diện hoặc theo ngày. Giữ các bản sao lưu `GoBox_before_reset_…` và `SelfStoragePRN222_before_reset_…` của máy demo.
