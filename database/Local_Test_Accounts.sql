-- Synthetic local accounts, password: 1. Not for public production deployment.
SET QUOTED_IDENTIFIER ON;
GO

DECLARE @PwdHash nvarchar(255) = N'$2a$11$HWcRgUvFaROkssbvAG.1COvFAbaL1dHcF0tCNYHP5B3vyCsdSGZ0O';
DECLARE @Now datetimeoffset = SYSUTCDATETIME();
DECLARE @HnAssignmentStart datetimeoffset = '2026-01-01T00:00:00+07:00';
DECLARE @HireDate date = CAST(@HnAssignmentStart AS date);

-- Ensure local Hanoi FM & Staff accounts exist for Cau Giay (HN-CG)
IF NOT EXISTS (SELECT 1 FROM [core].[users] WHERE [email] = N'manager.hn@example.test')
BEGIN
    INSERT INTO [core].[users] ([email], [phone_number], [password_hash], [status], [created_at], [updated_at])
    VALUES (N'manager.hn@example.test', N'0900000007', @PwdHash, N'active', @Now, @Now);
END

IF NOT EXISTS (SELECT 1 FROM [core].[users] WHERE [email] = N'staff.hn@example.test')
BEGIN
    INSERT INTO [core].[users] ([email], [phone_number], [password_hash], [status], [created_at], [updated_at])
    VALUES (N'staff.hn@example.test', N'0900000008', @PwdHash, N'active', @Now, @Now);
END

-- Rename prior local staff.hcm2 draft account to staff.hn2 if present
IF EXISTS (SELECT 1 FROM [core].[users] WHERE [email] = N'staff.hcm2@example.test')
   AND NOT EXISTS (SELECT 1 FROM [core].[users] WHERE [email] = N'staff.hn2@example.test')
BEGIN
    UPDATE [core].[users]
    SET [email] = N'staff.hn2@example.test',
        [updated_at] = @Now
    WHERE [email] = N'staff.hcm2@example.test';
END

IF NOT EXISTS (SELECT 1 FROM [core].[users] WHERE [email] = N'staff.hn2@example.test')
BEGIN
    INSERT INTO [core].[users] ([email], [phone_number], [password_hash], [status], [created_at], [updated_at])
    VALUES (N'staff.hn2@example.test', N'0900000009', @PwdHash, N'active', @Now, @Now);
END

UPDATE [core].[users]
SET [password_hash] = @PwdHash,
    [status] = N'active',
    [updated_at] = @Now
WHERE [email] IN (
    N'customer.one@example.test',
    N'customer.two@example.test',
    N'staff.hcm@example.test',
    N'manager.hcm@example.test',
    N'staff.hn@example.test',
    N'staff.hn2@example.test',
    N'manager.hn@example.test',
    N'operations@example.test',
    N'administrator@example.test'
);

UPDATE [core].[customer_profiles] SET [identity_number] = N'079200000001' WHERE [user_id] = 1;
UPDATE [core].[customer_profiles] SET [identity_number] = N'079200000002' WHERE [user_id] = 2;

DECLARE @MgrHnId bigint = (SELECT TOP 1 [id] FROM [core].[users] WHERE [email] = N'manager.hn@example.test');
DECLARE @StaffHnId bigint = (SELECT TOP 1 [id] FROM [core].[users] WHERE [email] = N'staff.hn@example.test');
DECLARE @StaffHn2Id bigint = (SELECT TOP 1 [id] FROM [core].[users] WHERE [email] = N'staff.hn2@example.test');
DECLARE @OpsId bigint = (SELECT TOP 1 [id] FROM [core].[users] WHERE [email] = N'operations@example.test');
DECLARE @RoleMgrId smallint = (SELECT TOP 1 [id] FROM [core].[roles] WHERE [code] = N'facility_manager');
DECLARE @RoleStaffId smallint = (SELECT TOP 1 [id] FROM [core].[roles] WHERE [code] = N'facility_staff');
DECLARE @FacHcmTdId bigint = (SELECT TOP 1 [id] FROM [core].[facilities] WHERE [code] = N'HCM-TD');
DECLARE @FacHnCgId bigint = (SELECT TOP 1 [id] FROM [core].[facilities] WHERE [code] = N'HN-CG');

IF @MgrHnId IS NOT NULL AND @RoleMgrId IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM [core].[user_roles] WHERE [user_id] = @MgrHnId AND [role_id] = @RoleMgrId)
BEGIN
    INSERT INTO [core].[user_roles] ([user_id], [role_id], [granted_by], [granted_at])
    VALUES (@MgrHnId, @RoleMgrId, @OpsId, @Now);
END

IF @StaffHnId IS NOT NULL AND @RoleStaffId IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM [core].[user_roles] WHERE [user_id] = @StaffHnId AND [role_id] = @RoleStaffId)
BEGIN
    INSERT INTO [core].[user_roles] ([user_id], [role_id], [granted_by], [granted_at])
    VALUES (@StaffHnId, @RoleStaffId, @MgrHnId, @Now);
END

IF @StaffHn2Id IS NOT NULL AND @RoleStaffId IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM [core].[user_roles] WHERE [user_id] = @StaffHn2Id AND [role_id] = @RoleStaffId)
BEGIN
    INSERT INTO [core].[user_roles] ([user_id], [role_id], [granted_by], [granted_at])
    VALUES (@StaffHn2Id, @RoleStaffId, @MgrHnId, @Now);
END

IF @MgrHnId IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM [core].[employee_profiles] WHERE [user_id] = @MgrHnId)
BEGIN
    INSERT INTO [core].[employee_profiles] ([user_id], [employee_code], [full_name], [hire_date], [employment_status], [created_at], [updated_at])
    VALUES (@MgrHnId, N'MGR-HN-002', N'Nguyen Minh Manager', @HireDate, N'active', @Now, @Now);
END

IF @StaffHnId IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM [core].[employee_profiles] WHERE [user_id] = @StaffHnId)
BEGIN
    INSERT INTO [core].[employee_profiles] ([user_id], [employee_code], [full_name], [hire_date], [employment_status], [created_at], [updated_at])
    VALUES (@StaffHnId, N'EMP-HN-001', N'Tran Lan Staff', @HireDate, N'active', @Now, @Now);
END

IF @StaffHn2Id IS NOT NULL
BEGIN
    IF NOT EXISTS (SELECT 1 FROM [core].[employee_profiles] WHERE [user_id] = @StaffHn2Id)
    BEGIN
        INSERT INTO [core].[employee_profiles] ([user_id], [employee_code], [full_name], [hire_date], [employment_status], [created_at], [updated_at])
        VALUES (@StaffHn2Id, N'EMP-HN-002', N'Vo Minh Staff', @HireDate, N'active', @Now, @Now);
    END
    ELSE
    BEGIN
        UPDATE [core].[employee_profiles]
        SET [employee_code] = N'EMP-HN-002',
            [updated_at] = @Now
        WHERE [user_id] = @StaffHn2Id
          AND [employee_code] = N'EMP-HCM-002';
    END
END

-- Remove any active HCM-TD assignment if this account was previously created there
IF @FacHcmTdId IS NOT NULL AND @StaffHn2Id IS NOT NULL
BEGIN
    DELETE FROM [core].[staff_facility_assignments]
    WHERE [facility_id] = @FacHcmTdId AND [employee_id] = @StaffHn2Id;
END

IF @FacHnCgId IS NOT NULL
BEGIN
    -- End legacy BOM assignment on HN-CG so Flow 2 uses dedicated FM/Staff
    IF @OpsId IS NOT NULL
    BEGIN
        UPDATE [core].[staff_facility_assignments]
        SET [ends_at] = COALESCE([ends_at], @Now)
        WHERE [facility_id] = @FacHnCgId
          AND [employee_id] = @OpsId
          AND [assignment_role] = N'facility_manager'
          AND [ends_at] IS NULL;
    END

    IF @MgrHnId IS NOT NULL
       AND NOT EXISTS (
           SELECT 1 FROM [core].[staff_facility_assignments]
           WHERE [facility_id] = @FacHnCgId AND [employee_id] = @MgrHnId AND [ends_at] IS NULL
       )
    BEGIN
        INSERT INTO [core].[staff_facility_assignments] ([employee_id], [facility_id], [assignment_role], [starts_at], [assigned_by], [created_at])
        VALUES (@MgrHnId, @FacHnCgId, N'facility_manager', @HnAssignmentStart, @OpsId, @Now);
    END

    IF @StaffHnId IS NOT NULL
       AND NOT EXISTS (
           SELECT 1 FROM [core].[staff_facility_assignments]
           WHERE [facility_id] = @FacHnCgId AND [employee_id] = @StaffHnId AND [ends_at] IS NULL
       )
    BEGIN
        INSERT INTO [core].[staff_facility_assignments] ([employee_id], [facility_id], [assignment_role], [starts_at], [assigned_by], [created_at])
        VALUES (@StaffHnId, @FacHnCgId, N'facility_staff', @HnAssignmentStart, @MgrHnId, @Now);
    END

    IF @StaffHn2Id IS NOT NULL
       AND NOT EXISTS (
           SELECT 1 FROM [core].[staff_facility_assignments]
           WHERE [facility_id] = @FacHnCgId AND [employee_id] = @StaffHn2Id AND [ends_at] IS NULL
       )
    BEGIN
        INSERT INTO [core].[staff_facility_assignments] ([employee_id], [facility_id], [assignment_role], [starts_at], [assigned_by], [created_at])
        VALUES (@StaffHn2Id, @FacHnCgId, N'facility_staff', @HnAssignmentStart, @MgrHnId, @Now);
    END
END
GO
