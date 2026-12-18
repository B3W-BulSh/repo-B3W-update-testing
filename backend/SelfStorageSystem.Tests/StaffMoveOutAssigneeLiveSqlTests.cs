using Microsoft.EntityFrameworkCore;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Infrastructure.Persistence;
using SelfStorageSystem.Infrastructure.Services;
using Xunit;

namespace SelfStorageSystem.Tests;

// #229: the staff move-out list shows an agreement only to the staff member who holds the LATEST move-out/check-out
// inspection assignment (newest CreatedAt, then highest Id), and not when that latest assignment is Failed.
// The correlated NOT EXISTS + navigation filter must translate and behave the same on real SQL Server (real FKs/CHECKs).
[Trait("Category", "LiveSql")]
public class StaffMoveOutAssigneeLiveSqlTests : IClassFixture<SqlServerCleanInstallFixture>
{
    private const long FacilityId = 1;      // seeded HCM-TD
    private const long CustomerId = 1;      // seeded customer.one
    private const long StaffAId = 3;        // seeded staff.hcm, facility_staff at facility 1
    private const long PolicyVersionId = 1; // seeded rental_terms
    private const short StaffRoleId = 2;    // seeded facility_staff

    private static readonly DateTimeOffset Base = new(2026, 12, 1, 8, 0, 0, TimeSpan.Zero);

    private readonly SqlServerCleanInstallFixture _fixture;

    public StaffMoveOutAssigneeLiveSqlTests(SqlServerCleanInstallFixture fixture) => _fixture = fixture;

    private SelfStorageDbContext CreateDb() =>
        new(new DbContextOptionsBuilder<SelfStorageDbContext>().UseSqlServer(_fixture.ConnectionString).Options);

    [Fact]
    public async Task OnlyAssignment_ToA_Draft_ListedForAOnly()
    {
        var (staffB, agreementId) = await SeedAgreementAndStaffBAsync("S1");
        await AddInspectionAsync(agreementId, StaffAId, InspectionStatusConstants.Draft, Base, InspectionTypeConstants.CheckOut);

        Assert.Equal(1, await CountAsync(StaffAId, agreementId));
        Assert.Equal(0, await CountAsync(staffB, agreementId));
    }

    [Fact]
    public async Task NewerAssignment_ToB_ListedForBOnly()
    {
        var (staffB, agreementId) = await SeedAgreementAndStaffBAsync("S2");
        await AddInspectionAsync(agreementId, StaffAId, InspectionStatusConstants.Draft, Base, InspectionTypeConstants.CheckOut);
        await AddInspectionAsync(agreementId, staffB, InspectionStatusConstants.Draft, Base.AddHours(1), InspectionTypeConstants.CheckOut);

        Assert.Equal(0, await CountAsync(StaffAId, agreementId));
        Assert.Equal(1, await CountAsync(staffB, agreementId));
    }

    [Fact]
    public async Task SameCreatedAt_HigherIdWins_ListedForBOnly()
    {
        var (staffB, agreementId) = await SeedAgreementAndStaffBAsync("S3");
        var idA = await AddInspectionAsync(agreementId, StaffAId, InspectionStatusConstants.Draft, Base, InspectionTypeConstants.CheckOut);
        var idB = await AddInspectionAsync(agreementId, staffB, InspectionStatusConstants.Draft, Base, InspectionTypeConstants.CheckOut);
        Assert.True(idB > idA);

        await using (var check = CreateDb())
        {
            var created = await check.Inspections.AsNoTracking().Where(i => i.AgreementId == agreementId)
                .Select(i => i.CreatedAt).Distinct().ToListAsync();
            Assert.Single(created);
        }

        Assert.Equal(0, await CountAsync(StaffAId, agreementId));
        Assert.Equal(1, await CountAsync(staffB, agreementId));
    }

    [Fact]
    public async Task LatestAssignmentFailed_NoFallbackToOlderAssignment()
    {
        var (staffB, agreementId) = await SeedAgreementAndStaffBAsync("S4");
        await AddInspectionAsync(agreementId, StaffAId, InspectionStatusConstants.Draft, Base, InspectionTypeConstants.CheckOut);
        await AddInspectionAsync(agreementId, staffB, InspectionStatusConstants.Failed, Base.AddHours(1), InspectionTypeConstants.CheckOut);

        Assert.Equal(0, await CountAsync(StaffAId, agreementId));
        Assert.Equal(0, await CountAsync(staffB, agreementId));
    }

    private async Task<int> CountAsync(long staffId, long agreementId)
    {
        await using var db = CreateDb();
        var list = await new FacilityStaffService(db).GetMoveOutsAsync(staffId, FacilityId);
        return list.Count(m => m.AgreementId == agreementId);
    }

    private async Task<long> AddInspectionAsync(long agreementId, long inspectedBy, string status, DateTimeOffset createdAt, string type)
    {
        await using var db = CreateDb();
        // The real CHECKs require a unit for check_out, and inspected_at for every status except draft.
        var agreementNo = await db.RentalAgreements.AsNoTracking()
            .Where(a => a.Id == agreementId).Select(a => a.AgreementNo).SingleAsync();
        var unitCode = $"UNIT-{agreementNo}";
        var unitId = await db.StorageUnits.AsNoTracking()
            .Where(u => u.FacilityId == FacilityId && u.UnitCode == unitCode).Select(u => u.Id).SingleAsync();
        var inspection = new Inspection
        {
            FacilityId = FacilityId, StorageUnitId = unitId, AgreementId = agreementId, InspectedBy = inspectedBy,
            InspectionType = type, Status = status, CreatedAt = createdAt,
            InspectedAt = status == InspectionStatusConstants.Draft ? null : createdAt
        };
        db.Inspections.Add(inspection);
        await db.SaveChangesAsync();
        return inspection.Id;
    }

    // A second staff member at facility 1 (the clean install has only one), plus an active-rental agreement with a
    // move-out request. Each scenario uses its own staff B and agreement so scenarios do not interfere.
    private async Task<(long StaffB, long AgreementId)> SeedAgreementAndStaffBAsync(string tag)
    {
        await using var db = CreateDb();
        var now = DateTimeOffset.UtcNow;
        var today = DateOnly.FromDateTime(DateTime.UtcNow);

        var user = new User
        {
            Email = $"staff.b.{tag.ToLowerInvariant()}@example.test", PasswordHash = "external-auth-demo-only",
            Status = UserStatusConstants.Active, CreatedAt = now, UpdatedAt = now
        };
        db.Users.Add(user);
        await db.SaveChangesAsync();
        db.UserRoles.Add(new UserRole { UserId = user.Id, RoleId = StaffRoleId, GrantedAt = now });
        db.EmployeeProfiles.Add(new EmployeeProfile
        {
            UserId = user.Id, EmployeeCode = $"EMP-LIVE-{tag}", FullName = $"Staff B {tag}", HireDate = today,
            EmploymentStatus = EmploymentStatusConstants.Active, CreatedAt = now, UpdatedAt = now
        });
        await db.SaveChangesAsync();
        db.StaffFacilityAssignments.Add(new StaffFacilityAssignment
        {
            EmployeeId = user.Id, FacilityId = FacilityId, AssignmentRole = StaffAssignmentRoles.FacilityStaff,
            StartsAt = now.AddDays(-30), CreatedAt = now
        });

        var rate = await db.FacilityRates.AsNoTracking().FirstAsync(r => r.FacilityId == FacilityId);
        db.StorageUnits.Add(new StorageUnit
        {
            FacilityId = FacilityId, UnitTypeId = rate.UnitTypeId, UnitCode = $"UNIT-AGR-LIVE-{tag}",
            PhysicalStatus = "occupied", IsListed = false, CreatedAt = now, UpdatedAt = now
        });
        var reservation = new Reservation
        {
            ReservationCode = $"RES-LIVE-{tag}", CustomerId = CustomerId, FacilityId = FacilityId,
            UnitTypeId = rate.UnitTypeId, FacilityRateId = rate.Id, StartDate = today, EndDate = today.AddMonths(3),
            MonthlyRateSnapshot = rate.MonthlyRate, DepositSnapshot = rate.DepositAmount, BookingFeeSnapshot = rate.BookingFee,
            DiscountSnapshot = 0, QuotedTotal = rate.MonthlyRate, HoldUntil = now.AddMinutes(15), Status = ReservationStatusConstants.Converted,
            CreatedAt = now, UpdatedAt = now
        };
        db.Reservations.Add(reservation);
        await db.SaveChangesAsync();

        var agreement = new RentalAgreement
        {
            AgreementNo = $"AGR-LIVE-{tag}", ReservationId = reservation.Id, CustomerId = CustomerId,
            FacilityId = FacilityId, PolicyVersionId = PolicyVersionId, StartDate = today, EndDate = today.AddMonths(3),
            MonthlyRateSnapshot = rate.MonthlyRate, DepositSnapshot = rate.DepositAmount, DepositBalance = rate.DepositAmount,
            Status = RentalAgreementStatusConstants.MoveOutScheduled, SignedAt = now, CheckedInAt = now,
            CreatedAt = now, UpdatedAt = now
        };
        db.RentalAgreements.Add(agreement);
        await db.SaveChangesAsync();

        db.MoveOutRequests.Add(new MoveOutRequest
        {
            AgreementId = agreement.Id, RequestedBy = CustomerId, RequestedMoveOutDate = today,
            Status = MoveOutStatusConstants.Scheduled, CreatedAt = now, UpdatedAt = now
        });
        await db.SaveChangesAsync();
        return (user.Id, agreement.Id);
    }
}
