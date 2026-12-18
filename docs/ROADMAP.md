# Roadmap sửa nghiệp vụ — dễ trước, khó sau

File này giữ **thứ tự và tiêu chí nghiệm thu** cho BR-01 → BR-07. **Trạng thái** từng BR lấy theo GitHub Issue có nhãn `business-rule` (BR chưa có issue: xem [ERROR_STATUS.md mục 3](ERROR_STATUS.md#3-lỗi-quy-tắc-nghiệp-vụ-br)), không theo các ô `[ ]` dưới đây.

- Baseline ban đầu: `main`, commit `c3bab26` (01/12/2026). Kết quả kiểm tra baseline (đã chuyển vào lịch sử git): [BASELINE_VERIFICATION.md](https://github.com/ThachTheStone/repo-B3W-update-testing/blob/9111bd767297b387c611ac9d4b1d3f97ff979373/docs/BASELINE_VERIFICATION.md).
- Cách làm: mỗi BR một nhánh `fix/br-0x-<tên>` tách từ `dev`, PR vào `dev` (xem [WORKFLOW.md](../WORKFLOW.md) mục 2–5). Nhánh `codex/business-rule-fixes` ghi trong bản khởi tạo không còn dùng.
- Tình trạng 05/12/2026: cả 7 BR đều **Mở**. BR-07 mức Cao, cùng gốc với E-03, đã có issue [#25](https://github.com/ThachTheStone/repo-B3W-update-testing/issues/25). BR-01 → BR-06 sẽ được mở issue khi bắt đầu làm.
- Góp ý của giảng viên sau buổi demo 08/12 sẽ được bổ sung vào đây và mở thành GitHub Issue.
- Quyết định nghiệp vụ ngày 06/12 cho Flow 1–5 (vai trò BOM, thanh toán SePay, gán ô, nhận kho, loại hàng): [design doc](srs/brainstorm/2026-12-06-demo-prd-design.md). Demo 08/12 chỉ chạy Flow 1–3; các quyết định này làm sau demo.

## 0. Chốt quy tắc và môi trường

- [ ] Chốt có cho chuyển cơ sở, upgrade, downgrade hay không; ai duyệt.
- [ ] Phân biệt hàng tự khai với biên bản staff xác nhận; chốt thẩm quyền duyệt ca/đền bù. *(06/12: khách khai loại hàng lúc đặt kho và kê khai từng món sau khi nhận kho; Staff không xác nhận từng lần ra vào — design doc D8, issue #36. Thẩm quyền duyệt ca/đền bù chưa chốt.)*
- [ ] Dùng database test riêng cho nhánh sửa, backup trước migration. Hai worktree không tự tách database.
- [ ] Ghi baseline smoke test và các ca tái hiện lỗi.

## 1. BR-01 — chính sách đổi kho (dễ)

- [ ] Tận dụng RentalSettings hiện có; trước tiên tài liệu hóa/config giới hạn. Chỉ thêm lưu DB và UI admin nếu nghiệp vụ cần thay đổi lúc chạy.
- [ ] Kiểm tra giá trị hợp lệ, quyền sửa, audit và cách xử lý hợp đồng đã vượt giới hạn mới.
- [ ] Nghiệm thu: giới hạn 3 cho phép lần 3, từ chối lần 4; API/FE hiển thị cùng giới hạn; customer không sửa được chính sách.

## 2. BR-02 — thống kê ra/vào theo giờ (dễ–vừa)

- [ ] Xác định AccessEvents ghi lượt mở cửa, lần thử hay lượt người; đặt nhãn đúng dữ liệu.
- [ ] Tổng hợp sự kiện hợp lệ theo giờ địa phương, cơ sở, khoảng ngày; manager chỉ cơ sở được giao, admin xem toàn hệ thống.
- [ ] Nghiệm thu: tổng biểu đồ khớp log, phân biệt thất bại/thành công, kiểm tra biên ngày và dữ liệu trống.

## 3. BR-03 — xin đổi ca (vừa)

- [ ] Request pending/approved/rejected/cancelled, lý do, ca đề xuất, người duyệt và lịch sử.
- [ ] Kiểm tra ca quá hạn, trùng ca, đúng cơ sở, người thay thế đủ quyền; chỉ áp dụng lịch sau duyệt.
- [ ] Nghiệm thu: duyệt lặp không đổi lịch lần nữa; từ chối giữ lịch; không tạo khoảng trống nhân sự ngoài quy tắc đã chốt.

## 4. BR-04 — xác nhận nhập/xuất hàng (vừa)

- [ ] Request nhập/xuất/điều chỉnh → staff xác nhận số lượng hoặc từ chối kèm lý do.
- [ ] Tách số khai báo và số xác nhận; lưu ảnh/bằng chứng/lịch sử, không cho khách sửa lịch sử đã xác nhận.
- [ ] Nghiệm thu: từ chối không đổi tồn xác nhận, xuất không vượt tồn, xác nhận lặp không cộng/trừ hai lần.
- [ ] Không suy ra sức chứa chỉ từ số món; nếu giới hạn thể tích cần thông tin kích thước tương ứng.

## 5. BR-05 — lịch hẹn có staff (vừa–khó)

- [ ] Slot gắn giờ hoạt động, lịch nhân sự và sức phục vụ; kiểm tra lúc tạo/xác nhận hẹn.
- [ ] Chặn hai yêu cầu đồng thời vượt sức chứa slot.
- [ ] Đổi ca có lịch hẹn phải có người thay hoặc quy trình đổi hẹn/thông báo.
- [ ] Nghiệm thu: không đặt slot không có nhân sự, không mất người trực âm thầm; không chỉ thêm điều kiện chặn staff ngoài ca rồi bỏ khách mắc kẹt.

## 6. BR-06 — đền bù hàng hỏng (khó)

- [ ] Ticket → bằng chứng hàng đã xác nhận → đánh giá trách nhiệm/giá trị → manager duyệt/từ chối → ghi nhận chi trả.
- [ ] Phân biệt đền bù tài sản với hoàn tiền thuê/cọc; quy tắc mức trần/trách nhiệm phải được nhóm chốt.
- [ ] Bắt đầu bằng chi trả thủ công có chứng từ; chưa tự động kết nối ngân hàng.
- [ ] Nghiệm thu: không chi chưa duyệt, không chi trùng, không sửa ngược chứng cứ/giá trị đã chốt mà mất lịch sử.

## 7. BR-07 — chuyển kho đúng bàn giao (khó nhất)

- [ ] Áp dụng cùng quy tắc cho cả nhánh miễn phí, trả phí và xử lý thủ công.
- [ ] Request → duyệt nếu cần → thanh toán nếu cần → chờ chuyển → xác nhận bàn giao kho cũ → nhận kho mới → hoàn tất.
- [ ] Thanh toán không tự giải phóng kho cũ; giữ chỗ kho mới không cho thuê trùng, giải phóng đúng khi hủy/hết hạn.
- [ ] Cập nhật allocation, quyền truy cập/PIN, giá thuê, cọc và cơ sở theo thời điểm nghiệp vụ đã chốt.
- [ ] Nghiệm thu: chuyển ngày tương lai giữ kho cũ đang chứa hàng; hủy, hết hạn, webhook trễ/lặp và thao tác đồng thời không gây phân bổ/tiền trùng.

## Kết thúc từng đợt

- [ ] Chạy kiểm tra phù hợp, lưu kết quả và commit; cập nhật README/API/business rules cùng thay đổi.
- [ ] Retest thuê → thanh toán sandbox → check-in; đổi ca có hẹn; nhập/xuất; sự cố/đền bù; chuyển kho/hủy.
- [ ] Review phân quyền customer/staff/manager/admin; đối chiếu số tiền và dữ liệu trước/sau.

Thứ tự trên là độ khó triển khai, không phải mức rủi ro: BR-07 cần được hạn chế trong môi trường thật ngay khi phát hiện, dù thực hiện cuối roadmap.
