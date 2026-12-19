# Tài liệu Đặc tả Phân quyền (Role & Capabilities) & 6 Quy trình Nghiệp vụ Cốt lõi
## Hệ thống Quản lý và Cho thuê Kho Tự Phục vụ (Self-Storage Facility Management System)

> **Cập nhật ngày:** 18/12/2026
> **Phiên bản:** v3.1. Phạm vi quyền theo [SRS mục 10](SRS.md).

---

## MỤC LỤC
1. [Bảng định danh Role trong hệ thống](#1-bảng-định-danh-role-trong-hệ-thống)
2. [Chuẩn hóa mô tả nghiệp vụ 5 vai trò](#2-chuẩn-hóa-mô-tả-nghiệp-vụ-5-vai-trò)
3. [Ma trận quyền hạn chi tiết (Capabilities Matrix)](#3-ma-trận-quyền-hạn-chi-tiết-capabilities-matrix)
4. [Đặc tả 6 Quy trình Nghiệp vụ Cốt lõi](#4-đặc-tả-6-quy-trình-nghiệp-vụ-cốt-lõi)
   - [Quy trình 1: Đặt kho, Thanh toán & Nhận kho (Check-in Handover)](#quy-trình-1-đặt-kho-thanh-toán--nhận-kho-check-in-handover)
   - [Quy trình 2: Đang thuê – Gia hạn & Xử lý Quá hạn (Delinquency)](#quy-trình-2-đang-thuê--gia-hạn--quá-hạn-delinquency)
   - [Quy trình 3: Xử lý Sự cố Kho trong lúc thuê (Bảo trì vs. Hư hại)](#quy-trình-3-xử-lý-sự-cố-kho-trong-lúc-thuê-bảo-trì-vs-hư-hại)
   - [Quy trình 4: Đổi cơ sở / Đổi kho theo nhu cầu (Transfer Request)](#quy-trình-4-đổi-cơ-sở--đổi-kho-theo-nhu-cầu-transfer-request)
   - [Quy trình 5: Trả kho & Hoàn tiền cọc (Move-out & Refund Approval)](#quy-trình-5-trả-kho--hoàn-tiền-cọc-move-out--refund-approval)
   - [Quy trình 6: Phân định vai trò Quản lý Vận hành (FM, BOM và Admin)](#quy-trình-6-phân-định-vai-trò-quản-lý-vận-hành-manager-vs-admin)
5. [Báo cáo Dọn dẹp Mã nguồn & Giao diện Dư thừa (Cleanup Report)](#5-báo-cáo-dọn-dẹp-mã-nguồn--giao-diện-dư-thừa-cleanup-report)

---

## 1. Bảng định danh Role trong hệ thống

| Tên hiển thị (Display Name) | Mã Role chuẩn DB / Backend (`RoleConstants.cs`) | Frontend Key (`roles.js`) | Phạm vi dữ liệu & Tác nghiệp (Scope) |
| :--- | :--- | :--- | :--- |
| **System Administrator** | `system_administrator`<br/>*(Bí danh: `admin`, `system_admin`)* | `USER_ROLES.SYSTEM_ADMINISTRATOR` | Quản trị tài khoản, phân công và nhật ký toàn hệ thống. Chỉ xem chính sách kinh doanh. |
| **Business Operations Manager** | `business_operations_manager` | `USER_ROLES.BUSINESS_OPERATIONS_MANAGER` | Quản lý mạng lưới, mặt bằng, giá, voucher và chính sách trên mọi cơ sở |
| **Facility Manager** | `facility_manager`<br/>*(Bí danh: `manager`)* | `USER_ROLES.FACILITY_MANAGER` | Theo cơ sở kho được phân công (Facility Scoped) |
| **Facility Staff** | `facility_staff`<br/>*(Bí danh: `staff`)* | `USER_ROLES.FACILITY_STAFF` | Nghiệp vụ tác nghiệp tại cơ sở kho đang trực |
| **Storage Customer** | `storage_customer`<br/>*(Bí danh: `customer`)* | `USER_ROLES.CUSTOMER` | Chỉ truy cập dữ liệu cá nhân của chính mình |

> [!NOTE]
> Mỗi cổng yêu cầu vai trò tương ứng. Manager chỉ vào web Staff khi có thêm vai trò Staff. Các API dùng chung vẫn kiểm tra nghiệp vụ và cơ sở. BOM và Admin không kế thừa quyền Manager. Tài khoản kiêm nhiệm vẫn cần phân công cơ sở khi tác nghiệp với quyền Manager.

---

## 2. Chuẩn hóa mô tả nghiệp vụ 5 vai trò

### 👤 Customer (Khách thuê kho)
- **Trước khi thuê:** Xem danh mục cơ sở kho, tìm kiếm kích thước/loại kho phù hợp (`catalog:view`), đặt giữ chỗ và ký hợp đồng thuê kho trực tuyến (`reservation:create`).
- **Thanh toán:** Thanh toán trực tuyến tiền thuê + tiền đặt cọc qua cổng VietQR / Ngân hàng SePay (`payment:create`).
- **Nhận quyền truy cập cá nhân:** Nhận mã QR Check-in vào cổng và mã PIN 6 số điện tử mở khóa kho cá nhân (`unit:access`). **Giao diện chỉ hỗ trợ khách thuê trực tiếp. Bảng và API ủy quyền cũ còn tồn tại ngoài phạm vi SRS.**
- **Trong quá trình thuê:**
  - Tự gia hạn hợp đồng và thanh toán online trực tiếp trên hệ thống (`payment:create`).
  - Gửi yêu cầu chuyển ô kho / đổi cơ sở lưu trữ (`unit:transfer`), chờ Manager phê duyệt.
  - Khai báo danh mục đồ lưu trữ (Inventory) và gửi ticket báo hỏng / sự cố kỹ thuật kho (`support:ticket`).
  - Gửi yêu cầu trả kho (`unit:move_out`) và xem bảng ước tính (preview) hoàn tiền cọc trước khi xác nhận.

### 🛡️ Facility Staff (Nhân viên tác nghiệp tại kho)
- **Lịch làm việc:** Xem lịch đi làm và ca trực được phân công tại cơ sở (`shift:view`), thực hiện điểm danh ca trực (Check-in/Check-out ca).
- **Xác thực & Bàn giao kho:**
  - Quét mã QR xác thực khách hàng khi ra vào cổng, nhận kho hoặc làm thủ tục trả kho (`qr:verify`, `qr:confirm`).
  - **Lập biên bản bàn giao kho (Handover Check-in)** (`handover:check`) cùng khách hàng đồng kiểm tra hiện trạng niêm phong, ổ khóa và vệ sinh. *(Tuyệt đối Staff không tạo hợp đồng thuê kho mà chỉ quét QR xác thực và lập biên bản bàn giao kho dựa trên hợp đồng khách đã tạo online).*
- **Quản lý hiện trạng vật lý:**
  - Xem sơ đồ và danh sách ô kho tại cơ sở (`unit:list`, `unit:view`).
  - Cập nhật hiện trạng vật lý kho sang `available`, `maintenance`, hoặc `cleaning` (`unit:update_status`).
  - Khóa cửa điện tử kho đối với các hợp đồng nợ quá hạn chưa thanh toán (`unit:lock`).
- **Xử lý sự cố & Phụ phí:**
  - Tiếp nhận và xử lý các ticket dọn dẹp, kiểm tra kỹ thuật, sự cố an ninh (`ticket:assign`, `ticket:complete`).
  - Đề xuất phụ phí phạt hư hại / dọn dẹp gửi Manager phê duyệt (`ticket:propose_charge`).

### 🏢 Facility Manager (Quản lý cơ sở kho)
- **Giám sát & Doanh thu:** Theo dõi Dashboard thống kê hiệu suất, tỷ lệ lấp đầy (Occupancy Rate) và doanh thu tại cơ sở phụ trách (`facility:dashboard`).
- **Điều phối nhân sự:** Theo dõi bảng việc và giao nhiệm vụ tác nghiệp cho Facility Staff (`facility:staff_tasks`, `facility:staff_list`).
- **Quản lý hợp đồng & Ô kho:**
  - Quản lý danh mục hợp đồng thuê đang hoạt động tại cơ sở (`facility:rentals`).
  - Cập nhật ảnh và ghi chú ô kho, xem mặt bằng đã xuất bản (`facility:units`, `facility:map_layout`). Manager không có quyền thêm, xóa ô hay ghi bố cục qua UI hoặc API, kể cả khi chưa có mặt bằng.
- **Phê duyệt nghiệp vụ:**
  - Phê duyệt hoặc từ chối yêu cầu chuyển kho / đổi cơ sở của khách hàng (`facility:transfer_requests`).
  - Phê duyệt hoặc điều chỉnh đề xuất phụ phí phạt hư hại / dọn dẹp từ Staff (`facility:charge_proposals`).
  - Phê duyệt hoàn trả tiền cọc cho khách hàng sau khi đã cấn trừ công nợ và chi phí hư hại (`facility:refund_approvals`).
- **Xử lý nợ & Chính sách:**
  - Quản lý các hợp đồng quá hạn, nợ xấu (`facility:debts`).
  - Xem giá tại cơ sở, biểu phí và chương trình khuyến mãi.

### Business Operations Manager (Quản lý vận hành kinh doanh)
- Chỉ BOM được đặt giá nhanh, lưu hoặc xóa nháp và xuất bản mặt bằng tại `/ops/warehouse-builder`. Mỗi khu có 12 vị trí cố định. Chỉ tạo nhanh theo số lượng. Chỉ BOM có thể xác nhận xóa mềm ô khả dụng chưa từng phát sinh nghiệp vụ (FR-4-20). Các ô đã xuất bản khác giữ nguyên vị trí.
- Admin xem sơ đồ đã công bố. Staff và Manager xem theo cơ sở được phân công. Khách xem khu của hợp đồng mình và không thấy thông tin khách khác.
- Quản lý cơ sở, loại kho, giá, khung giá, biểu phí, chính sách thuê, bảo hiểm và voucher. Miễn phí chậm trả theo FR-4-12.
- Xem báo cáo, hợp đồng, trạng thái thanh toán và yêu cầu bồi thường liên cơ sở. Không điều phối đơn, nhân sự, hỗ trợ, chuyển kho, phê duyệt phụ phí hay hoàn tiền.

### ⚙️ System Administrator (Quản trị viên toàn hệ thống)
- **Quản trị toàn mạng lưới:** Xem báo cáo tổng hợp doanh thu và hoạt động của toàn bộ mạng lưới chi nhánh kho (`AdminOverview`).
- **Giám sát cơ sở** gồm thông tin chi nhánh và loại kho.
- **Quản lý người dùng & Phân công:** Tạo tài khoản, khóa/mở khóa tài khoản, phân quyền Role, và điều động/phân công nhân viên, quản lý vào từng cơ sở (`users:manage`, `staff_assignment:manage`).
- **Giám sát chính sách** gồm quyền xem giá, khung giá, biểu phí và chính sách thuê.
- **Kiểm toán an toàn:** Quản trị nhật ký hệ thống và bảo mật (Audit Logs và Lịch sử đăng nhập).

---

## 3. Ma trận quyền hạn chi tiết (Capabilities Matrix)

Hệ thống định danh quyền hạn chi tiết thông qua dịch vụ Backend [`CapabilitiesService.cs`](../backend/SelfStorageSystem.Infrastructure/Services/CapabilitiesService.cs) và Frontend [`roles.js`](../frontend/src/constants/roles.js):

Các mã dưới đây là quyền do dịch vụ trả về. Quyền gọi API dùng chung và giới hạn cơ sở được quy định riêng tại SRS mục 10.

| Vai trò | Mã quyền |
|---|---|
| Customer | `catalog:view`, `reservation:create`, `agreement:view`, `unit:access`, `unit:transfer`, `unit:move_out`, `invoice:view`, `payment:create`, `support:ticket` |
| Staff | `handover:check`, `qr:verify`, `qr:confirm`, `unit:list`, `unit:view`, `unit:update_status`, `unit:lock`, `ticket:list`, `ticket:assign`, `ticket:propose_charge`, `ticket:complete` |
| Manager | `facility:dashboard`, `facility:rentals`, `facility:units`, `facility:unit_status`, `facility:map_layout`, `facility:transfer_requests`, `facility:staff_list`, `facility:staff_tasks`, `facility:refund_approvals`, `facility:charge_proposals`, `facility:debts`, `pricing:fees_view` |
| BOM | `operations:dashboard`, `operations:facilities`, `facilities:manage`, `pricing_policy:manage`, `operations:pricing`, `operations:policies`, `operations:reports`, `pricing:rates_manage`, `promotions:manage`, `pricing:fees_view`, `pricing:fees_manage` |
| Admin | `users:manage`, `staff_assignment:manage`, `audit:view`, `login_history:view`, `operations:dashboard`, `operations:reports`, `facilities:view`, `pricing:rates_view`, `pricing:fees_view`, `pricing_policy:view` |

---

## 4. Đặc tả 6 Quy trình Nghiệp vụ Cốt lõi

```mermaid
flowchart TD
    subgraph P1["Quy trình 1: Đặt kho & Check-in"]
        C1["Khách duyệt kho online"] --> C2["Đặt giữ chỗ & Ký hợp đồng"]
        C2 --> C3["Thanh toán Thuê + Cọc"]
        C3 --> C4["Nhận QR Check-in & PIN 6 số"]
        C4 --> S1["Staff quét QR verify"]
        S1 --> S2["Lập biên bản Handover & Mở kho"]
    end

    subgraph P2["Quy trình 2: Gia hạn & Quá hạn"]
        R1["Khách tự gia hạn online"] --> R2["Thanh toán & Cộng thêm hạn"]
        R3["Hết hạn không đóng tiền"] --> D1["Hệ thống chuyển Delinquent"]
        D1 --> M1["Manager gửi nhắc nợ"]
        D1 --> S3["Staff khóa cửa điện tử"]
    end

    subgraph P3["Quy trình 3: Xử lý Sự cố"]
        I1["Khách gửi ticket sự cố"] --> I2{"Nguyên nhân sự cố"}
        I2 -- Khách quan: Hư hỏng kho --> M2["Bảo trì kho & Đổi kho tương đương"]
        I2 -- Chủ quan: Khách làm hư hại --> S4["Staff lập đề xuất phạt"]
        S4 --> M3["Manager duyệt mức phạt"]
    end

    subgraph P4["Quy trình 4: Chuyển kho / Đổi cơ sở"]
        T1["Khách gửi yêu cầu chuyển kho"] --> T2["Manager duyệt chuyển kho"]
        T2 --> T3["Thanh toán chênh lệch / dọn dẹp"]
        T3 --> S5["Staff bàn giao kho mới & Trả kho cũ"]
    end

    subgraph P5["Quy trình 5: Trả kho & Hoàn cọc"]
        O1["Khách gửi yêu cầu trả kho & Xem preview"] --> S6["Staff quét QR nghiệm thu kho"]
        S6 --> M4["Manager duyệt hoàn cọc = Cọc - Nợ - Phạt"]
        M4 --> S7["Staff vệ sinh xong -> Kho available"]
    end
```

### Quy trình 1: Đặt kho, Thanh toán & Nhận kho (Check-in Handover)
1. **Tìm kiếm & Giữ chỗ:** Khách hàng (Customer) truy cập danh mục kho (`catalog:view`), chọn cơ sở, tầng và kích thước kho mong muốn. Sau đó tiến hành tạo đơn đặt giữ chỗ và ký hợp đồng trực tuyến (`reservation:create`).
2. **Thanh toán:** Khách hàng thanh toán trọn gói **Tiền thuê kho kỳ đầu + Tiền đặt cọc bảo đảm** qua cổng thanh toán tích hợp VietQR / Ngân hàng SePay (`payment:create`).
3. **Cấp phát quyền ra vào:** Sau khi thanh toán thành công, hệ thống sinh Hợp đồng điện tử kích hoạt (`agreement:view`), tạo mã **QR Check-in** vào cổng cơ sở và cấp **mã PIN điện tử 6 số** cá nhân (`unit:access`) cho chính khách hàng. Chia sẻ quyền ra vào cho bên thứ ba đã bị loại khỏi phạm vi SRS.
4. **Tác nghiệp Check-in tại cơ sở:** Khách hàng đến điểm kho, xuất trình mã QR Check-in trên điện thoại.
5. **Xác thực & Biên bản bàn giao:**
   - Nhân viên trực quầy (Staff) dùng camera quét mã QR của khách (`qr:verify`).
   - Staff dẫn khách đến vị trí ô kho, đồng kiểm tra tình trạng vật lý (ổ khóa, đèn, vệ sinh, niêm phong).
   - Staff lập **Biên bản bàn giao kho (Handover Check-in)** trên hệ thống (`handover:check`) và xác nhận hoàn tất mở quyền truy cập (`qr:confirm`). Hợp đồng chuyển sang trạng thái chính thức `Active`.

---

### Quy trình 2: Đang thuê – Gia hạn & Quá hạn (Delinquency)
#### A. Gia hạn tự phục vụ (Self-service Renewal)
1. Khách hàng đăng nhập vào trang cá nhân, chọn hợp đồng đang thuê và bấm **Gia hạn hợp đồng (Renew Agreement)**.
2. Khách hàng chọn số tháng muốn gia hạn (1 - 12 tháng). Hệ thống tự động tính toán tiền thuê mới theo đơn giá niêm yết hiện hành kèm các chiết khấu (nếu có).
3. Khách hàng thực hiện thanh toán online (`payment:create`).
4. Hệ thống ghi nhận thanh toán thành công, tự động cộng thêm số ngày tương ứng vào ngày kết thúc hợp đồng (`agreement.endsAt`), đồng bộ hiển thị lên danh sách quản lý của Manager (`facility:rentals`).

#### B. Quá hạn thanh toán & Xử lý nợ xấu (Delinquency & Lockout)
1. Khi hợp đồng đến ngày hết hạn mà khách hàng chưa gia hạn hoặc chưa thanh toán tiền thuê kỳ tiếp theo, hệ thống tự động gắn cờ trạng thái `Overdue` / `Delinquent`.
2. Manager theo dõi danh sách các hợp đồng nợ quá hạn tại cơ sở (`facility:debts`), kích hoạt gửi thông báo nhắc nợ tự động qua Email/SMS và ngưng cấp quyền ra vào tự động.
3. Đồng thời, Staff tại cơ sở thực hiện thao tác khóa chốt điện tử của ô kho (`unit:lock`) để ngăn khách tự ý ra vào lấy đồ khi chưa thanh toán công nợ.

---

### Quy trình 3: Xử lý Sự cố Kho trong lúc thuê (Bảo trì vs. Hư hại)
#### Trường hợp 1: Sự cố khách quan do hạ tầng (Dột, ẩm, kẹt cửa, lỗi cảm biến)
1. Khách hàng phát hiện sự cố, chụp ảnh hiện trường và gửi Ticket hỗ trợ trên ứng dụng (`support:ticket`).
2. Staff nhận thông báo, nhận xử lý ticket (`ticket:assign`), kiểm tra thực địa và cập nhật trạng thái ô kho sang **Bảo trì** (`unit:update_status` = `maintenance`).
3. Nếu sự cố nghiêm trọng không thể khắc phục ngay, Manager phê duyệt chuyển khách sang một ô kho khác tương đương tại cơ sở mà không phát sinh thêm chi phí (`facility:transfer_requests`).

#### Trường hợp 2: Khách hàng làm hư hại cơ sở vật chất (Gãy chốt, bẩn sàn, làm hỏng cửa)
1. Staff phát hiện hư hại trong quá trình kiểm tra định kỳ hoặc khi khách thao tác, tiến hành chụp ảnh bằng chứng hiện trường.
2. Staff tạo đề xuất phụ phí bồi thường hư hại / phí dọn dẹp gửi lên hệ thống (`ticket:propose_charge`).
3. Manager xem xét biên bản, đối chiếu với danh mục biểu phí chuẩn của hệ thống và phê duyệt mức phí phạt (`facility:charge_proposals`).
4. Phụ phí này được tự động cộng vào hóa đơn công nợ của khách hàng hoặc cấn trừ trực tiếp vào tiền cọc khi trả kho.

---

### Quy trình 4: Đổi cơ sở / Đổi kho theo nhu cầu (Transfer Request)
1. **Khách hàng gửi yêu cầu:** Khách hàng gửi yêu cầu đổi kho hoặc chuyển đổi cơ sở lưu trữ (`unit:transfer`), chọn ngày dọn đi ở cơ sở cũ và ngày dự kiến chuyển vào cơ sở mới.
2. **Manager thẩm định:** Facility Manager của cơ sở kiểm tra tính khả dụng của ô kho mục tiêu và tình trạng công nợ hiện tại của khách hàng để tiến hành phê duyệt (`facility:transfer_requests`).
3. **Thanh toán chênh lệch:** Hệ thống tính toán khoản tiền chênh lệch giá thuê giữa 2 loại kho và phí dịch vụ dọn dẹp (nếu có). Khách hàng thanh toán khoản chênh lệch này online (`payment:create`).
4. **Tác nghiệp bàn giao:** Staff cơ sở cũ kiểm tra kho cũ (chuyển sang trạng thái `cleaning`), hoàn tất trả kho cũ; Staff cơ sở mới thực hiện quét mã QR và bàn giao ô kho mới cho khách hàng.

---

### Quy trình 5: Trả kho & Hoàn tiền cọc (Move-out & Refund Approval)
1. **Khách yêu cầu trả kho:** Khách hàng gửi yêu cầu trả kho trên ứng dụng (`unit:move_out`), chọn ngày dọn đồ ra khỏi kho. Hệ thống cung cấp bảng **Preview hoàn cọc** để khách nắm rõ ước tính số tiền cọc nhận lại.
2. **Nghiệm thu tại cơ sở:** Khách hàng dọn sạch đồ ra khỏi ô kho và gặp Staff. Staff quét mã QR xác nhận yêu cầu trả kho (`qr:verify`), tiến hành kiểm tra nghiệm thu ô kho thực tế:
   - *Nếu kho nguyên vẹn, sạch sẽ:* Staff xác nhận trả kho thành công (`qr:confirm`), ô kho chuyển sang trạng thái chờ vệ sinh (`cleaning`).
   - *Nếu kho bị hư hại / rác thải tồn đọng:* Staff chụp ảnh và lập đề xuất phụ phí phạt hư hại / dọn dẹp (`ticket:propose_charge`).
3. **Manager duyệt hoàn tiền cọc:** Facility Manager vào khu vực duyệt hoàn tiền (`facility:refund_approvals`):
   $$\text{Tiền hoàn trả thực tế} = \text{Tiền đặt cọc ban đầu} - \text{Công nợ thuê còn thiếu} - \text{Phí phạt hư hại / dọn dẹp đã duyệt}$$
   - Nếu kết quả dương: Hệ thống thực hiện lệnh hoàn tiền về tài khoản ngân hàng của khách hàng.
   - Nếu kết quả âm (chi phí hư hại vượt tiền cọc): Hệ thống gửi yêu cầu yêu cầu khách đóng bù phần tiền chênh lệch.
4. **Khôi phục trạng thái kho:** Staff thực hiện dọn dẹp vệ sinh kho, bấm hoàn tất ticket dọn dẹp (`ticket:complete`). Ô kho tự động chuyển trạng thái về **Sẵn sàng cho thuê** (`available`).

---

### Quy trình 6: Phân định vai trò Quản lý Vận hành (FM, BOM và Admin)

```mermaid
graph TD
    subgraph ADMIN["System Administrator (Toàn hệ thống)"]
        A1["AdminOverview: Tổng doanh thu toàn mạng lưới"]
        A2["Xem danh sách cơ sở"]
        A3["User Management: Tạo user, phân quyền role"]
        A4["Staff Assignment: Gán nhân sự vào từng cơ sở"]
        A5["Xem chính sách và biểu phí"]
        A6["Audit & Security: Kiểm tra nhật ký & bảo mật"]
    end

    subgraph MANAGER["Facility Manager (Cấp cơ sở chi nhánh)"]
        M1["Facility Dashboard: Tỷ lệ lấp đầy & doanh thu cơ sở"]
        M2["Bảng việc và phân công Staff"]
        M3["Rentals Management: Giám sát hợp đồng thuê tại cơ sở"]
        M4["Xem bản đồ ô kho theo khu đã công bố"]
        M5["Transfer Review: Duyệt khách đổi kho / chuyển cơ sở"]
        M6["Charge Review: Phê duyệt đề xuất phạt hư hại từ Staff"]
        M7["Refund Review: Duyệt hoàn cọc cấn trừ công nợ"]
        M8["Delinquent Review: Quản lý nợ xấu & nhắc nợ"]
        M9["Xem giá thuê và khuyến mãi"]
    end

    subgraph BOM["Business Operations Manager"]
        B1["Cấu hình cơ sở, giá, phí, chính sách và voucher"]
        B2["Giám sát kinh doanh liên cơ sở"]
        B3["Thiết kế và xuất bản khu 3D"]
    end
```

- **Facility Manager (Quản lý cấp cơ sở):**
  - Chịu trách nhiệm toàn diện về hiệu quả vận hành và an ninh của một cơ sở kho cụ thể.
  - Giao nhiệm vụ và giám sát nhân viên Staff tại cơ sở.
  - Toàn quyền phê duyệt các quyết định tài chính/vận hành liên quan đến khách hàng: Duyệt chuyển kho, duyệt đề xuất phụ phí bồi thường hư hại, duyệt hoàn trả tiền đặt cọc sau khi cấn trừ nợ.
  - Xem sơ đồ ô kho và tra cứu giá thuê tại cơ sở.
- **Business Operations Manager (Quản lý vận hành kinh doanh):**
  - Quản lý mạng lưới, thiết kế và xuất bản khu 3D, thiết lập biểu giá, phí, chính sách và voucher. Theo dõi kết quả tại mọi cơ sở.
- **System Administrator (Quản trị viên toàn hệ thống):**
  - Không can thiệp vào các tác nghiệp quầy lẻ tẻ của từng ca trực hàng ngày.
  - Xem danh sách cơ sở, giá và chính sách.
  - Quản lý tập trung toàn bộ danh sách tài khoản người dùng, phân bổ vai trò (`storage_customer`, `facility_staff`, `facility_manager`, `business_operations_manager`, `system_administrator`), và điều động phân công nhân sự làm việc tại các chi nhánh kho.
  - Giám sát nhật ký hệ thống và lịch sử đăng nhập.

---

## 5. Báo cáo Dọn dẹp Mã nguồn & Giao diện Dư thừa (Cleanup Report)

Trong đợt rà soát và chuẩn hóa này, các thành phần code và UI thừa đã được dọn dẹp triệt để:

### 1. Các file và component đã xóa bỏ:
- **Tính năng ủy quyền quản lý kho (Shared Access):**
  - Đã xóa `src/components/AuthorizedMembers.jsx` và `src/components/AddAuthorizedMember.jsx`.
  - Đã xóa các phương thức gọi API ủy quyền trong `src/api/rentalService.js`.
  - Đã gỡ bỏ toàn bộ giao diện quản lý thành viên ủy quyền trong `src/pages/StoragePass.jsx`.
- **Tính năng Staff làm hợp đồng / Walk-in booking:**
  - Đã xóa `src/components/StaffWalkInBooking.jsx` và `src/api/staffBookingService.js` (Staff không tạo hợp đồng mới, chỉ check-in handover hợp đồng khách đã tạo online).
- **Các component tác nghiệp cũ không dùng (đã có component mới thay thế):**
  - Đã xóa `src/components/StaffLogisticsTickets.jsx` (đã thay bằng `StaffDashboard.jsx`).
  - Đã xóa `src/components/StaffQrOperations.jsx` (đã tích hợp vào `StaffReservationLookup.jsx`).
  - Đã xóa `src/components/StaffUnitGrid.jsx` (đã thay bằng `StaffFacilityUnits.jsx`).
- **Các trang Mock Admin cũ (không có route trong AppRoutes):**
  - Đã xóa 6 trang prototype: `AdminContractsCustomers.jsx`, `AdminFacilityManagement.jsx`, `AdminOperationsOverview.jsx`, `AdminSecurityCenter.jsx`, `AdminStaffScheduling.jsx`, `AdminUserManagement.jsx`.
  - Đã xóa 11 hooks mock liên quan: `useContracts.js`, `useFacilityManagement.js`, `useOperationsOverview.js`, `usePricingPolicy.js`, `useSecurityCenter.js`, `useStaffDashboard.js`, `useStaffScheduling.js`, `useUserManagement.js`, `useAuditLog.js`, `useAdminShell.js`, `useManagerShell.js`.
  - Đã xóa 18 data repositories mock: `contractsRepository.js`, `facilityManagementRepository.js`, `operationsOverviewRepository.js`, `pricingPolicyRepository.js`, `securityCenterRepository.js`, `staffSchedulingRepository.js`, `userManagementRepository.js`, `adminCrudRepository.js`, `adminShellRepository.js`, `auditLogRepository.js`, `loginRepository.js`, `registerRepository.js`, `accessControlRepository.js`, `footerRepository.js`, `storageDetailRepository.js`, `supportRepository.js`, `adminPricingService.js`, `operationsConstants.js`.
  - Đã xóa 15 domain usecases tính toán mock không dùng.
- **Các file rác / 0 byte / file trùng:**
  - Đã xóa `src/components/Button.jsx`, `src/components/Sidebar.jsx`, `src/components/StorageCard.jsx` (file rỗng 0 bytes).
  - Đã xóa `src/pages/Login.jsx`, `src/pages/Register.jsx` (file trùng, đã chuyển sang dùng `PortalAuthPage.jsx`).
  - Đã xóa `src/layouts/ManagerLayouts.jsx` (file trùng, đã dùng `AdminLayouts.jsx`).
  - Đã xóa `src/components/admin/facilities/` (5 file tách dở dang, code chính đã tích hợp trong `AdminCrudPage.jsx`).

### 2. Kết quả kiểm tra biên dịch (Verification):
- **Frontend (Vite 8 / React 19):** `npm run build` thành công 100%, 0 lỗi, thời gian build < 1s.
- **Backend (.NET 8 Clean Architecture):** Bổ sung capability `shift:view`, tích hợp endpoint ca trực của Staff và hoàn thành kiểm thử Unit Test.
