-- Issue #79: Ten loai kho V2 bi loi font (mojibake) trong core.unit_types.
-- Nguyen nhan: Migration_Storage_Model_V2.sql luu UTF-8 KHONG BOM, PowerShell 5.1 / sqlcmd doc nhu ANSI
-- nen ghi sai chu tieng Viet vao DB. Migration dung WHERE NOT EXISTS nen chay lai khong sua duoc dong da hong.
--
-- File nay CHI dung ky tu ASCII; chu co dau duoc tao bang NCHAR(ma Unicode),
-- nen ket qua luon dung du file bi doc bang bang ma nao (UTF-8, ANSI, Windows-1252...).
-- Chay lai nhieu lan van an toan (chi cap nhat dong dang sai).
--
-- Cach chay:
--   SSMS: mo file, chon database SelfStoragePRN222, bam Execute
--   sqlcmd: sqlcmd -S <server> -d SelfStoragePRN222 -E -i database\Fix_79_Unit_Type_Names.sql
SET XACT_ABORT ON;
SET NOCOUNT ON;
BEGIN TRANSACTION;

DECLARE @names TABLE(code nvarchar(50) PRIMARY KEY, name nvarchar(255) NOT NULL);
INSERT INTO @names(code, name) VALUES
 ('STD-S', N'Kho th' + NCHAR(432) + NCHAR(7901) + N'ng Nh' + NCHAR(7887)),
 ('STD-M', N'Kho th' + NCHAR(432) + NCHAR(7901) + N'ng V' + NCHAR(7915) + N'a'),
 ('STD-L', N'Kho th' + NCHAR(432) + NCHAR(7901) + N'ng L' + NCHAR(7899) + N'n'),
 ('FRZ-S', N'Kho ' + NCHAR(273) + NCHAR(244) + N'ng l' + NCHAR(7841) + N'nh Nh' + NCHAR(7887)),
 ('FRZ-M', N'Kho ' + NCHAR(273) + NCHAR(244) + N'ng l' + NCHAR(7841) + N'nh V' + NCHAR(7915) + N'a'),
 ('FRZ-L', N'Kho ' + NCHAR(273) + NCHAR(244) + N'ng l' + NCHAR(7841) + N'nh L' + NCHAR(7899) + N'n');

UPDATE u
   SET u.name = n.name,
       u.updated_at = SYSUTCDATETIME()
  FROM core.unit_types u
  JOIN @names n ON n.code = u.code
 WHERE u.name <> n.name COLLATE Latin1_General_BIN2;

PRINT CONCAT(N'Issue #79: da sua ', @@ROWCOUNT, N' ten loai kho.');

COMMIT;

-- Kiem tra lai: 6 dong phai hien dung dau tieng Viet
SELECT u.id, u.code, u.name
  FROM core.unit_types u
 WHERE u.code IN (N'STD-S', N'STD-M', N'STD-L', N'FRZ-S', N'FRZ-M', N'FRZ-L')
 ORDER BY u.code;
