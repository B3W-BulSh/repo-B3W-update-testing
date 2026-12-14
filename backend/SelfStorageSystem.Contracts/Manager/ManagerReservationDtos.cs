namespace SelfStorageSystem.Contracts.Manager;

/// <summary>
/// One reservation in the facility reservation list of the FM (#62): every status, including
/// reservations that wait for payment, with the payment state of the reservation invoice.
/// </summary>
public class ManagerReservationSummaryDto
{
    public long ReservationId { get; set; }
    public string ReservationCode { get; set; } = string.Empty;
    public string Status { get; set; } = string.Empty;

    public long CustomerId { get; set; }
    public string CustomerName { get; set; } = string.Empty;
    public string? CustomerPhone { get; set; }
    public string? CustomerEmail { get; set; }

    public long UnitTypeId { get; set; }
    public string UnitTypeName { get; set; } = string.Empty;
    public long? StorageUnitId { get; set; }
    public string? UnitCode { get; set; }

    public DateOnly StartDate { get; set; }
    public DateOnly EndDate { get; set; }
    public DateTimeOffset HoldUntil { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset? ConfirmedAt { get; set; }
    public DateTimeOffset? CancelledAt { get; set; }
    public string? CancellationReason { get; set; }

    public decimal QuotedTotal { get; set; }
    public decimal DepositAmount { get; set; }

    /// <summary>The latest invoice of the reservation. Null when the reservation has no invoice.</summary>
    public long? InvoiceId { get; set; }
    public string? InvoiceNo { get; set; }
    public string? InvoiceStatus { get; set; }
    public decimal InvoiceTotal { get; set; }
    public decimal PaidAmount { get; set; }
    public decimal AmountDue { get; set; }

    /// <summary>The agreement created from the reservation after payment. Null before payment.</summary>
    public long? AgreementId { get; set; }
    public string? AgreementNo { get; set; }
    public string? AgreementStatus { get; set; }

    public long? AssignedStaffId { get; set; }
    public string? AssignedStaffName { get; set; }
}
