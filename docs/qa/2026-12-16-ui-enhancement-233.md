# GoBox – Kiểm thử UI Enhancement #233, 15–16/12/2026

## Phạm vi và tích hợp

Nhánh codex/home-feedback xuất phát từ 288a361 (#225). Kiểm tra ghép bằng Git index tạm với các tệp đang sửa, sau đó fast-forward lên e17c41c. Không có đường dẫn trùng giữa 15 tệp mới trên dev và phần đang sửa. Không cần chọn phiên bản thủ công.

| Thay đổi trên dev | Ảnh hưởng cần kiểm tra |
| --- | --- |
| #228 fdb0bbd | API, DTO, kiểm tra và giao diện BOM quản lý khung giá. Phiếu hỗ trợ trước nhận kho đối chiếu phân bổ theo đặt chỗ. Giữ nguyên mã ô gốc để tra cứu. |
| #234 04f77cf | LiveSql chuyển kho nhận đúng ngày bắt đầu hợp đồng. |
| #236 e17c41c | Cập nhật khung giá demo trong cùng ngày khi đồng bộ lại. |
| Tổng | 9 tệp backend, 5 frontend, 1 SQL, không có thay đổi docs trên dev trong khoảng này. |

## Tiêu chí chấp nhận theo docs/SRS.md

| Yêu cầu | Đối chiếu và bằng chứng |
| --- | --- |
| FR-1-01–03, FR-1-05–07 | Đúng cơ sở, giá, kích thước, tồn kho, báo giá và thông tin liên hệ. Kiểm tra hai cơ sở, kho thường và lạnh, chặn hàng cấm và thiếu cam kết qua các spec booking. |
| FR-1-04, FR-5-04 | Kiểm tra phân bổ còn gắn với đặt chỗ trước bàn giao, từ chối truy cập chéo tài khoản, mã gốc giữ nguyên. Test API CustomerLocationMapAndInvoicePeriodTests và test FE unitLocationMap. Sau thanh toán, flow1-booking-payment kiểm tra 12 ô, chọn đúng vị trí, nhãn lạnh A1-C và chưa cho vào kho. Manager có test xoay, chọn, xem chi tiết, dự phòng mất WebGL. |
| FR-1-09–10, FR-2-01 | QR, xác nhận thanh toán bằng giả lập Development, đối chiếu trạng thái confirmed từ API và giờ đến 14:00. Không có giao dịch ngân hàng thật. |
| FR-1-14–15, BR-INS-01/02/06 | Mobile kiểm tra lựa chọn duy nhất, tổng phí, hạn mức, định dạng, giới hạn số tệp, lỗi và thành công. SRS còn ghi chưa triển khai và nêu mức phí đề xuất khác cấu hình demo. Giữ giá API. Chưa xác nhận đầy đủ quy tắc bồi thường và snapshot từng hợp đồng. |
| FR-3-01–05 | Kiểm tra bổ sung trên dữ liệu demo hiện có với 5 ô, 2 cơ sở, bảng 4 dòng, đổi lựa chọn, menu, sơ đồ phóng to và mobile 390 px. Không khẳng định bao phủ mọi trạng thái nợ, ngày còn lại hoặc thiết bị khóa thật. |
| FR-3-08–15, Flow 6 | LiveSql kiểm tra chuyển kho, gia hạn, phân công kiểm tra trả kho, hoàn cọc và phí thiệt hại vượt cọc. |
| FR-4-03, FR-4-10 | Test dịch vụ, gợi ý khung giá BOM và đối chiếu doanh thu theo kỳ với API. Mô tả hiện trạng FR-4-03 trong SRS có trước #228. |

## Kết quả

- SQL Server riêng, cài mới và đồng bộ lần hai cùng ngày bằng scripts/sync-team-db.ps1. Verify_Core_Demo đạt, mỗi chi nhánh 12 mã khác nhau. Hai tên mới gắn với HCM-TD và HN-CG. Không reset DB làm việc.
- Frontend chạy npm run lint (có cảnh báo, không có lỗi), npm test (150/150), npm run build (đạt, cảnh báo import động apiClient). Không có script type-check riêng.
- Backend Release chạy dotnet test SelfStorageSystem.sln --filter "Category!=Quarantine" -c Release. Đạt 715/715, gồm 697 theo CI và 18 LiveSql.
- Trước khi sửa, 2 ca LiveSql trả kho lỗi HTTP 500 cả trên dev gốc vào đầu ngày. Giờ nhận giả lập 11:00 đi sau giờ trả lấy từ máy. Chuyển xử lý kiểm tra trả kho sang cùng TimeProvider với nhận kho. Giữ CHECK trong SQL và các assert về cọc, hóa đơn và phân công.
- Playwright 1.66.0 cài riêng ở bản sao FE, Chromium qua Microsoft Edge, 2 worker, API .NET và SQL Server local. Đạt 37/37 trên 9 spec. Sau khi bổ sung kiểm tra sơ đồ trước bàn giao, chạy lại 5/5 ca flow1-booking-payment trên API đã build lại. Ca bổ sung nhiều hợp đồng chạy riêng trên dữ liệu demo ở 5173. Không thay phiên bản trong lockfile. Log có kết nối SignalR bị ngắt khi điều hướng và lỗi tạo WebGL ở ca chủ động tắt WebGL. Chưa kiểm thử tải/kết nối dài hạn.
- Chạy riêng nhóm Quarantine đã bị loại khỏi CI. Cả dev gốc và nhánh này đạt 1/6, cùng 5 ca lỗi. Không sửa hay bỏ qua thêm assertion.

## Các ca Quarantine còn lỗi ở cả hai bản

- Cum1_FullFlow_RegisterProfile_ReservePay_CheckInSwapCccd_Pin_AutoTransfer_MoveOutNegativeDebt
- ChangePinAsync_ShouldSucceedAndReturnPendingSyncStatus_WhenValid
- ProcessCounterCashPayout_WithMoveOutRequestIdFallback_Succeeds
- SubmitInspectionReport_WhenDamageExceedsDeposit_ZerosOutAgreementDepositBalance
- LookupReservationsAndGetMoveOuts_FiltersByStaffFacilityAndBlocksCrossFacility

## Cần kiểm tra trực tiếp trước demo

Xác nhận vị trí ghim Google Maps ở mạng trình diễn, rà soát giao diện trên điện thoại thật, thử nhận thông báo khi kết nối lại. Nếu cần đối chiếu thanh toán thật, người phụ trách demo thực hiện theo docs/qa/real-payment-demo.md. Các ca tự động chỉ xác nhận luồng giả lập.
