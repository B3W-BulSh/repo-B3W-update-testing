# Kế hoạch merge và phân việc trước demo 14/12/2026 (15:00)

**Lập lúc:** 13/12/2026, 20:30. **`dev` lúc lập:** `25c4085`; sau Đợt A: `0516572`.
**Phạm vi demo** (theo `docs/qa/release/2026-12-12-demo-regression-plan.md`): Flow 1–3 chạy trên app; Flow 4–5 trình bày bằng tài liệu. Flow 1 thanh toán bằng **chuyển khoản thật 5.000 đ** qua webhook SePay (`docs/qa/real-payment-demo.md`).
**Luồng Must trong SRS:** UC-01 đến UC-28 và UC-34 đến UC-36 (Flow 1–5 và quản trị). Flow 6–7 (UC-29 đến UC-33) là Nice.

## 1. Nguyên tắc

1. **Trước demo chỉ merge thứ đã kiểm chứng trên bản ghép thật.** Mỗi PR dưới đây đã được ghép thử theo đúng thứ tự trên một nhánh tạm (không push) và chạy test; kết quả ghi ở mục 2.
2. Merge bằng **Squash and merge** với quyền admin (`gh pr merge <số> --squash --admin`), theo yêu cầu của người giữ repo ngày 13/12, chỉ cho các PR ở **Đợt A** và **Đợt B** (mục 3). Sau mỗi PR: chờ không có xung đột với PR kế tiếp, đóng issue bằng tay (WORKFLOW 4.4).
3. **Đóng băng code `dev` lúc 11:00 ngày 14/12.** Sau 11:00 chỉ sửa cấu hình và dữ liệu demo, không merge code.
4. PR nào không đạt hạn chót của nó thì **để sau demo**, không merge vội.

## 2. Bằng chứng ghép thử (13/12, local, SQL Server, Chrome)

| Bản ghép | Backend (bỏ Quarantine, LiveSql) | LiveSql | Frontend (`npm test`, lint, build) | E2E (`--workers=1`) |
|---|---|---|---|---|
| `dev` + Đợt A (11 PR, thứ tự mục 3) | 622/622 | **10/10** (lần đầu xanh hết, nhờ #138 + #147) | 112/112, OK, OK | 18/19 với cấu hình mặc định; **19/19** khi `RateLimitingSettings__AuthPermitLimit=60` |
| Đợt A + #131 (đã giải 2 xung đột, mục 4.2) | 626/626 | 10/10 | 113/113, OK, OK | **19/19** (giới hạn 60) |
| Đợt A + #144 | 623/623 | 10/10 | 114/114, OK, OK | **14/19**: 5 test fail do #144 đổi giao diện mà chưa sửa E2E (mục 4.4) |

Phát hiện khi ghép thử:
- **#128 bật giới hạn 10 lần đăng nhập/phút/IP** (thuộc tính `[EnableRateLimiting]` mới trên `AuthController`). Bộ E2E vấp đúng ở lần đăng nhập thứ 10–11 ("Bạn thao tác quá nhanh..."). Buổi demo nhiều vai trò trên cùng một wifi cũng sẽ vấp. Cần nâng mặc định trước khi merge (mục 4.1).
- **Sau #162, E2E dọn đơn đã thanh toán sẽ tạo khoản hoàn chờ duyệt** (đúng nghiệp vụ). Không chạy E2E trên DB dùng để demo, nếu không danh sách hoàn tiền của FM sẽ đầy khoản thử.
- #158 và #162 xung đột với #156 ở danh sách loại chính sách đã áp dụng (4–5 file). Cách giải đã thử: danh sách cuối `{ "overdue", "rental_terms", "renewal", "deposit", "cancellation" }`, `move_out` vẫn khoá.

## 3. Thứ tự merge

### Đợt A — tối 13/12 (người giữ repo + agent), không phụ thuộc người khác

**Đã xong 13/12 ~22:00.** Merge (squash, admin) theo đúng thứ tự: #138 `3fd374c`, #140 `8826240`, #141 `638ca5b`, #130 `5d1e300`, #160 `e461160`, #159 `80f8f0b`, #156 `b7395b9`, #158 `8c68ada` (đã ghép `dev`, giải danh sách chính sách), #162 `0516572` (như trên). Issue #40, #46, #79, #99, #149, #151, #152, #153, #157 đã đóng. Kiểm lại trên **`dev` thật `0516572`**: backend 619/619, LiveSql 10/10, frontend 112/112, lint và build OK, **E2E 19/19 với cấu hình mặc định**. PR #54 đã đóng (được thay bằng E2E trên `dev`).

| Bước | PR | Sửa issue | Tác giả | Vì sao ở vị trí này | Làm gì trước khi merge |
|---|---|---|---|---|---|
| A1 | #138 | #40 | ThachTheStone | Chỉ 1 file test; làm LiveSql xanh | Không |
| A2 | #140 | #46 | DungShunNguyen | 2 dòng; ai dùng SDK 8.0.1xx mới build được. #139 và #144 cũng sửa dòng này, merge trước để hai PR đó tự giải | Không |
| A3 | #141 | #79 | ngochan0120 | Chỉ script SQL | Không. Sau merge: chạy `database/Fix_79_Unit_Type_Names.sql` trên DB demo |
| A4 | #130 | #99 | DungShunNguyen | Chỉ fixture E2E; giảm chập chờn | Không |
| A5 | #160 | #149 | ThachTheStone | Sửa ngày theo giờ VN ở 28 chỗ; ghép sạch với mọi PR trừ #131 (đã biết cách giải) | Không |
| A6 | #159 | #157 | ThachTheStone | Cần cho demo: đặt giá 5.000 đ trên giao diện | Không |
| A7 | #156 | #153 | ThachTheStone | Chính sách gia hạn (Flow 6, Nice); merge trước #158/#162 để chúng giải xung đột một lần | Không |
| A8 | #158 | #151 | ThachTheStone | Chính sách cọc (Flow 1/4) | Ghép `dev` vào nhánh, giải xung đột danh sách, chạy test, push, chờ CI |
| A9 | #162 | #152 | ThachTheStone | Huỷ đơn có hoàn tiền theo bậc (UC-05, Must) | Như A8 |

### Đợt B — sáng 14/12, phụ thuộc tác giả

| Bước | PR | Sửa issue | Tác giả | Hạn chót tác giả | Điều kiện merge (người giữ repo + agent kiểm lúc 09:30) |
|---|---|---|---|---|---|
| B1 | #131 | #71, #73, #20 | DungShunNguyen | **09:00** | Ghép `dev` mới, giải 2 xung đột theo mục 4.2, CI xanh; agent chạy lại backend + E2E trên `dev` sau merge |
| B2 | #128 | #23 | DungShunNguyen | **09:00** | Nâng `AuthPermitLimit` mặc định lên 60 (mục 4.1), CI xanh; E2E 19/19 với cấu hình mặc định |
| B3 | #144 | (giao diện khách, voucher) | zaris0406 | **10:00** | Sửa 5 test E2E (mục 4.4), ghép `dev` mới; agent chạy E2E trên `dev` + #144: **19/19** và đặt thử một đơn trên giao diện. Không đạt lúc 10:30 → để sau demo |

### Sau demo (không merge trước 15:00 ngày 14/12)

| PR | Lý do hoãn | Việc cần làm | Người làm | Hạn |
|---|---|---|---|---|
| #139 (#25, #20, #46) | Xung đột 4 file, toàn đường tiền (thanh toán, hết hạn giữ chỗ, chuyển ô); trùng #131 ở `TransferExpiryWorker` (#20) và #140 ở `PricingEngine` (#46). Demo không trình diễn chuyển ô | Ghép `dev` sau khi #131 vào; bỏ phần #20 và #46 đã có; giữ BR-07 (#25); **giữ nguyên khoản hoàn của #135** trong `ReservationHoldExpiryService` | HTnguyen91 | 16/12 |
| #146 (giao diện Manager) | 6.500 dòng, Flow 5 trình bày bằng tài liệu; có `DataDemo.js` (dữ liệu ảo) dễ gây hiểu nhầm khi demo | Ghép `dev`, giữ mục menu "Đơn đặt kho" (#143); chắc chắn dữ liệu ảo không có trong bản build production | ngochan0120 | 16/12 |
| #1 (PostgreSQL) | Quyết định deploy, chậm 67 commit | Người giữ repo quyết lại sau demo | ThachTheStone | Sau demo |
| #54 | Đã được thay bằng bộ E2E trên `dev` | Đóng | ThachTheStone | 13/12 |
| #44 | Chậm 50 commit, trang chủ đã làm lại ở #110 | Tác giả đóng hoặc làm lại từ `dev` | ngochan0120 | 16/12 |

## 4. Hướng dẫn cụ thể cho từng PR của Đợt B

### 4.1 #128 (DungShunNguyen)
`backend/SelfStorageSystem.Application/Settings/RateLimitingSettings.cs`: đổi `AuthPermitLimit` mặc định từ 10 lên **60** (vẫn chặn dò mật khẩu, không chặn demo và E2E). Khoá theo email sau 5 lần sai vẫn giữ nguyên. Chạy lại `npx playwright test --workers=1`: phải 19/19 mà không đặt biến môi trường.

### 4.2 #131 (DungShunNguyen)
Ghép `dev` vào nhánh sẽ xung đột 2 file (đã thử, test xanh):
- `FacilityManagerService.Tickets.cs`: giữ khối `if (isDepositSettlement) { ... }` của `dev`, thêm `await AccessCredentialRevoker.RevokeActiveAsync(_dbContext, refund.Agreement, now, cancellationToken);` **bên trong** khối đó, ngay sau dòng gán `Completed`.
- `FacilityStaffService.UnitsAndHandovers.cs`: giữ `moveOut.Agreement.ActualEndDate = BusinessDate.Today();` của `dev` (#160), giữ khối thu hồi PIN của PR.

### 4.3 #139 (HTnguyen91, sau demo)
Xem bảng "Sau demo". Trước khi sửa, đọc PR #131 (cách thu hồi PIN, `TransferExpiryWorker` theo transaction) và PR #135 (hoàn tiền khi hết hạn giữ chỗ) để không làm mất hai phần đó.

### 4.4 #144 (zaris0406)
Trên bản ghép, 5 test E2E fail vì giao diện đổi mà fixture chưa đổi:
- `e2e/fixtures/accounts.js`: tiêu đề trang chủ khách hàng không còn khớp `/^Xin chào|Kho đầu tiên của bạn bắt đầu ở đây/` (`auth/login-roles.spec.js:7` cho Customer và `:32`).
- `e2e/fixtures/booking.js` `goToDetails`: không còn heading tên cơ sở ("Thu Duc Self Storage", "Cau Giay Self Storage") ở bước chi tiết; trang đi thẳng tới "Kiểm tra & thanh toán" (`flow1-booking-payment.spec.js:15`, `flow1-cau-giay.spec.js:44`, `:71`).
Chạy cả bộ với backend có `RateLimitingSettings__AuthPermitLimit=60` (cho tới khi #128 vào). PR đổi cách tính voucher sau thuế trong `PricingEngine.cs` (tiền thật): demo dùng đơn **không voucher**, nhưng người duyệt kiểm lại con số trong test `Wallet_DiscountsFirstBillOnce_AndRejectsExpiredCode`.

## 5. Issue và người phụ trách

| Issue | Mức | Luồng | Người phụ trách | Hạn | Trạng thái |
|---|---|---|---|---|---|
| #40 | low | QA | ThachTheStone | 13/12 | PR #138 (A1) |
| #46 | low | build | DungShunNguyen | 13/12 | PR #140 (A2) |
| #79 | high | Flow 1 | ngochan0120 | 13/12 | PR #141 (A3) |
| #99 | low | QA | DungShunNguyen | 13/12 | PR #130 (A4) |
| #149 | medium | Flow 1–5 | ThachTheStone | 13/12 | PR #160 (A5) |
| #157 | medium | Flow 4 | ThachTheStone | 13/12 | PR #159 (A6) |
| #153 | low | Flow 6 | ThachTheStone | 13/12 | PR #156 (A7) |
| #151 | medium | Flow 1/4 | ThachTheStone | 13/12 | PR #158 (A8) |
| #152 | medium | Flow 1 (UC-05) | ThachTheStone | 13/12 | PR #162 (A9) |
| #71 | high | Flow 3 | DungShunNguyen | 14/12 09:00 | PR #131 (B1) |
| #73 | medium | Flow 1 | DungShunNguyen (trong #131) | 14/12 09:00 | PR #131 (B1) |
| #20 | high | Flow 3 | DungShunNguyen (trong #131) | 14/12 09:00 | PR #131 (B1); #139 bỏ phần trùng |
| #23 | high | UC-01 | DungShunNguyen | 14/12 09:00 | PR #128 (B2) |
| #25 | high | Flow 3 (UC-12, UC-28) | HTnguyen91 | 16/12 | PR #139, sau demo |
| #48 | medium | Flow 1 | zaris0406 | 16/12 | Chưa có PR; sau demo. Demo dùng giá đặt bằng #159 |
| #161 | medium | Flow 2 (FR-2-11) | Cả nhóm chốt, rồi DungShunNguyen | Chốt 16/12 | Cần 3 quyết định (trong issue) |
| #154 | low | Flow 4 | Cả nhóm chốt, ThachTheStone sửa SRS | 16/12 | Cần quyết định |
| #155 | low | QA | ThachTheStone | 16/12 | Chập chờn, chưa có thông báo lỗi |

## 6. Lịch 14/12

| Giờ | Việc | Người |
|---|---|---|
| 08:00 | Mọi người `git switch dev && git pull origin dev` (Đợt A đã vào) | Cả nhóm |
| 09:00 | **Hạn chót** #131 (mục 4.2) và #128 (mục 4.1) | DungShunNguyen |
| 09:00–09:45 | Merge B1, B2; agent chạy backend + LiveSql + frontend + E2E trên `dev` | ThachTheStone + agent |
| 10:00 | **Hạn chót** #144 (mục 4.4) | zaris0406 |
| 10:00–10:45 | Kiểm #144 trên `dev`; đạt thì merge B3, không đạt thì hoãn | ThachTheStone + agent |
| **11:00** | **Đóng băng code `dev`** | Người giữ repo |
| 11:00–12:30 | Dựng môi trường demo từ `dev`: đặt `RateLimitingSettings__AuthPermitLimit=60` (nếu B2 chưa vào thì không cần), chạy `Fix_79_Unit_Type_Names.sql`, đặt giá demo 5.000 đ (mục 7), smoke S1–S4 (regression plan) | ThachTheStone |
| 13:00–13:30 | Diễn tập: một giao dịch thật 5.000 đ (người làm), Flow 2 bàn giao, Flow 3 PIN, trả kho, hoàn cọc, huỷ đơn có hoàn tiền | Cả nhóm |
| 14:00 | Kiểm lần cuối: đăng nhập 5 vai trò, webhook trả lời, giá demo | ThachTheStone |
| 15:00 | Demo | Cả nhóm |

## 7. Dữ liệu demo cần chuẩn bị (sau khi đóng băng)

1. **Khung giá:** giá demo 2.000 đ/tháng nằm ngoài khung giá seed (vd 700.000–1.300.000 cho loại 1). Chưa có màn hình sửa khung giá (FR-4-03), nên phải sửa `core.price_ranges` của loại kho demo bằng SQL trên DB demo.
2. **Giá cơ sở:** dùng màn hình giá mới (#159, `/ops/pricing`, tài khoản BOM): loại kho demo, tiền thuê 2.000, cọc 2.000, phí đặt chỗ 1.000, áp dụng từ hôm nay. Không đặt thuế VAT cho cơ sở demo (tổng phải đúng 5.000 đ).
3. **Không chạy E2E trên DB demo** (mục 2).

## 8. Rủi ro còn lại cho demo

| Rủi ro | Mức | Cách tránh |
|---|---|---|
| Đăng nhập bị chặn 429 khi nhiều người demo | Cao nếu #128 vào với giới hạn 10 | Mục 4.1; hoặc biến môi trường 60 |
| #144 không kịp | Trung bình | Demo trên giao diện hiện tại của `dev`; không merge vội |
| Chuyển ô (#25) vẫn giải phóng ô cũ sớm | Thấp cho demo | Không demo chuyển ô |
| Đơn quá ngày nhận kho không thành no-show (#161) | Thấp cho demo | Không demo tình huống này |
| Tên loại kho lỗi font trên DB demo | Trung bình | Chạy `Fix_79_Unit_Type_Names.sql` (A3) |
