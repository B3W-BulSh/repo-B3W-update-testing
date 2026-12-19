-- Additive upgrade only. Existing and hidden units remain active inventory.
IF COL_LENGTH(N'core.storage_units', N'archived_at') IS NULL
    ALTER TABLE [core].storage_units ADD archived_at datetimeoffset(7) NULL;
GO
