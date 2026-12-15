SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO
CREATE OR ALTER TRIGGER [core].[trg_appointments_validate_scope]
ON [core].[appointments]
AFTER INSERT, UPDATE
AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1 FROM inserted i
        LEFT JOIN [core].[reservations] r ON r.id = i.reservation_id
        LEFT JOIN [core].[rental_agreements] a ON a.id = i.agreement_id
        WHERE COALESCE(r.facility_id, a.facility_id) <> i.facility_id
    )
    BEGIN
        THROW 51028, 'Appointment must use its reservation/agreement facility.', 1;
    END;

    -- FR-2-01 / FR-5-14: validate check-in at assignment and completion.
    -- Preserve historical assignees when only cancelling or editing notes.
    DECLARE @now datetimeoffset(7) = SYSUTCDATETIME();
    IF EXISTS (
        SELECT 1 FROM inserted i
        LEFT JOIN deleted d ON d.id = i.id
        CROSS APPLY (VALUES (CASE WHEN i.appointment_type = 'check_in'
                                   THEN @now ELSE i.starts_at END)) v(effective_at)
        WHERE i.assigned_staff_id IS NOT NULL
          AND (i.appointment_type <> 'check_in' OR d.assigned_staff_id IS NULL
               OR d.assigned_staff_id <> i.assigned_staff_id OR d.facility_id <> i.facility_id
               OR d.appointment_type <> i.appointment_type
               OR (i.status IN ('scheduled','confirmed','in_progress','completed') AND d.status <> i.status))
          AND NOT EXISTS (
              SELECT 1 FROM [core].[staff_facility_assignments] sfa
              JOIN [core].[employee_profiles] ep ON ep.user_id = sfa.employee_id
              JOIN [core].[users] u ON u.id = ep.user_id
              WHERE sfa.employee_id = i.assigned_staff_id
                AND sfa.facility_id = i.facility_id
                AND sfa.starts_at <= v.effective_at
                AND (sfa.ends_at IS NULL OR v.effective_at < sfa.ends_at)
                AND (i.appointment_type <> 'check_in'
                     OR (ep.employment_status = 'active' AND u.status = 'active'))
          )
    )
    BEGIN
        THROW 51029, 'Staff assignment is not valid for this facility and operation.', 1;
    END
END;
GO
