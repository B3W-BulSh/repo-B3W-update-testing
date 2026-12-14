-- Additive migration. Retire old types from NEW sales only; never rewrite units/orders/rates.
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
BEGIN TRANSACTION;
IF COL_LENGTH('core.unit_types','storage_mode') IS NULL
 ALTER TABLE core.unit_types ADD storage_mode nvarchar(16) NULL;
IF COL_LENGTH('core.unit_types','size_code') IS NULL
 ALTER TABLE core.unit_types ADD size_code nvarchar(16) NULL;
IF COL_LENGTH('core.unit_types','is_bookable') IS NULL
 ALTER TABLE core.unit_types ADD is_bookable bit NOT NULL CONSTRAINT DF_unit_types_is_bookable DEFAULT 1;
COMMIT;
GO
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
BEGIN TRANSACTION;
DECLARE @types TABLE(code nvarchar(50), name nvarchar(255), mode nvarchar(16), size nvarchar(16), width decimal(8,2), length decimal(8,2), height decimal(8,2));
INSERT INTO @types VALUES
 ('STD-S',N'Kho thường Nhỏ','standard','small',2,2,2.5),
 ('STD-M',N'Kho thường Vừa','standard','medium',4,5,3),
 ('STD-L',N'Kho thường Lớn','standard','large',10,12,4),
 ('FRZ-S',N'Kho đông lạnh Nhỏ','frozen','small',2,2,2.5),
 ('FRZ-M',N'Kho đông lạnh Vừa','frozen','medium',4,5,3),
 ('FRZ-L',N'Kho đông lạnh Lớn','frozen','large',10,12,4);
INSERT INTO core.unit_types(code,name,width_m,length_m,height_m,climate_controlled,max_weight_kg,description,is_active,storage_mode,size_code,is_bookable)
SELECT code,name,width,length,height,CASE WHEN mode='frozen' THEN 1 ELSE 0 END,NULL,
 N'GoBox V2; temperature, load and pallet capacity require operational configuration.',1,mode,size,1
FROM @types t WHERE NOT EXISTS (SELECT 1 FROM core.unit_types u WHERE u.code=t.code)
ORDER BY CASE mode WHEN 'standard' THEN 1 ELSE 2 END, width;
-- Issue #79: sửa lại tên đã bị lỗi font nếu loại kho đã tồn tại từ lần chạy trước (file phải lưu UTF-8 có BOM).
UPDATE u SET u.name=t.name, u.updated_at=SYSUTCDATETIME() FROM core.unit_types u JOIN @types t ON t.code=u.code WHERE u.name <> t.name COLLATE Latin1_General_BIN2;
UPDATE core.unit_types SET is_bookable=0 WHERE code IN ('MINI-DRY','S-DRY','M-DRY','L-WARM','XL-CLIMATE','S-SEAFOOD','M-SEAFOOD','M-WARM');
COMMIT;
