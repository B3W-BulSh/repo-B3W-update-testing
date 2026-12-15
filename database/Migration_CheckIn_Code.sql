IF OBJECT_ID(N'core.check_in_codes', N'U') IS NULL
BEGIN
    CREATE TABLE [core].check_in_codes (
        reservation_id bigint PRIMARY KEY REFERENCES [core].reservations(id) ON DELETE CASCADE,
        digest binary(32) NOT NULL,
        expires_at datetimeoffset NOT NULL,
        failures int NOT NULL,
        verified_by bigint NULL,
        revision uniqueidentifier NOT NULL
    );
END;
GO
