# Design: PRD for Flows 1–5 (demo scope) — brainstorm result

| | |
|---|---|
| Date | 06/12/2026 |
| Authors | Tester (ThachTheStone) with AI agent |
| Status | Draft, waiting for approval |
| Inputs | `docs/SRS.md` v1.2, `docs/upstream/`, code on `origin/dev` (`cefb043`), GoBox sitemaps S1 (05/12) and S2 (06/12), reference project QueenKho (`D:\SEMEMESTER V\SWP391\repo-duy-hoang`, passed the course) |
| Next step | `writing-plans` → write `docs/PRD.md` → rewrite SRS with `problem-based-srs` |

## 1. Intent

The team must show the lecturer a product idea for Flows 1–5 and get it approved. The lecturer reads the PRD first. The PRD is a short overview of the product. The SRS comes after the PRD and gives the details.

Why now: the next demo is on 08/12/2026. The lecturer reviews the running app, the SRS and design documents, and the team process.

## 2. Goals, non-goals, anti-goals

**Goals**
- One PRD that explains Flows 1–5: who uses each flow, the main steps, the main rules, and what the code does today.
- Scope that the team can deliver. Take the simpler option when two options solve the same problem.
- One set of terms that FE, BE and the SRS all use.

**Non-goals**
- Flows 6 (renewal, overdue) and 7 (support) are not in this PRD round. They come later, written from the running code, and the user checks them.
- No full rewrite of the SRS before the demo.

**Anti-goals**
- Do not copy the extended scope of QueenKho (insurance plans, damage compensation, temperature sensors, central warehouse). The lecturer asked them for these features after their demos. Our team keeps capacity for the feedback that our own lecturer will give.
- Do not describe a feature as done when the code does not do it. Each flow shows its code status.

## 3. Decisions

| # | Decision | Source |
|---|---|---|
| D1 | The PRD covers Flows 1–5 first. Flows 6–7 come later, from the running code. **The demo on 08/12 runs only Flows 1–3 on the app** (not enough time); Flows 4–5 are shown with this document. | User (07/12) |
| D2 | **Business Operations Manager (BOM) is a separate role**, as the lecturer's 5 actors require. BE splits it from Facility Manager. Admin keeps only users (with role and facility assignment), login history and audit log. Reports, facilities, price ranges, fees, promotions and policies move to the BOM portal. | User. Code today merges BOM into FM (`RoleConstants.cs:15-16`, `EnumDbMapper.cs:763`); issue #26 |
| D3 | **Payment: SePay only, automatic.** The customer pays by VietQR bank transfer; the SePay webhook confirms the payment. | User (chose VNPAY sandbox first, then went back to SePay) |
| D4 | **Demo payment:** a payment simulation button, enabled only in the development environment, calls the same handler as the real webhook. It must be disabled in production. **Update 12/12:** the lecturer requires a real transfer of 5,000–10,000 VND in the demo, confirmed by the real SePay webhook. The simulation button stays only for local testing and E2E. See `docs/qa/real-payment-demo.md`. | Agent proposal, follows from D3 (SePay cannot reach `localhost`; no SePay sandbox yet). Updated by the lecturer's requirement (12/12) |
| D5 | **Late or wrong payments** (after the hold expired, wrong amount, missing reference): the system flags the payment and puts it in the FM's list. The FM handles it with the customer (match to the invoice or refund). No automatic rule. | User. Flagging exists: `CustomerPaymentService.cs:1154-1156` |
| D6 | **The customer chooses only the facility and unit type**, not a specific unit. | User (as QueenKho, BR-135) |
| D7 | **The system assigns the unit at booking; the FM can change it** (not required to confirm). The existing unit lock and overlap check stay (`CustomerReservationService.cs:641`). The customer does not choose the unit; the unit code and photo are sent in the confirmation email. | User (changed: first "FM confirms in a queue", then "FM may change") |
| D8 | **Stored goods:** at booking the customer selects at least one goods category from the 8 existing categories (`StoredItemCategoryConstants`); "other" needs a description; the description is checked for prohibited items. Staff sees the categories before the customer comes, to take care of the customer. After check-in the customer still declares items one by one, as the code does today. Work after the demo: issue #36. | User (changed twice; final on 06/12) |
| D9 | **No appointment slots.** The rental start date is the check-in date. The customer comes during the facility's opening hours. FR-2-01 and FR-2-02 (slots tied to staff shifts) are removed. | Agent proposal; user did not object |
| D10 | **Terms:** facility (cơ sở kho), unit type (loại kho), storage unit (ô kho); check-in (nhận kho), move-out (trả kho), access (ra vào kho), task board (bảng việc). Shift check-in removed (SRS FR-5-16). | Agent proposal; user did not object |
| D11 | The SRS rewrite uses `docs/SRS.md` v1.2 as its base, in Markdown first; the team converts it to Word later. | User |
| D13 | **Simplified check-in:** after payment the system emails a confirmation (payment, unit information, unit photo, PIN). The customer does not confirm the email. **No check-in QR.** The FM gives the check-in task to a staff member; staff sees the customers assigned to them to prepare and take care of them. On the start date the customer shows the email; staff checks the CCCD and confirms the handover; the unit becomes "occupied". | User |
| D15 | **No unit photo at handover for now.** Planned for a later release: photos are the evidence of the unit condition at the start, for damage charges at move-out. | User |
| D16 | **No QR at all:** the check-in QR and the gate QR (FR-3-02, BR-ACC-02) are removed. Access is by PIN only. | User |
| D14 | **BR-RSV-04 changed:** the PIN is sent in the confirmation email but works only after staff confirms the handover. | User asked to change BR-RSV-04; the "inactive until handover" part is the agent's proposal, to confirm |
| D17 | **Move-out damage charge (08/12, #77):** staff records the damage and its cost at the inspection, and the system deducts it from the deposit at once. There is no separate FM approval of the charge; the FM checks the result at the refund approval step. Unpaid rent is taken from the deposit before damage (BR-FIN-02, #72). Early move-out does not refund unused rent; the customer sees this at the quote step and on the move-out form. | User (08/12) |
| D12 | The FE sitemap follows S2 with the corrections in the prompt sent to the FE team (BOM portal, 3-step booking, check-in appointment after payment). D6–D9 change S2 again: no unit choice in booking, no appointment booking page. | User and agent |

## 4. Approaches considered

### 4.1 Payment confirmation

| Option | Trade-off | Result |
|---|---|---|
| VNPAY sandbox | Sandbox with test cards; QueenKho used it. Rewrites the payment gateway; IPN cannot reach `localhost` | Chosen, then dropped by the user |
| **SePay webhook only, plus dev simulation button** | Keeps the existing code; small extra work; no fallback if the real webhook fails | **Chosen** |

### 4.2 Unit assignment

| Option | Trade-off | Result |
|---|---|---|
| Customer picks a unit on the map (code today) | No extra work; does not match S2 or the user's choice | Rejected |
| System assigns, no FM step | Code exists; FM cannot arrange units | Rejected: the FM must be able to change |
| System assigns a provisional unit, FM confirms or changes | Keeps the tested lock; needs an FM queue screen; changing a unit releases one lock and takes another | Chosen, then simplified |
| **System assigns, FM may change** | Keeps the tested lock; no queue to work; FM change from the agreement detail | **Chosen** |
| Hold a quota per unit type, FM assigns later (QueenKho) | Matches "FM assigns" best; rewrites hold, quota counting with locks, and release; highest risk (E-68 was in this code) | Rejected |

### 4.3 PRD format

| Option | Trade-off | Result |
|---|---|---|
| **Short PRD per flow** (context, roles, terms, scope; per flow: goal, actors, main steps, main rules, code status, open questions) | 6–10 pages; maps to SRS flows | **Chosen** (default; user did not change it) |
| User stories with acceptance criteria | Duplicates the SRS FRs | Rejected |
| One page plus sitemap | Too thin for approval of 5 flows | Rejected |

## 5. Flows 1–5 in detail

Each flow gives: goal, actors, preconditions, main steps, exceptions, rules with default values, screens (sitemap S2 with the changes of this design), code status, and the changes to SRS v1.2. Rule IDs refer to `docs/SRS.md` v1.2 section 5. "Code status" comes from the SRS v1.2 gap table (lines 708–718) and the checks made on `origin/dev` during this brainstorm; the PRD author must check it again before writing.

### 5.0 Bảng PRD tiếng Việt

Bảng tóm tắt cho nhóm đọc nhanh. Chi tiết và mã quy tắc của Flow 1–3 ở mục 5.1–5.3 (tiếng Anh); Flow 4–7 ở `docs/SRS.md` mục 4.4–4.7.

| Flow | Mục tiêu | Ai dùng | Các bước chính | Quy tắc chính | Tình trạng code (`origin/dev`) | Cần team chốt |
|---|---|---|---|---|---|---|
| **1. Đặt kho** | Khách tìm loại kho phù hợp, giữ chỗ và thanh toán để xác nhận đơn | Khách thuê (chính), SePay, hệ thống | Xem danh mục, lọc theo cơ sở/loại/kích thước/giá → chọn **cơ sở + loại kho** (không chọn ô) → chọn ngày nhận kho, số tháng, **loại hàng gửi** (ít nhất 1 trong 8 loại), voucher → xem báo giá → xác nhận → hệ thống **gán một ô**, giữ 15 phút, hiện VietQR → khách chuyển khoản → **webhook SePay** xác nhận (demo: **nút giả lập**) → đơn đã xác nhận, tạo hợp đồng, **gửi email xác nhận** cho khách | Giữ ô 15 phút; thuê 1–12 tháng; một ô không có hai đơn trùng ngày; cọc 1 tháng; 1 voucher/đơn; webhook gửi lặp không ghi trùng tiền; tiền về muộn/sai → hệ thống đánh dấu, FM tự xử lý với khách | Có: giữ ô có khóa, báo giá, voucher, VietQR, webhook SePay, hết hạn giữ ô, đánh dấu tiền về muộn. Cần sửa: FE đang cho chọn ô cụ thể; nhánh tự gán ô từng lỗi 500 (E-68, chưa kiểm tra đã sửa). Thiếu: nút giả lập thanh toán, chọn loại hàng lúc đặt (#36) | Q1: hoàn tiền khi khách hủy / không đến |
| **2. Nhận kho và bàn giao** | Khách nhận ô kho tại cơ sở vào ngày bắt đầu thuê | Staff (chính), FM, khách thuê | Thanh toán xong → hệ thống **gửi email xác nhận**: xác nhận thanh toán, mã đơn, địa chỉ và giờ mở cửa, mã ô, loại, tầng/khu, **ảnh ô**, ngày nhận, **mã PIN** (chưa dùng được). Khách **không cần xác nhận** → FM **có thể đổi ô** (đổi thì gửi email mới) → hệ thống sinh việc nhận kho, FM giao cho Staff → Staff **thấy danh sách khách được giao, kèm loại hàng khách khai** để chuẩn bị, chăm sóc → đúng ngày, trong giờ mở cửa, khách tới, đưa email → Staff mở khách trong danh sách (hoặc tìm theo mã đơn/SĐT/tên) → **kiểm tra CCCD** → dẫn khách tới ô, bấm **Bàn giao** → hệ thống: hợp đồng "đang hiệu lực", ô **"đã thuê"**, **kích hoạt PIN** | **Không đặt khung giờ**, **không dùng QR** (cả QR nhận kho và QR cổng); **chưa chụp ảnh ô** (làm sau); mở cửa 07:00–21:00; **BR-RSV-04 đổi**: PIN gửi trong email nhưng chỉ có hiệu lực sau khi Staff bàn giao; Staff/FM chỉ thao tác ở cơ sở được giao; ô hỏng/bẩn → Staff báo, **FM gán lại**, gửi lại thông tin cho khách | Có: tìm theo mã đơn/SĐT/tên, xác minh CCCD, bàn giao, cấp PIN, dịch vụ gửi email, trường ảnh ô. Cần sửa: tạo PIN lúc thanh toán và gửi email, kích hoạt khi bàn giao; bỏ QR nhận kho; danh sách khách được giao cho Staff; chỉ FM đổi ô (hiện Staff gán được) | Chụp ảnh ô lúc bàn giao: để sau (D15) |
| **3. Quản lý ô đang thuê** | Khách dùng và quản lý ô đang thuê cho tới khi trả kho | Khách thuê (chính), Staff, FM | **Dùng:** xem hợp đồng, PIN, đổi PIN, mở cửa bằng app bằng PIN (ghi nhật ký), xem và trả hóa đơn, **kê khai đồ gửi** (từng món, sau khi nhận kho). **Chuyển kho:** khách yêu cầu → FM duyệt → trả chênh lệch nếu có → Staff bàn giao ô mới, nhận lại ô cũ. **Trả kho:** khách hẹn ngày, xem ước tính hoàn cọc → Staff nghiệm thu, chụp ảnh, ghi phí hư hỏng (trừ thẳng vào cọc, D17) → tính quyết toán → FM kiểm tra và duyệt hoàn tiền → ghi nhận chi trả → hợp đồng hoàn tất, ô chuyển "đang dọn" rồi "trống" | PIN 6 số, sai 5 lần khóa 15 phút; không còn QR cổng; nợ quá hạn → khóa truy cập; tối đa 2 lần chuyển kho; chuyển khác cơ sở phí dọn 50.000 đ; **ô cũ chỉ nhả sau khi bàn giao trả**; hạ cấp hoàn bằng voucher; hoàn cọc = cọc − tiền thuê chưa trả − phí hư hỏng; trả kho sớm không hoàn tiền thuê | Có: PIN, danh sách đồ, trả kho, nghiệm thu, phụ phí, hoàn tiền. Lỗi: chuyển kho nhả ô cũ trước khi trả thật (#25); chuyển trạng thái ô không được kiểm soát. Lỗi: kiểm tra hàng cấm chặn nhầm và bỏ lọt (#35) | Q2: khi chuyển kho thì giá, cọc, PIN đổi lúc nào |
| **4. Quy tắc, phí và doanh thu** | Xem `docs/SRS.md` mục 4.4 (viết lại 12/12) | BOM | — | — | Cột Code trong SRS | — |
| **5. Quản lý cơ sở và nhân viên** | Xem `docs/SRS.md` mục 4.5 (viết lại 12/12) | FM, Staff | — | — | Cột Code trong SRS | — |

**Vai trò:** Khách thuê · Staff (nhân viên cơ sở) · FM (quản lý cơ sở) · BOM (quản lý vận hành, toàn hệ thống) · Admin (người dùng, vai trò, gán cơ sở, lịch sử đăng nhập, audit log).
**Thuật ngữ:** cơ sở kho · loại kho · ô kho · nhận kho (check-in) · trả kho (move-out) · ra vào kho · bảng việc (không có ca trực, SRS FR-5-16).

### 5.1 Flow 1 — Storage Unit Reservation

**Goal:** a customer finds a suitable unit type, holds a unit and pays to confirm the reservation.
**Actors:** Storage Customer (primary); SePay (external); System (hold expiry job, unit assignment).
**Preconditions:** the customer has an account and is logged in to reserve (browsing is public). The facility is active and has prices for the unit type.

**Main steps**
1. Customer opens the catalog and filters by facility, unit type, size and price range.
2. System shows, for each unit type at the facility: monthly rent, deposit, booking fee, and the number of free units for the chosen dates. The customer does not see specific units (D6).
3. Customer selects facility and unit type, then the start date (this is also the check-in date, D9), the rental period in months, and at least one goods category (D8). Optional: a voucher code.
4. System shows the quote: first period rent, deposit, booking fee, discount, tax, total.
5. Customer accepts the terms and confirms.
6. System assigns a **unit** of that type, free for the whole period, and locks it (D7). System creates the reservation (`awaiting_deposit`) and an `open` invoice, holds the unit for 15 minutes, and shows the VietQR code with the exact amount and a unique transfer reference.
7. Customer pays by bank transfer.
8. SePay calls the webhook. System matches the payment by reference and amount, marks the invoice `paid`, the reservation `confirmed`, and creates the rental agreement (`scheduled`).
   - Demo / development: the payment simulation button calls the same handler (D4).
9. System notifies the FM of the facility and sends the confirmation email to the customer (Flow 2, D13).

**Exceptions**
- 2a. No free unit for the dates → system says so and suggests other dates, unit types or facilities.
- 3b. No goods category, "other" without description, or a prohibited item in the description → system rejects the booking and shows the reason.
- 3a. Voucher invalid, expired, used up or not for this unit type → system rejects the code and keeps the normal price.
- 6a. Another customer takes the last free unit first → system refuses with "unit no longer available".
- 7a. Hold ends before payment → system sets the reservation `expired`, releases the unit, voids the invoice.
- 8a. Payment arrives after the hold ended, with a wrong amount or without the reference → system records the payment, flags it for reconciliation and notifies the FM. The FM handles it with the customer (D5).
- 8b. The same webhook arrives twice → only one payment is recorded (BR-FIN-05).
- Customer cancels a confirmed reservation → refund by the cancellation policy (BR-RSV-05, open question Q1).

**Rules**
| Rule | Default |
|---|---|
| BR-RSV-01 hold time | 15 minutes |
| BR-RSV-02 rental period | 1–12 months |
| BR-RSV-03 no overlapping allocations on one unit | fixed |
| BR-FIN-01 deposit; first invoice = rent + deposit + booking fee − discount + tax | deposit 1 month |
| BR-FIN-04 promotion limits, one promotion per invoice | fixed |
| BR-FIN-05 match by reference and amount; idempotent webhook | fixed |
| Goods categories: at least one of 8 fixed categories; "other" needs a description; prohibited-item check (D8, #36) | new |

**Screens:** `/storage` (catalog, filters) → `/storage/:unitTypeId` (unit type detail) → `/booking` (B1 facility and unit type, B2 dates, goods and quote, B3 confirm) → `/checkout` (VietQR, 15-minute countdown) → `/reservations`, `/reservations/:id`.

**Code status**
- Done: reservation with unit lock and overlap check, quote, voucher, VietQR checkout, SePay webhook, hold expiry, late-payment flag (`CustomerPaymentService.cs:1154-1156`).
- To change: FE sends a specific unit today (`useStorageDetail.js:242`); it must send only facility and unit type. Auto-assignment branch had a 500 error (E-68); fix status not checked.
- Missing: payment simulation button (D4), "unit type only" catalog, goods categories at booking (#36).

**Changes to SRS v1.2:** FR-1-04 (map shows status only, no unit choice for the customer), FR-1-05 (unit type only), new FR for goods categories at booking, new FR for the simulation button (development only), main scenario step 8 (check-in date is the start date, no appointment).

### 5.2 Flow 2 — Storage Check-in and Handover

**Goal:** the customer receives the unit at the facility on the start date.
**Actors:** Facility Staff (primary), Facility Manager, Storage Customer; System (confirmation email).
**Preconditions:** reservation `confirmed`, invoice `paid`, unit assigned by the system (D7).

**Main steps**
1. After the payment, the system sends the customer a **confirmation email** (D13): payment confirmation, reservation code, facility address and opening hours, unit code, unit type, floor / zone, unit photo (`StorageUnit.ImageUrl`), start date, and the 6-digit PIN. The PIN does not work before the handover (D14). The customer does not need to confirm the email.
2. Optional: the FM changes the unit to another free unit of the same type and facility (D7). If the unit changes, the system sends an updated email.
3. System creates a check-in task due on the start date. The FM gives the task to a staff member of the facility.
4. Staff sees the list of customers assigned to them (today and upcoming): name, phone, reservation code, unit, start date, payment status, goods categories. Staff uses this list to prepare and take care of the customer.
5. On the start date, during opening hours, the customer comes to the facility and shows the confirmation email.
6. Staff opens the customer in the assigned list (or searches by reservation code, phone or name). Only reservations of the staff's facility are visible.
7. Staff checks the identity document (CCCD) against the customer data and records the result.
8. Staff takes the customer to the unit and confirms the handover.
9. System sets the agreement `active`, the reservation `checked_in`, the unit `occupied` ("đã thuê"), and **activates the PIN**. The customer sees the agreement and PIN in the app.

**Exceptions**
- 2a. No other free unit of the type for the period → the unit stays.
- 6a. Reservation not paid, cancelled, expired or of another facility → staff cannot continue; system shows the reason.
- 7a. Identity does not match → handover refused; event recorded.
- 8a. Unit damaged or dirty → staff sets it to `maintenance` or `cleaning` and reports; the FM assigns another unit; the system sends the updated unit to the customer.
- Customer does not come by the end of the start date plus grace → reservation `no_show`, cancellation policy applies (BR-RSV-05, Q1).

**Rules**
| Rule | Default |
|---|---|
| BR-RSV-04 (changed, D14): the PIN is sent in the confirmation email, and it works only after staff confirms the handover | fixed |
| BR-OPS-02 inspection with photos at handover | **not now** (D15); planned later |
| BR-OPS-03 staff and FM act only on assigned facilities | fixed |
| Check-in during facility opening hours (`Facility.OpeningTime`/`ClosingTime`) | 07:00–21:00 |
| BR-OPS-01 appointment slots | **removed** (D9) |
| Check-in QR code and gate QR | **removed** (D13, D16) |

**Screens:** Staff `/staff-dashboard` (assigned customers, filter by day), `/staff/handover/:id` (1 CCCD, 2 confirm); FM unit change in `/manager-agreements/:id`, task assignment on the task board (today `/manager-shifts`, to be replaced, SRS FR-5-16); Customer: confirmation email, `/my-units/:id` (agreement, PIN).

**Code status**
- Done: lookup by reservation code / phone / name, CCCD verification, handover, PIN issue at handover, email service (`IEmailService.SendEmailAsync`; payment emails in `CustomerPaymentService.cs:1591`), unit photo field.
- To change: show goods categories in the staff list (#36); PIN created at payment and sent by email, active only after handover (D14); remove check-in QR from customer and staff screens; staff list of assigned customers; unit change by FM only (today staff can assign, `StaffAssignUnit.jsx`).
- Removed from scope: appointment booking (the `Appointment` entity stays unused), check-in QR.

**Changes to SRS v1.2:** remove FR-2-01, FR-2-02, FR-2-03 (check-in QR), BR-OPS-01; change FR-2-04 (lookup without QR, staff assigned list), FR-2-06 (FM may change the unit), FR-2-07 and FR-2-08 (handover steps, see BR-OPS-02 decision), FR-2-09 and BR-RSV-04 (PIN activation); new FR for the confirmation email.

### 5.3 Flow 3 — Rented Storage Unit Management

**Goal:** the customer uses and manages rented units until move-out.
**Actors:** Storage Customer (primary), Facility Staff, Facility Manager.
**Preconditions:** agreement `active`.

**Main steps (use)**
1. Customer sees all agreements with status, unit, facility, dates, days remaining and balance due.
2. Customer sees the PIN; changes the PIN after entering the current one; unlocks the unit from the app (door relocks after 30 seconds). Each access is logged.
3. Customer sees invoices and payments of each agreement and pays open invoices.
4. Customer declares the stored items and updates the list (D8). Prohibited items are rejected by a keyword check (issue #35: false positives and missed spellings).

**Main steps (transfer)**
1. Customer requests a transfer (upgrade, downgrade or same size; same or other facility) and a move date. System shows the price difference and fees.
2. FM approves or rejects. If a payment is due, the customer pays (Flow 1 payment path).
3. Staff hands over the new unit and takes back the old one. The old unit is released **only** after its handover-out is confirmed (BR-TRF-03).

**Main steps (move-out)**
1. Customer requests move-out with a date and sees the estimated deposit refund.
2. On the date, staff finds the agreement (reservation code, phone or name; no QR, D13) and inspects the empty unit with the customer, with photos.
3. If damage or cleaning is needed, staff records the items and their cost with evidence. The cost is deducted at once; there is no separate FM approval of the charge (D17).
4. System calculates the settlement: refund = deposit − unpaid rent − damage cost. Unpaid rent is taken first. A negative result creates an invoice. Unused rent is not refunded.
5. FM checks the settlement and approves the refund; staff or FM records the payout (bank transfer or cash) with a reference.
6. System sets the agreement `completed`, revokes the credentials, sets the unit `cleaning`; staff sets it `available` after cleaning.

**Exceptions**
- Overdue unpaid invoice → credentials blocked (BR-REN-03).
- Transfer limit reached, target unit not free, or customer has debt → transfer refused.
- Unit not empty at move-out → move-out not completed; staff records the reason and reschedules.
- Charges exceed the deposit → invoice for the difference.

**Rules**
| Rule | Default |
|---|---|
| BR-ACC-01 PIN rules | 6 digits, 5 tries / 15 min |
| BR-ACC-02 gate QR lifetime | **removed** (D16) |
| BR-REN-03 access suspended when an invoice is overdue | next day |
| BR-TRF-01 … BR-TRF-05 | 2 transfers; 50,000 VND cleaning fee; old unit kept until handover-out (max 7 days); 15-min hold, 2 reschedules, 24 h; downgrade voucher 10 %, max 200,000 VND, 90 days |
| BR-FIN-02 deposit refund at move-out | fixed |

**Screens:** Customer `/my-units`, `/my-units/:id` (tabs: access, goods, handover record, renewal, transfer, move-out with refund estimate), `/access-control`, `/billing`; Staff `/staff-inspections`, `/staff/refunds`; FM `/manager-transfer-requests`, `/manager-charge-proposals`, `/manager-refund-approvals`.

**Code status**
- Done: credentials, PIN, goods list, move-out, inspection, charges, refund.
- Defect: a transfer can release the old unit before the real move-out (BR-TRF-03 violated; ROADMAP BR-07; issue #25).
- Defect: unit status transitions are not enforced (FR-3-16; for example `occupied → available` without inspection).
- Defect: prohibited-keyword check blocks valid items and misses spelling variants (issue #35).

**Changes to SRS v1.2:** FR-3-02 and BR-ACC-02 (gate QR removed); FR-3-09 timing of price, deposit and PIN change (Q2).

### 5.4–5.5 Flows 4 and 5 — moved to the SRS

**Update 12/12/2026:** the old design for Flows 4 and 5 was removed. Flows 4–7 are now written in `docs/SRS.md` sections 4.4–4.7. They use ideas from the public QueenKho project of another team, rewritten for GoBox and checked against the code. Each requirement there shows what exists in the code. This document keeps only Flows 1–3.

## 6. Constraints

- Code freeze 12:00 on 07/12/2026; demo on 08/12/2026 with Flows 1–3 on the app. All decisions in this document are built **after** the demo; the demo app still shows the current behaviour (unit choice on the map, QR check-in, BOM inside Manager/Admin), and the presenter says what will change. See `docs/plans/PLAN TILL 8-12.md`.
- Repo A is public: no secrets or real personal data in documents.
- Docs in `docs/srs/` and `docs/SRS.md` are in English (Simplified Technical English). The PRD is in English to feed the SRS.

## 7. Open questions for the team

| # | Question | Note |
|---|---|---|
| Q1 | Refund when the customer cancels or does not come (BR-RSV-05) | SRS says "to be set by BOM" |
| Q2 | When price, deposit and PIN change during a unit transfer | ROADMAP BR-07 |
| Q3 | Late fee is locked at 150 %; must the BOM be able to change it? | SRS section 11, Flow 4 row; SRS FR-4-06 |
| ~~Q4~~ | ~~By when must the FM confirm the unit?~~ | Closed: the FM does not need to confirm (D7) |
| Q5 | Does the facility gate access log stay in the staff portal? (S1 has it, S2 does not) | Sitemap difference |
| ~~Q7~~ | ~~Gate QR: keep or remove?~~ | Closed: removed (D16) |
| Q6 | Are the 8 item categories and the prohibited keyword list in the code enough (for example add perishable food, live animals)? | From D8; see `StoredItemConstants.cs`, issues #35, #36 |

## 8. Left to the builder

- Exact PRD wording and section order inside the agreed format.
- Code status of each flow: check `origin/dev` at writing time; do not copy the status table of SRS v1.2 without checking.
- The changes to the SRS that follow from D2–D10 (FR-1-05, FR-2-01, FR-2-02, FR-2-06, FR-3-06, FR-5-05, FR-8-02, payment requirements).

## 9. Agent calls to check

- D4 simulation button; D9 no appointment slots; D10 terms (proposed, user did not object).
- PRD written in English and saved at `docs/PRD.md`.
- Q4 and Q6 added as new open questions; Q4 later closed by D7; Q7 added by D13.
- D14: the PIN is inactive until handover (the user asked to change BR-RSV-04; this keeps the email from opening the unit before handover).
- D8, D15, D16 decided by the user on 06/12. D8 final: goods categories at booking (issue #36). Not taken: staff goods check at handover, 1 photo at handover.
- Section 5 details added by the agent from SRS v1.2 and the decisions: staff does not change units, the FM does (5.2 exception 8a); the move-out inspection keeps its photos (D15 covers only the check-in handover).
