# Self Storage System (GoBox): Kiến trúc & Luồng xử lý

Sơ đồ tương tác: mở [architecture.html](architecture.html) trong trình duyệt (bấm đúp file, hoặc kéo vào Chrome/Edge). File này là bản chữ của cùng nội dung.

- **Nguồn:** nhánh `dev` tại commit `bf76670` (`fix(transfer): clamp new allocation start date to agreement start date (#216) (#218)`), bổ sung từ `4a12c96`: `#168`/`#176` (CORS ngoài Development), `#190`/`#196` (SMTP placeholder guard), `#191` (Core SQL chuẩn hóa 24 ô), `#192`/`#204` (sửa UI đặt kho & ổn định E2E), `#199`/`#203` (lưu giờ đến dự kiến qua `core.appointments`), `#200` (đại tu cổng Staff), `#208` (đại tu cổng Manager & bản đồ kho), `#177`/`#183` (duyệt FM & audit chi hoàn cọc tiền mặt), `#212` (validate ticket Manager), `#216`/`#218` (clamp ngày chuyển ô).
- **Lý do thiết kế lại bố cục:** Giữ nguyên bố cục 3 tầng lệch cột (Row 1 dịch vụ ngoài `8%`, Row 2 luồng chính `web → api → db` `38%`, Row 3 realtime/background `70%`), tách khoảng `web ↔ api` (36%) và `api ↔ db` (40%) để mọi dashline tách bạch, 0 đường cắt chéo.

## Thành phần

| Thành phần | Công nghệ | Local |
|---|---|---|
| Web app (5 vai trò) | React + Vite (`Customer`, `Staff`, `FM`, `BOM`, `Admin`) | `:5174` |
| Web API | ASP.NET Core 8, JWT Bearer, CORS (`CorsOriginPolicy`), FluentValidation | `:51283` |
| SignalR hub | `/hubs/notifications`, cùng tiến trình API | qua API |
| Tác vụ nền | 3 `HostedService`: `ReservationHoldExpiryWorker`, `TransferExpiryWorker`, `StorageLifecycleBackgroundService` | cùng tiến trình API |
| Database | EF Core | SQL Server (24 ô chuẩn, 35 trigger) |
| Google Identity | Google Sign-In, kiểm tra ID token | `accounts.google.com` |
| SMTP mail | MailKit, gửi OTP và thông báo (chặn placeholder `#190`) | MailKit |
| SePay + Ngân hàng | VietQR + webhook `POST /api/v1/webhooks/sepay` | `POST /api/v1/webhooks/sepay`, SePay gọi vào qua tunnel HTTPS ([real-payment-demo.md](../../qa/real-payment-demo.md) mục 3.3) |

## Môi trường chạy

Chỉ chạy local: SQL Server, `localhost`, nhánh `dev`. Từ 18/12/2026 nhóm không deploy; kế hoạch Render, Vercel, Supabase đã dừng.

## Bằng chứng (commit `bf76670`)

| Thành phần | File:dòng |
|---|---|
| `web` | `frontend/src/config/appConfig.js:7-9`, `frontend/src/api/apiClient.js:6-24`, `frontend/vite.config.js:43` |
| `api` | `backend/SelfStorageSystem/Program.cs:170-310`, `backend/SelfStorageSystem/Services/CorsOriginPolicy.cs:13-40`, `backend/SelfStorageSystem/Properties/launchSettings.json:9` |
| `hub` | `backend/SelfStorageSystem/Program.cs:309`, `backend/SelfStorageSystem/Services/RealtimeNotifier.cs:9-82` |
| `jobs` | `backend/SelfStorageSystem.Infrastructure/Extensions/DependencyInjection.cs:72-74` |
| `db` | `backend/SelfStorageSystem.Infrastructure/Extensions/DependencyInjection.cs:24` |
| `google` | `frontend/src/pages/AuthScene.jsx:86-99`, `backend/SelfStorageSystem.Infrastructure/Services/GoogleAuthService.cs:97-104` |
| `smtp` | `backend/SelfStorageSystem.Infrastructure/Services/EmailService.cs:100-185` |
| `sepay` | `backend/SelfStorageSystem/Controllers/WebhooksV1Controller.cs:14-46`, `backend/SelfStorageSystem.Infrastructure/Common/VietQrUrlBuilder.cs:7-14` |

## Giả định

- **Bước 4 của luồng `book_pay` (`web → sepay`, đánh dấu `assumed`):** do khách hàng quét QR và chuyển khoản thật trên ứng dụng ngân hàng (demo 5.000 đ), không có code tự động hóa bước ngân hàng trong repo.

## Changes (so với bản `4a12c96`)

- **Metadata & Nguồn:** cập nhật `SOURCE.commit` `4a12c96 → bf76670`; cập nhật `src` cho `api` (`CorsOriginPolicy.cs`), `smtp` (`EmailService.cs:100-185`), `hub` (`Program.cs:309`), `db` (`EF Core · 24 ô · 35 trigger`).
- **`login` & `register`:** bổ sung chính sách CORS ngoài Development (`#168`) ở bước cấp JWT và placeholder guard SMTP (`#190`/`#196`) ở bước gửi OTP.
- **`book_pay` (Flow 1):** bổ sung trường `arrivalTime` (`09:00` mặc định, clamp theo giờ mở cửa), tạo `core.appointments` (`check_in` / `scheduled`) khi giữ chỗ và chuyển `confirmed` khi webhook SePay khớp thanh toán (`#199`/`#203`).
- **`checkin_moveout` (Flow 2–3):** cập nhật giao diện điều phối Manager + bản đồ 2D (`#208`), cổng Staff mới + bảng Nhận kho 7 cột đọc `expectedArrivalTime` (`#200`), hoàn tất `core.appointments` khi check-in (`#203`), bắt buộc FM duyệt & lưu audit `RefundCounterCashPayout` + ảnh biên nhận khi chi hoàn cọc tiền mặt (`#177`/`#183`), và clamp ngày phân bổ khi chuyển ô (`#216`/`#218`).
- **`jobs`:** bổ sung bước hủy `core.appointments` sang `cancelled` khi `ReservationHoldExpiryWorker` hủy đơn giữ chỗ quá 15 phút (`#203`).

## Kiểm tra đã chạy

- `node .claude/skills/architecture-diagram/references/spec.js lint docs/architecture/interactive/architecture.html`: **lint OK** (exit `0`, `0` error, `0` warning).
- `spec.js diff --level=3` (so với `4a12c96`) và `spec.js export --mermaid --level=3`: chạy thành công.

### Đăng nhập (POST /api/v1/auth/login) (Local (dev))

5 vai trò (Customer, Staff, FM, BOM, Admin) dùng chung cơ chế JWT; mỗi request kiểm tra lại trạng thái tài khoản, nên tài khoản bị khóa bị từ chối ngay cả khi JWT cũ chưa hết hạn (FR-8-06, `Program.cs` `OnTokenValidated`).

```mermaid
sequenceDiagram
  participant n_web as Web app (5 vai trò)
  participant n_api as Web API
  participant n_db as SQL Server
  autonumber 1
  n_web->>n_api: Gửi email và mật khẩu — POST /api/v1/auth/login
  n_api->>n_db: Kiểm tra user, BCrypt và ghi LoginHistory — AuthService.LoginAsync
  n_db->>n_api: Trả về hồ sơ, vai trò và cơ sở — rows
  n_api->>n_web: Cấp JWT và điều hướng portal — 200 OK
```

### Đăng ký + OTP email (POST /api/v1/auth/register) (Local (dev))

OTP gửi qua MailKit SMTP; có cơ chế chống spam khi bấm gửi lại mã.

```mermaid
sequenceDiagram
  participant n_web as Web app (5 vai trò)
  participant n_api as Web API
  participant n_db as SQL Server
  participant n_smtp as SMTP mail
  autonumber 1
  n_web->>n_api: Gửi form đăng ký tài khoản Customer — POST /api/v1/auth/register
  n_api->>n_db: Lưu tài khoản chờ kích hoạt và mã OTP — EF Core
  n_api->>n_smtp: Gửi email chứa mã OTP qua MailKit — SMTP
  n_web->>n_api: Khách nhập mã OTP để xác thực — POST /api/v1/auth/verify-otp
  n_api->>n_web: Kích hoạt tài khoản và trả JWT — 200 OK
```

### Đăng nhập Google (POST /api/v1/auth/google-login) (Local (dev))

Chỉ hoạt động trên origin đã khai báo trên Google Cloud Console.

```mermaid
sequenceDiagram
  participant n_web as Web app (5 vai trò)
  participant n_google as Google Identity
  participant n_api as Web API
  participant n_db as SQL Server
  autonumber 1
  n_web->>n_google: Mở Google Sign-In từ trình duyệt — google.accounts.id
  n_google->>n_web: Google trả ID token cho trình duyệt — credential
  n_web->>n_api: Gửi ID token về Web API — POST /api/v1/auth/google-login
  n_api->>n_google: Xác thực chữ ký ID token — ValidateAsync
  n_api->>n_db: Tìm hoặc tạo mới Customer theo email — EF Core
  n_api->>n_web: Trả JWT của GoBox — 200 OK
```

### Đặt kho, Voucher & VietQR (Flow 1) (Local (dev))

Gồm chọn giờ đến dự kiến lưu vào core.appointments (#199/#203), ví voucher (#144), cọc mặc định theo BOM (#158), demo chuyển khoản thật 5.000 đ qua SePay webhook và SignalR.

```mermaid
sequenceDiagram
  participant n_web as Web app (5 vai trò)
  participant n_api as Web API
  participant n_db as SQL Server
  participant n_sepay as SePay + Ngân hàng
  participant n_hub as SignalR hub
  autonumber 1
  n_web->>n_api: Xin báo giá, chọn giờ đến và tạo đơn giữ chỗ 15 phút — POST /api/v1/pricing/quote → /reservations
  n_api->>n_db: Khóa ô kho, lưu lịch hẹn check-in và hóa đơn open — Serializable + UPDLOCK
  n_api->>n_web: Trả thông tin hóa đơn và link ảnh VietQR — POST /api/v1/payments/checkout
  n_web-->>n_sepay: Khách quét QR và chuyển khoản ngân hàng — app ngân hàng (assumed)
  n_sepay->>n_api: SePay gọi webhook báo giao dịch thành công — POST /api/v1/webhooks/sepay
  n_api->>n_db: Đối chiếu DH#60;id#62;, xác nhận lịch hẹn & kích hoạt hợp đồng — ProcessSePayWebhookWithResultAsync
  n_api->>n_hub: Phát sự kiện PaymentSucceeded qua SignalR — IHubContext
  n_hub->>n_web: Trang QR tự chuyển sang Đã ghi nhận thanh toán — PaymentSucceeded
```

### Bàn giao, Trả kho & Hoàn tiền (Flow 2–3) (Local (dev))

Gồm cổng Manager mới (#208), cổng Staff mới (#200), lịch hẹn check-in (#203), bàn giao cấp PIN, nghiệm thu trả kho & duyệt chi tiền mặt (#177/#183), thu hồi PIN (#131) và chuyển ô (#216/#218).

```mermaid
sequenceDiagram
  participant n_web as Web app (5 vai trò)
  participant n_api as Web API
  participant n_hub as SignalR hub
  participant n_db as SQL Server
  autonumber 1
  n_web->>n_api: FM gán Staff phụ trách đơn đã xác nhận — POST /api/v1/manager/reservations/{id}/assign-staff
  n_api->>n_hub: Đẩy thông báo giao việc check-in tới Staff — checkin_assigned_staff
  n_hub->>n_web: Cổng Staff nhận đơn kèm giờ đến dự kiến — StaffDashboard
  n_web->>n_api: Staff quét QR, kiểm CCCD và hoàn tất bàn giao nhận kho — POST /api/v1/staff/check-ins/{id}/handover
  n_api->>n_db: Kích hoạt hợp đồng, hoàn tất lịch hẹn & cấp PIN 6 số — EF Core
  n_web->>n_api: Hủy đơn / Trả kho → FM duyệt hoàn cọc & Staff chi tiền mặt — POST /reservations/{id}/cancel · /move-outs
  n_api->>n_db: Thu hồi PIN (#35;131), hủy lịch hẹn (#35;203) & phạt vượt cọc (#35;164) — EF Core
```

### Tác vụ nền (3 HostedService) (Local (dev))

Chạy chung tiến trình Web API, chưa có khóa phân tán nên bắt buộc chỉ chạy 1 bản backend.

```mermaid
sequenceDiagram
  participant n_jobs as Tác vụ nền
  participant n_db as SQL Server
  autonumber 1
  n_jobs->>n_jobs: Chu kỳ quét nền theo cấu hình — Task.Delay(interval)
  n_jobs->>n_db: Hết hạn giữ chỗ 15 phút, lịch hẹn & chuyển ô — ReleaseExpiredHolds · TransferExpiry
  n_jobs->>n_db: Vòng đời hợp đồng: nhắc T-7, quá hạn & phạt 150#37; — StorageLifecycleBackgroundService
```
