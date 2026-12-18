using System.ComponentModel.DataAnnotations;

namespace SelfStorageSystem.Contracts.Customer.Reservations;

public sealed class BookingContactRequest
{
    [Required, MaxLength(150)] public string FullName { get; set; } = "";
    [Required, MaxLength(25), RegularExpression(@"[+]?[0-9 ()-]{7,25}")] public string PhoneNumber { get; set; } = "";
    [Required, RegularExpression(@"[a-zA-Z0-9]{6,30}")] public string IdentityNumber { get; set; } = "";
    [Required, EmailAddress, MaxLength(254)] public string Email { get; set; } = "";
    [Required, MaxLength(500)] public string Address { get; set; } = "";
}

public class CreateReservationRequest
{
    [MaxLength(50)] public string? AcceptedTermsVersion { get; set; }
    public sealed record ReviewedPrices(decimal MonthlyRate, decimal Deposit, decimal Premium, decimal DailyLateFee, decimal FirstPayment);
    public ReviewedPrices? AcceptedContract { get; set; }
    public List<AcceptedPlan>? AcceptedPlans { get; set; }
    public sealed record AcceptedPlan(string Code, string Label, decimal Fee, decimal Limit);

    public BookingContactRequest? Contact { get; set; }
    [Required(ErrorMessage = "Facility ID (facilityId) is required.")]
    public long FacilityId { get; set; }

    public string? InsurancePlan { get; set; }
    public decimal? DeclaredValue { get; set; }
    public List<byte[]> EvidenceImages { get; set; } = new();

    public List<string> GoodsCategories { get; set; } = new();

    [MaxLength(1000)]
    public string? GoodsDescription { get; set; }

    [Required(ErrorMessage = "Unit Type ID (unitTypeId) is required.")]
    public long UnitTypeId { get; set; }

    [Range(0, double.MaxValue)]
    public decimal? ExpectedFirstPaymentAmount { get; set; }

    /// <summary>
    /// Specific storage unit ID selected from interactive map (optional).
    /// </summary>
    public long? StorageUnitId { get; set; }

    [Required(ErrorMessage = "Start date (startDate) is required.")]
    public DateOnly StartDate { get; set; }

    /// <summary>
    /// Optional expected check-in arrival time in HH:mm (FR-2-01; defaults to 09:00).
    /// </summary>
    [MaxLength(10)]
    public string? ArrivalTime { get; set; }

    [Required(ErrorMessage = "Rental duration in months (durationMonths) is required.")]
    [Range(1, 12, ErrorMessage = "Rental duration must be between 1 and 12 months as per BR-RSV-02.")]
    public int DurationMonths { get; set; }

    /// <summary>
    /// Discount voucher or promotion code (optional - BR-FIN-04).
    /// </summary>
    public string? PromotionCode { get; set; }

    /// <summary>
    /// Optional client idempotency key to prevent duplicate holds on retries.
    /// </summary>
    public string? IdempotencyKey { get; set; }
}

public class CancelReservationRequest
{
    [MaxLength(255, ErrorMessage = "Cancellation reason cannot exceed 255 characters.")]
    public string? Reason { get; set; }
}
