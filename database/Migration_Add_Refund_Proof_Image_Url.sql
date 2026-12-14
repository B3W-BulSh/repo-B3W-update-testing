SET NOCOUNT ON;
SET XACT_ABORT ON;

IF COL_LENGTH('core.refunds', 'proof_image_url') IS NULL
BEGIN
    ALTER TABLE [core].[refunds] ADD proof_image_url nvarchar(500) NULL;
END;
GO

IF COL_LENGTH('core.refunds', 'proof_image_url') IS NOT NULL
BEGIN
    UPDATE r
    SET r.proof_image_url = LEFT(JSON_VALUE(ra.reason, '$.proofImageUrl'), 500)
    FROM [core].[refunds] r
    INNER JOIN [core].[refund_approvals] ra ON ra.refund_id = r.id
    WHERE r.proof_image_url IS NULL
      AND ra.reason IS NOT NULL
      AND ISJSON(ra.reason) = 1
      AND JSON_VALUE(ra.reason, '$.proofImageUrl') IS NOT NULL;
END;
GO
