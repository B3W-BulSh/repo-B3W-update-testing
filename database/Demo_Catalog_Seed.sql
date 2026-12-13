-- Demo catalog seed (E-69). LOCAL / DEMO MACHINE ONLY. Synthetic data.
-- Adds missing corporate price ranges, published rates and at least 2 listed units for every facility x unit type pair,
-- plus one valid and one expired promotion for the demo. Safe to re-run: existing rows are kept.
-- Contracts, overdue and expiring rentals are NOT seeded here (BE 1 task in docs/plans/PLAN TILL 8-12.md).
-- Run: sqlcmd -S localhost -E -d SelfStoragePRN222 -I -b -i database/Demo_Catalog_Seed.sql
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;

IF NOT EXISTS (SELECT 1 FROM [core].[users] WHERE email = 'administrator@example.test')
BEGIN
    RAISERROR('Demo_Catalog_Seed.sql: test accounts (@example.test) not found. Run only on a local/demo database.', 16, 1);
    RETURN;
END;

DECLARE @createdBy bigint = (SELECT id FROM [core].[users] WHERE email = 'manager.hcm@example.test');

BEGIN TRANSACTION;

-- 1. Base monthly price per unit type (VND). Ha Noi (HN-CG) is 5% cheaper, rounded to 10.000.
DECLARE @price TABLE (unit_type_code nvarchar(50) PRIMARY KEY, monthly_rate decimal(18,2), booking_fee decimal(18,2));
INSERT INTO @price VALUES
    ('MINI-DRY',    400000,  30000),
    ('S-DRY',       900000,  50000),
    ('S-SEAFOOD',  1200000,  75000),
    ('M-DRY',      1500000,  50000),
    ('M-WARM',     1800000,  50000),
    ('M-SEAFOOD',  2100000,  75000),
    ('L-WARM',     2600000,  75000),
    ('XL-CLIMATE', 4500000, 100000);

-- 1a. Corporate price range per unit type (set by operations). trg_facility_rates_validate_price_range
--     rejects facility rates outside it, so missing ranges must exist first: 70%..150% of the base price.
DECLARE @operationsUser bigint = (SELECT id FROM [core].[users] WHERE email = 'operations@example.test');

INSERT INTO [core].[price_ranges] (unit_type_id, min_monthly_rate, max_monthly_rate, valid_from, valid_to, created_by)
SELECT ut.id, ROUND(p.monthly_rate * 0.7, -4), ROUND(p.monthly_rate * 1.5, -4), '2026-01-01', NULL, @operationsUser
FROM [core].[unit_types] ut
JOIN @price p ON p.unit_type_code = ut.code
WHERE ut.is_active = 1
  AND NOT EXISTS (SELECT 1 FROM [core].[price_ranges] pr WHERE pr.unit_type_id = ut.id);

-- 1b. Facility rates.
INSERT INTO [core].[facility_rates] (facility_id, unit_type_id, monthly_rate, deposit_amount, booking_fee, valid_from, valid_to, created_by)
SELECT f.id, ut.id, r.rate, r.rate, p.booking_fee, '2026-01-01', NULL, @createdBy
FROM [core].[facilities] f
CROSS JOIN [core].[unit_types] ut
JOIN @price p ON p.unit_type_code = ut.code
CROSS APPLY (SELECT CASE WHEN f.code = 'HN-CG' THEN ROUND(p.monthly_rate * 0.95, -4) ELSE p.monthly_rate END AS rate) r
WHERE f.code IN ('HCM-TD', 'HN-CG')
  AND ut.is_active = 1
  AND NOT EXISTS (SELECT 1 FROM [core].[facility_rates] fr WHERE fr.facility_id = f.id AND fr.unit_type_id = ut.id);

-- 2. Top up listed units to 2 per facility x unit type. Codes: D<unit type id><n> (HCM-TD), HN-D<unit type id><n> (HN-CG).
DECLARE @slot TABLE (n int PRIMARY KEY);
INSERT INTO @slot VALUES (1), (2);

INSERT INTO [core].[storage_units] (facility_id, unit_type_id, area_id, unit_code, floor_label, zone_label, physical_status, is_listed, notes)
SELECT f.id, ut.id, za.id,
       CONCAT(CASE WHEN f.code = 'HN-CG' THEN 'HN-' ELSE '' END, 'D', ut.id, s.n),
       '1', 'D', 'available', 1, 'Demo seed (E-69)'
FROM [core].[facilities] f
CROSS JOIN [core].[unit_types] ut
CROSS JOIN @slot s
CROSS APPLY (SELECT TOP 1 a.id FROM [core].[facility_areas] a
             WHERE a.facility_id = f.id AND a.is_active = 1
             ORDER BY CASE a.area_type WHEN 'zone' THEN 0 WHEN 'floor' THEN 1 ELSE 2 END, a.id) za
WHERE f.code IN ('HCM-TD', 'HN-CG')
  AND ut.is_active = 1
  AND s.n > (SELECT COUNT(*) FROM [core].[storage_units] su
             WHERE su.facility_id = f.id AND su.unit_type_id = ut.id AND su.is_listed = 1
               AND su.unit_code NOT LIKE CONCAT(CASE WHEN f.code = 'HN-CG' THEN 'HN-' ELSE '' END, 'D', ut.id, '_'))
  AND NOT EXISTS (SELECT 1 FROM [core].[storage_units] su
                  WHERE su.facility_id = f.id
                    AND su.unit_code = CONCAT(CASE WHEN f.code = 'HN-CG' THEN 'HN-' ELSE '' END, 'D', ut.id, s.n));

-- 3. Promotions: DEMO10 (valid) and DEMOEXPIRED (expired, for the negative case in the demo).
IF NOT EXISTS (SELECT 1 FROM [core].[promotions] WHERE code = 'DEMO10')
    INSERT INTO [core].[promotions] (code, name, description, discount_type, discount_value, max_discount_amount, usage_limit, per_customer_limit, valid_from, valid_to, is_active, created_by)
    VALUES ('DEMO10', N'Demo giảm 10%', N'Promotion dùng cho buổi demo, giảm tối đa 500.000 đ', 'percentage', 10, 500000, 100, 1,
            '2026-12-01T00:00:00+07:00', '2027-03-31T23:59:59+07:00', 1, @createdBy);

IF NOT EXISTS (SELECT 1 FROM [core].[promotions] WHERE code = 'DEMOEXPIRED')
    INSERT INTO [core].[promotions] (code, name, description, discount_type, discount_value, max_discount_amount, usage_limit, per_customer_limit, valid_from, valid_to, is_active, created_by)
    VALUES ('DEMOEXPIRED', N'Demo đã hết hạn', N'Promotion đã hết hạn, dùng để demo thông báo lỗi', 'fixed', 100000, NULL, 100, 1,
            '2026-11-01T00:00:00+07:00', '2026-11-30T23:59:59+07:00', 1, @createdBy);

COMMIT TRANSACTION;

SELECT f.code AS facility, ut.code AS unit_type, fr.monthly_rate,
       (SELECT COUNT(*) FROM [core].[storage_units] su WHERE su.facility_id = f.id AND su.unit_type_id = ut.id AND su.is_listed = 1) AS listed_units
FROM [core].[facilities] f
CROSS JOIN [core].[unit_types] ut
LEFT JOIN [core].[facility_rates] fr ON fr.facility_id = f.id AND fr.unit_type_id = ut.id
WHERE f.code IN ('HCM-TD', 'HN-CG')
ORDER BY f.code, ut.id;
