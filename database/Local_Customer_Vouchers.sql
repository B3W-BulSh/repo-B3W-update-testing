-- Local/demo campaigns. Re-running does not reset dates or redemptions.
SET QUOTED_IDENTIFIER ON;
SET XACT_ABORT ON;
BEGIN TRANSACTION;
DECLARE @now datetimeoffset = SYSDATETIMEOFFSET();
INSERT INTO core.promotions
    (code, name, discount_type, discount_value, per_customer_limit, valid_from, valid_to, is_active)
SELECT v.code, v.code, 'percentage', 10, 1, DATEADD(day, v.starts, @now), DATEADD(day, v.ends, @now), 1
FROM (VALUES ('CHAOMUNG', -1, 365), ('CHIENTHANG', -60, -1)) v(code, starts, ends)
WHERE NOT EXISTS (SELECT 1 FROM core.promotions WITH (UPDLOCK, HOLDLOCK) WHERE code = v.code);
COMMIT;
