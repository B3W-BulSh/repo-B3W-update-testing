# Thanh toán thật khi demo (SePay, 5.000–10.000 đ)

Cập nhật 12/12/2026. Tài liệu này dành cho thành viên nhóm và AI agent làm việc với luồng thanh toán.

## 1. Yêu cầu của giảng viên

Khi demo, thầy yêu cầu **chuyển khoản thật** qua QR, số tiền nhỏ: **5.000 đ hoặc 10.000 đ**. Hệ thống phải tự xác nhận thanh toán qua webhook SePay, không dùng nút giả lập.

Quyết định này thay đổi D4 trong [docs/srs/brainstorm/2026-12-06-demo-prd-design.md](../srs/brainstorm/2026-12-06-demo-prd-design.md). D4 cũ cho phép demo bằng nút giả lập.

- Nút "Giả lập SePay (Dev)" vẫn còn, nhưng **chỉ dùng cho test tự động** (E2E Playwright) và test local. Nút chỉ hiện khi frontend chạy `npm run dev` và backend ở môi trường Development. Không dùng nút này khi demo cho thầy.
- **Chỉ người chuyển tiền.** AI agent không quét QR, không chuyển tiền, không nhập thông tin đăng nhập ngân hàng hay mã OTP. Agent chỉ chuẩn bị dữ liệu, cấu hình và kiểm tra kết quả sau khi người chuyển xong.

## 2. Hệ thống xử lý chuyển khoản thế nào (code hiện tại trên `dev`)

| Bước | Hành vi | Vị trí |
|---|---|---|
| Tạo QR | Ảnh QR dựng từ `PaymentSettings:VietQr` (BankCode, AccountNo, AccountName). Nội dung chuyển khoản là `DH<invoiceId>` (`PaymentSettings:SePay:InvoicePrefix`, mặc định `DH`) | `CustomerPaymentService.cs`, `frontend/src/constants/sepayConfig.js` |
| Nhận webhook | `POST /api/v1/webhooks/sepay`. Header `X-Api-Key: <key>` hoặc `Authorization: Apikey <key>`, so với `PaymentSettings:SePay:ApiKey` | `WebhooksV1Controller.cs` |
| Chưa cấu hình ApiKey | Trả `503` | như trên |
| Sai ApiKey | Trả `401` | như trên |
| Ghép hóa đơn | Tìm `DH<số>` trong nội dung chuyển khoản trước; sau đó mới tới mã `INV-…`, `RSV-…` | `CustomerPaymentService.MatchInvoiceAsync` |
| Chuyển **ít hơn** số còn nợ | Hóa đơn sang `partially_paid`, đơn giữ chỗ **không** được xác nhận | `CustomerPaymentService.cs` (đoạn "Partial Payment") |
| Chuyển **nhiều hơn** | Tạo refund `REFUND-OVERPAY-…` cho phần dư | như trên |
| Chuyển sau khi hết 15 phút giữ chỗ | Tạo refund `REFUND-LATE-…`, hoặc đánh dấu cần đối soát | như trên |

## 3. Việc phải làm trước khi demo

**Kiểm tra theo máy chạy backend.** Nhóm dự kiến demo trên máy Thạch. Cấu hình SePay trong `appsettings.json` là cấu hình riêng từng máy, không commit file này hoặc API key. Khi đổi máy, cấu hình lại tài khoản nhận tiền, API key và URL webhook theo tunnel của máy đó, rồi diễn tập theo mục 3.4. Lỗi 401 ở test tự động cần kiểm tra cả header xác thực của request và khóa trong môi trường test. Kết quả này chưa xác định được tình trạng webhook trên máy demo.

### 3.1. Số tiền của đơn phải đúng bằng số tiền chuyển

Đơn đầu tiên gồm: tiền thuê tháng đầu + tiền cọc + phí đặt chỗ. Với seed local hiện tại (`database/Local_Storage_Model_V2_Seed.sql`), kho thường nhỏ (`STD-S`) là 100.000 + 100.000 + 50.000 = **250.000 đ**.

Nếu chuyển 5.000 đ cho đơn 250.000 đ, đơn chỉ được ghi nhận thanh toán một phần và **không được xác nhận**.

**Đã chốt (12/12): số tiền demo là 5.000 đ.** Tổng lần đầu phải đúng 5.000 đ. Đề xuất: thuê 2.000 + cọc 2.000 + phí đặt chỗ 1.000. Khi không nhập cọc, hệ thống lấy cọc bằng tiền thuê tháng (`BusinessOperationsService.cs`, `UpsertRateAsync`).

Điều kiện để tổng đúng 5.000 đ (theo `CustomerCatalogService.cs`, phần tính báo giá):
- Thời hạn 1 tháng, không dùng mã khuyến mại.
- Không có quy tắc phí loại `tax`/`vat_tax` đang hoạt động cho cơ sở đó (DB local 12/12: không có). Nếu có, thuế cộng thêm vào tiền thuê và phí đặt chỗ, tổng sẽ khác 5.000 đ.
- `price_ranges` của loại kho phải cho phép 2.000 đ/tháng. DB local hiện có mức tối thiểu từ 100.000 đ trở lên cho mọi loại kho.

**Chưa chốt (nhóm quyết định):**
- Đổi giá của một loại kho có sẵn, hay thêm một loại kho riêng cho demo.
- Đổi giá trên DB local của máy chạy demo (nhóm không có staging hay production).

Sau khi đổi giá, mở trang báo giá và kiểm tra nút "Thanh toán …" hiện đúng số tiền định chuyển trước khi quét QR.

### 3.2. SePay phải theo dõi đúng tài khoản nhận tiền

- Tài khoản ngân hàng trong `PaymentSettings:VietQr` phải là tài khoản **đã liên kết với SePay**. Nếu QR trỏ tới một tài khoản mà SePay không theo dõi, tiền vẫn tới nơi nhưng hệ thống không bao giờ nhận được webhook.
- Webhook trên SePay trỏ tới `https://<backend>/api/v1/webhooks/sepay`, cùng API key với `PaymentSettings:SePay:ApiKey`.
- Số tài khoản, tên chủ tài khoản và API key thật chỉ đặt trong `appsettings.json` trên máy, user secrets hoặc biến môi trường của máy chạy demo. **Không** ghi vào repo, issue hay PR (repo đang public).

### 3.3. Backend phải truy cập được từ Internet

Nhóm không deploy (quyết định 18/12/2026): demo chạy trên một máy local. SePay gọi webhook từ Internet, nên `localhost` không nhận được; phải mở **tunnel** từ Internet vào backend trên máy demo.

1. Chạy backend trên máy demo (`dotnet run --project backend/SelfStorageSystem --launch-profile http`, cổng `51283`).
2. Mở tunnel tới cổng đó, ví dụ `cloudflared tunnel --url http://localhost:51283` (Cloudflare Tunnel) hoặc `ngrok http 51283`. Lệnh in ra một URL `https://…`.
3. Trên SePay, đặt URL webhook là `https://<url-tunnel>/api/v1/webhooks/sepay`, cùng API key với `PaymentSettings:SePay:ApiKey`.
4. Nếu `appsettings.json` trên máy có `AllowedHosts` khác `*`, thêm host của tunnel, nếu không backend trả 400.

- URL tunnel thường đổi mỗi lần chạy lại tunnel. Mỗi lần đổi phải cập nhật URL webhook trên SePay, rồi diễn tập lại (mục 3.4). Không tắt tunnel hay ngủ máy giữa diễn tập và buổi demo.
- Tunnel mở cả API của máy ra Internet. Chỉ bật trong lúc diễn tập và demo, dùng tài khoản `@example.test`, tắt ngay sau đó.
- Agent không chạy tunnel, không đổi cấu hình SePay; người trong nhóm làm.

### 3.4. Diễn tập trước buổi demo

1. Đặt một đơn với giá demo. Ghi lại mã đơn và `invoiceId`.
2. Người trong nhóm quét QR và chuyển đúng số tiền, giữ nguyên nội dung `DH<invoiceId>`.
3. Sau khi SePay gửi webhook, trang QR chuyển sang "Đã ghi nhận thanh toán" (trang tự kiểm tra trạng thái mỗi 5 giây và khi có sự kiện SignalR). Đơn sang `confirmed`, hóa đơn sang `paid`.
4. Nếu không chuyển: xem log backend có request `POST /api/v1/webhooks/sepay` không. Có request mà trả 401 hoặc 503 thì kiểm tra API key. Không có request nào thì kiểm tra URL webhook trên SePay và tài khoản đã liên kết.

## 4. Hoàn tiền bằng tiền thật

Hoàn cọc, hoàn tiền khi hủy đơn và hoàn tiền chuyển dư đều là chuyển khoản **thủ công**: Quản lý cơ sở chuyển bằng app ngân hàng, rồi nhập mã giao dịch và chứng từ trên trang duyệt hoàn tiền. Hệ thống không tự chuyển tiền ra.

## 5. Rủi ro đang mở

- **Ghép sai hóa đơn khi nội dung không có `DH<số>`:** code trên `dev` vẫn còn đoạn so khớp chuỗi con hai chiều cho mã `INV-…` và `RSV-…` (`MatchInvoiceAsync`). Tiền thật có thể bị ghi nhận vào hóa đơn của khách khác. PR #10 sửa lỗi này nhưng đang xung đột với `dev`.
- **Khóa chống xử lý trùng không ổn định:** khi SePay không gửi `Id` và `ReferenceCode`, khóa dựa trên `string.GetHashCode()`, giá trị này đổi sau mỗi lần khởi động lại backend. Cũng được sửa trong PR #10.
- **Số tài khoản cá nhân mặc định trong frontend:** `frontend/src/constants/sepayConfig.js` có tài khoản mặc định khi thiếu biến môi trường (#107). Đơn thật (`isLiveOrder`) không dùng giá trị này, nhưng nên bỏ trước khi demo.
- PR #108 và #111 đề xuất bỏ hẳn nút giả lập. Nếu bỏ thì E2E Flow 1 không chạy được, vì E2E cần nút này để xác nhận thanh toán. Nhóm cần chốt: giữ nút chỉ ở Development (như hiện tại) hay bỏ hẳn và viết lại E2E.
