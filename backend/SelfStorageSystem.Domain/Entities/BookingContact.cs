using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace SelfStorageSystem.Domain.Entities;

[Table("booking_contacts", Schema = "core")]
public sealed class BookingContact
{
    [Key, Column("reservation_id"), DatabaseGenerated(DatabaseGeneratedOption.None)]
    public long ReservationId { get; set; }
    [Column("full_name"), MaxLength(150)] public required string FullName { get; set; }
    [Column("phone_number"), MaxLength(25)] public required string PhoneNumber { get; set; }
    [Column("identity_number"), MaxLength(30)] public required string IdentityNumber { get; set; }
    [Column("email"), MaxLength(254)] public required string Email { get; set; }
    [Column("address"), MaxLength(500)] public required string Address { get; set; }
}
