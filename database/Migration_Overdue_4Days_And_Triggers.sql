-- #307 / BR-REN-04: 4-day post-EndDate liquidation threshold, overdue -> expired / expired -> move_out_scheduled transitions.
CREATE OR ALTER TRIGGER [core].[trg_agreement_status_transition]
ON [core].[rental_agreements]
AFTER UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF UPDATE(status) AND EXISTS (
        SELECT 1 FROM inserted i JOIN deleted d ON d.id=i.id
        WHERE i.status<>d.status
          AND NOT (
              (d.status='draft' AND i.status IN ('scheduled','active','cancelled')) OR
              (d.status='scheduled' AND i.status IN ('active','cancelled')) OR
              (d.status='active' AND i.status IN ('expiring_soon','extended','overdue','expired','terminated','move_out_scheduled','checkout_pending','cancelled')) OR
              (d.status='expiring_soon' AND i.status IN ('active','extended','overdue','expired','terminated','move_out_scheduled','checkout_pending')) OR
              (d.status='extended' AND i.status IN ('active','expiring_soon','overdue','expired','terminated','move_out_scheduled','checkout_pending')) OR
              (d.status='overdue' AND i.status IN ('active','expiring_soon','expired','defaulted','terminated','move_out_scheduled')) OR
              (d.status='defaulted' AND i.status IN ('terminated','completed','closed')) OR
              (d.status='move_out_scheduled' AND i.status IN ('checkout_pending','active','completed')) OR
              (d.status='checkout_pending' AND i.status IN ('active','completed','closed')) OR
              (d.status='expired' AND i.status IN ('extended','completed','closed','move_out_scheduled')) OR
              (d.status='terminated' AND i.status IN ('completed','closed')) OR
              (d.status='completed' AND i.status='closed')
          )
    )
    BEGIN
        THROW 51052, 'Invalid rental-agreement status transition.', 1;
    END
END;
GO

CREATE OR ALTER PROCEDURE [core].[sp_process_overdue_accounts]
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    BEGIN TRAN;

    DECLARE @today date=CONVERT(date, SYSDATETIMEOFFSET() AT TIME ZONE 'SE Asia Standard Time');

    -- No SQL surcharge. Leave historical fees intact and skip zero-value lines.
    UPDATE [core].[invoices]
       SET status='overdue',updated_at=SYSUTCDATETIME()
    WHERE status IN ('open','partially_paid')
      AND due_date<@today AND paid_amount<total_amount;

    INSERT INTO [core].[delinquency_cases](agreement_id,invoice_id,status,opened_at,grace_ends_at,outstanding_snapshot,notes)
    SELECT i.agreement_id,i.id,'delinquent',SYSUTCDATETIME(),SYSUTCDATETIME(),i.total_amount-i.paid_amount,
           N'BR-REN-02/03: overdue from N+1'
    FROM [core].[invoices] i
    WHERE i.status='overdue' AND i.agreement_id IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM [core].[delinquency_cases] d WHERE d.invoice_id=i.id AND d.resolved_at IS NULL);

    UPDATE a SET status='overdue',updated_at=SYSUTCDATETIME()
    FROM [core].[rental_agreements] a
    WHERE a.status IN ('active','expiring_soon','extended')
      AND EXISTS (SELECT 1 FROM [core].[invoices] i WHERE i.agreement_id=a.id AND i.status='overdue' AND i.paid_amount<i.total_amount);

    -- BR-REN-03: suspend access from the first overdue day (N+1).
    UPDATE c SET status='suspended'
    FROM [core].[access_credentials] c
    JOIN [core].[rental_agreements] a ON a.id=c.agreement_id
    WHERE a.status='overdue' AND c.status='active';

    -- BR-REN-04: default after more than default_after_days (default 4) past end_date.
    DECLARE @defaultAfterDays int = 4;
    SELECT TOP 1 @defaultAfterDays = ISNULL(TRY_CAST(JSON_VALUE(content, '$.default_after_days') AS int), 4)
    FROM [core].[policy_versions]
    WHERE policy_type = 'overdue'
      AND valid_from <= @today
      AND (valid_to IS NULL OR valid_to > @today)
    ORDER BY valid_from DESC, id DESC;
    IF @defaultAfterDays < 1 SET @defaultAfterDays = 4;

    UPDATE a SET status='defaulted',updated_at=SYSUTCDATETIME()
    FROM [core].[rental_agreements] a
    WHERE a.status='overdue'
      AND DATEDIFF(day,a.end_date,@today)>@defaultAfterDays
      AND (
          EXISTS (SELECT 1 FROM [core].[unit_allocations] ua WHERE ua.agreement_id=a.id AND ua.status='active')
          OR EXISTS (
              SELECT 1 FROM [core].[invoices] i
              WHERE i.agreement_id=a.id AND i.status='overdue' AND i.paid_amount<i.total_amount
          )
      );

    COMMIT;
END;
GO

-- Update default seeded overdue policy from 30 -> 4 days (preserve custom BOM policy versions).
UPDATE [core].[policy_versions]
SET content = JSON_MODIFY(content, '$.default_after_days', 4)
WHERE policy_type = 'overdue'
  AND version IN ('2026.1', '2026.1-SEED')
  AND JSON_VALUE(content, '$.default_after_days') = '30';
GO
