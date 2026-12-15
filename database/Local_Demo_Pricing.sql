-- Local demo only. Run after the V2 catalog is seeded.
-- First payment before discounts (no VAT in the demo): rent + deposit + booking fee.
-- Keep old rate IDs and amounts for existing reservations and agreements.
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET XACT_ABORT ON;

IF DB_NAME() <> 'GoBox' OR NOT EXISTS (
    SELECT 1 FROM core.users WHERE email = 'customer.one@example.test'
) THROW 51000, 'Expected the local GoBox demo database.', 1;

DECLARE @today date = CONVERT(date, SYSDATETIMEOFFSET() AT TIME ZONE 'SE Asia Standard Time');
DECLARE @prices TABLE (code varchar(10) PRIMARY KEY, rent int, max_rent int, deposit int, fee int);
INSERT INTO @prices VALUES
    ('STD-S', 2000, 2000000, 2000, 1000), ('FRZ-S', 2000, 2500000, 2000, 1000),
    ('STD-M', 2500, 3500000, 2500, 1000), ('FRZ-M', 2500, 4000000, 2500, 1000),
    ('STD-L', 3000, 5000000, 3000, 1000), ('FRZ-L', 3000, 6000000, 3000, 1000);

BEGIN TRANSACTION;
DECLARE @units TABLE (id bigint PRIMARY KEY, rent int, max_rent int, deposit int, fee int);
INSERT INTO @units
SELECT u.id, p.rent, p.max_rent, p.deposit, p.fee
FROM core.unit_types u JOIN @prices p ON p.code = u.code
WHERE u.is_bookable = 1;

IF (SELECT COUNT(*) FROM @units) <> 6
    THROW 51001, 'Expected all six V2 bookable unit types.', 1;

-- Install missing pairs directly at the demo price. Do not fabricate old price periods.
DECLARE @ops bigint = (SELECT id FROM core.users WHERE email='operations@example.test');
DECLARE @manager bigint = (SELECT id FROM core.users WHERE email='manager.hcm@example.test');
IF @ops IS NULL OR @manager IS NULL THROW 51004, 'Missing demo accounts.', 1;

INSERT INTO core.price_ranges(unit_type_id,min_monthly_rate,max_monthly_rate,valid_from,created_by)
SELECT u.id,u.rent,u.max_rent,@today,@ops FROM @units u
WHERE NOT EXISTS (SELECT 1 FROM core.price_ranges WITH (UPDLOCK,HOLDLOCK) WHERE unit_type_id=u.id);

DECLARE @ranges TABLE (id bigint PRIMARY KEY, unit_id bigint, creator bigint);
INSERT INTO @ranges
SELECT p.id, p.unit_type_id, p.created_by
FROM core.price_ranges p WITH (UPDLOCK, HOLDLOCK)
JOIN @units u ON u.id = p.unit_type_id
WHERE p.valid_from <= @today AND p.valid_to IS NULL
  AND (p.min_monthly_rate <> u.rent OR p.max_monthly_rate <> u.max_rent);

-- #235: a demo range installed earlier today (before #228) only needs its new upper bound.
-- It cannot be closed today (valid_to > valid_from), so update it in place.
UPDATE p SET max_monthly_rate = u.max_rent
FROM core.price_ranges p
JOIN @ranges a ON a.id = p.id
JOIN @units u ON u.id = a.unit_id
WHERE p.valid_from = @today AND p.min_monthly_rate = u.rent;

DELETE a FROM @ranges a
JOIN core.price_ranges p ON p.id = a.id
JOIN @units u ON u.id = a.unit_id
WHERE p.min_monthly_rate = u.rent AND p.max_monthly_rate = u.max_rent;

DECLARE @rates TABLE (id bigint PRIMARY KEY, facility_id bigint, unit_id bigint, creator bigint);
INSERT INTO @rates
SELECT r.id, r.facility_id, r.unit_type_id, r.created_by
FROM core.facility_rates r WITH (UPDLOCK, HOLDLOCK)
JOIN @units u ON u.id = r.unit_type_id
WHERE r.valid_from <= @today AND r.valid_to IS NULL
  AND (r.monthly_rate <> u.rent OR r.deposit_amount <> u.deposit OR r.booking_fee <> u.fee);

-- Never overwrite a new period or collide with scheduled rates.
IF EXISTS (SELECT 1 FROM @rates a JOIN core.facility_rates r ON r.id = a.id WHERE r.valid_from = @today)
   OR EXISTS (SELECT 1 FROM @ranges a JOIN core.price_ranges p ON p.id = a.id WHERE p.valid_from = @today)
    THROW 51002, 'Another pricing change already starts today. Review it before applying demo prices.', 1;

UPDATE r SET valid_to = @today FROM core.facility_rates r JOIN @rates a ON a.id = r.id;
UPDATE p SET valid_to = @today FROM core.price_ranges p JOIN @ranges a ON a.id = p.id;

INSERT INTO core.price_ranges (unit_type_id, min_monthly_rate, max_monthly_rate, valid_from, created_by)
SELECT u.id, u.rent, u.max_rent, @today, a.creator FROM @ranges a JOIN @units u ON u.id = a.unit_id;

INSERT INTO core.facility_rates (facility_id, unit_type_id, monthly_rate, deposit_amount, booking_fee, valid_from, created_by)
SELECT a.facility_id, u.id, u.rent, u.deposit, u.fee, @today, a.creator
FROM @rates a JOIN @units u ON u.id = a.unit_id;

INSERT INTO core.facility_rates(facility_id,unit_type_id,monthly_rate,deposit_amount,booking_fee,valid_from,created_by)
SELECT f.id,u.id,u.rent,u.deposit,u.fee,@today,@manager
FROM core.facilities f CROSS JOIN @units u
WHERE f.code IN ('HCM-TD','HN-CG') AND NOT EXISTS (
    SELECT 1 FROM core.facility_rates WITH (UPDLOCK,HOLDLOCK) WHERE facility_id=f.id AND unit_type_id=u.id
);

IF EXISTS (
    SELECT 1 FROM core.facilities f CROSS JOIN @units u
    WHERE f.status = 'active' AND NOT EXISTS (
        SELECT 1 FROM core.facility_rates r
        WHERE r.facility_id = f.id AND r.unit_type_id = u.id
          AND r.valid_from <= @today AND r.valid_to IS NULL
          AND r.monthly_rate = u.rent AND r.deposit_amount = u.deposit AND r.booking_fee = u.fee
    )
) THROW 51003, 'Incomplete demo rates. Check the V2 seed and future scheduled rates.', 1;

COMMIT;
SELECT @today AS effective_date, (SELECT COUNT(*) FROM @ranges) AS new_ranges,
       (SELECT COUNT(*) FROM @rates) AS new_rates;
