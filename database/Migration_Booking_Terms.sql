-- Run once against the GoBox database before deploying the booking update.
IF OBJECT_ID(N'core.reservations', N'U') IS NULL
    THROW 51000, 'Select the GoBox database first.', 1;
IF OBJECT_ID(N'core.booking_terms', N'U') IS NULL
BEGIN
    CREATE TABLE core.booking_terms (
        reservation_id bigint NOT NULL PRIMARY KEY REFERENCES core.reservations(id) ON DELETE CASCADE,
        months int NOT NULL CHECK (months IN (1,3,6,12)),
        rent_discount_percent int NOT NULL CHECK (rent_discount_percent IN (0,5,10,15)),
        vat_percent decimal(9,4) NOT NULL,
        plan_code varchar(12) NULL,
        declared_value decimal(15,0) NULL,
        coverage_cap decimal(15,0) NULL,
        premium decimal(14,0) NOT NULL,
        evidence_json varchar(max) NOT NULL CHECK (ISJSON(evidence_json)=1)
    );
END;
GO
