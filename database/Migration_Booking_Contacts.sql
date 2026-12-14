IF OBJECT_ID(N'core.reservations', N'U') IS NULL
    THROW 51000, 'Select the GoBox database first.', 1;
IF OBJECT_ID(N'core.booking_contacts', N'U') IS NULL
BEGIN
    CREATE TABLE core.booking_contacts (
        reservation_id bigint NOT NULL PRIMARY KEY REFERENCES core.reservations(id) ON DELETE CASCADE,
        full_name nvarchar(150) NOT NULL,
        phone_number nvarchar(25) NOT NULL,
        identity_number nvarchar(30) NOT NULL,
        email nvarchar(254) NOT NULL,
        address nvarchar(500) NOT NULL
    );
END;
GO
