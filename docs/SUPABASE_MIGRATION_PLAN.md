# Kế hoạch chuyển database từ SQL Server sang Supabase (PostgreSQL)

| Mục | Giá trị |
|---|---|
| Trạng thái | Đề xuất — chưa thực hiện |
| Ngày lập | 02/12/2026 |
| Phạm vi | Backend (`backend/`), scripts (`database/`, `scripts/`), CI, tài liệu. Frontend gần như không phải sửa (chỉ rà chỗ hiển thị ảnh ở giai đoạn 8). |
| Ước lượng | khoảng **15–22 ngày công** (1 người): database 13–19 + lưu trữ ảnh 2–3. Chi tiết ở [mục 4](#4-các-giai-đoạn) |

---

## 1. Mục tiêu và nguyên tắc

- Chuyển database của backend từ SQL Server sang **PostgreSQL do Supabase host**. Backend vẫn chạy trên Render; nghiệp vụ, API và frontend giữ nguyên.
- Chuyển ảnh upload từ ổ đĩa server sang **Supabase Storage** để chuẩn bị deploy lên cloud (giai đoạn 8 trong [mục 4](#4-các-giai-đoạn)).
- Dùng Supabase cho **Database và Storage**. Không dùng Supabase Auth và Realtime: backend đã tự làm JWT/OTP/Google login và SignalR.
- Frontend **không** gọi Supabase trực tiếp; mọi thao tác vẫn đi qua API backend. Khoá `service_role` chỉ nằm ở backend.
- Làm trên nhánh riêng `feat/postgres`. Nhánh `main` vẫn chạy SQL Server cho đến khi Postgres qua hết kiểm thử ([mục 6](#6-tiêu-chí-hoàn-thành)).
- Không chạy song song 2 provider trong cùng một bản code. Chi phí giữ cả hai (153 CHECK, 35 trigger viết 2 lần) lớn hơn lợi ích.

## 2. Hiện trạng: những gì đang phụ thuộc SQL Server

Kết quả rà soát code ngày 02/12/2026:

| Hạng mục | Số lượng | Vị trí |
|---|---|---|
| Provider EF Core `UseSqlServer` | 2 | `Infrastructure/Extensions/DependencyInjection.cs`, `Persistence/SelfStorageDbContextFactory.cs` |
| Script tạo DB (T-SQL) | 2.756 dòng | `database/GoBox_SQLServer_CleanInstall.sql` (+ script migration, script tài khoản test) |
| Trigger nghiệp vụ | **35** | trong script trên: chống trùng lịch (`trg_unit_allocation_no_overlap`…), kiểm tra phạm vi cơ sở (`*_validate_scope`), chuyển trạng thái (`trg_*_status_transition`), tự tính tổng hoá đơn (`trg_invoice_lines_refresh_totals`, `trg_payments_refresh_invoices`) |
| Mã lỗi tự định nghĩa `THROW 5xxxx` | 46 mã | trong các trigger |
| Stored procedure | 3 | `sp_expire_reservation_holds`, `sp_generate_renewal_invoices_and_reminders`, `sp_process_overdue_accounts` — **không được gọi từ C#** |
| Sequence đánh số | 5 | `reservation_code_seq`, `agreement_no_seq`, `invoice_no_seq`, `ticket_no_seq`, `work_order_no_seq` |
| Truy vấn lấy sequence (`NEXT VALUE FOR`) | 2 | `Domain/Constants/CommonConstants.cs:22-23`, dùng ở `CustomerReservationService.cs:864, 891` |
| SQL thô có khoá dòng (`UPDLOCK`, `ROWLOCK`, `READPAST`, `TOP 1`) | 6 | `CustomerReservationService.cs:647, 690`, `CustomerRentalService.cs:1893`, `FacilityStaffService.CheckInV1.cs:223`, `PricingEngine.cs:156` |
| Transaction `Serializable` | 1 | `CustomerReservationService.cs:101` (đặt kho — BR-RSV-03) |
| `HasCheckConstraint` | 153 | `Infrastructure/Persistence/Configurations/**` (cú pháp `[cột]`, `ISJSON(...)` ×10) |
| `HasFilter` (unique index có điều kiện) | 75 | như trên (cú pháp `([cột] IS NOT NULL)`) |
| `HasDefaultValueSql("(sysutcdatetime())")` | 70 | như trên |
| `HasComputedColumnSql` | 3 | thành tiền dòng hoá đơn, diện tích, thể tích kho |
| Bắt lỗi theo mã SQL Server (`SqlException.Number` 2601, 2627, 547, 51003, 51005, 51022) | 2 chỗ | `BusinessOperationsService.cs:443, 448` |
| `DateTimeOffset` tạo với offset +07:00 | 27 chỗ | rải rác trong Services (đa số so sánh trong bộ nhớ, cần rà) |
| Unit test | 28 file | dùng **EF InMemory** → không phát hiện được lỗi riêng của Postgres |

**Lưu trữ ảnh (liên quan giai đoạn 8):**

| Hạng mục | Hiện trạng | Vấn đề khi deploy |
|---|---|---|
| Nơi lưu | `MediaService` ghi file vào ổ đĩa server: `wwwroot/uploads/media/{yyyy/MM/dd}/{guid}.ext` | Nhiều nền tảng cloud xoá ổ đĩa khi deploy/khởi động lại; chạy ≥ 2 server thì ảnh không dùng chung được. |
| API upload | `POST /api/v1/media/upload`, `upload-multiple` (`[Authorize]`, ảnh ≤ 10 MB, chỉ jpg/png/webp/gif/bmp) | Giữ nguyên được. |
| URL lưu trong DB | **URL tuyệt đối** gồm cả host, ví dụ `http://localhost:51283/uploads/media/...` (`MediaService.BuildAbsoluteUrl`) | Đổi domain/host là toàn bộ ảnh cũ hỏng link. |
| Cách phục vụ ảnh | `app.UseStaticFiles()` — **ai có URL cũng xem được, không cần đăng nhập** | Ảnh đồ khách gửi, ảnh ticket, ảnh bằng chứng hư hỏng bị lộ nếu lộ link (NFR-10). |
| Dữ liệu dùng ảnh | `StorageUnit.ImageUrl`, `StoredItem.PhotoUrl`, `InspectionItem.PhotoUrl`, `TicketAttachment.ObjectUrl`, danh sách `PhotoUrls` / `EvidenceUrls` (bàn giao, đề xuất phí) | Cần chuyển sang lưu "khoá file" thay vì URL. |
| Ảnh CCCD | **Không lưu ảnh**, chỉ lưu `DocumentFingerprint` | Không phải xử lý. |

Điểm thuận lợi: code dùng `DateTimeOffset.UtcNow` (181 chỗ, không có `DateTimeOffset.Now`), tên bảng/cột đã là `snake_case`, schema `core` / `api` / `auth_private` dùng được nguyên trên Postgres.

## 3. Quyết định cần chốt trước khi bắt đầu

| # | Câu hỏi | Đề xuất |
|---|---|---|
| D1 | Giảng viên có chấp nhận đổi SQL Server → PostgreSQL không? (SRS §2.4 đang ghi SQL Server) | Hỏi trước. Nếu không, dừng kế hoạch. |
| D2 | Tạo database bằng gì: script SQL viết tay hay EF Core migration? | **EF Core migration** (một migration schema + một migration chứa trigger/function). Bỏ script `CleanInstall` cho Postgres. |
| D3 | Dữ liệu hiện có trong `GoBox` có cần giữ không? | Chỉ là dữ liệu test → **không chuyển**, tạo DB mới bằng `DbSeeder` + script tài khoản test. |
| D4 | Region Supabase | `Southeast Asia (Singapore)` — gần Việt Nam nhất. |
| D5 | Gói Supabase | Free cho dev/demo. Kiểm tra giới hạn hiện tại (dung lượng, tạm dừng khi không hoạt động) trên trang Pricing trước khi chốt. |
| D6 | Có giữ khả năng chạy SQL Server không? | Không. Sau khi chuyển xong, gắn tag `last-sqlserver` trên `main` để có thể quay lại. |
| D7 | Ảnh nào được xem công khai? | Chỉ **ảnh kho** (`StorageUnit.ImageUrl`, hiện ở trang catalog) để ở bucket công khai. Ảnh đồ gửi, ticket, kiểm tra, bàn giao, bằng chứng để ở bucket **riêng tư**, chỉ xem qua link ký tạm thời. |
| D8 | Làm giai đoạn 8 trước hay sau khi chuyển database? | Độc lập với database — làm được ngay cả khi còn SQL Server. Đề xuất làm **sau** giai đoạn 7, trước lần deploy đầu tiên. |

## 4. Các giai đoạn

### Giai đoạn 0 — Chuẩn bị (0,5 ngày)
- [ ] Chốt D1–D6.
- [ ] Gắn tag `last-sqlserver` trên `main`, tạo nhánh `feat/postgres`.
- [ ] Tạo project Supabase (region Singapore). Lưu mật khẩu DB vào trình quản lý mật khẩu của nhóm, **không** commit.
- [ ] Cài PostgreSQL local (hoặc Docker `postgres:16`) để dev không phụ thuộc mạng.
- [ ] Bảo mật Supabase: không thêm schema `core`/`api`/`auth_private` vào **Data API → Exposed schemas**, hoặc tắt hẳn Data API; không dùng `anon`/`service_role` key ở đâu cả. Tạo một role riêng cho ứng dụng thay vì dùng `postgres`.

### Giai đoạn 1 — Đổi provider EF Core (1 ngày)
- [ ] Gỡ `Microsoft.EntityFrameworkCore.SqlServer`, thêm `Npgsql.EntityFrameworkCore.PostgreSQL` bản 8.0.x (khớp EF Core 8).
- [ ] `UseSqlServer(...)` → `UseNpgsql(...)` ở 2 chỗ; giữ `UseQuerySplittingBehavior(SplitQuery)`; thêm `EnableRetryOnFailure()` vì DB ở xa.
- [ ] Connection string mẫu trong `appsettings.example.json`:
  ```
  Host=localhost;Port=5432;Database=self_storage;Username=app_user;Password=CHANGE_ME
  ```
  Supabase dùng **Session pooler** (cổng 5432, hỗ trợ IPv4), thêm `SSL Mode=Require`. Không dùng Transaction pooler (cổng 6543) vì xung đột với prepared statement của Npgsql.
- [ ] Sửa `scripts/setup-local.ps1` để sinh connection string Postgres.

### Giai đoạn 2 — Chuyển cấu hình schema trong EF (3–4 ngày)
Sửa các đoạn SQL nhúng trong `Persistence/Configurations/**`:

| Từ (SQL Server) | Sang (PostgreSQL) | Số chỗ |
|---|---|---|
| `HasDefaultValueSql("(sysutcdatetime())")` | `HasDefaultValueSql("now()")` | 70 |
| `[ten_cot]` trong CHECK / filter | `ten_cot` (bỏ ngoặc vuông) | 153 + 75 |
| `ISJSON([details]) = 1` | Đổi cột sang kiểu `jsonb` và **bỏ** CHECK (jsonb tự kiểm tra) | 10 |
| `LEN(x)`, `= 1` cho bit, `N'...'` | `length(x)`, `= true`, `'...'` | rà theo từng CHECK |
| `CONVERT([numeric](14,2), round(a*b,(2)))` | `HasComputedColumnSql("round(quantity * unit_price, 2)", stored: true)` | 3 |
| Kiểu `nvarchar(max)`, `datetimeoffset`, `bit` | `text`, `timestamptz`, `boolean` (Npgsql tự map khi bỏ `HasColumnType` riêng của SQL Server) | rà |
| Sequence trong script | `modelBuilder.HasSequence<long>("reservation_code_seq", "core").StartsAt(1001)` (×5) | 5 |

- [ ] Xoá migration cũ `20261117111419_InitialCleanBaseline` và snapshot, tạo lại: `dotnet ef migrations add InitialPostgres`.
- [ ] Cách làm nhanh: viết script tìm-thay cho các mẫu lặp (ngoặc vuông, `sysutcdatetime`), rồi rà tay phần còn lại. Mỗi lần sửa chạy `dotnet ef migrations script` và áp vào Postgres local để bắt lỗi cú pháp sớm.

### Giai đoạn 3 — Chuyển trigger và stored procedure (4–6 ngày) — **phần rủi ro nhất**
- [ ] Viết lại **35 trigger** thành hàm PL/pgSQL + `CREATE TRIGGER`, đặt trong migration thứ hai `AddBusinessTriggers` (dùng `migrationBuilder.Sql(...)`).
  - Trigger SQL Server chạy **một lần cho cả lệnh** (bảng `inserted`/`deleted`); trên Postgres viết dạng `FOR EACH ROW` (dùng `NEW`/`OLD`) cho đơn giản, trừ trigger tính tổng có thể dùng `FOR EACH STATEMENT` + transition table.
  - Trigger chống trùng lịch (`*_no_overlap`): cân nhắc thay bằng **exclusion constraint** của Postgres (`EXCLUDE USING gist (unit_id WITH =, tstzrange(start, end) WITH &&)`, cần extension `btree_gist`) — chắc chắn hơn trigger khi có nhiều request cùng lúc.
- [ ] Ánh xạ 46 mã lỗi `THROW 5xxxx`: dùng `RAISE EXCEPTION ... USING ERRCODE = 'SS001'` (mã SQLSTATE tự đặt, 5 ký tự) và giữ bảng đối chiếu mã cũ → mã mới trong một file hằng số.
- [ ] Sửa `BusinessOperationsService.cs:443, 448`: `SqlException.Number` → `PostgresException.SqlState`
  (2601/2627 → `23505` unique_violation; 547 → `23503` FK / `23514` check; 51003/51005/51022 → mã mới).
- [ ] 3 stored procedure không được gọi từ C# (việc này do background job làm) → xác nhận lại rồi **bỏ**, không chuyển.
- [ ] Viết test cho từng nhóm trigger (xem giai đoạn 6).

### Giai đoạn 4 — SQL thô, khoá dòng, sequence (1–2 ngày)

| Chỗ | SQL Server | PostgreSQL |
|---|---|---|
| `CustomerRentalService.cs:1893`, `CustomerReservationService.cs:690` | `SELECT TOP 1 * FROM [core].[storage_units] WITH (UPDLOCK, ROWLOCK, READPAST) WHERE ...` | `SELECT * FROM core.storage_units WHERE ... LIMIT 1 FOR UPDATE SKIP LOCKED` |
| `CustomerReservationService.cs:647`, `FacilityStaffService.CheckInV1.cs:223` | `WITH (UPDLOCK, ROWLOCK) WHERE id = ...` | `... WHERE id = ... FOR UPDATE` |
| `PricingEngine.cs:156` | `... WITH (UPDLOCK, ROWLOCK) WHERE code = {..} AND is_active = 1` | `... WHERE code = {..} AND is_active = true FOR UPDATE` |
| `CommonConstants.cs:22-23` | `SELECT NEXT VALUE FOR core.x_seq` | `SELECT nextval('core.x_seq')` |
| `CustomerReservationService.cs:101` | `IsolationLevel.Serializable` | Giữ, nhưng Postgres sẽ **huỷ** giao dịch xung đột với lỗi `40001` → bọc bằng execution strategy để tự thử lại, hoặc bỏ Serializable và dựa vào `FOR UPDATE` + exclusion constraint. |

Lưu ý: `FromSqlInterpolated` với `FOR UPDATE` không được kết hợp thêm `Include`/`OrderBy` sinh subquery — giữ truy vấn khoá ở dạng đơn giản như hiện tại.

### Giai đoạn 5 — Thời gian và so sánh chuỗi (1 ngày)
- [ ] **Múi giờ:** Npgsql chỉ cho ghi `DateTimeOffset` có offset 0 vào `timestamptz`; offset +07:00 sẽ báo lỗi. Thêm một value converter chung cho mọi thuộc tính `DateTimeOffset` (`v => v.ToUniversalTime()`) trong `OnModelCreating`, rồi rà 27 chỗ dùng `TimeSpan.FromHours(7)` để chắc chắn chúng chỉ dùng tính toán trong bộ nhớ.
- [ ] **Hoa/thường:** SQL Server mặc định không phân biệt hoa thường, Postgres thì có. Ảnh hưởng tới:
  - email đăng nhập / đăng ký (`AdminManagementService.cs:270`…) → đảm bảo luôn lưu và so sánh email đã `ToLowerInvariant()`, hoặc đổi cột `email` sang kiểu `citext`;
  - các ô tìm kiếm dùng `.Contains(kw)` (audit log, ticket…) → đổi sang `EF.Functions.ILike(x, $"%{kw}%")`.
- [ ] `DateOnly`/`TimeOnly`, `decimal(18,2)` → Npgsql hỗ trợ sẵn (`date`, `time`, `numeric`).

### Giai đoạn 6 — Kiểm thử (2–3 ngày)
- [ ] Thêm project/bộ test tích hợp chạy trên **PostgreSQL thật** (Testcontainers `PostgreSqlContainer` hoặc service container trong CI). Unit test InMemory hiện có vẫn giữ.
- [ ] Bắt buộc có test cho:
  - 2 request đặt cùng một kho cuối cùng → đúng 1 thành công (BR-RSV-03, NFR-02);
  - webhook SePay gửi 2 lần → chỉ 1 payment (BR-FIN-05);
  - trigger chuyển trạng thái chặn bước sai (unit, reservation, agreement, invoice);
  - trigger tính tổng hoá đơn sau khi thêm dòng / thanh toán;
  - sequence sinh mã liên tục, không trùng.
- [ ] Chạy toàn bộ `dotnet test`, rồi test tay Flow 1–7 theo [TESTING.md](TESTING.md) với 6 tài khoản test.
- [ ] Cập nhật `.github/workflows/backend-ci.yml`: thêm service `postgres:16` cho test tích hợp.

### Giai đoạn 7 — Dữ liệu, tài liệu, triển khai (1 ngày)
- [ ] Viết lại `database/Local_Test_Accounts.sql` cho Postgres (hoặc đưa vào `DbSeeder`). Xoá/lưu trữ các script `.sql` của SQL Server vào `database/sqlserver-legacy/`.
- [ ] `dotnet ef database update` lên Supabase → chạy seeder → đăng nhập thử 6 tài khoản.
- [ ] Cập nhật `README.md` (yêu cầu cài đặt, lệnh chạy), `docs/SRS.md` §2.3–2.4 và §8, `scripts/setup-local.ps1`.
- [ ] Mở PR `feat/postgres` → `main`, review, merge khi đạt [mục 6](#6-tiêu-chí-hoàn-thành).

### Giai đoạn 8 — Chuyển ảnh sang Supabase Storage (2–3 ngày)
Làm trên nhánh riêng `feat/object-storage`. Không phụ thuộc vào database đang là SQL Server hay Postgres.

**8.1. Tạo bucket (Supabase Dashboard → Storage)**
- [ ] `unit-images` — **public**, cho ảnh kho trên catalog.
- [ ] `private-media` — **private**, cho mọi ảnh còn lại.
- [ ] Đặt giới hạn bucket khớp với `MediaSettings`: ≤ 10 MB, chỉ `image/jpeg, png, webp, gif, bmp`.
- [ ] Không tạo policy cho `anon`/`authenticated`: chỉ backend (khoá `service_role`) được đọc/ghi.

**8.2. Tách lớp lưu trữ trong backend**
- [ ] Thêm interface `IFileStorage` (Application) với các hàm: `UploadAsync(bucket, key, stream, contentType)`, `GetUrlAsync(bucket, key)` (trả URL công khai hoặc link ký), `DeleteAsync(bucket, key)`.
- [ ] Hai cài đặt (Infrastructure), chọn bằng cấu hình `Storage:Provider`:
  - `LocalFileStorage` — giữ cách ghi `wwwroot/uploads` hiện tại, dùng khi dev local, không cần mạng;
  - `SupabaseFileStorage` — gọi Supabase Storage qua **giao thức S3** (thư viện `AWSSDK.S3`, endpoint `https://<project-ref>.supabase.co/storage/v1/s3`). Dùng giao thức S3 để sau này đổi sang AWS S3 / Cloudflare R2 chỉ cần đổi cấu hình.
- [ ] `MediaService` gọi `IFileStorage` thay vì `FileStream` trực tiếp; giữ nguyên kiểm tra kích thước, đuôi file, content type.
- [ ] Cấu hình mới trong `appsettings.example.json` (giá trị thật để ở biến môi trường / user-secrets, **không** commit):
  ```json
  "Storage": {
    "Provider": "Local",
    "Supabase": { "ServiceUrl": "", "Region": "", "AccessKeyId": "", "SecretAccessKey": "",
                  "PublicBucket": "unit-images", "PrivateBucket": "private-media", "SignedUrlMinutes": 15 }
  }
  ```

**8.3. Lưu "khoá file" thay vì URL**
- [ ] DB chỉ lưu khoá, ví dụ `private-media/2026/12/02/<guid>.jpg`, không lưu host.
- [ ] API khi trả dữ liệu (DTO) mới đổi khoá → URL: ảnh public → URL công khai; ảnh private → link ký hạn 15 phút, chỉ sinh sau khi đã kiểm tra quyền xem (đúng khách, đúng cơ sở).
- [ ] Endpoint upload trả về cả `key` lẫn `url`. Frontend gửi lại `key` khi lưu (ví dụ khi khai báo đồ gửi, tạo ticket); backend **chỉ chấp nhận khoá do chính nó cấp**, từ chối URL tuỳ ý từ bên ngoài.
- [ ] Ảnh private không còn phục vụ qua `UseStaticFiles`.
- [ ] Các cột cần đổi ý nghĩa (URL → khoá): `StorageUnit.ImageUrl`, `StoredItem.PhotoUrl`, `InspectionItem.PhotoUrl`, `TicketAttachment.ObjectUrl`, các danh sách `PhotoUrls` / `EvidenceUrls`. Có thể giữ tên cột để đỡ phải đổi schema, hoặc đổi tên thành `*_key` trong cùng migration Postgres.

**8.4. Frontend**
- [ ] Rà `frontend/src/api/mediaService.js` và `frontend/src/services/api/mediaApi.js`: gửi `key` thay vì `url` khi lưu.
- [ ] Ảnh private dùng link ký có hạn → nếu trang mở lâu (> 15 phút), tải lại dữ liệu để lấy link mới.

**8.5. Dữ liệu ảnh cũ**
- [ ] Ảnh hiện có chỉ là ảnh test → mặc định **không chuyển**.
- [ ] Nếu cần giữ: viết lệnh một lần duyệt `wwwroot/uploads/media`, upload lên bucket tương ứng, cập nhật cột thành khoá.

**8.6. Kiểm thử**
- [ ] Upload ảnh → file có trong bucket, DB lưu khoá, API trả URL dùng được.
- [ ] Khách A không lấy được link ảnh đồ gửi / ticket của khách B (403/404).
- [ ] Link ký hết hạn sau 15 phút; ảnh kho trên catalog xem được khi chưa đăng nhập.
- [ ] Gửi URL lạ (không phải khoá do backend cấp) khi lưu → bị từ chối.
- [ ] `Storage:Provider = Local` vẫn chạy bình thường khi dev offline.

### Tổng ước lượng

| Giai đoạn | Ngày công |
|---|---|
| 0. Chuẩn bị | 0,5 |
| 1. Đổi provider | 1 |
| 2. Cấu hình schema | 3–4 |
| 3. Trigger, procedure, mã lỗi | 4–6 |
| 4. SQL thô, khoá, sequence | 1–2 |
| 5. Thời gian, chuỗi | 1 |
| 6. Kiểm thử | 2–3 |
| 7. Dữ liệu, tài liệu, triển khai | 1 |
| 8. Ảnh sang Supabase Storage | 2–3 |
| **Tổng** | **≈ 15–22** |

Giai đoạn 2 và 3 có thể chia cho 2 người làm song song sau khi giai đoạn 1 xong. Giai đoạn 8 không phụ thuộc giai đoạn 1–7, có thể giao cho người thứ ba làm song song.

## 5. Rủi ro

| Rủi ro | Mức | Cách giảm |
|---|---|---|
| Trigger viết lại sai → mất kiểm tra nghiệp vụ (đặt trùng kho, sai tổng hoá đơn) mà không ai biết | Cao | Test tích hợp cho từng nhóm trigger trước khi merge; ưu tiên exclusion constraint cho chống trùng lịch. |
| Unit test InMemory vẫn xanh dù Postgres lỗi | Cao | Bắt buộc test tích hợp trên Postgres thật trong CI. |
| Lỗi `DateTimeOffset` offset ≠ 0 khi ghi | Trung bình | Value converter UTC chung + test ghi/đọc. |
| Tìm kiếm/đăng nhập phân biệt hoa thường | Trung bình | `citext` cho email, `ILike` cho tìm kiếm. |
| Giao dịch Serializable bị huỷ (`40001`) khi đông người | Trung bình | Retry qua execution strategy hoặc chuyển sang `FOR UPDATE`. |
| Độ trễ mạng tới Supabase làm API chậm hơn local | Thấp–Trung bình | Region Singapore; giữ `SplitQuery`; đo lại NFR-01. |
| Gói Free tạm dừng / hết dung lượng khi demo | Thấp | Kiểm tra giới hạn trước buổi demo; job nền chạy mỗi 30 giây nên DB luôn có hoạt động. |
| Lộ dữ liệu qua Data API của Supabase | Thấp nếu làm đúng giai đoạn 0 | Không expose schema, không dùng anon key, role riêng cho app. |
| Lộ khoá `service_role` / S3 secret (toàn quyền với Storage và DB) | Cao nếu xảy ra | Chỉ để ở biến môi trường của server; không đưa vào frontend, không commit; đổi khoá ngay nếu nghi lộ. |
| Ảnh riêng tư bị xem không cần quyền | Trung bình | Bucket private + link ký ngắn hạn, chỉ sinh sau khi kiểm tra quyền; bỏ phục vụ ảnh private qua static files. |
| Lưu URL thay vì khoá → hỏng link khi đổi domain/nhà cung cấp | Trung bình | DB chỉ lưu khoá, URL sinh lúc trả về (giai đoạn 8.3). |
| Vượt dung lượng Storage của gói Free | Thấp | Giới hạn 10 MB/ảnh như hiện tại; cân nhắc nén/resize ảnh trước khi upload. |

## 6. Tiêu chí hoàn thành
- [ ] `dotnet build` 0 lỗi; `dotnet test` (unit + tích hợp Postgres) đều PASS trong CI.
- [ ] 5 test bắt buộc ở giai đoạn 6 PASS.
- [ ] Test tay Flow 1–7 PASS với 6 tài khoản test, kết quả ghi vào `TESTING.md`.
- [ ] Không còn chuỗi `UPDLOCK`, `NEXT VALUE FOR`, `sysutcdatetime`, `SqlException`, `[core].` trong `backend/` (kiểm bằng `grep`).
- [ ] README, SRS, `setup-local.ps1` đã cập nhật; không có secret trong Git.
- [ ] Giai đoạn 8: 5 kiểm thử ở mục 8.6 PASS; không còn URL tuyệt đối (`http://localhost...`) trong các cột ảnh; `MediaService` không còn ghi file trực tiếp khi `Storage:Provider = Supabase`.

## 7. Phương án quay lại
- `main` giữ SQL Server cho đến khi PR được merge; tag `last-sqlserver` đánh dấu bản cuối dùng SQL Server.
- Nếu sau khi merge phát hiện lỗi nghiêm trọng: `git revert` PR, chạy lại `setup-local.ps1` với SQL Server — database SQL Server local không bị đụng tới trong suốt quá trình chuyển.
- Lưu trữ ảnh: đặt `Storage:Provider = Local` là quay về ghi ổ đĩa như cũ, không cần sửa code.
