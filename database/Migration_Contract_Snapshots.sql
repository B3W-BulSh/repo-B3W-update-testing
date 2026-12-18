-- Preserve NULL on historical records. Never infer acceptance from today's wording.
SET XACT_ABORT ON;
BEGIN TRANSACTION;
IF COL_LENGTH(N'core.booking_terms', N'accepted_terms_json') IS NULL
    ALTER TABLE core.booking_terms ADD accepted_terms_json nvarchar(max) NULL
        CONSTRAINT CK_booking_terms_accepted_json CHECK (ISJSON(accepted_terms_json) = 1);
IF COL_LENGTH(N'core.rental_agreements', N'contract_snapshot_json') IS NULL
    ALTER TABLE core.rental_agreements ADD contract_snapshot_json nvarchar(max) NULL
        CONSTRAINT CK_agreements_snapshot_json CHECK (ISJSON(contract_snapshot_json) = 1);
COMMIT;
GO
