# GoBox · Đối chiếu BA và bàn giao QA ngày 14/12/2026

**Chưa đủ điều kiện nghiệm thu toàn luồng.** Đã kiểm tra thay đổi Customer trên nhánh `codex/customer-booking-billing` tại `9cec1c8`, so với `206fe44`. Chỉ sửa bộ kiểm thử và tài liệu bàn giao. Không thay đổi giá, sản phẩm hay cấu hình webhook để làm xanh kết quả.

## Môi trường và kết quả

Chrome 159.0.8154.58, tiếng Việt, múi giờ Việt Nam, Vite app.localhost:5173, API Development localhost:51283, SQL Server local SelfStoragePRN222. Dùng tài khoản seed trong [TESTING](../TESTING.md), khách Customer 1, cơ sở HCM-TD và HN-CG. Thanh toán qua giả lập Dev. Không chuyển tiền thật.

| Kiểm tra | Kết quả | Phạm vi |
|---|---|---|
| Frontend | 120/120 đạt, build đạt | Lint toàn FE có 235 cảnh báo. Lint các file E2E đã sửa không có cảnh báo. |
| Backend gốc | 630/636 đạt | Bản xuất từ Git 206fe44, cùng cấu hình local với nhánh mới |
| Backend hiện tại | 633/639 đạt | So tên và kết quả trong hai TRX, 636 bài chung có cùng trạng thái. Cả ba bài mới đạt. |
| API báo giá | 15/15 đạt | 5 kỳ × 3 gói, đối chiếu độc lập theo giá local |
| Playwright | 21/22 đạt. Hai ca thanh toán giả lập ở HCM-TD và HN-CG đạt, một ca giá HN-CG không đạt. | Đăng nhập, phân quyền, booking, thanh toán, mobile và liên kết trả kho |

## Đối chiếu yêu cầu với bằng chứng

| Yêu cầu | Kết quả và giới hạn |
|---|---|
| [SRS](../SRS.md) FR-1-01, 03, 05, 06 | Kiểm tra popup cơ sở, giá, tình trạng trống, chọn loại kho, ngày và báo giá. Không kết luận đã phủ toàn bộ bộ lọc, ảnh và lịch tương lai. |
| SRS FR-1-04 | SRS yêu cầu sơ đồ 2D. Test D6 hiện kiểm tra khách không chọn từng ô. BA cần phân biệt bản đồ chỉ xem và quyền chọn ô, chốt tài liệu áp dụng. |
| BR-RSV-02, [quy tắc đặt kho](../BOOKING_TERMS_AND_COVERAGE.md) | SRS ghi 1–12 tháng. Yêu cầu mới chỉ cho 1/3/6/12. FE và BE theo yêu cầu mới. Cần ghi rõ tập kỳ được phép trong SRS. |
| SRS mục ngoài phạm vi | SRS loại trừ bảo hiểm nhưng nhánh đã thu phí gói. Chưa kết nối hãng bảo hiểm. Cần chốt quyền lợi, thuế và chính sách hoàn trước khi mở bán. Lấy tận nhà chỉ nhận tư vấn, chặn thanh toán online đúng #91. |
| Giá HN-CG, [báo cáo PR 144](../reports/2026-12-13-pr144-e2e.md) | Kho nhỏ thường và đông lạnh đều 2.000 đ/tháng theo API, kỳ đầu BASIC cùng 5.000 đ. Test kỳ vọng đông lạnh cao hơn. Xác nhận bảng giá demo với BA. Nếu hai giá cố ý bằng nhau, tách kiểm tra quy tắc giá trên bộ seed có chênh lệch. Không sửa kỳ vọng thành ≥. |
| Cam kết theo yêu cầu giao diện | Đúng trình tự 5 khối. Hai ô ban đầu trống. Chỉ tổ hợp có đủ hai ô mới mở bước báo giá khi dữ liệu còn lại hợp lệ. Đây là ràng buộc FE. Backend chưa lưu hai xác nhận, thời điểm và phiên bản khách đọc. Cần quyết định có bắt buộc lưu bằng chứng hay không. |
| Bảo hiểm và chứng từ | Playwright 390 px kiểm tra gói 6 tháng, trần Nâng cao, file hỏng, 6 ảnh và chiều ngang trang. BookingTermsLiveSqlTests kiểm tra chứng từ bắt buộc, quyền staff trước/sau phân công, kỳ sau và chống trùng. Client cũ bỏ cả ba trường khai báo vẫn được phép theo tài liệu. |
| FR-1-07, 09, 10 | Thanh toán giả lập không chứng minh webhook công khai hoạt động. Cum1 dừng ở 401. FR-1-08, 11, 12 cần bổ sung kiểm tra liên vai trò về giữ chỗ, hết hạn và tiền hoàn trên môi trường nghiệm thu. |
| FR-3-07, [tổng quan thanh toán](../CUSTOMER_BILLING_OVERVIEW.md) | E2E so ba thẻ đã trả, chờ hoàn, đã hoàn với API, thao tác bộ lọc và chuyển hướng URL cũ. Test BE Overview kiểm tra thu từng phần, hoàn tiền, đối soát nội bộ và phạm vi khách hàng. Chưa xác nhận hoàn tiền thực tế. |

### Kiểm tra API có thể lặp lại

POST /api/v1/pricing/quote tại HN-CG, facilityId 2, unitTypeId 9, startDate 2026-12-14, không voucher. Dùng ngày còn hiệu lực khi chạy lại. Kiểm tra termDiscountPercent, monthlyDiscount, termDiscountAmount, insuranceAmount, firstPaymentAmount. Đơn vị đồng.

| Kỳ | Giảm tháng | Giảm cả kỳ | Kỳ đầu BASIC | ADVANCED | PREMIUM |
|---|---:|---:|---:|---:|---:|
| 1 | 0 | 0 | 5.000 | 55.000 | 125.000 |
| 3 | 100 | 300 | 4.900 | 154.900 | 364.900 |
| 6 | 200 | 1.200 | 4.800 | 304.800 | 724.800 |
| 12 | 300 | 3.600 | 4.700 | 604.700 | 1.444.700 |
| 2 | HTTP 422 | — | Từ chối | Từ chối | Từ chối |

## Sáu lỗi backend tái hiện trên cả hai commit

Ưu tiên xử lý Cum1 trước khi kết luận Flow 1–3. Xem [issue 164](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/164) và [ERROR_STATUS mục 4.8](../ERROR_STATUS.md). Tên file dưới đây thuộc backend/SelfStorageSystem.Tests tại 9cec1c8.

| Vị trí | Quan sát | Việc BE cần kiểm tra |
|---|---|---|
| Cum1E2ETests.cs:146 | POST webhook trả 401, tài liệu cũ ghi 500 | Client giữ Bearer của khách, không thiết lập khóa webhook test. Dùng client webhook riêng với cấu hình test hợp lệ. Bộ test khóa đúng/sai đã đạt. Không nới xác thực. |
| FacilityStaffServiceTests.cs:1618 | Chi hoàn tiền tại quầy, mong 1 bản ghi nhưng rỗng | Đối chiếu cách tìm theo moveOutRequestId |
| FacilityStaffServiceTests.cs:1071 | Cọc sau thiệt hại mong 0, thực tế −500.000 | Chốt quy tắc cọc âm và ghi nợ trước khi sửa assertion |
| FacilityStaffServiceTests.cs:977 | Truy vấn theo cơ sở mong 1 bản ghi nhưng rỗng | Kiểm tra phân công và dữ liệu fixture giữa hai cơ sở |
| FacilityManagerServiceTests.cs:1840 | Danh sách nhân sự mong 3, thực tế 2 | Kiểm tra yêu cầu hiển thị tài khoản inactive |
| CustomerRentalServiceTests.cs:808 | Đổi PIN mong pending, thực tế synced | Đối chiếu driver mô phỏng và trạng thái đồng bộ |

Cum1 ghi dữ liệu vào DB mà app đang dùng. Đã hủy qua API đúng hai giữ chỗ 10027, 10028 của hai lần chạy. Hai tài khoản Cum1 và lịch sử đơn vẫn còn. Không chạy Cum1 trên DB dùng chung. Log và TRX nội bộ nằm trong .local/qa-review*, không đưa dữ liệu tài khoản vào Git.

## Tester kiểm tra tay theo thứ tự ưu tiên

| Ưu tiên | Luồng, dữ liệu và thao tác | Kết quả cần thấy |
|---|---|---|
| P0 | Customer 1 chọn 3 tháng, Nâng cao, voucher hợp lệ và ảnh chứng từ. So số tiền từ form qua báo giá, QR, biên lai, rồi đối chiếu Staff. | Giảm kỳ thuê và voucher mỗi khoản đúng một lần. Phí bảo hiểm 150.000 đ chỉ thu kỳ đầu. Cùng mã đơn, cơ sở, kỳ thuê. |
| P0 | Hai khách chọn ô cuối cùng cùng kỳ. Để một đơn quá 15 phút, thử lại và đối chiếu trạng thái với Staff. | Không cấp trùng. Đơn hết hạn giải phóng ô, hóa đơn cũ mất hiệu lực. |
| P0 | Trên môi trường webhook được phép thử, xác nhận thanh toán, kiểm tra gửi lặp và bàn giao qua Staff. | Chỉ ghi nhận một khoản thu. Hợp đồng và PIN đúng giai đoạn. Ghi BLOCKED nếu chỉ có nút giả lập. |
| P0 | Flow 2–3, nhân viên đúng và khác cơ sở, kiểm tra chứng từ, đổi PIN, trả kho có thiệt hại vượt cọc, chi tiền và xem lại lịch sử. | Chỉ người được phân công đọc chứng từ. Đối soát số dư và từng lần chi với hóa đơn. Không cộng hai lần tiền hoàn. |
| P1 | Thử điện thoại thật, sáng/tối, Việt/Anh. Chọn nhanh 4 kỳ, đổi gói, tải 1 và 5 ảnh camera, quay lại từ báo giá, bỏ một cam kết. | Khung không nhảy, nội dung dễ đọc, ảnh giữ khi quay lại, nút tiếp tục bị khóa khi thiếu xác nhận. Tải lại trang phải chọn ảnh lại. |
| P1 | Chọn lấy tận nhà rồi quay về tự mang đến. Thử cập nhật hồ sơ khi thiếu địa chỉ. | Có cảnh báo và nút tư vấn. Không thanh toán nhầm luồng. Ghi rõ trường nào bị mất khi rời trang. |

## Quy trình cho các lần thay đổi sau

- Mỗi lần sửa, đối chiếu diff với SRS và quy tắc mới. Ghi rõ yêu cầu, kết quả mong đợi, bằng chứng và điểm mâu thuẫn. Chạy test liên quan trước, rồi build và hồi quy. Không tính ca chưa chạy là đạt.
- Trong frontend chạy `npm test`, `npm run build`, `npm run lint`. Trên DB test có hai cơ sở và ô trống, chạy `npm run test:e2e -- --workers=2 --reporter=list --timeout=55000`. Xem [cấu hình Chrome](../../frontend/e2e/README.md). Nếu chỉ chạy nhanh, lọc theo tên ca hoặc file thay đổi.
- Từ gốc repo chạy `dotnet test backend/SelfStorageSystem.Tests --filter "Category!=Quarantine&Category!=LiveSql"` cho vòng nhanh. Trước nghiệm thu chạy toàn bộ trên DB test riêng với `dotnet test backend/SelfStorageSystem.Tests -c QAReview --logger trx`. So tên bài lỗi với commit gốc có cùng cấu hình.
- Bàn giao kèm commit, vai trò, mã cơ sở, bước tái hiện, kỳ vọng, kết quả và ảnh đã che dữ liệu. Chỉ đóng các điểm trên sau khi có quyết định BA về giá và phạm vi, kết quả chạy lại và bằng chứng các ca P0. Không suy ra rằng phần còn lại của SRS đã đạt.

## Kiểm tra lại sau khi đổi phí bảo hiểm ngày 14/12/2026

Bảng ở trên ghi nhận giá cũ tại 9cec1c8. Sau khi cập nhật local, phí mỗi tháng BASIC, ADVANCED, PREMIUM lần lượt là 0, 2.000, 5.000 đồng. Trần gói giữ nguyên. Kiểm tra lại cùng dữ liệu HN-CG đạt 15/15, gồm 3 lượt từ chối kỳ 2 tháng. Tiền thanh toán đợt đầu theo thứ tự ba gói như sau.

| Kỳ | BASIC | ADVANCED | PREMIUM |
|---|---:|---:|---:|
| 1 | 5.000 | 7.000 | 10.000 |
| 3 | 4.900 | 10.900 | 19.900 |
| 6 | 4.800 | 16.800 | 34.800 |
| 12 | 4.700 | 28.700 | 64.700 |

FE 120/120 và build đạt. BE 633/633 đạt với bộ lọc Category!=Quarantine, gồm SQL kiểm tra phí 6.000 đồng cho ADVANCED 3 tháng. Hai ca Playwright liên quan đạt, gồm hàng 50 triệu chọn BASIC có trần dự kiến 20 triệu, cảnh báo vượt 30 triệu và đổi sang PREMIUM có trần dự kiến 50 triệu. Chưa kiểm thử việc chi bồi thường thực tế.

## Cập nhật tiếp theo · Trần gói thử nghiệm và đề xuất

Thay thế quy tắc cho phép vượt trần trong kết quả cũ. Gói Cơ bản, Nâng cao và Cao cấp nhận tối đa lần lượt 100.000, 500.000 và 1.000.000 đồng. Đúng bằng trần được chọn. Vượt một đồng thì khóa gói. Badge Đề xuất chỉ đánh dấu gói đủ trần rẻ nhất. Nếu lựa chọn cũ không còn hợp lệ, khách phải chọn lại.

- FE 120/120 và build đạt. BE 633/633 ngoài Quarantine, gồm kiểm tra HTTP 422 tại cả ba ngưỡng vượt một đồng.
- Playwright chạy song song có 2 ca quá thời gian chuyển trang đăng nhập. Chạy tuần tự lại đạt 3/3 gồm mobile, hai cam kết và đặt kho qua SePay giả lập. Xem giao diện 1.440 px tối và 390 px sáng. Không kiểm thử chi bồi thường thực tế.
