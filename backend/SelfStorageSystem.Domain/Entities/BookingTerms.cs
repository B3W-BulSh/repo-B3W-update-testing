using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace SelfStorageSystem.Domain.Entities;

[Table("booking_terms", Schema = "core")]
public sealed class BookingTerms
{
    [Key, Column("reservation_id"), DatabaseGenerated(DatabaseGeneratedOption.None)]
    public long ReservationId { get; set; }
    public Reservation Reservation { get; set; } = null!;
    [Column("accepted_terms_json"), System.Text.Json.Serialization.JsonIgnore]
    public string? AcceptedTermsJson { get; set; }
    [Column("months")] public int Months { get; set; }
    [Column("rent_discount_percent")] public int RentDiscountPercent { get; set; }
    [Column("vat_percent", TypeName="decimal(9,4)")] public decimal VatPercent { get; set; }
    [Column("plan_code", TypeName="varchar(12)")] public string? PlanCode { get; set; }
    [Column("declared_value", TypeName="decimal(15,0)")] public decimal? DeclaredValue { get; set; }
    [Column("coverage_cap", TypeName="decimal(15,0)")] public decimal? CoverageCap { get; set; }
    [Column("premium", TypeName="decimal(14,0)")] public decimal Premium { get; set; }
    [Column("evidence_json", TypeName="varchar(max)")] public string EvidenceJson { get; set; } = "[]";
}
