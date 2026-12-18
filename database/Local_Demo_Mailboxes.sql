-- Demo only. Gives four seeded demo accounts the mailboxes the team uses on demo day,
-- so they keep every reservation, agreement, ticket and task the operational seed created.
-- Run it through scripts/build-demo-db.ps1, which reads the addresses from a git-ignored file
-- (database/private/demo-mailboxes.psd1) and passes them as sqlcmd variables.
-- Real addresses never go into this repository (it is public).
-- Password for the four accounts: same hash as database/Local_Test_Accounts.sql.
SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET XACT_ABORT ON;

DECLARE @CurrentDb sysname = DB_NAME();
IF @CurrentDb <> N'GoBox_Demo'
BEGIN
    RAISERROR(N'Run this script only on GoBox_Demo (current database: %s).', 16, 1, @CurrentDb);
    RETURN;
END

DECLARE @PwdHash nvarchar(255) = N'$2a$11$HWcRgUvFaROkssbvAG.1COvFAbaL1dHcF0tCNYHP5B3vyCsdSGZ0O';
DECLARE @Now datetimeoffset = SYSUTCDATETIME();
DECLARE @Map TABLE (old_email nvarchar(255) NOT NULL, new_email nvarchar(255) NOT NULL, role_code nvarchar(64) NOT NULL);

INSERT INTO @Map (old_email, new_email, role_code) VALUES
    (N'customer.one@example.test', LOWER(N'$(CustomerEmail)'),   N'storage_customer'),
    (N'staff.hcm@example.test',    LOWER(N'$(StaffHcmEmail)'),   N'facility_staff'),
    (N'manager.hcm@example.test',  LOWER(N'$(ManagerHcmEmail)'), N'facility_manager'),
    (N'operations@example.test',   LOWER(N'$(BomEmail)'),        N'business_operations_manager');

IF (SELECT COUNT(DISTINCT new_email) FROM @Map) <> 4
BEGIN
    RAISERROR(N'The four demo mailboxes must be different. Nothing was changed.', 16, 1);
    RETURN;
END

-- A mailbox that already belongs to a different account would make the login ambiguous.
IF EXISTS (
    SELECT 1
    FROM @Map m
    JOIN [core].[users] taken ON taken.[email] = m.new_email
    WHERE m.new_email <> m.old_email
      AND EXISTS (SELECT 1 FROM [core].[users] o WHERE o.[email] = m.old_email)
)
BEGIN
    RAISERROR(N'A demo mailbox is already used by another account. Nothing was changed.', 16, 1);
    RETURN;
END

BEGIN TRANSACTION;

UPDATE c
SET c.[email] = m.new_email
FROM [core].[booking_contacts] c
JOIN @Map m ON c.[email] = m.old_email;

UPDATE u
SET u.[email] = m.new_email,
    u.[password_hash] = @PwdHash,
    u.[status] = N'active',
    u.[updated_at] = @Now
FROM [core].[users] u
JOIN @Map m ON u.[email] = m.old_email;

-- Re-running after the rename only refreshes password and status.
UPDATE u
SET u.[password_hash] = @PwdHash,
    u.[status] = N'active',
    u.[updated_at] = @Now
FROM [core].[users] u
JOIN @Map m ON u.[email] = m.new_email;

COMMIT TRANSACTION;

SELECT m.role_code AS expected_role,
       CASE WHEN u.[id] IS NULL THEN N'MISSING' ELSE N'ok' END AS account,
       r.[code] AS actual_role,
       f.[code] AS facility
FROM @Map m
LEFT JOIN [core].[users] u ON u.[email] = m.new_email
LEFT JOIN [core].[user_roles] ur ON ur.[user_id] = u.[id]
LEFT JOIN [core].[roles] r ON r.[id] = ur.[role_id]
LEFT JOIN [core].[staff_facility_assignments] a ON a.[employee_id] = u.[id] AND a.[ends_at] IS NULL
LEFT JOIN [core].[facilities] f ON f.[id] = a.[facility_id];
