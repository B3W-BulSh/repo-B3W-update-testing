-- Issue #186. Run after Fix_79_Unit_Type_Names.sql on an existing local/demo database.
-- Invoice lines created before Fix_79 kept a mojibake copy of the unit type name (UTF-8 bytes read as
-- Windows-1252), shown on the customer billing receipt as "Rental fee for Kho th<garbled> (...)".
-- This script rewrites ONLY invoice_lines.description of those rental lines, using the reservation's
-- unit type name. Money columns are never changed.
-- Paid invoice lines are guarded by trg_invoice_lines_guard, and trg_invoice_lines_refresh_totals would
-- recalculate invoice totals. Both are disabled inside the transaction and enabled again before COMMIT;
-- with XACT_ABORT any error rolls everything back, including the trigger changes.
-- Safe to re-run: a second run finds 0 rows.
-- ASCII only on purpose (see #79): run with
--   sqlcmd -S localhost -E -d SelfStoragePRN222 -I -b -i database/Fix_186_Invoice_Line_Unit_Names.sql
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;

IF OBJECT_ID(N'core.invoice_lines', N'U') IS NULL
    THROW 51000, 'Select the GoBox database first.', 1;

-- Note: LEN() ignores the trailing space, so the name starts at LEN(@prefix) + 2.
DECLARE @prefix nvarchar(20) = N'Rental fee for ';
DECLARE @fix TABLE (id bigint PRIMARY KEY, new_description nvarchar(max) NOT NULL);

INSERT INTO @fix (id, new_description)
SELECT x.id, @prefix + x.unit_name + SUBSTRING(x.description, x.paren, 4000)
FROM (
    SELECT l.id, l.description, ut.name AS unit_name,
           CHARINDEX(N' (', l.description) AS paren,
           -- UTF-8 byte count of the correct name = character count of its mojibake copy.
           DATALENGTH(CAST(ut.name COLLATE Latin1_General_100_CI_AS_SC_UTF8 AS varchar(400))) AS utf8_bytes
    FROM core.invoice_lines l
    JOIN core.invoices i ON i.id = l.invoice_id
    LEFT JOIN core.rental_agreements a ON a.id = i.agreement_id
    JOIN core.reservations r ON r.id = COALESCE(i.reservation_id, a.reservation_id)
    JOIN core.unit_types ut ON ut.id = r.unit_type_id
    WHERE l.description LIKE @prefix + N'%'
) x
WHERE x.paren > LEN(@prefix) + 1
  AND SUBSTRING(x.description, LEN(@prefix) + 2, x.paren - LEN(@prefix) - 2) <> x.unit_name
  -- Mojibake markers (U+00C6, U+00BB, U+00C4, U+00C3, U+00BA); none occurs in a correct Vietnamese name.
  AND (x.description LIKE N'%' + NCHAR(198) + N'%' OR x.description LIKE N'%' + NCHAR(187) + N'%'
       OR x.description LIKE N'%' + NCHAR(196) + N'%' OR x.description LIKE N'%' + NCHAR(195) + N'%'
       OR x.description LIKE N'%' + NCHAR(186) + N'%')
  AND DATALENGTH(SUBSTRING(x.description, LEN(@prefix) + 2, x.paren - LEN(@prefix) - 2)) / 2 = x.utf8_bytes;

DECLARE @expected int = (SELECT COUNT(*) FROM @fix);

BEGIN TRANSACTION;
DISABLE TRIGGER core.trg_invoice_lines_guard ON core.invoice_lines;
DISABLE TRIGGER core.trg_invoice_lines_refresh_totals ON core.invoice_lines;

UPDATE l SET description = f.new_description
FROM core.invoice_lines l
JOIN @fix f ON f.id = l.id;

IF @@ROWCOUNT <> @expected
    THROW 51001, 'Unexpected number of invoice lines updated. Nothing was changed.', 1;

ENABLE TRIGGER core.trg_invoice_lines_guard ON core.invoice_lines;
ENABLE TRIGGER core.trg_invoice_lines_refresh_totals ON core.invoice_lines;
COMMIT;

SELECT @expected AS fixed_lines,
       (SELECT COUNT(*) FROM core.invoice_lines
        WHERE description LIKE N'%' + NCHAR(198) + NCHAR(176) + N'%'
           OR description LIKE N'%' + NCHAR(225) + NCHAR(187) + N'%') AS remaining_mojibake_lines,
       (SELECT COUNT(*) FROM sys.triggers
        WHERE parent_id = OBJECT_ID(N'core.invoice_lines') AND is_disabled = 1) AS disabled_triggers;
