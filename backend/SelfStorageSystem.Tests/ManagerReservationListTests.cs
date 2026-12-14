using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Logging.Abstractions;
using SelfStorageSystem.Domain.Common;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Domain.Errors;
using SelfStorageSystem.Domain.Exceptions;
using SelfStorageSystem.Infrastructure.Persistence;
using SelfStorageSystem.Infrastructure.Services;
using Xunit;

namespace SelfStorageSystem.Tests;

/// <summary>#62: the FM sees every reservation of the facility, including those that wait for payment.</summary>
public class ManagerReservationListTests
{
    private const long FacilityId = 1;
    private const long OtherFacilityId = 2;
    private const long ManagerId = 10;
    private const long OtherManagerId = 20;

    private static readonly DateOnly Today = DateOnly.FromDateTime(DateTime.UtcNow);
    private static readonly DateTimeOffset Now = DateTimeOffset.UtcNow;

    private static SelfStorageDbContext CreateDb() =>
        new(new DbContextOptionsBuilder<SelfStorageDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .ConfigureWarnings(x => x.Ignore(InMemoryEventId.TransactionIgnoredWarning))
            .Options);

    private static FacilityManagerService CreateService(SelfStorageDbContext db) =>
        new(db, NullLogger<FacilityManagerService>.Instance);

    private static async Task SeedAsync(SelfStorageDbContext db)
    {
        foreach (var (facilityId, managerId) in new[] { (FacilityId, ManagerId), (OtherFacilityId, OtherManagerId) })
        {
            db.Facilities.Add(new Facility
            {
                Id = facilityId, Code = $"FAC-{facilityId}", Name = $"Facility {facilityId}", AddressLine = "1 Street",
                City = "HCM", Timezone = "Asia/Ho_Chi_Minh", Status = "active", CreatedAt = Now, UpdatedAt = Now
            });
            db.Users.Add(new User { Id = managerId, Email = $"manager{managerId}@example.test", Status = UserStatusConstants.Active, PasswordHash = "hash", CreatedAt = Now });
            db.EmployeeProfiles.Add(new EmployeeProfile
            {
                UserId = managerId, EmployeeCode = $"EMP-{managerId}", FullName = $"Manager {managerId}",
                HireDate = new DateOnly(2024, 1, 1), EmploymentStatus = "active"
            });
            db.StaffFacilityAssignments.Add(new StaffFacilityAssignment
            {
                Id = managerId, FacilityId = facilityId, EmployeeId = managerId,
                AssignmentRole = RoleConstants.FacilityManager, StartsAt = Now.AddDays(-10)
            });
        }

        db.Users.Add(new User { Id = 30, Email = "staff30@example.test", Status = UserStatusConstants.Active, PasswordHash = "hash", CreatedAt = Now });
        db.EmployeeProfiles.Add(new EmployeeProfile
        {
            UserId = 30, EmployeeCode = "EMP-30", FullName = "Staff Thirty", HireDate = new DateOnly(2024, 1, 1), EmploymentStatus = "active"
        });

        db.Users.Add(new User
        {
            Id = 801, Email = "pending.payer@example.test", PhoneNumber = "0901000001", Status = UserStatusConstants.Active,
            PasswordHash = "hash", CreatedAt = Now, CustomerProfile = new CustomerProfile { UserId = 801, FullName = "Pending Payer" }
        });
        db.Users.Add(new User
        {
            Id = 802, Email = "paid.customer@example.test", PhoneNumber = "0901000002", Status = UserStatusConstants.Active,
            PasswordHash = "hash", CreatedAt = Now, CustomerProfile = new CustomerProfile { UserId = 802, FullName = "Paid Customer" }
        });

        db.UnitTypes.Add(new UnitType { Id = 1, Code = "S", Name = "Small Unit", WidthM = 2, LengthM = 2, HeightM = 2, AreaM2 = 4 });
        db.StorageUnits.Add(new StorageUnit
        {
            Id = 501, FacilityId = FacilityId, UnitTypeId = 1, UnitCode = "A-501",
            PhysicalStatus = StorageUnitStatusConstants.Reserved, IsListed = true
        });

        // Pending: created 2 minutes ago, partly paid, still held. Has an older voided invoice to prove the latest one is used.
        AddReservation(db, 1001, "RSV-PENDING-01", 801, FacilityId, ReservationStatusConstants.Pending, Today.AddDays(3), Now.AddMinutes(-2));
        AddInvoice(db, 9000, 1001, 801, "INV-OLD", InvoiceStatusConstants.Voided, 1_000_000, 0);
        AddInvoice(db, 9001, 1001, 801, "INV-PENDING", InvoiceStatusConstants.PartiallyPaid, 1_000_000, 300_000);

        // Confirmed: paid, has a draft agreement, a unit and an assigned staff member.
        var confirmed = AddReservation(db, 1002, "RSV-CONFIRMED-02", 802, FacilityId, ReservationStatusConstants.Confirmed, Today.AddDays(10), Now.AddHours(-1));
        confirmed.ConfirmedAt = Now.AddMinutes(-55);
        confirmed.AssignedStaffId = 30;
        AddInvoice(db, 9002, 1002, 802, "INV-CONFIRMED", InvoiceStatusConstants.Paid, 2_000_000, 2_000_000);
        db.UnitAllocations.Add(new UnitAllocation
        {
            Id = 7001, StorageUnitId = 501, ReservationId = 1002, AllocationKind = AllocationKindConstants.Reservation,
            AllocationStartDate = confirmed.StartDate, AllocationEndDate = confirmed.EndDate, Status = AllocationStatusConstants.Active
        });
        db.RentalAgreements.Add(new RentalAgreement
        {
            Id = 3001, AgreementNo = "AGR-3001", ReservationId = 1002, CustomerId = 802, FacilityId = FacilityId,
            Status = RentalAgreementStatusConstants.Draft, StartDate = confirmed.StartDate, EndDate = confirmed.EndDate,
            CreatedAt = Now, UpdatedAt = Now
        });

        // Expired: the hold ran out after a partial payment; the invoice is voided and the money is refunded (#24).
        var expired = AddReservation(db, 1003, "RSV-EXPIRED-03", 801, FacilityId, ReservationStatusConstants.Expired, Today.AddDays(5), Now.AddHours(-2));
        expired.CancelledAt = Now.AddHours(-1.5);
        expired.CancellationReason = "Hold expired";
        AddInvoice(db, 9003, 1003, 801, "INV-EXPIRED", InvoiceStatusConstants.Voided, 1_000_000, 400_000);

        // Another facility: never listed for the manager of facility 1.
        AddReservation(db, 1004, "RSV-OTHER-04", 801, OtherFacilityId, ReservationStatusConstants.Pending, Today.AddDays(3), Now.AddMinutes(-1));

        await db.SaveChangesAsync();
    }

    private static Reservation AddReservation(SelfStorageDbContext db, long id, string code, long customerId, long facilityId,
        string status, DateOnly start, DateTimeOffset createdAt)
    {
        var reservation = new Reservation
        {
            Id = id, ReservationCode = code, CustomerId = customerId, FacilityId = facilityId, UnitTypeId = 1, FacilityRateId = 1,
            StartDate = start, EndDate = start.AddMonths(1), Status = status, QuotedTotal = 1_000_000, DepositSnapshot = 500_000,
            HoldUntil = createdAt.AddMinutes(15), CreatedAt = createdAt, UpdatedAt = createdAt
        };
        db.Reservations.Add(reservation);
        return reservation;
    }

    private static void AddInvoice(SelfStorageDbContext db, long id, long reservationId, long customerId, string invoiceNo,
        string status, decimal total, decimal paid) =>
        db.Invoices.Add(new Invoice
        {
            Id = id, InvoiceNo = invoiceNo, ReservationId = reservationId, CustomerId = customerId, Status = status,
            TotalAmount = total, SubtotalAmount = total, PaidAmount = paid, Currency = "VND",
            IssueDate = Today, DueDate = Today, CreatedAt = Now, UpdatedAt = Now
        });

    private static async Task<string> ErrorCodeAsync(Func<Task> action)
    {
        var ex = await Assert.ThrowsAnyAsync<Exception>(action);
        return Assert.IsAssignableFrom<IHasAppError>(ex).Error.Code;
    }

    [Fact]
    public async Task ListsReservationsBeforePayment_WithPaymentState_NewestFirst_OnlyOwnFacility()
    {
        await using var db = CreateDb();
        await SeedAsync(db);

        var page = await CreateService(db).GetFacilityReservationsAsync(FacilityId, null, null, null, null, 1, 20, ManagerId, false);

        Assert.Equal(3, page.TotalCount);
        Assert.Equal(new[] { "RSV-PENDING-01", "RSV-CONFIRMED-02", "RSV-EXPIRED-03" }, page.Items.Select(i => i.ReservationCode));

        var pending = page.Items[0];
        Assert.Equal(ReservationStatusConstants.Pending, pending.Status);
        Assert.Equal("Pending Payer", pending.CustomerName);
        Assert.Equal("0901000001", pending.CustomerPhone);
        Assert.Equal("pending.payer@example.test", pending.CustomerEmail);
        Assert.Equal("Small Unit", pending.UnitTypeName);
        Assert.Equal(Today.AddDays(3), pending.StartDate);
        Assert.Equal(9001, pending.InvoiceId);
        Assert.Equal("INV-PENDING", pending.InvoiceNo);
        Assert.Equal(InvoiceStatusConstants.PartiallyPaid, pending.InvoiceStatus);
        Assert.Equal(1_000_000, pending.InvoiceTotal);
        Assert.Equal(300_000, pending.PaidAmount);
        Assert.Equal(700_000, pending.AmountDue);
        Assert.Equal(pending.CreatedAt.AddMinutes(15), pending.HoldUntil);
        Assert.Null(pending.AgreementId);
        Assert.Null(pending.UnitCode);

        var confirmed = page.Items[1];
        Assert.Equal(3001, confirmed.AgreementId);
        Assert.Equal("AGR-3001", confirmed.AgreementNo);
        Assert.Equal(RentalAgreementStatusConstants.Draft, confirmed.AgreementStatus);
        Assert.Equal("A-501", confirmed.UnitCode);
        Assert.Equal(30, confirmed.AssignedStaffId);
        Assert.Equal("Staff Thirty", confirmed.AssignedStaffName);
        Assert.Equal(0, confirmed.AmountDue);
        Assert.NotNull(confirmed.ConfirmedAt);

        var expired = page.Items[2];
        Assert.Equal(InvoiceStatusConstants.Voided, expired.InvoiceStatus);
        Assert.Equal(400_000, expired.PaidAmount);
        Assert.Equal(0, expired.AmountDue);
        Assert.Equal("Hold expired", expired.CancellationReason);
    }

    [Theory]
    [InlineData("pending", new[] { "RSV-PENDING-01" })]
    [InlineData(" Confirmed ", new[] { "RSV-CONFIRMED-02" })]
    [InlineData("expired", new[] { "RSV-EXPIRED-03" })]
    [InlineData("cancelled", new string[0])]
    [InlineData("all", new[] { "RSV-PENDING-01", "RSV-CONFIRMED-02", "RSV-EXPIRED-03" })]
    [InlineData("", new[] { "RSV-PENDING-01", "RSV-CONFIRMED-02", "RSV-EXPIRED-03" })]
    public async Task FiltersByStatus(string status, string[] expectedCodes)
    {
        await using var db = CreateDb();
        await SeedAsync(db);

        var page = await CreateService(db).GetFacilityReservationsAsync(FacilityId, status, null, null, null, 1, 20, ManagerId, false);

        Assert.Equal(expectedCodes, page.Items.Select(i => i.ReservationCode));
        Assert.Equal(expectedCodes.Length, page.TotalCount);
    }

    [Theory]
    [InlineData(4, 10, new[] { "RSV-CONFIRMED-02", "RSV-EXPIRED-03" })]
    [InlineData(3, 3, new[] { "RSV-PENDING-01" })]
    [InlineData(5, null, new[] { "RSV-CONFIRMED-02", "RSV-EXPIRED-03" })]
    [InlineData(null, 5, new[] { "RSV-PENDING-01", "RSV-EXPIRED-03" })]
    [InlineData(11, null, new string[0])]
    public async Task FiltersByStartDateRange_InclusiveOnBothEnds(int? fromDays, int? toDays, string[] expectedCodes)
    {
        await using var db = CreateDb();
        await SeedAsync(db);
        DateOnly? from = fromDays.HasValue ? Today.AddDays(fromDays.Value) : null;
        DateOnly? to = toDays.HasValue ? Today.AddDays(toDays.Value) : null;

        var page = await CreateService(db).GetFacilityReservationsAsync(FacilityId, null, null, from, to, 1, 20, ManagerId, false);

        Assert.Equal(expectedCodes, page.Items.Select(i => i.ReservationCode));
    }

    [Theory]
    [InlineData("rsv-confirmed", new[] { "RSV-CONFIRMED-02" })]
    [InlineData("  pending payer ", new[] { "RSV-PENDING-01", "RSV-EXPIRED-03" })]
    [InlineData("0901000002", new[] { "RSV-CONFIRMED-02" })]
    [InlineData("PAID.CUSTOMER@", new[] { "RSV-CONFIRMED-02" })]
    [InlineData("RSV-OTHER", new string[0])]
    [InlineData("no such text", new string[0])]
    public async Task SearchesCodeNamePhoneAndEmail_WithinTheFacilityOnly(string search, string[] expectedCodes)
    {
        await using var db = CreateDb();
        await SeedAsync(db);

        var page = await CreateService(db).GetFacilityReservationsAsync(FacilityId, null, search, null, null, 1, 20, ManagerId, false);

        Assert.Equal(expectedCodes, page.Items.Select(i => i.ReservationCode));
    }

    [Fact]
    public async Task PagesTheResult_AndClampsInvalidPaging()
    {
        await using var db = CreateDb();
        await SeedAsync(db);
        var service = CreateService(db);

        var second = await service.GetFacilityReservationsAsync(FacilityId, null, null, null, null, 2, 2, ManagerId, false);
        Assert.Equal(new[] { "RSV-EXPIRED-03" }, second.Items.Select(i => i.ReservationCode));
        Assert.Equal(3, second.TotalCount);
        Assert.Equal(2, second.TotalPages);

        var clamped = await service.GetFacilityReservationsAsync(FacilityId, null, null, null, null, 0, 0, ManagerId, false);
        Assert.Equal(AdminConstants.DefaultPageNumber, clamped.PageNumber);
        Assert.Equal(AdminConstants.DefaultPageSize, clamped.PageSize);
        Assert.Equal(3, clamped.Items.Count);

        var capped = await service.GetFacilityReservationsAsync(FacilityId, null, null, null, null, 1, 10_000, ManagerId, false);
        Assert.Equal(AdminConstants.MaxPageSize, capped.PageSize);
    }

    [Fact]
    public async Task RejectsOtherManagers_UnknownFacility_UnknownStatus_AndReversedRange()
    {
        await using var db = CreateDb();
        await SeedAsync(db);
        var service = CreateService(db);

        Assert.Equal(ManagerErrors.NotAssignedToFacility.Code, await ErrorCodeAsync(() =>
            service.GetFacilityReservationsAsync(FacilityId, null, null, null, null, 1, 20, OtherManagerId, false)));
        Assert.Equal(ManagerErrors.FacilityNotFound.Code, await ErrorCodeAsync(() =>
            service.GetFacilityReservationsAsync(999, null, null, null, null, 1, 20, ManagerId, false)));
        Assert.Equal(ManagerErrors.InvalidReservationStatusFilter.Code, await ErrorCodeAsync(() =>
            service.GetFacilityReservationsAsync(FacilityId, "paid", null, null, null, 1, 20, ManagerId, false)));
        Assert.Equal(ManagerErrors.InvalidReservationDateRange.Code, await ErrorCodeAsync(() =>
            service.GetFacilityReservationsAsync(FacilityId, null, null, Today.AddDays(5), Today.AddDays(4), 1, 20, ManagerId, false)));
    }

    [Fact]
    public async Task SystemAdmin_SeesAnyFacility()
    {
        await using var db = CreateDb();
        await SeedAsync(db);

        var page = await CreateService(db).GetFacilityReservationsAsync(OtherFacilityId, null, null, null, null, 1, 20, ManagerId, true);

        Assert.Equal(new[] { "RSV-OTHER-04" }, page.Items.Select(i => i.ReservationCode));
        Assert.Null(page.Items[0].InvoiceId);
        Assert.Equal(0, page.Items[0].AmountDue);
    }
}
