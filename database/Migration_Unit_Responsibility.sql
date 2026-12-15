-- Existing GoBox installations. Never reassign the employee recorded on the original check-in.
SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF COL_LENGTH(N'core.unit_allocations', N'responsible_employee_id') IS NULL
    ALTER TABLE core.unit_allocations ADD responsible_employee_id bigint NULL
        REFERENCES core.employee_profiles(user_id) ON DELETE NO ACTION;
IF COL_LENGTH(N'core.unit_status_history', N'reason') BETWEEN 1 AND 999
    ALTER TABLE core.unit_status_history ALTER COLUMN reason nvarchar(500) NULL;
COMMIT;
