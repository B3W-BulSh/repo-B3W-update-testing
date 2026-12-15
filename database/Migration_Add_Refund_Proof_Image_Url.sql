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

    UPDATE r
    SET r.proof_image_url = LEFT(JSON_VALUE(a.new_values, '$.proofImageUrl'), 500)
    FROM [core].[refunds] r
    CROSS APPLY (
        SELECT TOP 1 new_values
        FROM [core].[audit_logs]
        WHERE entity_type = N'Refund'
          AND action = N'RefundCounterCashPayout'
          AND entity_id = CAST(r.id AS nvarchar(100))
          AND new_values IS NOT NULL
          AND ISJSON(new_values) = 1
          AND JSON_VALUE(new_values, '$.proofImageUrl') IS NOT NULL
        ORDER BY occurred_at DESC, id DESC
    ) a
    WHERE r.proof_image_url IS NULL;
END;
GO
