-- Idempotent local/demo operational seed for GoBox.
-- Run AFTER scripts/sync-team-db.ps1 so facilities, V2 units, rates, policy_versions and base accounts exist.
-- Fresh demo catalog: 11 of 24 units available (2 HCM-TD, 9 HN-CG) before background jobs run.
SET QUOTED_IDENTIFIER ON;
SET NOCOUNT ON;
GO

DECLARE @PwdHash nvarchar(255) = N'$2a$11$HWcRgUvFaROkssbvAG.1COvFAbaL1dHcF0tCNYHP5B3vyCsdSGZ0O';
DECLARE @Now datetimeoffset = SYSUTCDATETIME();
DECLARE @Today date = CONVERT(date, SYSDATETIMEOFFSET() AT TIME ZONE 'SE Asia Standard Time');

DECLARE @RoleCustId smallint = (SELECT TOP 1 id FROM core.roles WHERE code = N'storage_customer');
DECLARE @FacHcmId bigint = (SELECT TOP 1 id FROM core.facilities WHERE code = N'HCM-TD');
DECLARE @FacHnId bigint = (SELECT TOP 1 id FROM core.facilities WHERE code = N'HN-CG');
DECLARE @StaffHcmId bigint = (SELECT TOP 1 id FROM core.users WHERE email = N'staff.hcm@example.test');
DECLARE @StaffHnId bigint = (SELECT TOP 1 id FROM core.users WHERE email = N'staff.hn@example.test');
DECLARE @PolicyTermsId bigint = (SELECT TOP 1 id FROM core.policy_versions WHERE policy_type = N'rental_terms' ORDER BY valid_from DESC, id DESC);

IF @RoleCustId IS NULL OR @FacHcmId IS NULL OR @FacHnId IS NULL
    THROW 51100, 'Missing base GoBox catalog. Run scripts/sync-team-db.ps1 first.', 1;

IF @PolicyTermsId IS NULL
BEGIN
    INSERT INTO core.policy_versions (policy_type, version, content, valid_from, valid_to, created_at)
    VALUES (N'rental_terms', N'1.0', N'Standard GoBox rental terms for local demo.', DATEADD(day, -90, @Today), NULL, @Now);
    SET @PolicyTermsId = SCOPE_IDENTITY();
END

-- 1. Extra realistic demo customers (password: 1)
DECLARE @ExtraCustomers TABLE (
    Email nvarchar(255),
    Phone nvarchar(30),
    FullName nvarchar(150),
    IdNo nvarchar(50),
    AddressLine nvarchar(255)
);
INSERT INTO @ExtraCustomers (Email, Phone, FullName, IdNo, AddressLine) VALUES
    (N'customer.three@example.test', N'0900000011', N'Lê Thị Minh Châu', N'079200000003', N'12 Võ Văn Ngân, Thủ Đức, TP.HCM'),
    (N'customer.four@example.test',  N'0900000012', N'Phạm Quốc Bảo',    N'079200000004', N'88 Xuân Thủy, Cầu Giấy, Hà Nội'),
    (N'customer.five@example.test',  N'0900000013', N'Hoàng Anh Tuấn',   N'079200000005', N'45 Xa Lộ Hà Nội, Thủ Đức, TP.HCM');

DECLARE @cEmail nvarchar(255), @cPhone nvarchar(30), @cName nvarchar(150), @cIdNo nvarchar(50), @cAddr nvarchar(255), @cUid bigint;
DECLARE cur CURSOR LOCAL FAST_FORWARD FOR SELECT Email, Phone, FullName, IdNo, AddressLine FROM @ExtraCustomers;
OPEN cur;
FETCH NEXT FROM cur INTO @cEmail, @cPhone, @cName, @cIdNo, @cAddr;
WHILE @@FETCH_STATUS = 0
BEGIN
    SET @cUid = NULL;
    SELECT @cUid = id FROM core.users WHERE email = @cEmail;
    IF @cUid IS NULL
    BEGIN
        INSERT INTO core.users (email, phone_number, password_hash, status, created_at, updated_at)
        VALUES (@cEmail, @cPhone, @PwdHash, N'active', DATEADD(day, -45, @Now), @Now);
        SET @cUid = SCOPE_IDENTITY();
    END
    IF NOT EXISTS (SELECT 1 FROM core.user_roles WHERE user_id = @cUid AND role_id = @RoleCustId)
        INSERT INTO core.user_roles (user_id, role_id, granted_by, granted_at) VALUES (@cUid, @RoleCustId, @cUid, @Now);
    IF NOT EXISTS (SELECT 1 FROM core.customer_profiles WHERE user_id = @cUid)
        INSERT INTO core.customer_profiles (user_id, full_name, identity_number, address, profile_edit_count, created_at, updated_at)
        VALUES (@cUid, @cName, @cIdNo, @cAddr, 0, @Now, @Now);
    FETCH NEXT FROM cur INTO @cEmail, @cPhone, @cName, @cIdNo, @cAddr;
END
CLOSE cur;
DEALLOCATE cur;

DECLARE @Cust1Id bigint = (SELECT TOP 1 id FROM core.users WHERE email = N'customer.one@example.test');
DECLARE @Cust2Id bigint = (SELECT TOP 1 id FROM core.users WHERE email = N'customer.two@example.test');
DECLARE @Cust3Id bigint = (SELECT TOP 1 id FROM core.users WHERE email = N'customer.three@example.test');
DECLARE @Cust4Id bigint = (SELECT TOP 1 id FROM core.users WHERE email = N'customer.four@example.test');
DECLARE @Cust5Id bigint = (SELECT TOP 1 id FROM core.users WHERE email = N'customer.five@example.test');

DECLARE @TypeStdS bigint = (SELECT TOP 1 id FROM core.unit_types WHERE code = N'STD-S');
DECLARE @TypeStdM bigint = (SELECT TOP 1 id FROM core.unit_types WHERE code = N'STD-M');
DECLARE @TypeStdL bigint = (SELECT TOP 1 id FROM core.unit_types WHERE code = N'STD-L');
DECLARE @TypeFrzS bigint = (SELECT TOP 1 id FROM core.unit_types WHERE code = N'FRZ-S');

DECLARE @RateHcmStdS bigint = (SELECT TOP 1 id FROM core.facility_rates WHERE facility_id = @FacHcmId AND unit_type_id = @TypeStdS AND valid_to IS NULL ORDER BY valid_from DESC);
DECLARE @RateHcmStdM bigint = (SELECT TOP 1 id FROM core.facility_rates WHERE facility_id = @FacHcmId AND unit_type_id = @TypeStdM AND valid_to IS NULL ORDER BY valid_from DESC);
DECLARE @RateHcmFrzS bigint = (SELECT TOP 1 id FROM core.facility_rates WHERE facility_id = @FacHcmId AND unit_type_id = @TypeFrzS AND valid_to IS NULL ORDER BY valid_from DESC);
DECLARE @RateHnStdS  bigint = (SELECT TOP 1 id FROM core.facility_rates WHERE facility_id = @FacHnId  AND unit_type_id = @TypeStdS AND valid_to IS NULL ORDER BY valid_from DESC);
DECLARE @RateHnStdM  bigint = (SELECT TOP 1 id FROM core.facility_rates WHERE facility_id = @FacHnId  AND unit_type_id = @TypeStdM AND valid_to IS NULL ORDER BY valid_from DESC);
DECLARE @RateHnStdL  bigint = (SELECT TOP 1 id FROM core.facility_rates WHERE facility_id = @FacHnId  AND unit_type_id = @TypeStdL AND valid_to IS NULL ORDER BY valid_from DESC);

DECLARE @UnitHcmA1 bigint = (SELECT TOP 1 id FROM core.storage_units WHERE unit_code = N'Gobox1-A1');
DECLARE @UnitHcmB1 bigint = (SELECT TOP 1 id FROM core.storage_units WHERE unit_code = N'Gobox1-B1');
DECLARE @UnitHcmColdA1 bigint = (SELECT TOP 1 id FROM core.storage_units WHERE unit_code = N'Gobox1-COLD-A1');
DECLARE @UnitHnA1 bigint = (SELECT TOP 1 id FROM core.storage_units WHERE unit_code = N'Gobox2-A1');
DECLARE @UnitHnB1 bigint = (SELECT TOP 1 id FROM core.storage_units WHERE unit_code = N'Gobox2-B1');
DECLARE @UnitHnC1 bigint = (SELECT TOP 1 id FROM core.storage_units WHERE unit_code = N'Gobox2-C1');

-- 2. Case 1: Confirmed Reservation awaiting Check-in (HCM-TD, Gobox1-A1)
IF NOT EXISTS (SELECT 1 FROM core.reservations WHERE reservation_code = N'RES-DEMO-001')
BEGIN
    DECLARE @Res1Created datetimeoffset = DATEADD(day, -2, @Now);
    INSERT INTO core.reservations (
        reservation_code, customer_id, facility_id, unit_type_id, facility_rate_id,
        start_date, end_date, monthly_rate_snapshot, deposit_snapshot, booking_fee_snapshot,
        discount_snapshot, quoted_total, hold_until, status, confirmed_at,
        goods_categories_json, goods_description, assigned_staff_id, assigned_at, created_at, updated_at
    ) VALUES (
        N'RES-DEMO-001', @Cust1Id, @FacHcmId, @TypeStdS, @RateHcmStdS,
        @Today, DATEADD(month, 2, @Today),
        2000, 2000, 1000, 0, 5000, DATEADD(minute, 15, @Res1Created), N'confirmed', DATEADD(minute, 5, @Res1Created),
        N'["household","books"]', N'Thùng sách và đồ gia dụng cá nhân', @StaffHcmId, DATEADD(hour, -12, @Now), @Res1Created, @Now
    );
    DECLARE @Res1Id bigint = SCOPE_IDENTITY();

    INSERT INTO core.booking_contacts (reservation_id, full_name, phone_number, identity_number, email, address)
    VALUES (@Res1Id, N'Customer One', N'0900000001', N'079200000001', N'customer.one@example.test', N'Quận 1, TP.HCM');

    INSERT INTO core.unit_allocations (storage_unit_id, reservation_id, agreement_id, allocation_kind, allocation_start_date, allocation_end_date, status, reason, assigned_by, created_at)
    VALUES (@UnitHcmA1, @Res1Id, NULL, N'reservation_hold', @Today, DATEADD(month, 2, @Today), N'active', N'Demo confirmed reservation', @StaffHcmId, @Res1Created);

    INSERT INTO core.appointments (facility_id, reservation_id, agreement_id, assigned_staff_id, appointment_type, starts_at, ends_at, status, notes, created_at, updated_at)
    VALUES (@FacHcmId, @Res1Id, NULL, @StaffHcmId, N'check_in', DATEADD(hour, 18, @Now), DATEADD(hour, 19, @Now), N'confirmed', N'Khách hẹn nhận kho sáng mai', @Res1Created, @Now);

    INSERT INTO core.invoices (invoice_no, customer_id, reservation_id, agreement_id, billing_period, issue_date, due_date, currency, subtotal_amount, discount_amount, tax_amount, total_amount, paid_amount, status, opened_at, created_at, updated_at)
    VALUES (N'INV-DEMO-001', @Cust1Id, @Res1Id, NULL, FORMAT(@Today, 'yyyy-MM'), DATEADD(day, -2, @Today), DATEADD(day, -2, @Today), N'VND', 5000, 0, 0, 5000, 0, N'open', @Res1Created, @Res1Created, @Now);
    DECLARE @Inv1Id bigint = SCOPE_IDENTITY();

    INSERT INTO core.invoice_lines (invoice_id, line_type, description, quantity, unit_price, metadata) VALUES
        (@Inv1Id, N'rent', N'Tiền thuê kỳ đầu (1 tháng)', 1, 2000, N'{"demo":true}'),
        (@Inv1Id, N'deposit', N'Tiền cọc', 1, 2000, N'{"demo":true}'),
        (@Inv1Id, N'booking_fee', N'Phí đặt chỗ', 1, 1000, N'{"demo":true}');

    UPDATE core.invoices SET paid_amount = 5000, status = N'paid', updated_at = @Now WHERE id = @Inv1Id;

    INSERT INTO core.payments (customer_id, target_invoice_id, amount, currency, method, provider, provider_transaction_id, idempotency_key, status, paid_at, metadata, created_at, updated_at)
    VALUES (@Cust1Id, @Inv1Id, 5000, N'VND', N'bank_transfer', N'sepay', N'SEPAY-DEMO-001', N'idem-demo-pay-001', N'succeeded', DATEADD(minute, 5, @Res1Created), N'{"demo":true}', @Res1Created, @Now);
END

-- 3. Case 2: Cancelled Reservation (HN-CG, Gobox2-B1 remains free)
IF NOT EXISTS (SELECT 1 FROM core.reservations WHERE reservation_code = N'RES-DEMO-002')
BEGIN
    DECLARE @Res2Created datetimeoffset = DATEADD(day, -5, @Now);
    INSERT INTO core.reservations (
        reservation_code, customer_id, facility_id, unit_type_id, facility_rate_id,
        start_date, end_date, monthly_rate_snapshot, deposit_snapshot, booking_fee_snapshot,
        discount_snapshot, quoted_total, hold_until, status, cancelled_at, cancellation_reason,
        created_at, updated_at
    ) VALUES (
        N'RES-DEMO-002', @Cust2Id, @FacHnId, @TypeStdM, @RateHnStdM,
        DATEADD(day, 3, @Today), DATEADD(month, 1, DATEADD(day, 3, @Today)),
        2500, 2500, 1000, 0, 6000, DATEADD(minute, 15, @Res2Created), N'cancelled', DATEADD(day, -4, @Now), N'Khách đổi lịch chuyển nhà',
        @Res2Created, DATEADD(day, -4, @Now)
    );
    DECLARE @Res2Id bigint = SCOPE_IDENTITY();

    INSERT INTO core.unit_allocations (storage_unit_id, reservation_id, agreement_id, allocation_kind, allocation_start_date, allocation_end_date, status, reason, created_at, ended_at)
    VALUES (@UnitHnB1, @Res2Id, NULL, N'reservation_hold', DATEADD(day, 3, @Today), DATEADD(month, 1, DATEADD(day, 3, @Today)), N'released', N'Cancelled reservation', @Res2Created, DATEADD(day, -4, @Now));
END

-- 4. Case 3: Active Rental Agreement + Check-in Inspection + Open Support Ticket (HCM-TD, Gobox1-B1)
IF NOT EXISTS (SELECT 1 FROM core.rental_agreements WHERE agreement_no = N'AGR-DEMO-001')
BEGIN
    DECLARE @Res3Created datetimeoffset = DATEADD(day, -16, @Now);
    DECLARE @Agr1Start date = @Today;
    DECLARE @Agr1End date = DATEADD(month, 3, @Agr1Start);

    INSERT INTO core.reservations (
        reservation_code, customer_id, facility_id, unit_type_id, facility_rate_id,
        start_date, end_date, monthly_rate_snapshot, deposit_snapshot, booking_fee_snapshot,
        discount_snapshot, quoted_total, hold_until, status, confirmed_at,
        goods_categories_json, goods_description, assigned_staff_id, assigned_at, created_at, updated_at
    ) VALUES (
        N'RES-DEMO-003', @Cust3Id, @FacHcmId, @TypeStdM, @RateHcmStdM,
        @Agr1Start, @Agr1End, 2500, 2500, 1000, 0, 6000, DATEADD(minute, 15, @Res3Created), N'converted', DATEADD(minute, 4, @Res3Created),
        N'["furniture","electronics"]', N'Bàn làm việc tháo rời và thiết bị văn phòng', @StaffHcmId, DATEADD(day, -15, @Now), @Res3Created, @Now
    );
    DECLARE @Res3Id bigint = SCOPE_IDENTITY();

    INSERT INTO core.rental_agreements (
        agreement_no, reservation_id, customer_id, facility_id, policy_version_id,
        start_date, end_date, monthly_rate_snapshot, deposit_snapshot, deposit_balance,
        status, signed_at, checked_in_at, created_at, updated_at
    ) VALUES (
        N'AGR-DEMO-001', @Res3Id, @Cust3Id, @FacHcmId, @PolicyTermsId,
        @Agr1Start, @Agr1End, 2500, 2500, 2500,
        N'active', DATEADD(day, -15, @Now), DATEADD(day, -15, @Now), DATEADD(day, -15, @Now), @Now
    );
    DECLARE @Agr1Id bigint = SCOPE_IDENTITY();

    INSERT INTO core.unit_allocations (storage_unit_id, reservation_id, agreement_id, allocation_kind, allocation_start_date, allocation_end_date, status, reason, assigned_by, created_at)
    VALUES (@UnitHcmB1, NULL, @Agr1Id, N'rental', @Agr1Start, @Agr1End, N'active', N'Active rental', @StaffHcmId, DATEADD(day, -15, @Now));

    INSERT INTO core.inspections (facility_id, storage_unit_id, reservation_id, agreement_id, inspected_by, inspection_type, status, overall_condition, summary, inspected_at, created_at)
    VALUES (@FacHcmId, @UnitHcmB1, NULL, @Agr1Id, @StaffHcmId, N'check_in', N'completed', N'good', N'Kho sạch sẽ, khóa điện tử hoạt động bình thường', @Now, DATEADD(day, -15, @Now));

    INSERT INTO core.invoices (invoice_no, customer_id, reservation_id, agreement_id, billing_period, issue_date, due_date, currency, subtotal_amount, discount_amount, tax_amount, total_amount, paid_amount, status, opened_at, created_at, updated_at)
    VALUES (N'INV-DEMO-003', @Cust3Id, NULL, @Agr1Id, FORMAT(@Agr1Start, 'yyyy-MM'), @Agr1Start, @Agr1Start, N'VND', 6000, 0, 0, 6000, 6000, N'paid', @Res3Created, @Res3Created, @Now);
    DECLARE @Inv3Id bigint = SCOPE_IDENTITY();

    INSERT INTO core.payments (customer_id, target_invoice_id, amount, currency, method, provider, provider_transaction_id, idempotency_key, status, paid_at, metadata, created_at, updated_at)
    VALUES (@Cust3Id, @Inv3Id, 6000, N'VND', N'bank_transfer', N'sepay', N'SEPAY-DEMO-003', N'idem-demo-pay-003', N'succeeded', DATEADD(minute, 4, @Res3Created), N'{"demo":true}', @Res3Created, @Now);

    INSERT INTO core.support_tickets (ticket_no, customer_id, facility_id, agreement_id, storage_unit_id, category, priority, subject, description, status, created_at, updated_at)
    VALUES (N'TKT-DEMO-001', @Cust3Id, @FacHcmId, @Agr1Id, @UnitHcmB1, N'access', N'normal', N'Cần hỗ trợ thêm người nhận hàng hộ', N'Tôi muốn ủy quyền cho đồng nghiệp lấy tài liệu vào thứ 6 tuần này.', N'in_progress', DATEADD(day, -1, @Now), @Now);
    DECLARE @Tkt1Id bigint = SCOPE_IDENTITY();

    INSERT INTO core.ticket_messages (ticket_id, author_user_id, body, is_internal, created_at) VALUES
        (@Tkt1Id, @Cust3Id, N'Nhờ nhân viên hỗ trợ kiểm tra giúp tôi thủ tục ủy quyền.', 0, DATEADD(day, -1, @Now)),
        (@Tkt1Id, @StaffHcmId, N'Chào chị Châu, bên em đã tiếp nhận và đang kiểm tra thông tin CCCD người được ủy quyền.', 0, DATEADD(hour, -6, @Now));
END

-- 5. Case 4: Overdue Rental Agreement + Overdue Invoice + Notification (HN-CG, Gobox2-A1)
IF NOT EXISTS (SELECT 1 FROM core.rental_agreements WHERE agreement_no = N'AGR-DEMO-002')
BEGIN
    DECLARE @Res4Created datetimeoffset = DATEADD(day, -41, @Now);
    DECLARE @Agr2Start date = @Today;
    DECLARE @Agr2End date = DATEADD(month, 2, @Agr2Start);

    INSERT INTO core.reservations (
        reservation_code, customer_id, facility_id, unit_type_id, facility_rate_id,
        start_date, end_date, monthly_rate_snapshot, deposit_snapshot, booking_fee_snapshot,
        discount_snapshot, quoted_total, hold_until, status, confirmed_at,
        assigned_staff_id, assigned_at, created_at, updated_at
    ) VALUES (
        N'RES-DEMO-004', @Cust4Id, @FacHnId, @TypeStdS, @RateHnStdS,
        @Agr2Start, @Agr2End, 2000, 2000, 1000, 0, 5000, DATEADD(minute, 15, @Res4Created), N'converted', DATEADD(minute, 5, @Res4Created),
        @StaffHnId, DATEADD(day, -40, @Now), @Res4Created, @Now
    );
    DECLARE @Res4Id bigint = SCOPE_IDENTITY();

    INSERT INTO core.rental_agreements (
        agreement_no, reservation_id, customer_id, facility_id, policy_version_id,
        start_date, end_date, monthly_rate_snapshot, deposit_snapshot, deposit_balance,
        status, signed_at, checked_in_at, created_at, updated_at
    ) VALUES (
        N'AGR-DEMO-002', @Res4Id, @Cust4Id, @FacHnId, @PolicyTermsId,
        @Agr2Start, @Agr2End, 2000, 2000, 2000,
        N'overdue', DATEADD(day, -40, @Now), DATEADD(day, -40, @Now), DATEADD(day, -40, @Now), @Now
    );
    DECLARE @Agr2Id bigint = SCOPE_IDENTITY();

    INSERT INTO core.unit_allocations (storage_unit_id, reservation_id, agreement_id, allocation_kind, allocation_start_date, allocation_end_date, status, reason, assigned_by, created_at)
    VALUES (@UnitHnA1, NULL, @Agr2Id, N'rental', @Agr2Start, @Agr2End, N'active', N'Overdue rental', @StaffHnId, DATEADD(day, -40, @Now));

    INSERT INTO core.invoices (invoice_no, customer_id, reservation_id, agreement_id, billing_period, issue_date, due_date, currency, subtotal_amount, discount_amount, tax_amount, total_amount, paid_amount, status, opened_at, created_at, updated_at)
    VALUES (N'INV-DEMO-004R', @Cust4Id, NULL, @Agr2Id, FORMAT(@Today, 'yyyy-MM'), DATEADD(day, -10, @Today), DATEADD(day, -5, @Today), N'VND', 2000, 0, 0, 2000, 0, N'overdue', DATEADD(day, -10, @Now), DATEADD(day, -10, @Now), @Now);

    INSERT INTO core.notifications (user_id, channel, template_code, subject, payload, status, scheduled_at, sent_at, attempts, deduplication_key, created_at)
    VALUES (@Cust4Id, N'in_app', N'INVOICE_OVERDUE', N'Hóa đơn INV-DEMO-004R đã quá hạn thanh toán', N'{"invoiceNo":"INV-DEMO-004R","amount":2000}', N'sent', DATEADD(day, -4, @Now), DATEADD(day, -4, @Now), 1, N'demo-overdue-inv-004r', DATEADD(day, -4, @Now));
END

-- 6. Case 5: Move-out Scheduled (HCM-TD, Gobox1-COLD-A1)
IF NOT EXISTS (SELECT 1 FROM core.rental_agreements WHERE agreement_no = N'AGR-DEMO-003')
BEGIN
    DECLARE @Res5Created datetimeoffset = DATEADD(day, -26, @Now);
    DECLARE @Agr3Start date = @Today;
    DECLARE @Agr3End date = DATEADD(month, 1, @Agr3Start);

    INSERT INTO core.reservations (
        reservation_code, customer_id, facility_id, unit_type_id, facility_rate_id,
        start_date, end_date, monthly_rate_snapshot, deposit_snapshot, booking_fee_snapshot,
        discount_snapshot, quoted_total, hold_until, status, confirmed_at,
        assigned_staff_id, assigned_at, created_at, updated_at
    ) VALUES (
        N'RES-DEMO-005', @Cust5Id, @FacHcmId, @TypeFrzS, @RateHcmFrzS,
        @Agr3Start, @Agr3End, 2000, 2000, 1000, 0, 5000, DATEADD(minute, 15, @Res5Created), N'converted', DATEADD(minute, 5, @Res5Created),
        @StaffHcmId, DATEADD(day, -25, @Now), @Res5Created, @Now
    );
    DECLARE @Res5Id bigint = SCOPE_IDENTITY();

    INSERT INTO core.rental_agreements (
        agreement_no, reservation_id, customer_id, facility_id, policy_version_id,
        start_date, end_date, monthly_rate_snapshot, deposit_snapshot, deposit_balance,
        status, signed_at, checked_in_at, created_at, updated_at
    ) VALUES (
        N'AGR-DEMO-003', @Res5Id, @Cust5Id, @FacHcmId, @PolicyTermsId,
        @Agr3Start, @Agr3End, 2000, 2000, 2000,
        N'move_out_scheduled', DATEADD(day, -25, @Now), DATEADD(day, -25, @Now), DATEADD(day, -25, @Now), @Now
    );
    DECLARE @Agr3Id bigint = SCOPE_IDENTITY();

    INSERT INTO core.unit_allocations (storage_unit_id, reservation_id, agreement_id, allocation_kind, allocation_start_date, allocation_end_date, status, reason, assigned_by, created_at)
    VALUES (@UnitHcmColdA1, NULL, @Agr3Id, N'rental', @Agr3Start, @Agr3End, N'active', N'Move-out scheduled', @StaffHcmId, DATEADD(day, -25, @Now));

    INSERT INTO core.appointments (facility_id, reservation_id, agreement_id, assigned_staff_id, appointment_type, starts_at, ends_at, status, notes, created_at, updated_at)
    VALUES (@FacHcmId, NULL, @Agr3Id, @StaffHcmId, N'check_out', DATEADD(day, 1, @Now), DATEADD(hour, 2, DATEADD(day, 1, @Now)), N'scheduled', N'Khách hẹn trả kho lạnh', @Now, @Now);
    DECLARE @ApptOutId bigint = SCOPE_IDENTITY();

    INSERT INTO core.move_out_requests (agreement_id, requested_by, requested_move_out_date, appointment_id, bank_name, bank_account_no, bank_account_holder, bank_submitted_at, damage_deduction_amount, overdue_deduction_amount, status, reason, created_at, updated_at)
    VALUES (@Agr3Id, @Cust5Id, @Today, @ApptOutId, N'MBBank', N'0900000013', N'HOANG ANH TUAN', @Now, 0, 0, N'scheduled', N'Đã hoàn tất lưu trữ hàng mẫu', @Now, @Now);
END

-- 7. Case 6: Completed Rental & Move-out History + Resolved Ticket (HN-CG, Gobox2-C1 remains free)
IF NOT EXISTS (SELECT 1 FROM core.rental_agreements WHERE agreement_no = N'AGR-DEMO-004')
BEGIN
    DECLARE @Res6Created datetimeoffset = DATEADD(day, -61, @Now);
    DECLARE @Agr4Start date = @Today;
    DECLARE @Agr4End date = DATEADD(month, 2, @Agr4Start);

    INSERT INTO core.reservations (
        reservation_code, customer_id, facility_id, unit_type_id, facility_rate_id,
        start_date, end_date, monthly_rate_snapshot, deposit_snapshot, booking_fee_snapshot,
        discount_snapshot, quoted_total, hold_until, status, confirmed_at,
        assigned_staff_id, assigned_at, created_at, updated_at
    ) VALUES (
        N'RES-DEMO-006', @Cust1Id, @FacHnId, @TypeStdL, @RateHnStdL,
        @Agr4Start, @Agr4End, 3000, 3000, 1000, 0, 7000, DATEADD(minute, 15, @Res6Created), N'converted', DATEADD(minute, 5, @Res6Created),
        @StaffHnId, DATEADD(day, -60, @Now), @Res6Created, DATEADD(day, -5, @Now)
    );
    DECLARE @Res6Id bigint = SCOPE_IDENTITY();

    INSERT INTO core.rental_agreements (
        agreement_no, reservation_id, customer_id, facility_id, policy_version_id,
        start_date, end_date, monthly_rate_snapshot, deposit_snapshot, deposit_balance,
        status, signed_at, checked_in_at, checked_out_at, actual_end_date, created_at, updated_at
    ) VALUES (
        N'AGR-DEMO-004', @Res6Id, @Cust1Id, @FacHnId, @PolicyTermsId,
        @Agr4Start, @Agr4End, 3000, 3000, 0,
        N'completed', DATEADD(day, -60, @Now), DATEADD(day, -60, @Now), DATEADD(day, -5, @Now), DATEADD(day, -5, @Today), DATEADD(day, -60, @Now), DATEADD(day, -5, @Now)
    );
    DECLARE @Agr4Id bigint = SCOPE_IDENTITY();

    INSERT INTO core.unit_allocations (storage_unit_id, reservation_id, agreement_id, allocation_kind, allocation_start_date, allocation_end_date, status, reason, assigned_by, created_at, ended_at)
    VALUES (@UnitHnC1, NULL, @Agr4Id, N'rental', @Agr4Start, @Agr4End, N'released', N'Completed rental', @StaffHnId, DATEADD(day, -60, @Now), DATEADD(day, -5, @Now));

    INSERT INTO core.inspections (facility_id, storage_unit_id, reservation_id, agreement_id, inspected_by, inspection_type, status, overall_condition, summary, inspected_at, created_at)
    VALUES (@FacHnId, @UnitHnC1, NULL, @Agr4Id, @StaffHnId, N'check_out', N'completed', N'good', N'Bàn giao kho nguyên vẹn, không phát sinh hư hại', @Now, DATEADD(day, -5, @Now));

    INSERT INTO core.move_out_requests (agreement_id, requested_by, requested_move_out_date, bank_name, bank_account_no, bank_account_holder, bank_submitted_at, damage_deduction_amount, overdue_deduction_amount, net_refund_amount, status, reason, finalized_at, created_at, updated_at)
    VALUES (@Agr4Id, @Cust1Id, DATEADD(day, -5, @Today), N'Vietcombank', N'0123456789', N'CUSTOMER ONE', DATEADD(day, -6, @Now), 0, 0, 3000, N'completed', N'Đã hoàn tất trả kho và hoàn cọc', DATEADD(day, -5, @Now), DATEADD(day, -7, @Now), DATEADD(day, -5, @Now));

    INSERT INTO core.support_tickets (ticket_no, customer_id, facility_id, agreement_id, storage_unit_id, category, priority, subject, description, status, resolution, resolved_at, created_at, updated_at)
    VALUES (N'TKT-DEMO-002', @Cust1Id, @FacHnId, @Agr4Id, @UnitHnC1, N'payment', N'low', N'Xác nhận hoàn cọc sau trả kho', N'Nhờ kiểm tra giúp tôi khoản hoàn cọc hợp đồng AGR-DEMO-004.', N'resolved', N'Đã hoàn 3.000 VND tiền cọc qua chuyển khoản.', DATEADD(day, -4, @Now), DATEADD(day, -5, @Now), DATEADD(day, -4, @Now));
END

-- 8. Additional Booking / Flow 1 cases (expired, no_show, awaiting_deposit)
DECLARE @TypeFrzM bigint = (SELECT TOP 1 id FROM core.unit_types WHERE code = N'FRZ-M');
DECLARE @RateHcmFrzM bigint = (SELECT TOP 1 id FROM core.facility_rates WHERE facility_id = @FacHcmId AND unit_type_id = @TypeFrzM AND valid_to IS NULL ORDER BY valid_from DESC);
DECLARE @RateHnFrzM  bigint = (SELECT TOP 1 id FROM core.facility_rates WHERE facility_id = @FacHnId  AND unit_type_id = @TypeFrzM AND valid_to IS NULL ORDER BY valid_from DESC);
DECLARE @RateHcmStdL bigint = (SELECT TOP 1 id FROM core.facility_rates WHERE facility_id = @FacHcmId AND unit_type_id = @TypeStdL AND valid_to IS NULL ORDER BY valid_from DESC);

DECLARE @UnitHcmA2 bigint = (SELECT TOP 1 id FROM core.storage_units WHERE unit_code = N'Gobox1-A2');
DECLARE @UnitHcmC1 bigint = (SELECT TOP 1 id FROM core.storage_units WHERE unit_code = N'Gobox1-C1');
DECLARE @UnitHcmColdB1 bigint = (SELECT TOP 1 id FROM core.storage_units WHERE unit_code = N'Gobox1-COLD-B1');
DECLARE @UnitHnC2 bigint = (SELECT TOP 1 id FROM core.storage_units WHERE unit_code = N'Gobox2-C2');
DECLARE @UnitHnColdB1 bigint = (SELECT TOP 1 id FROM core.storage_units WHERE unit_code = N'Gobox2-COLD-B1');
DECLARE @UnitHnColdB2 bigint = (SELECT TOP 1 id FROM core.storage_units WHERE unit_code = N'Gobox2-COLD-B2');
DECLARE @MgrHnId bigint = (SELECT TOP 1 id FROM core.users WHERE email = N'manager.hn@example.test');
DECLARE @MgrHcmId bigint = (SELECT TOP 1 id FROM core.users WHERE email = N'manager.hcm@example.test');

IF NOT EXISTS (SELECT 1 FROM core.reservations WHERE reservation_code = N'RES-DEMO-007')
BEGIN
    DECLARE @Res7Created datetimeoffset = DATEADD(hour, -3, @Now);
    INSERT INTO core.reservations (
        reservation_code, customer_id, facility_id, unit_type_id, facility_rate_id,
        start_date, end_date, monthly_rate_snapshot, deposit_snapshot, booking_fee_snapshot,
        discount_snapshot, quoted_total, hold_until, status, created_at, updated_at
    ) VALUES (
        N'RES-DEMO-007', @Cust3Id, @FacHcmId, @TypeFrzM, @RateHcmFrzM,
        DATEADD(day, 2, @Today), DATEADD(month, 1, DATEADD(day, 2, @Today)),
        2500, 2500, 1000, 0, 6000, DATEADD(minute, 15, @Res7Created), N'expired', @Res7Created, @Now
    );
    DECLARE @Res7Id bigint = SCOPE_IDENTITY();
    INSERT INTO core.unit_allocations (storage_unit_id, reservation_id, agreement_id, allocation_kind, allocation_start_date, allocation_end_date, status, reason, created_at, ended_at)
    VALUES (@UnitHcmColdB1, @Res7Id, NULL, N'reservation_hold', DATEADD(day, 2, @Today), DATEADD(month, 1, DATEADD(day, 2, @Today)), N'expired', N'Hold expired after 15m', @Res7Created, DATEADD(minute, 15, @Res7Created));
END

IF NOT EXISTS (SELECT 1 FROM core.reservations WHERE reservation_code = N'RES-DEMO-008')
BEGIN
    DECLARE @Res8Created datetimeoffset = DATEADD(day, -3, @Now);
    INSERT INTO core.reservations (
        reservation_code, customer_id, facility_id, unit_type_id, facility_rate_id,
        start_date, end_date, monthly_rate_snapshot, deposit_snapshot, booking_fee_snapshot,
        discount_snapshot, quoted_total, hold_until, status, confirmed_at, assigned_staff_id, assigned_at, created_at, updated_at
    ) VALUES (
        N'RES-DEMO-008', @Cust4Id, @FacHnId, @TypeStdL, @RateHnStdL,
        @Today, DATEADD(month, 1, @Today),
        3000, 3000, 1000, 0, 7000, DATEADD(minute, 15, @Res8Created), N'no_show', DATEADD(minute, 6, @Res8Created), @StaffHnId, DATEADD(day, -1, @Now), @Res8Created, @Now
    );
    DECLARE @Res8Id bigint = SCOPE_IDENTITY();
    INSERT INTO core.unit_allocations (storage_unit_id, reservation_id, agreement_id, allocation_kind, allocation_start_date, allocation_end_date, status, reason, assigned_by, created_at, ended_at)
    VALUES (@UnitHnC2, @Res8Id, NULL, N'reservation_hold', @Today, DATEADD(month, 1, @Today), N'released', N'Customer no-show', @StaffHnId, @Res8Created, @Now);
END

IF NOT EXISTS (SELECT 1 FROM core.reservations WHERE reservation_code = N'RES-DEMO-009')
BEGIN
    INSERT INTO core.reservations (
        reservation_code, customer_id, facility_id, unit_type_id, facility_rate_id,
        start_date, end_date, monthly_rate_snapshot, deposit_snapshot, booking_fee_snapshot,
        discount_snapshot, quoted_total, hold_until, status, created_at, updated_at
    ) VALUES (
        N'RES-DEMO-009', @Cust5Id, @FacHcmId, @TypeStdS, @RateHcmStdS,
        DATEADD(day, 4, @Today), DATEADD(month, 1, DATEADD(day, 4, @Today)),
        2000, 2000, 1000, 0, 5000, DATEADD(minute, 14, @Now), N'awaiting_deposit', @Now, @Now
    );
    DECLARE @Res9Id bigint = SCOPE_IDENTITY();
    INSERT INTO core.unit_allocations (storage_unit_id, reservation_id, agreement_id, allocation_kind, allocation_start_date, allocation_end_date, status, reason, created_at)
    VALUES (@UnitHcmA2, @Res9Id, NULL, N'reservation_hold', DATEADD(day, 4, @Today), DATEADD(month, 1, DATEADD(day, 4, @Today)), N'active', N'Awaiting deposit payment', @Now);
    INSERT INTO core.invoices (invoice_no, customer_id, reservation_id, agreement_id, billing_period, issue_date, due_date, currency, subtotal_amount, discount_amount, tax_amount, total_amount, paid_amount, status, opened_at, created_at, updated_at)
    VALUES (N'INV-DEMO-009', @Cust5Id, @Res9Id, NULL, FORMAT(@Today, 'yyyy-MM'), @Today, @Today, N'VND', 5000, 0, 0, 5000, 0, N'open', @Now, @Now, @Now);
END

-- 9. Additional Active/Extended Rentals + Check-in/Routine Inspections + Partial Payment + Move-out with Damage + Support Tickets
IF NOT EXISTS (SELECT 1 FROM core.rental_agreements WHERE agreement_no = N'AGR-DEMO-005')
BEGIN
    DECLARE @Res10Created datetimeoffset = DATEADD(day, -12, @Now);
    INSERT INTO core.reservations (
        reservation_code, customer_id, facility_id, unit_type_id, facility_rate_id,
        start_date, end_date, monthly_rate_snapshot, deposit_snapshot, booking_fee_snapshot,
        discount_snapshot, quoted_total, hold_until, status, confirmed_at, assigned_staff_id, assigned_at, created_at, updated_at
    ) VALUES (
        N'RES-DEMO-010', @Cust2Id, @FacHnId, @TypeFrzM, @RateHnFrzM,
        @Today, DATEADD(month, 3, @Today), 2500, 2500, 1000, 0, 6000, DATEADD(minute, 15, @Res10Created), N'converted', DATEADD(minute, 5, @Res10Created), @StaffHnId, DATEADD(day, -11, @Now), @Res10Created, @Now
    );
    DECLARE @Res10Id bigint = SCOPE_IDENTITY();
    INSERT INTO core.rental_agreements (
        agreement_no, reservation_id, customer_id, facility_id, policy_version_id,
        start_date, end_date, monthly_rate_snapshot, deposit_snapshot, deposit_balance,
        status, signed_at, checked_in_at, created_at, updated_at
    ) VALUES (
        N'AGR-DEMO-005', @Res10Id, @Cust2Id, @FacHnId, @PolicyTermsId,
        @Today, DATEADD(month, 3, @Today), 2500, 2500, 2500,
        N'active', DATEADD(day, -11, @Now), DATEADD(day, -11, @Now), DATEADD(day, -11, @Now), @Now
    );
    DECLARE @Agr5Id bigint = SCOPE_IDENTITY();
    INSERT INTO core.unit_allocations (storage_unit_id, reservation_id, agreement_id, allocation_kind, allocation_start_date, allocation_end_date, status, reason, assigned_by, created_at)
    VALUES (@UnitHnColdB1, NULL, @Agr5Id, N'rental', @Today, DATEADD(month, 3, @Today), N'active', N'Cold storage active rental', @StaffHnId, DATEADD(day, -11, @Now));
    INSERT INTO core.inspections (facility_id, storage_unit_id, reservation_id, agreement_id, inspected_by, inspection_type, status, overall_condition, summary, inspected_at, created_at)
    VALUES (@FacHnId, @UnitHnColdB1, NULL, @Agr5Id, @StaffHnId, N'check_in', N'completed', N'acceptable', N'Kho lạnh vận hành ổn định, có vết trầy nhẹ mặt ngoài cửa', @Now, DATEADD(day, -11, @Now));
    INSERT INTO core.support_tickets (ticket_no, customer_id, facility_id, agreement_id, storage_unit_id, category, priority, subject, description, status, created_at, updated_at)
    VALUES (N'TKT-DEMO-003', @Cust2Id, @FacHnId, @Agr5Id, @UnitHnColdB1, N'maintenance', N'high', N'Cảm biến nhiệt độ kho lạnh hiển thị chậm', N'Nhiệt độ trên màn hình ngoài cửa kho Gobox2-COLD-B1 cập nhật chậm hơn thực tế.', N'open', DATEADD(hour, -4, @Now), @Now);
END

IF NOT EXISTS (SELECT 1 FROM core.rental_agreements WHERE agreement_no = N'AGR-DEMO-006')
BEGIN
    DECLARE @Res11Created datetimeoffset = DATEADD(day, -35, @Now);
    INSERT INTO core.reservations (
        reservation_code, customer_id, facility_id, unit_type_id, facility_rate_id,
        start_date, end_date, monthly_rate_snapshot, deposit_snapshot, booking_fee_snapshot,
        discount_snapshot, quoted_total, hold_until, status, confirmed_at, assigned_staff_id, assigned_at, created_at, updated_at
    ) VALUES (
        N'RES-DEMO-011', @Cust3Id, @FacHcmId, @TypeStdL, @RateHcmStdL,
        @Today, DATEADD(month, 6, @Today), 3000, 3000, 1000, 0, 7000, DATEADD(minute, 15, @Res11Created), N'converted', DATEADD(minute, 5, @Res11Created), @StaffHcmId, DATEADD(day, -34, @Now), @Res11Created, @Now
    );
    DECLARE @Res11Id bigint = SCOPE_IDENTITY();
    INSERT INTO core.rental_agreements (
        agreement_no, reservation_id, customer_id, facility_id, policy_version_id,
        start_date, end_date, monthly_rate_snapshot, deposit_snapshot, deposit_balance,
        status, signed_at, checked_in_at, created_at, updated_at
    ) VALUES (
        N'AGR-DEMO-006', @Res11Id, @Cust3Id, @FacHcmId, @PolicyTermsId,
        @Today, DATEADD(month, 6, @Today), 3000, 3000, 3000,
        N'extended', DATEADD(day, -34, @Now), DATEADD(day, -34, @Now), DATEADD(day, -34, @Now), @Now
    );
    DECLARE @Agr6Id bigint = SCOPE_IDENTITY();
    INSERT INTO core.unit_allocations (storage_unit_id, reservation_id, agreement_id, allocation_kind, allocation_start_date, allocation_end_date, status, reason, assigned_by, created_at)
    VALUES (@UnitHcmC1, NULL, @Agr6Id, N'rental', @Today, DATEADD(month, 6, @Today), N'active', N'Extended rental', @StaffHcmId, DATEADD(day, -34, @Now));
    INSERT INTO core.invoices (invoice_no, customer_id, reservation_id, agreement_id, billing_period, issue_date, due_date, currency, subtotal_amount, discount_amount, tax_amount, total_amount, paid_amount, status, opened_at, created_at, updated_at)
    VALUES (N'INV-DEMO-006R', @Cust3Id, NULL, @Agr6Id, FORMAT(@Today, 'yyyy-MM'), DATEADD(day, -2, @Today), DATEADD(day, 5, @Today), N'VND', 3000, 0, 0, 3000, 1500, N'partially_paid', DATEADD(day, -2, @Now), DATEADD(day, -2, @Now), @Now);
    DECLARE @Inv6Id bigint = SCOPE_IDENTITY();
    INSERT INTO core.payments (customer_id, target_invoice_id, amount, currency, method, provider, provider_transaction_id, idempotency_key, status, paid_at, metadata, created_at, updated_at)
    VALUES (@Cust3Id, @Inv6Id, 1500, N'VND', N'cash', N'counter', N'CASH-DEMO-006P', N'idem-demo-pay-006p', N'succeeded', DATEADD(day, -1, @Now), N'{"demo":true,"partial":true}', DATEADD(day, -1, @Now), @Now);
    INSERT INTO core.inspections (facility_id, storage_unit_id, reservation_id, agreement_id, inspected_by, inspection_type, status, overall_condition, summary, inspected_at, created_at)
    VALUES (@FacHcmId, @UnitHcmC1, NULL, @Agr6Id, @StaffHcmId, N'routine', N'completed', N'good', N'Kiểm tra định kỳ phòng cháy chữa cháy đạt chuẩn', @Now, @Now);
END

-- Completed move-out with damage deduction (does not occupy unit)
IF NOT EXISTS (SELECT 1 FROM core.rental_agreements WHERE agreement_no = N'AGR-DEMO-007')
BEGIN
    DECLARE @Res12Created datetimeoffset = DATEADD(day, -50, @Now);
    INSERT INTO core.reservations (
        reservation_code, customer_id, facility_id, unit_type_id, facility_rate_id,
        start_date, end_date, monthly_rate_snapshot, deposit_snapshot, booking_fee_snapshot,
        discount_snapshot, quoted_total, hold_until, status, confirmed_at, assigned_staff_id, assigned_at, created_at, updated_at
    ) VALUES (
        N'RES-DEMO-012', @Cust4Id, @FacHcmId, @TypeStdS, @RateHcmStdS,
        @Today, DATEADD(month, 1, @Today), 2000, 2000, 1000, 0, 5000, DATEADD(minute, 15, @Res12Created), N'converted', DATEADD(minute, 5, @Res12Created), @StaffHcmId, DATEADD(day, -49, @Now), @Res12Created, DATEADD(day, -3, @Now)
    );
    DECLARE @Res12Id bigint = SCOPE_IDENTITY();
    INSERT INTO core.rental_agreements (
        agreement_no, reservation_id, customer_id, facility_id, policy_version_id,
        start_date, end_date, monthly_rate_snapshot, deposit_snapshot, deposit_balance,
        status, signed_at, checked_in_at, checked_out_at, actual_end_date, created_at, updated_at
    ) VALUES (
        N'AGR-DEMO-007', @Res12Id, @Cust4Id, @FacHcmId, @PolicyTermsId,
        @Today, DATEADD(month, 1, @Today), 2000, 2000, 0,
        N'completed', DATEADD(day, -49, @Now), DATEADD(day, -49, @Now), DATEADD(day, -3, @Now), DATEADD(day, -3, @Today), DATEADD(day, -49, @Now), DATEADD(day, -3, @Now)
    );
    DECLARE @Agr7Id bigint = SCOPE_IDENTITY();
    INSERT INTO core.inspections (facility_id, storage_unit_id, reservation_id, agreement_id, inspected_by, inspection_type, status, overall_condition, summary, inspected_at, created_at)
    VALUES (@FacHcmId, @UnitHcmA2, NULL, @Agr7Id, @StaffHcmId, N'check_out', N'completed', N'damaged', N'Cửa kho móp nhẹ, khấu trừ 500 VND từ tiền cọc', @Now, DATEADD(day, -3, @Now));
    INSERT INTO core.move_out_requests (agreement_id, requested_by, requested_move_out_date, bank_name, bank_account_no, bank_account_holder, bank_submitted_at, damage_deduction_amount, overdue_deduction_amount, net_refund_amount, status, reason, finalized_at, created_at, updated_at)
    VALUES (@Agr7Id, @Cust4Id, DATEADD(day, -3, @Today), N'Techcombank', N'0900000012', N'PHAM QUOC BAO', DATEADD(day, -4, @Now), 500, 0, 1500, N'completed', N'Trả kho có khấu trừ phí sửa cửa', DATEADD(day, -3, @Now), DATEADD(day, -5, @Now), DATEADD(day, -3, @Now));
END

-- 4th Support Ticket (waiting_for_customer on AGR-DEMO-002)
IF NOT EXISTS (SELECT 1 FROM core.support_tickets WHERE ticket_no = N'TKT-DEMO-004')
BEGIN
    DECLARE @Agr2Lookup bigint = (SELECT TOP 1 id FROM core.rental_agreements WHERE agreement_no = N'AGR-DEMO-002');
    IF @Agr2Lookup IS NOT NULL
        INSERT INTO core.support_tickets (ticket_no, customer_id, facility_id, agreement_id, storage_unit_id, category, priority, subject, description, status, created_at, updated_at)
        VALUES (N'TKT-DEMO-004', @Cust4Id, @FacHnId, @Agr2Lookup, @UnitHnA1, N'unit', N'urgent', N'Khóa cơ dự phòng bị kẹt', N'Tôi cần nhân viên kiểm tra lại ổ khóa dự phòng và xác nhận lịch mở kho.', N'waiting_for_customer', DATEADD(day, -2, @Now), @Now);
END

-- 10. Flow 3 (unit transfer): 3 Unit Transfer Request cases (pending, approved, completed)
DECLARE @Agr1Lookup bigint = (SELECT TOP 1 id FROM core.rental_agreements WHERE agreement_no = N'AGR-DEMO-001');
DECLARE @Agr5Lookup bigint = (SELECT TOP 1 id FROM core.rental_agreements WHERE agreement_no = N'AGR-DEMO-005');
DECLARE @Agr6Lookup bigint = (SELECT TOP 1 id FROM core.rental_agreements WHERE agreement_no = N'AGR-DEMO-006');

IF @Agr1Lookup IS NOT NULL AND NOT EXISTS (SELECT 1 FROM core.unit_transfer_requests WHERE agreement_id = @Agr1Lookup AND reason = N'DEMO-TRF-001: Cần đổi lên kho lớn hơn để chứa thêm hàng')
BEGIN
    INSERT INTO core.unit_transfer_requests (
        agreement_id, requested_unit_type_id, requested_facility_id, from_unit_id, to_unit_id,
        transfer_type, requested_effective_date, move_out_date, move_in_date, reschedule_count,
        diff_rent_amount, diff_deposit_amount, penalty_amount, credit_amount, total_paid_amount, cleaning_fee,
        reason, status, requested_by, created_at
    ) VALUES (
        @Agr1Lookup, @TypeStdL, @FacHcmId, @UnitHcmB1, NULL,
        N'upgrade', DATEADD(day, 3, @Today), DATEADD(day, 3, @Today), DATEADD(day, 3, @Today), 0,
        500, 500, 0, 0, 0, 0,
        N'DEMO-TRF-001: Cần đổi lên kho lớn hơn để chứa thêm hàng', N'pending', @Cust3Id, DATEADD(hour, -8, @Now)
    );
END

IF @Agr5Lookup IS NOT NULL AND NOT EXISTS (SELECT 1 FROM core.unit_transfer_requests WHERE agreement_id = @Agr5Lookup AND reason = N'DEMO-TRF-002: Đổi sang ô kho lạnh gần cửa ra vào hơn')
BEGIN
    INSERT INTO core.unit_transfer_requests (
        agreement_id, requested_unit_type_id, requested_facility_id, from_unit_id, to_unit_id,
        transfer_type, requested_effective_date, move_out_date, move_in_date, reschedule_count,
        diff_rent_amount, diff_deposit_amount, penalty_amount, credit_amount, total_paid_amount, cleaning_fee,
        reason, status, requested_by, reviewed_by, reviewed_at, created_at
    ) VALUES (
        @Agr5Lookup, @TypeFrzM, @FacHnId, @UnitHnColdB1, @UnitHnColdB2,
        N'same_tier', DATEADD(day, 2, @Today), DATEADD(day, 2, @Today), DATEADD(day, 2, @Today), 0,
        0, 0, 0, 0, 0, 0,
        N'DEMO-TRF-002: Đổi sang ô kho lạnh gần cửa ra vào hơn', N'approved', @Cust2Id, @MgrHnId, DATEADD(hour, -2, @Now), DATEADD(day, -1, @Now)
    );
END

IF @Agr6Lookup IS NOT NULL AND NOT EXISTS (SELECT 1 FROM core.unit_transfer_requests WHERE agreement_id = @Agr6Lookup AND reason = N'DEMO-TRF-003: Đã hoàn tất nâng cấp sang kho lớn')
BEGIN
    INSERT INTO core.unit_transfer_requests (
        agreement_id, requested_unit_type_id, requested_facility_id, from_unit_id, to_unit_id,
        transfer_type, requested_effective_date, move_out_date, move_in_date, reschedule_count,
        diff_rent_amount, diff_deposit_amount, penalty_amount, credit_amount, total_paid_amount, cleaning_fee,
        reason, status, requested_by, reviewed_by, reviewed_at, completed_at, created_at
    ) VALUES (
        @Agr6Lookup, @TypeStdL, @FacHcmId, @UnitHcmB1, @UnitHcmC1,
        N'upgrade', DATEADD(day, -10, @Today), DATEADD(day, -10, @Today), DATEADD(day, -10, @Today), 0,
        500, 500, 0, 0, 1000, 0,
        N'DEMO-TRF-003: Đã hoàn tất nâng cấp sang kho lớn', N'completed', @Cust3Id, @MgrHcmId, DATEADD(day, -11, @Now), DATEADD(day, -10, @Now), DATEADD(day, -12, @Now)
    );
END

-- 11. Ensure today dates on existing RES-DEMO-001 & AGR-DEMO-003 so "Hôm nay" dashboard cards are non-zero
UPDATE core.reservations
SET start_date = @Today, end_date = DATEADD(month, 2, @Today), updated_at = @Now
WHERE reservation_code = N'RES-DEMO-001' AND start_date <> @Today;

UPDATE core.move_out_requests
SET requested_move_out_date = @Today, updated_at = @Now
WHERE agreement_id = (SELECT TOP 1 id FROM core.rental_agreements WHERE agreement_no = N'AGR-DEMO-003')
  AND requested_move_out_date <> @Today;

-- 12. Two additional Staff accounts (HCM-TD and HN-CG, password: 1)
DECLARE @RoleStaffId smallint = (SELECT TOP 1 id FROM core.roles WHERE code = N'facility_staff');
DECLARE @ExtraStaff TABLE (
    Email nvarchar(255),
    Phone nvarchar(30),
    EmpCode nvarchar(50),
    FullName nvarchar(150),
    FacilityId bigint,
    AssignedBy bigint
);
INSERT INTO @ExtraStaff (Email, Phone, EmpCode, FullName, FacilityId, AssignedBy) VALUES
    (N'staff.hcm3@example.test', N'0900000014', N'EMP-HCM-003', N'Ngô Bảo Nhân', @FacHcmId, @MgrHcmId),
    (N'staff.hn3@example.test',  N'0900000015', N'EMP-HN-003',  N'Đặng Thảo Vy', @FacHnId,  @MgrHnId);

DECLARE @sEmail nvarchar(255), @sPhone nvarchar(30), @sCode nvarchar(50), @sName nvarchar(150), @sFacId bigint, @sMgrId bigint, @sUid bigint;
DECLARE curStaff CURSOR LOCAL FAST_FORWARD FOR SELECT Email, Phone, EmpCode, FullName, FacilityId, AssignedBy FROM @ExtraStaff;
OPEN curStaff;
FETCH NEXT FROM curStaff INTO @sEmail, @sPhone, @sCode, @sName, @sFacId, @sMgrId;
WHILE @@FETCH_STATUS = 0
BEGIN
    SET @sUid = NULL;
    SELECT @sUid = id FROM core.users WHERE email = @sEmail;
    IF @sUid IS NULL
    BEGIN
        INSERT INTO core.users (email, phone_number, password_hash, status, created_at, updated_at)
        VALUES (@sEmail, @sPhone, @PwdHash, N'active', DATEADD(day, -20, @Now), @Now);
        SET @sUid = SCOPE_IDENTITY();
    END
    IF @RoleStaffId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM core.user_roles WHERE user_id = @sUid AND role_id = @RoleStaffId)
        INSERT INTO core.user_roles (user_id, role_id, granted_by, granted_at) VALUES (@sUid, @RoleStaffId, @sMgrId, @Now);
    IF NOT EXISTS (SELECT 1 FROM core.employee_profiles WHERE user_id = @sUid)
        INSERT INTO core.employee_profiles (user_id, employee_code, full_name, hire_date, employment_status, created_at, updated_at)
        VALUES (@sUid, @sCode, @sName, DATEADD(day, -20, @Today), N'active', @Now, @Now);
    IF NOT EXISTS (SELECT 1 FROM core.staff_facility_assignments WHERE employee_id = @sUid AND facility_id = @sFacId AND ends_at IS NULL)
        INSERT INTO core.staff_facility_assignments (employee_id, facility_id, assignment_role, starts_at, ends_at, assigned_by, created_at)
        VALUES (@sUid, @sFacId, N'facility_staff', DATEADD(day, -20, @Now), NULL, @sMgrId, @Now);
    FETCH NEXT FROM curStaff INTO @sEmail, @sPhone, @sCode, @sName, @sFacId, @sMgrId;
END
CLOSE curStaff;
DEALLOCATE curStaff;

-- 13. Expiring contracts & Move-out in-progress cases so every tab on /manager/expiring-contracts is non-zero
DECLARE @UnitHcmB2 bigint = (SELECT TOP 1 id FROM core.storage_units WHERE unit_code = N'Gobox1-B2');
DECLARE @UnitHcmC2 bigint = (SELECT TOP 1 id FROM core.storage_units WHERE unit_code = N'Gobox1-C2');
DECLARE @UnitHcmColdB2 bigint = (SELECT TOP 1 id FROM core.storage_units WHERE unit_code = N'Gobox1-COLD-B2');
DECLARE @UnitHcmColdC1 bigint = (SELECT TOP 1 id FROM core.storage_units WHERE unit_code = N'Gobox1-COLD-C1');
DECLARE @UnitHcmColdC2 bigint = (SELECT TOP 1 id FROM core.storage_units WHERE unit_code = N'Gobox1-COLD-C2');
DECLARE @RateHcmFrzL bigint = (SELECT TOP 1 id FROM core.facility_rates WHERE facility_id = @FacHcmId AND unit_type_id = (SELECT TOP 1 id FROM core.unit_types WHERE code = N'FRZ-L') AND valid_to IS NULL ORDER BY valid_from DESC);

-- Sắp hết hạn (end_date in 4 days)
IF NOT EXISTS (SELECT 1 FROM core.rental_agreements WHERE agreement_no = N'AGR-DEMO-008')
BEGIN
    DECLARE @Res13Created datetimeoffset = DATEADD(day, -26, @Now);
    INSERT INTO core.reservations (
        reservation_code, customer_id, facility_id, unit_type_id, facility_rate_id,
        start_date, end_date, monthly_rate_snapshot, deposit_snapshot, booking_fee_snapshot,
        discount_snapshot, quoted_total, hold_until, status, confirmed_at, assigned_staff_id, assigned_at, created_at, updated_at
    ) VALUES (
        N'RES-DEMO-013', @Cust1Id, @FacHcmId, @TypeStdM, @RateHcmStdM,
        @Today, DATEADD(month, 1, @Today), 2500, 2500, 1000, 0, 6000, DATEADD(minute, 15, @Res13Created), N'converted', DATEADD(minute, 5, @Res13Created), @StaffHcmId, DATEADD(day, -25, @Now), @Res13Created, @Now
    );
    DECLARE @Res13Id bigint = SCOPE_IDENTITY();
    INSERT INTO core.rental_agreements (
        agreement_no, reservation_id, customer_id, facility_id, policy_version_id,
        start_date, end_date, monthly_rate_snapshot, deposit_snapshot, deposit_balance,
        status, signed_at, checked_in_at, created_at, updated_at
    ) VALUES (
        N'AGR-DEMO-008', @Res13Id, @Cust1Id, @FacHcmId, @PolicyTermsId,
        @Today, DATEADD(day, 4, @Today), 2500, 2500, 2500,
        N'active', DATEADD(day, -25, @Now), DATEADD(day, -25, @Now), DATEADD(day, -25, @Now), @Now
    );
    DECLARE @Agr8Id bigint = SCOPE_IDENTITY();
    INSERT INTO core.unit_allocations (storage_unit_id, reservation_id, agreement_id, allocation_kind, allocation_start_date, allocation_end_date, status, reason, assigned_by, created_at)
    VALUES (@UnitHcmB2, NULL, @Agr8Id, N'rental', @Today, DATEADD(day, 4, @Today), N'active', N'Expiring soon demo', @StaffHcmId, DATEADD(day, -25, @Now));
END

-- Đang nghiệm thu (move_out_requests in_progress + assigned staff)
IF NOT EXISTS (SELECT 1 FROM core.rental_agreements WHERE agreement_no = N'AGR-DEMO-009')
BEGIN
    DECLARE @Res14Created datetimeoffset = DATEADD(day, -28, @Now);
    INSERT INTO core.reservations (
        reservation_code, customer_id, facility_id, unit_type_id, facility_rate_id,
        start_date, end_date, monthly_rate_snapshot, deposit_snapshot, booking_fee_snapshot,
        discount_snapshot, quoted_total, hold_until, status, confirmed_at, assigned_staff_id, assigned_at, created_at, updated_at
    ) VALUES (
        N'RES-DEMO-014', @Cust2Id, @FacHcmId, @TypeFrzM, @RateHcmFrzM,
        @Today, DATEADD(month, 1, @Today), 2500, 2500, 1000, 0, 6000, DATEADD(minute, 15, @Res14Created), N'converted', DATEADD(minute, 5, @Res14Created), @StaffHcmId, DATEADD(day, -27, @Now), @Res14Created, @Now
    );
    DECLARE @Res14Id bigint = SCOPE_IDENTITY();
    INSERT INTO core.rental_agreements (
        agreement_no, reservation_id, customer_id, facility_id, policy_version_id,
        start_date, end_date, monthly_rate_snapshot, deposit_snapshot, deposit_balance,
        status, signed_at, checked_in_at, created_at, updated_at
    ) VALUES (
        N'AGR-DEMO-009', @Res14Id, @Cust2Id, @FacHcmId, @PolicyTermsId,
        @Today, DATEADD(day, 15, @Today), 2500, 2500, 2500,
        N'move_out_scheduled', DATEADD(day, -27, @Now), DATEADD(day, -27, @Now), DATEADD(day, -27, @Now), @Now
    );
    DECLARE @Agr9Id bigint = SCOPE_IDENTITY();
    INSERT INTO core.unit_allocations (storage_unit_id, reservation_id, agreement_id, allocation_kind, allocation_start_date, allocation_end_date, status, reason, assigned_by, created_at)
    VALUES (@UnitHcmColdB2, NULL, @Agr9Id, N'rental', @Today, DATEADD(day, 15, @Today), N'active', N'Move-out inspection in progress', @StaffHcmId, DATEADD(day, -27, @Now));
    INSERT INTO core.appointments (facility_id, reservation_id, agreement_id, assigned_staff_id, appointment_type, starts_at, ends_at, status, notes, created_at, updated_at)
    VALUES (@FacHcmId, NULL, @Agr9Id, @StaffHcmId, N'check_out', DATEADD(hour, 2, @Now), DATEADD(hour, 3, @Now), N'confirmed', N'Đã phân công nhân viên nghiệm thu trả kho', @Now, @Now);
    DECLARE @Appt9Id bigint = SCOPE_IDENTITY();
    INSERT INTO core.move_out_requests (agreement_id, requested_by, requested_move_out_date, appointment_id, bank_name, bank_account_no, bank_account_holder, bank_submitted_at, damage_deduction_amount, overdue_deduction_amount, status, reason, created_at, updated_at)
    VALUES (@Agr9Id, @Cust2Id, @Today, @Appt9Id, N'ACB', N'0900000002', N'CUSTOMER TWO', @Now, 0, 0, N'scheduled', N'Đã phân công nghiệm thu trả kho lạnh', @Now, @Now);
END

-- 14. Flow 6 (overdue): Delinquency Cases (Khóa kho / Đang ân hạn / Đã giải quyết)
IF NOT EXISTS (SELECT 1 FROM core.rental_agreements WHERE agreement_no = N'AGR-DEMO-010')
BEGIN
    DECLARE @Res15Created datetimeoffset = DATEADD(day, -65, @Now);
    INSERT INTO core.reservations (
        reservation_code, customer_id, facility_id, unit_type_id, facility_rate_id,
        start_date, end_date, monthly_rate_snapshot, deposit_snapshot, booking_fee_snapshot,
        discount_snapshot, quoted_total, hold_until, status, confirmed_at, assigned_staff_id, assigned_at, created_at, updated_at
    ) VALUES (
        N'RES-DEMO-015', @Cust5Id, @FacHcmId, @TypeStdL, @RateHcmStdL,
        @Today, DATEADD(month, 3, @Today), 3000, 3000, 1000, 0, 7000, DATEADD(minute, 15, @Res15Created), N'converted', DATEADD(minute, 5, @Res15Created), @StaffHcmId, DATEADD(day, -64, @Now), @Res15Created, @Now
    );
    DECLARE @Res15Id bigint = SCOPE_IDENTITY();
    INSERT INTO core.rental_agreements (
        agreement_no, reservation_id, customer_id, facility_id, policy_version_id,
        start_date, end_date, monthly_rate_snapshot, deposit_snapshot, deposit_balance,
        status, signed_at, checked_in_at, created_at, updated_at
    ) VALUES (
        N'AGR-DEMO-010', @Res15Id, @Cust5Id, @FacHcmId, @PolicyTermsId,
        @Today, DATEADD(month, 3, @Today), 3000, 3000, 3000,
        N'overdue', DATEADD(day, -64, @Now), DATEADD(day, -64, @Now), DATEADD(day, -64, @Now), @Now
    );
    DECLARE @Agr10Id bigint = SCOPE_IDENTITY();
    INSERT INTO core.unit_allocations (storage_unit_id, reservation_id, agreement_id, allocation_kind, allocation_start_date, allocation_end_date, status, reason, assigned_by, created_at)
    VALUES (@UnitHcmC2, NULL, @Agr10Id, N'rental', @Today, DATEADD(month, 3, @Today), N'active', N'Delinquent locked unit', @StaffHcmId, DATEADD(day, -64, @Now));
    INSERT INTO core.invoices (invoice_no, customer_id, reservation_id, agreement_id, billing_period, issue_date, due_date, currency, subtotal_amount, discount_amount, tax_amount, total_amount, paid_amount, status, opened_at, created_at, updated_at)
    VALUES (N'INV-DEMO-010R', @Cust5Id, NULL, @Agr10Id, FORMAT(DATEADD(month, -1, @Today), 'yyyy-MM'), DATEADD(day, -35, @Today), DATEADD(day, -30, @Today), N'VND', 3000, 0, 0, 3000, 0, N'overdue', DATEADD(day, -35, @Now), DATEADD(day, -35, @Now), @Now);
    DECLARE @Inv10Id bigint = SCOPE_IDENTITY();
    INSERT INTO core.delinquency_cases (agreement_id, invoice_id, status, opened_at, grace_ends_at, outstanding_snapshot, notes)
    VALUES (@Agr10Id, @Inv10Id, N'delinquent', DATEADD(day, -8, @Now), DATEADD(day, -1, @Now), 3000, N'Quá hạn thanh toán, đã tạm khóa quyền truy cập kho Gobox1-C2');
    DECLARE @Delinq1Id bigint = SCOPE_IDENTITY();
    INSERT INTO core.delinquency_actions (delinquency_case_id, action_type, performed_by, details, occurred_at) VALUES
        (@Delinq1Id, N'reminder_sent', @MgrHcmId, N'{"channel":"email","note":"Gửi nhắc nợ lần 1"}', DATEADD(day, -25, @Now)),
        (@Delinq1Id, N'credential_suspended', @MgrHcmId, N'{"unit":"Gobox1-C2","reason":"Overdue > 30 days"}', DATEADD(day, -20, @Now));
END

IF NOT EXISTS (SELECT 1 FROM core.rental_agreements WHERE agreement_no = N'AGR-DEMO-011')
BEGIN
    DECLARE @Res16Created datetimeoffset = DATEADD(day, -36, @Now);
    INSERT INTO core.reservations (
        reservation_code, customer_id, facility_id, unit_type_id, facility_rate_id,
        start_date, end_date, monthly_rate_snapshot, deposit_snapshot, booking_fee_snapshot,
        discount_snapshot, quoted_total, hold_until, status, confirmed_at, assigned_staff_id, assigned_at, created_at, updated_at
    ) VALUES (
        N'RES-DEMO-016', @Cust4Id, @FacHcmId, (SELECT TOP 1 id FROM core.unit_types WHERE code = N'FRZ-L'), @RateHcmFrzL,
        @Today, DATEADD(month, 2, @Today), 3000, 3000, 1000, 0, 7000, DATEADD(minute, 15, @Res16Created), N'converted', DATEADD(minute, 5, @Res16Created), @StaffHcmId, DATEADD(day, -35, @Now), @Res16Created, @Now
    );
    DECLARE @Res16Id bigint = SCOPE_IDENTITY();
    INSERT INTO core.rental_agreements (
        agreement_no, reservation_id, customer_id, facility_id, policy_version_id,
        start_date, end_date, monthly_rate_snapshot, deposit_snapshot, deposit_balance,
        status, signed_at, checked_in_at, created_at, updated_at
    ) VALUES (
        N'AGR-DEMO-011', @Res16Id, @Cust4Id, @FacHcmId, @PolicyTermsId,
        @Today, DATEADD(month, 2, @Today), 3000, 3000, 3000,
        N'overdue', DATEADD(day, -35, @Now), DATEADD(day, -35, @Now), DATEADD(day, -35, @Now), @Now
    );
    DECLARE @Agr11Id bigint = SCOPE_IDENTITY();
    INSERT INTO core.unit_allocations (storage_unit_id, reservation_id, agreement_id, allocation_kind, allocation_start_date, allocation_end_date, status, reason, assigned_by, created_at)
    VALUES (@UnitHcmColdC1, NULL, @Agr11Id, N'rental', @Today, DATEADD(month, 2, @Today), N'active', N'Grace period delinquency demo', @StaffHcmId, DATEADD(day, -35, @Now));
    INSERT INTO core.invoices (invoice_no, customer_id, reservation_id, agreement_id, billing_period, issue_date, due_date, currency, subtotal_amount, discount_amount, tax_amount, total_amount, paid_amount, status, opened_at, created_at, updated_at)
    VALUES (N'INV-DEMO-011R', @Cust4Id, NULL, @Agr11Id, FORMAT(@Today, 'yyyy-MM'), DATEADD(day, -7, @Today), DATEADD(day, -2, @Today), N'VND', 3000, 0, 0, 3000, 0, N'overdue', DATEADD(day, -7, @Now), DATEADD(day, -7, @Now), @Now);
    DECLARE @Inv11Id bigint = SCOPE_IDENTITY();
    INSERT INTO core.delinquency_cases (agreement_id, invoice_id, status, opened_at, grace_ends_at, outstanding_snapshot, notes)
    VALUES (@Agr11Id, @Inv11Id, N'grace', DATEADD(day, -2, @Now), DATEADD(day, 5, @Now), 3000, N'Đang trong thời gian ân hạn 7 ngày');
END

IF @Agr6Lookup IS NOT NULL AND NOT EXISTS (SELECT 1 FROM core.delinquency_cases WHERE agreement_id = @Agr6Lookup)
BEGIN
    DECLARE @Inv6Lookup bigint = (SELECT TOP 1 id FROM core.invoices WHERE invoice_no = N'INV-DEMO-006R');
    IF @Inv6Lookup IS NOT NULL
        INSERT INTO core.delinquency_cases (agreement_id, invoice_id, status, opened_at, grace_ends_at, outstanding_snapshot, resolved_at, notes)
        VALUES (@Agr6Lookup, @Inv6Lookup, N'cured', DATEADD(day, -4, @Now), DATEADD(day, 3, @Now), 1500, DATEADD(day, -1, @Now), N'Khách đã thanh toán bổ sung, khôi phục trạng thái bình thường');
END

-- 15. Sync storage_units.physical_status so Dashboard & Unit Map show occupied / reserved / maintenance / available
UPDATE core.storage_units
SET physical_status = N'occupied', updated_at = @Now
WHERE unit_code IN (N'Gobox1-B1', N'Gobox1-B2', N'Gobox1-C1', N'Gobox1-C2', N'Gobox1-COLD-A1', N'Gobox1-COLD-B2', N'Gobox1-COLD-C1', N'Gobox2-A1', N'Gobox2-COLD-B1');

UPDATE core.storage_units
SET physical_status = N'reserved', updated_at = @Now
WHERE unit_code IN (N'Gobox1-A1', N'Gobox1-A2');

UPDATE core.storage_units
SET physical_status = N'maintenance', updated_at = @Now
WHERE unit_code IN (N'Gobox1-COLD-C2', N'Gobox2-COLD-C2');
GO
