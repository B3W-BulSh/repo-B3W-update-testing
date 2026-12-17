SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF COL_LENGTH(N'core.staff_tasks', N'maintenance_unit_id') IS NULL
    ALTER TABLE [core].staff_tasks ADD maintenance_unit_id bigint NULL REFERENCES [core].storage_units(id) ON DELETE NO ACTION;
IF COL_LENGTH(N'core.staff_tasks', N'maintenance_location') IS NULL
    ALTER TABLE [core].staff_tasks ADD maintenance_location nvarchar(255) NULL;
IF COL_LENGTH(N'core.staff_tasks', N'maintenance_category') IS NULL
    ALTER TABLE [core].staff_tasks ADD maintenance_category nvarchar(40) NULL;
IF COL_LENGTH(N'core.staff_tasks', N'maintenance_description') IS NULL
    ALTER TABLE [core].staff_tasks ADD maintenance_description nvarchar(500) NULL;
COMMIT TRANSACTION;
