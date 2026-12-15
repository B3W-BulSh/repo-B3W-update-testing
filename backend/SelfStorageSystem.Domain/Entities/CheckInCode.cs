using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace SelfStorageSystem.Domain.Entities;

[Table("check_in_codes", Schema = "core")]
public sealed class CheckInCode
{
    [Key, DatabaseGenerated(DatabaseGeneratedOption.None), Column("reservation_id")]
    public long ReservationId { get; set; }
    [Column("digest", TypeName = "binary(32)")]
    public byte[] Digest { get; set; } = [];
    [Column("expires_at")]
    public DateTimeOffset ExpiresAt { get; set; }
    [ConcurrencyCheck, Column("failures")]
    public int Failures { get; set; }
    [Column("verified_by")]
    public long? VerifiedBy { get; set; }
    [ConcurrencyCheck, Column("revision")]
    public Guid Revision { get; set; }
}
