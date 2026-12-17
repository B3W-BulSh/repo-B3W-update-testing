-- Local GoBox catalog. Keys are business codes, not database-specific identity values.
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
IF DB_NAME() <> 'GoBox' OR NOT EXISTS (
    SELECT 1 FROM core.users WHERE email='operations@example.test'
) THROW 51000, 'Expected the local GoBox demo database.', 1;

BEGIN TRANSACTION;
DECLARE @sites TABLE (id bigint PRIMARY KEY, label nvarchar(255), prefix nvarchar(20), floor_code varchar(20));
INSERT @sites
SELECT f.id, v.label, v.prefix, v.floor_code
FROM (VALUES ('HCM-TD',N'Kho Lê Lợi - Chi nhánh Thủ Đức','Gobox1','F1'), ('HN-CG',N'Kho Ngô Quyền - Chi nhánh Hà Nội','Gobox2','HN-F1'))
    v(code,label,prefix,floor_code)
JOIN core.facilities f ON f.code=v.code AND f.status='active';
IF @@ROWCOUNT <> 2 THROW 51001, 'Missing or inactive GoBox facility.', 1;

UPDATE f SET name=s.label, updated_at=SYSDATETIMEOFFSET()
FROM core.facilities f JOIN @sites s ON s.id=f.id
WHERE f.name COLLATE Latin1_General_BIN2 <> s.label;

-- ManagerUnits displays zones only. Both sites need one under their first floor.
INSERT core.facility_areas(facility_id,parent_area_id,code,name,area_type,display_order)
SELECT s.id,a.id,'F1-ZA','Floor 1 - Zone A','zone',1
FROM @sites s JOIN core.facility_areas a ON a.facility_id=s.id AND a.code=s.floor_code
WHERE NOT EXISTS (SELECT 1 FROM core.facility_areas WITH (UPDLOCK,HOLDLOCK)
                  WHERE facility_id=s.id AND code='F1-ZA');

DECLARE @catalog TABLE (
    facility_id bigint, type_id bigint, area_id bigint, code nvarchar(50) PRIMARY KEY,
    legacy_code nvarchar(50), x int, y int
);
-- Same 6-column grid and spacing as ManagerUnits. One row per storage mode.
INSERT @catalog
SELECT s.id,t.id,a.id,CONCAT(s.prefix,'-',v.suffix,n.slot),
       CONCAT('V2-',f.code,'-',t.code,'-',n.slot),5+27*(v.col+n.slot-1),5+21*v.row_num
FROM @sites s JOIN core.facilities f ON f.id=s.id
JOIN core.facility_areas a ON a.facility_id=s.id AND a.code='F1-ZA' AND a.area_type='zone' AND a.is_active=1
CROSS JOIN (VALUES ('STD-S','A',0,0),('STD-M','B',2,0),('STD-L','C',4,0),
                   ('FRZ-S','COLD-A',0,1),('FRZ-M','COLD-B',2,1),('FRZ-L','COLD-C',4,1)) v(code,suffix,col,row_num)
JOIN core.unit_types t ON t.code=v.code AND t.is_active=1 AND t.is_bookable=1
CROSS JOIN (VALUES (1),(2)) n(slot);
IF @@ROWCOUNT <> 24 THROW 51002, 'Missing zone or unit type. Expected 24 catalog slots.', 1;

-- Do not merge distinct units or reassign an existing contract to a different type.
IF EXISTS (
    SELECT c.code FROM @catalog c JOIN core.storage_units u WITH (UPDLOCK,HOLDLOCK)
      ON u.facility_id=c.facility_id AND u.unit_code IN (c.code,c.legacy_code)
    GROUP BY c.code HAVING COUNT(*)>1 OR MAX(CASE WHEN u.unit_type_id<>c.type_id THEN 1 ELSE 0 END)=1
) THROW 51003, 'Conflicting demo codes. Use a verified local demo reset.', 1;

UPDATE u SET unit_code=c.code, area_id=c.area_id
FROM core.storage_units u JOIN @catalog c ON c.facility_id=u.facility_id AND u.unit_code IN (c.code,c.legacy_code)
WHERE u.unit_code<>c.code OR u.area_id IS NULL OR u.area_id<>c.area_id;

INSERT core.storage_units(facility_id,unit_type_id,area_id,unit_code,floor_label,zone_label,physical_status,is_listed,notes)
SELECT c.facility_id,c.type_id,c.area_id,c.code,'1','A','available',1,N'GoBox local demo'
FROM @catalog c
WHERE NOT EXISTS (SELECT 1 FROM core.storage_units WHERE facility_id=c.facility_id AND unit_code=c.code)
ORDER BY c.type_id,c.facility_id,c.code;

-- Preserve manually placed units during incremental sync.
INSERT core.unit_map_positions(unit_id,area_id,x,y,width,height,rotation_degrees)
SELECT u.id,c.area_id,c.x,c.y,22,16,0
FROM @catalog c JOIN core.storage_units u ON u.facility_id=c.facility_id AND u.unit_code=c.code
WHERE NOT EXISTS (SELECT 1 FROM core.unit_map_positions WHERE unit_id=u.id);

INSERT core.storage_categories(name,surcharge_amount)
SELECT v.name,v.fee
FROM (VALUES (N'Kho hàng khô',0),(N'Kho mát điều hòa',500),(N'Kho lạnh / Thủy hải sản',1000),
             (N'Kho hóa chất',2000),(N'Kho sưởi ấm',800),(N'Kho tài liệu / Hồ sơ',300)) v(name,fee)
WHERE NOT EXISTS (SELECT 1 FROM core.storage_categories WITH (UPDLOCK,HOLDLOCK) WHERE name=v.name);
COMMIT;
