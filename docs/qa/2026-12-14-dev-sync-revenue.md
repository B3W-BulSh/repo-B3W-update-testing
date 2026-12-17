# Kiểm tra sau khi gộp dev và sửa báo cáo doanh thu #167

Ngày 14/12/2026 · Nhánh `codex/customer-booking-billing` · [Issue #167](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/167)

## Phạm vi và trình tự

- `f314e86` lưu thay đổi Customer, kể cả liên hệ theo đơn, chứng từ, chính sách, kho trống và migration. Không đưa công cụ cá nhân vào commit.
- `6189336` gộp `origin/dev@fed5983`. Giữ SRS 1.5 kèm 17 dòng demo. Chọn cách viết của dev cho #172 vì hai nhánh đều loại dòng giảm giá trước khi trừ số giảm ở đầu hóa đơn. Giữ test hai bên.
- `git diff f314e86 6189336 -- frontend database docs/SRS.md` rỗng. Kiểm tra các thay đổi tự ghép ở CustomerPaymentService và StorageLifecycleService. Không chạy migration hoặc cài lại cơ sở dữ liệu demo.
- Sau lượt kiểm thử đồng bộ mới thay đổi báo cáo #167. Bản sửa đọc dữ liệu sẵn có. Không sửa quy trình tạo đơn, SePay, PIN, thanh toán hoặc hoàn tiền của Customer.

## Truy vết nghiệp vụ và bằng chứng

| Nguồn | Điều kiện chấp nhận | Kiểm tra |
|---|---|---|
| #164 và BR-FIN-02 | Phí vượt cọc sinh hóa đơn mở, tránh SQL 51053 | MoveOutDamageOverDepositLiveSqlTests đạt. Ca số dư âm trong Quarantine là điều kiện khác |
| #165 | Kiểm tra quyền mở kho, thu hồi PIN, bảo vệ yêu cầu chuyển kho đã thanh toán | CustomerRentalServiceTests ngoài Quarantine và TransferWebhookRegressionTests đạt |
| #172 | Chỉ trừ voucher một lần | CancellationRefundPolicyTests đạt |
| FR-1-14/15, demo | Chứng từ, giới hạn bảo hiểm, liên hệ riêng, hai xác nhận | BookingTermsLiveSqlTests và Playwright Customer đạt |
| FR-4-10, #149 | Chia tháng theo ngày Việt Nam, chỉ thu thành công | RevenueReportTests kiểm tra giao năm, hai lần trả và thanh toán thất bại |
| FR-4-10, BR-FIN-02 | Hoàn tiền theo ngày chi, tách cọc, tiền dư, VAT, khấu trừ và phí | RevenueReportTests kiểm tra hoàn cọc, hoàn toàn bộ, chờ duyệt, đối soát nội bộ, thiệt hại vượt cọc và thu thừa |
| FR-5-01 | Cùng quy tắc, giới hạn theo cơ sở | FacilityScopeAndDamageDeductionNeverCreateExtraCash và FacilityManagerServiceTests ngoài Quarantine đạt |
| FR-4-10, FR-4-11 | Bảng đối chiếu 3 kỳ tại /admin/revenue và /ops/revenue | Playwright 1440 × 920 và 390 × 844 đạt, đổi kỳ trên điện thoại |
| FR-7-16 | Ghi nhận bồi thường đã chi | Chưa có nguồn chi bồi thường. Trả null và hiển thị dấu gạch ngang. FR-4-10 còn một phần chưa đáp ứng |

## Quy tắc của bản sửa

`GET /api/admin/dashboard/overview` giữ ba số doanh thu cũ trong `revenueKpi`, thêm `thisMonth`, `lastMonth`, `lifetime` và `depositHeld`. Dùng BusinessDate theo Asia/Ho_Chi_Minh. Ngày thu lấy PaidAt, thiếu thì dùng CreatedAt. Refund completed lấy RefundedAt, thiếu thì dùng UpdatedAt. Không trừ khoản pending, requested hoặc approved.

- Doanh thu ròng bằng tiền thuê đã gồm bảo hiểm, cộng phí, cộng khoản thu cũ chưa phân loại, trừ phần hoàn thuộc doanh thu và bồi thường đã chi khi có nguồn. Tiền cọc, thuế và tiền thừa chưa phân bổ tách riêng. Khi hoàn các khoản đó không trừ doanh thu thêm lần nữa.
- Cọc đang giữ bằng cọc đầu kỳ đối soát cộng cọc thực thu, trừ cọc trả và cọc đã dùng. Cọc trừ nợ thuê hoặc hư hỏng ghi nhận khi biên bản hoàn tất, giới hạn theo cọc còn lại. Dòng đối soát nội bộ system_deposit_reconciliation không tạo dòng tiền mới.
- Đối soát #167 ngày 17/12/2026 trên GoBox local, kỳ tháng 12 theo giờ Việt Nam. Cả 8 khoản thu thành công đều có đơn, chưa có hoàn tiền hoặc quyết toán trả kho, VAT bằng 0. Tổng SQL độc lập theo cơ sở khớp RevenueReport.ThisMonth. HCM-TD có 4 khoản thu 28.500 đ, cọc 8.000 đ, doanh thu ròng 20.500 đ (đã gồm bảo hiểm 9.000 đ). HN-CG có 4 khoản thu 120.500 đ, cọc 8.500 đ, ròng 112.000 đ. Tổng ròng 132.500 đ. Dữ liệu này không tái hiện con số 166,6 triệu trên bản cũ. Chưa có nguồn chi bồi thường FR-7-16.
- Phí bảo hiểm là một phần của tiền thuê. Dòng khấu trừ từ cọc đã phân vào tiền thuê và phí. Không cộng các dòng con vào tổng lần nữa.
- Dữ liệu local khi kiểm tra cả hai vai trò cho cùng kết quả. Tổng thực thu 20.000 đồng gồm 8.000 tiền thuê, 4.000 phí và 8.000 cọc. Đã hoàn 0 đồng. Doanh thu 12.000 đồng. Số đã thanh toán ở Customer vẫn là tổng tiền khách đã trả.

## Giả định và giới hạn cần xác nhận

1. Hóa đơn trả từng phần phân bổ theo tỷ lệ lũy kế trên tổng đã giảm, làm tròn đồng. Ưu tiên số tiền phân bổ vào hóa đơn đích. Hóa đơn cũ thiếu dòng chi tiết vào thu chưa phân loại. Chưa có kiểm thử thanh toán phân bổ sang nhiều hóa đơn khác nhau.
2. Cập nhật 17/12 (#167). Dòng service mới ghi metadata.serviceKind = goods_insurance. Với hóa đơn cũ có metadata rỗng ({}), đối chiếu số tháng và phí dương trong booking_terms theo reservation_id. Không sửa dòng đã thanh toán. Phân loại hoàn cọc dùng tiền tố khóa nghiệp vụ đang có. Với hoàn hủy đơn, VAT hoàn phân bổ theo tỷ lệ trên phần chịu thuế do chưa có bảng tách từng dòng hoàn. Cần đối chiếu nếu nhập dữ liệu lịch sử theo định dạng khác.
3. Chưa có sổ chi bồi thường, bộ lọc kỳ tùy chọn hay báo cáo theo loại kho. Chưa đo hiệu năng khi dữ liệu lớn. API đọc lịch sử hóa đơn có thu tiền và biên bản hoàn tất.
4. Chưa thay đổi chính sách hoàn bảo hiểm BR-INS-06 hay định giá gia hạn. Không phát sinh giao dịch ngân hàng thật.

## Kết quả chạy local

| Lượt | Kết quả |
|---|---|
| Sau gộp, bộ lọc CI Category!=Quarantine&Category!=LiveSql | 629/629 đạt |
| Sau gộp, SQL Server trên DB tạm | 12/12 đạt |
| Sau gộp, Chrome tuần tự | 11/11 đạt, gồm 7 Customer và 4 kiểm tra điều kiện đặt kho. Server có sẵn dùng bản API trước gộp. Loại ca tạo giao dịch SePay giả lập trên DB demo |
| Sau #167, dotnet test ngoài Quarantine, gồm SQL | 647/647 đạt, thêm 6 test báo cáo và bổ sung kiểm tra SQL vào BookingTermsLiveSqlTests |
| FE trước và sau #167 | 120/120 đạt, build thành công. Lint 235 cảnh báo, 0 lỗi. Còn cảnh báo import động và nullable ở BE |
| #167, API | Chạy hai vai trò bằng SqlServerWebFactory trên DB local, tắt hosted services và mock email. Hai phản hồi revenueKpi trùng nhau |
| #167, Chrome | 2/2 đạt khi phát lại dữ liệu. Đã chạy lại trực tiếp 2/2 đạt trên API f5e12a7 tại localhost:51283 và Vite 5173, không đặt REVENUE_CAPTURE. Admin 1440 px và BOM 390 px, kiểm tra ba kỳ trong 9,1 giây. API trả 12.000 đồng doanh thu, 8.000 đồng cọc đang giữ. |

## Sáu ca Quarantine chạy riêng sau gộp

Cả hai nhánh đã đánh dấu sáu ca này trước khi gộp. Không sửa assert hoặc nhãn test. Đã lấy lại origin/dev và kiểm tra SHA từ remote ngày 14/12/2026. Trên bản xuất riêng của fed5983, cả sáu ca vẫn tái hiện cùng kết quả. Năm ca chạy trực tiếp. Bản Git sạch thiếu appsettings.json nên ca Cum1 được chạy lại qua SqlServerWebFactory với cấu hình mẫu, khóa kiểm thử và SQL Server tạm, giữ nguyên phương thức test. Log local ở .local/dev-isolated.log và .local/live167.log.

| Ca | Kết quả quan sát |
|---|---|
| GetFacilityStaffsAsync_IncludesInactiveStaff_WithUserStatusInactive | Mong đợi 3, nhận 2 |
| ProcessCounterCashPayout_WithMoveOutRequestIdFallback_Succeeds | Không có bản ghi mong đợi |
| ChangePinAsync_ShouldSucceedAndReturnPendingSyncStatus_WhenValid | Mong đợi pending, nhận synced |
| SubmitInspectionReport_WhenDamageExceedsDeposit_ZerosOutAgreementDepositBalance | Mong đợi 0, nhận −500.000 |
| LookupReservationsAndGetMoveOuts_FiltersByStaffFacilityAndBlocksCrossFacility | Không có bản ghi mong đợi |
| Cum1_FullFlow_RegisterProfile_ReservePay_CheckInSwapCccd_Pin_AutoTransfer_MoveOutNegativeDebt | HTTP 401 khi gửi webhook SePay tại Cum1E2ETests.cs dòng 146. Lệnh PostAsJsonAsync không đặt riêng Apikey như BookingTermsLiveSqlTests. Cần kiểm tra fixture trước khi kết luận về môi trường thật |

## Chạy lại

Từ gốc repo, dùng SQL Server localhost có quyền tạo DB tạm cho LiveSql. Chạy Playwright sau khi API đã build lại và tài khoản demo đã sẵn sàng. Bỏ biến REVENUE_CAPTURE để đối chiếu trực tiếp với API.

```powershell
dotnet test backend/SelfStorageSystem.Tests --filter "Category!=Quarantine"
dotnet test backend/SelfStorageSystem.Tests --filter "Category=Quarantine"
Set-Location frontend
npm test
npm run lint
npm run build
npx playwright test customer-regression.spec.js flow1-booking-payment.spec.js --grep-invert "giả lập SePay" --workers=1
npx playwright test admin/revenue.spec.js --workers=1
```

Trước demo, kiểm tra thủ công cả hai vai trò, tháng có hoàn lớn hơn thu, biên giao tháng, trạng thái chờ hoàn và đối chiếu hóa đơn liên quan. Chưa xác nhận CI từ xa.

## Đối chiếu trước khi gửi PR vào dev

Đã mở [#177](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/177) và [#178](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/178). Xem [phân loại sáu ca Quarantine](2026-12-14-quarantine-triage.md).

- Backend Release trên bản xuất sạch f5e12a7 với cấu hình mẫu, lọc như CI và thu coverage. Đạt 635/635, không gồm LiveSql và Quarantine.
- Frontend cài bằng npm ci, lint 235 cảnh báo và 0 lỗi, unit 120/120 và build đạt. Cần có cả backend vì test khai báo hàng đọc StoredItemConstants.cs.
- Branch policy chỉ kích hoạt cho PR vào main. Kiểm tra local bằng chính đoạn Bash trong workflow và biến môi trường tương ứng. Chấp nhận dev và hotfix/demo cùng repo. Từ chối nhánh tính năng và dev từ fork. PR này vào dev nên không kích hoạt workflow đó.
