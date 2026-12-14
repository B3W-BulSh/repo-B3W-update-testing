using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SelfStorageSystem.Contracts.Common;
using SelfStorageSystem.Infrastructure.Persistence;

namespace SelfStorageSystem.Controllers;

[ApiController]
[Authorize(Roles = "Customer,storage_customer,Staff,facility_staff")]
public sealed class BookingCoverageController(SelfStorageDbContext db) : ControllerBase
{
    [HttpGet("api/v1/reservations/{reservationId:long}/coverage")]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> Get(long reservationId, CancellationToken ct)
    {
        if (!long.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var id)) return Unauthorized();
        var staff = User.IsInRole("Staff") || User.IsInRole("facility_staff");
        var now = DateTimeOffset.UtcNow;
        var reservation = await db.Reservations.AsNoTracking().Where(r => r.Id == reservationId &&
            (r.CustomerId == id || (staff && r.AssignedStaffId == id && db.StaffFacilityAssignments.Any(a =>
                a.EmployeeId == id && a.FacilityId == r.FacilityId && a.StartsAt <= now &&
                (!a.EndsAt.HasValue || a.EndsAt > now))))).Select(r => r.Id).SingleOrDefaultAsync(ct);
        if (reservation == 0) return NotFound();
        var terms = await db.BookingTerms.AsNoTracking().SingleOrDefaultAsync(t => t.ReservationId == reservation, ct);
        var contact = await db.BookingContacts.AsNoTracking().Where(c => c.ReservationId == reservation)
            .Select(c => new { c.FullName, c.PhoneNumber, c.Email, c.Address,
                IdentityLastFour = c.IdentityNumber.Substring(c.IdentityNumber.Length - 4) })
            .SingleOrDefaultAsync(ct);
        if (terms?.PlanCode == null) return Ok(ApiResponse<object>.Ok(new { available = false, contact }, "No declaration."));
        return Ok(ApiResponse<object>.Ok(new {
            available = true, contact, terms.PlanCode, terms.DeclaredValue, terms.CoverageCap, terms.Premium,
            images = JsonSerializer.Deserialize<string[]>(terms.EvidenceJson)
        }, "Booking coverage."));
    }
}
