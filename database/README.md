# SQL demo chuẩn GoBox

Dùng cho SQL Server local trên máy demo của nhóm. Chạy PowerShell tại thư mục gốc repo với Windows Authentication và sqlcmd ODBC. Không dùng cho production. Không chia sẻ bản sao lưu, appsettings hay dữ liệu khách thật qua Git.

## Chọn đúng lệnh

- Máy mới dùng `powershell -ExecutionPolicy Bypass -File scripts/setup-local.ps1 -InitializeDatabase`. Lệnh tạo database và cấu hình local nếu còn thiếu. Kiểm tra cấu hình hiện hữu vẫn trỏ đúng server và tên database.
- Máy có đúng bộ GoBox và muốn cập nhật tại chỗ dùng `powershell -ExecutionPolicy Bypass -File scripts/sync-team-db.ps1 -Backup`. Lệnh cập nhật tài khoản thử nghiệm, tên cơ sở, mã V2 cũ, giá và vị trí còn thiếu. Các bước đã commit không tự rollback nếu bước sau lỗi. Lệnh từ chối bộ kho cũ hoặc dư.
- Máy có dữ liệu lệch, ví dụ 121 ô, dùng quy trình đặt lại bên dưới. Pull code không tự chạy SQL.

## Đặt lại máy demo cũ

**Thay toàn bộ database local**, bao gồm tài khoản, đơn, hóa đơn, giao dịch, chứng từ lưu trong DB và sơ đồ cũ. Chỉ thực hiện khi được phép bỏ dữ liệu thử nghiệm trên máy đó. Không ảnh hưởng tệp ngoài SQL Server. Lệnh chỉ áp dụng cho instance mặc định localhost và tên SelfStoragePRN222 của nhóm. Không dùng với SQL Express có tên instance riêng.

1. Dừng API và các tác vụ nền. Đóng các kết nối đến database, kể cả tab SSMS. Kiểm tra đúng máy và đủ chỗ cho database mới cùng bản sao lưu.
2. Chạy lệnh sau trên chính máy cần đặt lại.

```powershell
powershell -ExecutionPolicy Bypass -File scripts/reset-team-demo.ps1 -ConfirmReset SelfStoragePRN222
```

3. Script dựng database tạm, kiểm tra bộ demo, chuyển database cũ sang chế độ một người dùng, chạy COPY_ONLY với CHECKSUM và RESTORE VERIFYONLY. Ghi lại đường dẫn `Verified backup`. Script đổi tên hai database rồi mới xóa bản cũ khi ID khớp. File sao lưu vẫn ở thư mục Backup của SQL Server. Không tự ngắt kết nối đang dùng.
4. Kiểm tra lại trước khi khởi động API. Xóa phiên đăng nhập cũ và đăng nhập lại bằng tài khoản demo. Kiểm tra màn hình thuê kho và sơ đồ của từng cơ sở.

```powershell
sqlcmd -S localhost -E -d SelfStoragePRN222 -I -b -W -i database/Verify_Core_Demo.sql
```

Nếu lỗi, dừng API và kiểm tra tên database trong SSMS. Hai thao tác đổi tên không cùng một giao dịch. Không xóa các bản GoBoxStage hoặc GoBoxPrevious khi chưa xác định bản đang dùng. Khi cần phục hồi, dùng Restore Database trong SSMS để mở bản sao lưu dưới tên khác với file dữ liệu riêng, kiểm tra dữ liệu trước khi đổi kết nối. VERIFYONLY không thay thế kiểm thử khôi phục thực tế.

## Dữ liệu chuẩn và kiểm thử

| Hạng mục | Kết quả mong đợi |
|---|---|
| Cơ sở | HCM-TD → Gobox 1, HN-CG → Gobox 2 |
| Loại | STD và FRZ, mỗi loại có S, M, L. ID mới từ 9 đến 14 |
| Mã ô | Gobox1 hoặc Gobox2, dấu gạch nối, thêm COLD- cho kho đông lạnh, A/B/C tương ứng S/M/L, số 1 hoặc 2 |
| Sơ đồ | 12 ô mỗi cơ sở tại F1-ZA. Hai hàng thường và đông lạnh, 6 cột theo lưới Manager. Đây là vị trí mô phỏng |
| Giá demo | 2.000 / 2.500 / 3.000 đồng mỗi tháng. Cọc bằng một tháng, phí đặt chỗ 1.000 đồng |
| Danh mục | 6 nhóm phụ phí, giá nền 100 đồng/m², 9 tài khoản demo, CHAOMUNG và CHIENTHANG |
| Lịch sử | Cài mới và reset không mang theo ô lưu trữ cũ, hợp đồng hoặc giao dịch cá nhân |

`scripts/sync-team-db.ps1` quy định thứ tự cài. CleanInstall chỉ khởi tạo nền. Migration_Storage_Model_V2 khai báo loại kho, Local_Storage_Model_V2_Seed tạo ô và bản đồ, Local_Demo_Pricing đặt giá. Không chạy riêng Demo_Catalog_Seed hoặc dùng API --seed. Bộ danh mục cũ chỉ dành cho LiveSql trong backend/SelfStorageSystem.Tests/LegacyCatalogFixture.sql.

Chạy `powershell -ExecutionPolicy Bypass -File scripts/test-core-demo.ps1` để thử cài mới, chuyển mã V2, chặn đồng bộ nhầm 121 ô, reset có sao lưu và chạy lại. Bài kiểm thử dùng DB GoBoxCoreQA riêng, xóa DB thử khi hoàn tất và để lại file sao lưu QA.
