-- Read-only acceptance check for the team demo, also run before switching databases.
SET NOCOUNT ON;

-- The clean installer and upgrades must support existing tasks without maintenance details.
IF EXISTS (
    SELECT 1
    FROM (VALUES ('maintenance_unit_id', 'bigint', 8),
                 ('maintenance_location', 'nvarchar', 510),
                 ('maintenance_category', 'nvarchar', 80),
                 ('maintenance_description', 'nvarchar', 1000)) expected(column_name, type_name, bytes)
    WHERE NOT EXISTS (
        SELECT 1 FROM sys.columns c
        WHERE c.object_id = OBJECT_ID(N'core.staff_tasks') AND c.name = expected.column_name
          AND TYPE_NAME(c.user_type_id) = expected.type_name
          AND c.max_length = expected.bytes AND c.is_nullable = 1
    )
) OR NOT EXISTS (
    SELECT 1 FROM sys.foreign_key_columns fk
    JOIN sys.foreign_keys k ON k.object_id = fk.constraint_object_id
    WHERE fk.parent_object_id = OBJECT_ID(N'core.staff_tasks')
      AND COL_NAME(fk.parent_object_id, fk.parent_column_id) = 'maintenance_unit_id'
      AND fk.referenced_object_id = OBJECT_ID(N'core.storage_units')
      AND COL_NAME(fk.referenced_object_id, fk.referenced_column_id) = 'id'
      AND k.is_disabled = 0 AND k.delete_referential_action = 0
)
    THROW 51030, 'Missing or incompatible task maintenance schema. Run Migration_Staff_Task_Maintenance.sql and verify the unit foreign key.', 1;

DECLARE @today date=CONVERT(date,SYSDATETIMEOFFSET() AT TIME ZONE 'SE Asia Standard Time');
IF (SELECT COUNT(*) FROM core.facilities)<>2
 OR (SELECT COUNT(*) FROM core.facilities WHERE status='active' AND
    ((code='HCM-TD' AND name=N'Kho Lê Lợi - Chi nhánh Thủ Đức') OR (code='HN-CG' AND name=N'Kho Ngô Quyền - Chi nhánh Hà Nội')))<>2
 OR (SELECT COUNT(*) FROM core.unit_types WHERE is_bookable=1 AND is_active=1)<>6
 OR (SELECT COUNT(*) FROM core.unit_types WHERE code IN ('STD-S','STD-M','STD-L','FRZ-S','FRZ-M','FRZ-L')
       AND is_active=1 AND is_bookable=1)<>6
 OR (SELECT COUNT(*) FROM core.storage_units)<>24
 OR (SELECT COUNT(*) FROM core.unit_map_positions)<>24
    THROW 51010, 'Expected 2 sites, 6 bookable types, 24 physical units and 24 map positions. For stale demo data use reset-team-demo.ps1.', 1;

IF EXISTS (
    SELECT f.code,t.code
    FROM core.facilities f CROSS JOIN core.unit_types t
    LEFT JOIN core.storage_units u ON u.facility_id=f.id AND u.unit_type_id=t.id AND u.is_listed=1
      AND u.unit_code LIKE CONCAT(CASE f.code WHEN 'HCM-TD' THEN 'Gobox1-' ELSE 'Gobox2-' END,
          CASE WHEN t.code LIKE 'FRZ-%' THEN 'COLD-' ELSE '' END,
          CASE RIGHT(t.code,1) WHEN 'S' THEN 'A' WHEN 'M' THEN 'B' ELSE 'C' END,'[12]')
    LEFT JOIN core.unit_map_positions m ON m.unit_id=u.id AND m.area_id=u.area_id
    LEFT JOIN core.facility_areas a ON a.id=m.area_id AND a.facility_id=f.id AND a.area_type='zone' AND a.is_active=1
    WHERE t.is_active=1 AND t.is_bookable=1
    GROUP BY f.code,t.code HAVING COUNT(a.id)<>2
) OR EXISTS (
    SELECT area_id,x,y FROM core.unit_map_positions GROUP BY area_id,x,y HAVING COUNT(*)>1
) THROW 51011, 'Expected two listed, mapped units per site/type, in distinct zone slots.', 1;

IF (SELECT COUNT(*) FROM core.facility_rates r JOIN core.unit_types t ON t.id=r.unit_type_id
    WHERE t.is_bookable=1 AND r.valid_from<=@today AND (r.valid_to IS NULL OR r.valid_to>@today)
      AND r.deposit_amount=r.monthly_rate AND r.booking_fee=1000
      AND r.monthly_rate=CASE t.size_code WHEN 'small' THEN 2000 WHEN 'medium' THEN 2500 WHEN 'large' THEN 3000 END)<>12
    THROW 51012, 'Expected twelve matching GoBox demo rates.', 1;
IF (SELECT COUNT(*) FROM core.users WHERE email LIKE N'%@example.test')<9
 OR (SELECT COUNT(*) FROM core.promotions WHERE code IN ('CHAOMUNG','CHIENTHANG'))<>2
 OR OBJECT_ID('core.booking_terms','U') IS NULL OR OBJECT_ID('core.booking_contacts','U') IS NULL
    THROW 51013, 'Missing demo users, vouchers or booking tables.', 1;
IF OBJECT_ID('core.check_in_codes','U') IS NULL
 OR COL_LENGTH('core.check_in_codes','revision') IS NULL
 OR NOT EXISTS (SELECT 1 FROM sys.triggers WHERE object_id=OBJECT_ID('core.trg_appointments_validate_scope') AND is_disabled=0)
    THROW 51014, 'Missing check-in code schema or appointment validation trigger.', 1;
SELECT f.code,f.name,COUNT(*) AS units,COUNT(m.unit_id) AS mapped
FROM core.storage_units u JOIN core.facilities f ON f.id=u.facility_id
LEFT JOIN core.unit_map_positions m ON m.unit_id=u.id
GROUP BY f.code,f.name;
