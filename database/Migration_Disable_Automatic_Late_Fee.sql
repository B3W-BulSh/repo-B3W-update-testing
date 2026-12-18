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

    -- BR-REN-04: default after more than 30 overdue days.
    UPDATE a SET status='defaulted',updated_at=SYSUTCDATETIME()
    FROM [core].[rental_agreements] a
    WHERE a.status='overdue'
      AND EXISTS (
          SELECT 1 FROM [core].[invoices] i
          WHERE i.agreement_id=a.id AND i.status='overdue'
            AND DATEDIFF(day,i.due_date,@today)>30 AND i.paid_amount<i.total_amount
      );

    COMMIT;
END;
GO
