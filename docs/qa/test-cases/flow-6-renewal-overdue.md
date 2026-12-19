# Test Cases: Flow 6 — Storage Renewal & Overdue Handling

- **Baseline:** `dev` @ `206fe44` (bao gồm `#156` chính sách gia hạn BOM, `#160` lịch VN)
- **Nguồn:** `docs/SRS.md` (§4.6 `FR-6-01`..`FR-6-11`, `UC-29`..`UC-30`, `BR-REN-01`..`04`)
- **Tài khoản mẫu:** `customer.one@example.test`, `staff.hcm@example.test`, `manager.hcm@example.test`, `operations@example.test` (mật khẩu `1`)

---

### Test Cases: Storage Renewal & Overdue Handling

| ID | Title | Type | Preconditions | Steps | Test data | Expected result | Priority | Actual result | Note |
|---|---|---|---|---|---|---|---|---|---|
| TC-F6-01 | Job T-7 chuyển hợp đồng sang `expiring_soon` và chỉ nhắc 1 lần (`FR-6-01`) | Business-rule | Hợp đồng `active` có `end_date = today + 7 days` (theo UTC+7 `#160`) | 1. Chạy `StorageLifecycleService` lần 1<br>2. Kiểm tra trạng thái hợp đồng và thông báo/email gửi khách<br>3. Chạy lại job lần 2 | `end_date = today + 7 days` | Hợp đồng chuyển `expiring_soon`, khách nhận 1 thông báo; chạy job lần 2 không gửi trùng thông báo | High |  |  |
| TC-F6-02 | Khách hàng gia hạn hợp đồng trong khoảng tháng hợp lệ theo BOM policy (#156) | Happy path | Hợp đồng `active` hoặc `expiring_soon`; BOM renewal policy cho phép `1–12` tháng, giữ chỗ `15` phút | 1. Đăng nhập `customer.one@example.test`, mở hợp đồng cần gia hạn<br>2. Chọn gia hạn `2` tháng (có thể kèm voucher hợp lệ)<br>3. Xác nhận tạo hóa đơn gia hạn và thanh toán qua webhook SePay | `months = 2`; Hóa đơn gia hạn `open` | Tạo hóa đơn gia hạn giữ chỗ `15` phút; sau khi thanh toán `paid`, `end_date` mới nối tiếp từ `end_date` cũ (`old_end_date + 2 months`) | High |  |  |
| TC-F6-03 | Từ chối gia hạn khi số tháng ngoài chính sách BOM renewal (#156) | Boundary/edge | BOM renewal policy đặt `min = 1`, `max = 12` (hoặc cấu hình tùy chỉnh) | 1. Thử gửi yêu cầu gia hạn `0` tháng hoặc `13` tháng (vượt max của BOM policy) | `months = 0`, `months = 13` | Hệ thống từ chối (`400`) với thông báo giới hạn tháng gia hạn theo chính sách hiện hành | Med |  |  |
| TC-F6-04 | Đánh dấu hóa đơn quá hạn, mở `DelinquencyCase` trạng thái `grace` và chuyển hợp đồng `overdue` (`FR-6-05`) | Business-rule | Có hóa đơn `open` đã quá `due_date` | 1. Chạy bước lifecycle kiểm tra quá hạn<br>2. Kiểm tra trạng thái invoice, agreement và delinquency case | `due_date < today (UTC+7)` | Invoice chuyển `overdue`, agreement chuyển `overdue`, sinh `DelinquencyCase` ở trạng thái `grace` | High |  |  |
| TC-F6-05 | Cộng phí trễ hạn theo ngày bằng `150%` giá thuê ngày (`FR-6-06`, `BR-REN-02`) | Business-rule | Hợp đồng đang `overdue`, quy tắc `late_fee` là `150%` giá thuê ngày | 1. Chạy lifecycle job cho ngày quá hạn tiếp theo<br>2. Kiểm tra số tiền phí trễ hạn cộng vào hóa đơn/công nợ | Giá thuê tháng `300.000` (10.000/ngày) → `15.000/ngày` | Phí trễ hạn được tính đúng theo công thức `150% × daily_rent × số ngày quá hạn` | High |  |  |
| TC-F6-06 | Tạm ngưng quyền truy cập sau thời gian ân hạn và chặn cấp PIN mới (`FR-6-07`, `BR-REN-03`) | Security/RBAC | `DelinquencyCase` hết thời gian `grace` chưa thanh toán | 1. Chạy bước 2b của `StorageLifecycleService`<br>2. Khách thử mở khóa unit hoặc yêu cầu cấp/đổi PIN | Agreement `overdue` hết `grace` | Credential bị tạm ngưng (`suspended`); khách không mở được cửa và không đổi/cấp được PIN mới | High |  |  |
| TC-F6-07 | FM ghi nhận hành động xử lý nợ (nhắc nợ, liên hệ, kế hoạch trả, miễn phí trễ hạn) (`FR-6-08`) | Happy path | Có `DelinquencyCase` đang mở tại `HCM-TD`; đăng nhập `manager.hcm@example.test` | 1. Mở `/manager/delinquent-cases`, chọn case quá hạn<br>2. Ghi nhận hành động `customer_contacted` / `note`<br>3. Thử thao tác miễn phí trễ hạn (`waived`) kèm lý do | Lý do: `Khach hen thanh toan ngay mai` | Các hành động lưu thành công vào lịch sử `DelinquencyAction`; trạng thái case cập nhật tương ứng khi `waived` | Med |  |  |
| TC-F6-08 | Staff khóa vật lý ô kho của hợp đồng quá hạn (`FR-6-09`) | Happy path | Hợp đồng đang `overdue` tại `HCM-TD`; đăng nhập `staff.hcm@example.test` | 1. Staff mở hợp đồng quá hạn hoặc task khóa ô<br>2. Thực hiện thao tác khóa ô (`LockAgreementAccessAsync`) và xác nhận | Agreement `overdue` tại `HCM-TD` | Ghi nhận đã khóa ô kho, credential bị vô hiệu hóa | Med |  |  |
| TC-F6-09 | Khách thanh toán hết nợ — Case chuyển `cured`, hợp đồng `active` và khôi phục truy cập (`FR-6-10`) | Happy path | Hợp đồng `overdue`, `EndDate >= today`, `DelinquencyCase` đang mở, truy cập đang bị tạm ngưng | 1. Khách thanh toán đủ toàn bộ hóa đơn nợ (gồm gốc + phí trễ hạn) qua webhook SePay<br>2. Kiểm tra trạng thái case, hợp đồng và thử mở khóa unit | Thanh toán đủ tổng dư nợ | Hóa đơn `paid`, `DelinquencyCase` chuyển `cured`, agreement quay về `active`, quyền mở khóa/PIN được khôi phục | High |  |  |
| TC-F6-10 | Thanh lý hợp đồng quá hạn vượt ngưỡng 4 ngày từ `EndDate` (`FR-6-11`, `BR-REN-04`) | Business-rule | Hợp đồng quá `EndDate` > `4` ngày (`defaulted`), đã có thông báo `AGREEMENT_OVERDUE`; đăng nhập `manager.hcm@example.test` | 1. Thử thanh lý một hợp đồng mới quá `EndDate` `4` ngày → kiểm tra bị chặn (`CanLiquidate = false`, `409`)<br>2. Chọn hợp đồng quá `EndDate` `5` ngày (`defaulted`), bấm Thanh lý (`agreements/{id}/liquidate`) | Case 1: `EndDate + 4`; Case 2: `EndDate + 5` | Case 1 bị từ chối (`409`); Case 2 chuyển `terminated`, tịch thu 100% tiền cọc, chuyển quyền xử lý hàng hóa sang doanh nghiệp, niêm phong ô (`pending_inspection`) và gửi thông báo `AGREEMENT_LIQUIDATED` (in-app, SignalR, email) | High |  | Cập nhật từ 30 ngày → 4 ngày sau `EndDate` (`#307`), kèm ticket gọi nhắc 5 ngày (`EndDate`..`EndDate + 4`) và chuyển `expired` nếu trả đủ nợ sau `EndDate` |
| TC-F6-11 | Trả hóa đơn gia hạn tự động sau `EndDate` không gia hạn hợp đồng (`FR-6-03`, `FR-6-10`) | Business-rule | Hợp đồng `overdue`, `EndDate = today - 2`, PIN đang `suspended`, hóa đơn `AUTO-OVD-*` hoặc `AUTO-RNW-*` còn mở là khoản nợ duy nhất | 1. Khách thanh toán hóa đơn đó qua webhook SePay<br>2. Kiểm tra hợp đồng, phân bổ ô và PIN<br>3. Chạy lại lifecycle job<br>4. Khách thử gia hạn hợp đồng | Đối chứng: trả `AUTO-RNW-*` khi `EndDate = today` hoặc `today + 2` | Hóa đơn `paid`; agreement chuyển `expired`, `EndDate` và `AllocationEndDate` giữ nguyên, PIN vẫn `suspended`; job chạy lại không sinh hóa đơn mới; gia hạn bị từ chối (`409`). Đối chứng: `EndDate` cộng 1 tháng, PIN `active` | High |  | `#307`. Tự động hoá: `PostEndDatePaymentTests` |

---

### Coverage Note

- **Truy vết yêu cầu:**
  - `FR-6-01`..`FR-6-04` / `UC-29`, `BR-REN-01` (`#156`): `TC-F6-01`, `TC-F6-02`, `TC-F6-03`
  - `FR-6-05`..`FR-6-11` / `UC-30`, `BR-REN-02..04`: `TC-F6-04`..`TC-F6-11`
  - `FR-6-03` (trả hóa đơn gia hạn tự động sau `EndDate`): `TC-F6-11`
- **Gaps & Rủi ro:**
  - `FR-6-04` (Gia hạn ưu tiên kết thúc trước `end_date - 3 days` nếu có khách khác đặt kế tiếp): chưa triển khai đầy đủ theo `docs/SRS.md` §4.6.
  - `FR-6-08`: Quy tắc mỗi kỳ quá hạn chỉ được miễn phí trễ hạn 1 lần chưa được xác minh cứng ở service.
  - Cần bổ sung kiểm tra thủ công cho luồng 5 ngày tự sinh ticket gọi nhắc (`EndDate`..`EndDate + 4`) và trạng thái `expired` khi khách trả đủ nợ sau `EndDate`.
