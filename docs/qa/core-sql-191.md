# Hồi quy reset GoBox demo – PR #191

Ngày 14/12/2026, chạy `powershell -ExecutionPolicy Bypass -File scripts/test-core-demo.ps1` trên SQL Server localhost với database QA riêng. [Nhận xét của tester](https://github.com/ThachTheStone/repo-B3W-update-testing/pull/191#pullrequestreview-6327439987) là nguồn của bốn tiêu chí dưới đây.

| Mã | Tiêu chí nghiệm thu | Bằng chứng |
|---|---|---|
| QA191-01 | Mỗi cơ sở có hai ô cho mỗi loại và kích thước, mỗi ô có một vị trí | Đạt qua Verify_Core_Demo.sql, 24 ô và 24 vị trí. README giải thích trường hợp hết ô. |
| QA191-02 | Kết nối trở lại sau khi dựng bản tạm phải chặn reset và dọn đúng bản tạm | Đạt. Mở kết nối SQL thật khi nhận thông báo xác minh stage. Kiểm tra lỗi 51002, bản cũ còn 121 ô và DB_ID của stage trả về NULL. |
| QA191-03 | Phân biệt bản sao QA và bản sao demo | Đạt qua kiểm tra đường dẫn Verified backup và hướng dẫn dọn trong README. Giữ file .bak, chưa thử xóa bằng tài khoản hạn chế quyền. |
| QA191-04 | Tên database QA trong README khớp script | Đạt. GoBox_Test_<guid> được tạo riêng và không còn sau khi kết thúc. |

[BR-RSV-03 trong SRS](../SRS.md) quy định tránh phân bổ trùng thời gian trên cùng một ô. Số lượng hai ô là cấu hình demo. Bài này kiểm tra danh mục, không tạo hai đơn thật hoặc thay đổi nghiệp vụ đặt kho.

Cài mới, chuyển mã V2, từ chối đồng bộ 121 ô, reset sau khi đóng kết nối, xác minh sao lưu, chạy đồng bộ lần nữa và DBCC CHECKCONSTRAINTS đều hoàn tất. Không còn database stage hay previous của lần thử. Database GoBox đang dùng không bị reset.

Cần thử tay trên môi trường cô lập nếu kiểm tra mất kết nối giữa hai lần đổi tên. Khi chưa khôi phục được tên gốc, giữ các database liên quan để phục hồi theo [README](../../database/README.md). Lỗi dọn database của fixture LiveSql được theo dõi riêng trong [#194](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/194).
