using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Infrastructure.Common;
using SelfStorageSystem.Infrastructure.Persistence;
using SelfStorageSystem.Infrastructure.Services;
using Xunit;

namespace SelfStorageSystem.Tests;

// #149: "today" is the Vietnam date. Between 00:00 and 06:59 Vietnam time the UTC date is still yesterday.
public class BusinessDateTests
{
    // 01:00 on 14/12/2026 in Vietnam = 18:00 on 13/12/2026 UTC.
    private static readonly DateTimeOffset VnOneAm = new(2026, 12, 13, 18, 0, 0, TimeSpan.Zero);
    private static readonly DateOnly VnDay = new(2026, 12, 14);

    [Theory]
    [InlineData("2026-12-13T16:59:59Z", "2026-12-13")] // 23:59:59 Vietnam
    [InlineData("2026-12-13T17:00:00Z", "2026-12-14")] // 00:00 Vietnam, still 13/12 in UTC
    [InlineData("2026-12-13T23:59:59Z", "2026-12-14")] // 06:59:59 Vietnam
    [InlineData("2026-12-14T00:00:00Z", "2026-12-14")]
    [InlineData("2026-12-31T17:00:00Z", "2027-01-01")] // new year in Vietnam first
    public void FromInstant_UsesTheVietnamDate(string utc, string expected)
    {
        Assert.Equal(DateOnly.Parse(expected), BusinessDate.FromInstant(DateTimeOffset.Parse(utc)));
    }

    [Fact]
    public void UseNowForTests_OverridesToday_OnlyInsideTheScope()
    {
        var real = BusinessDate.Today();
        using (BusinessDate.UseNowForTests(VnOneAm))
            Assert.Equal(VnDay, BusinessDate.Today());
        Assert.Equal(real, BusinessDate.Today());
    }

    private static SelfStorageDbContext CreateDb() => new(new DbContextOptionsBuilder<SelfStorageDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString())
        .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning))
        .Options);

    private static void SeedStaffAndFacility(SelfStorageDbContext db)
    {
        db.Users.Add(new User { Id = 3, Email = "staff@example.test", PasswordHash = "hash", Status = "active" });
        db.EmployeeProfiles.Add(new EmployeeProfile { UserId = 3, EmployeeCode = "EMP-003", FullName = "Staff", EmploymentStatus = "active" });
        db.Facilities.Add(new Facility { Id = 1, Code = "FAC-01", Name = "F1", AddressLine = "1 St", City = "HCM", Timezone = "Asia/Ho_Chi_Minh", Status = "active" });
        db.StaffFacilityAssignments.Add(new StaffFacilityAssignment
        {
            Id = 1, EmployeeId = 3, FacilityId = 1, AssignmentRole = "staff", StartsAt = VnOneAm.AddDays(-30)
        });
    }

    [Fact]
    public async Task StaffUnits_At1amVietnam_UseTheRateThatStartsThatDay()
    {
        await using var db = CreateDb();
        SeedStaffAndFacility(db);
        db.UnitTypes.Add(new UnitType { Id = 1, Code = "SM", Name = "Small", WidthM = 1, LengthM = 1, HeightM = 1, AreaM2 = 1, IsActive = true });
        db.StorageUnits.Add(new StorageUnit { Id = 101, FacilityId = 1, UnitTypeId = 1, UnitCode = "U-101", PhysicalStatus = StorageUnitStatusConstants.Available, IsListed = true });
        db.FacilityRates.AddRange(
            new FacilityRate { Id = 1, FacilityId = 1, UnitTypeId = 1, MonthlyRate = 1_000_000m, DepositAmount = 1_000_000m, ValidFrom = VnDay.AddDays(-30), ValidTo = VnDay },
            new FacilityRate { Id = 2, FacilityId = 1, UnitTypeId = 1, MonthlyRate = 1_200_000m, DepositAmount = 1_200_000m, ValidFrom = VnDay });
        await db.SaveChangesAsync();

        using var _ = BusinessDate.UseNowForTests(VnOneAm);
        var units = await new FacilityStaffService(db).GetUnitsAsync(employeeUserId: 3, facilityId: 1);

        // With the UTC date (13/12) the ended 1,000,000 rate would still be shown.
        Assert.Equal(1_200_000m, Assert.Single(units).CurrentRate);
    }

    [Fact]
    public async Task StaffOverdueList_At1amVietnam_IncludesAnInvoiceDueYesterday()
    {
        await using var db = CreateDb();
        SeedStaffAndFacility(db);
        db.Users.Add(new User { Id = 7, Email = "customer@example.test", PasswordHash = "hash", Status = "active" });
        db.CustomerProfiles.Add(new CustomerProfile { UserId = 7, FullName = "Customer" });
        db.RentalAgreements.Add(new RentalAgreement
        {
            Id = 50, AgreementNo = "AGR-149", CustomerId = 7, FacilityId = 1, Status = RentalAgreementStatusConstants.Active,
            StartDate = VnDay.AddDays(-20), EndDate = VnDay.AddDays(10), MonthlyRateSnapshot = 1_000_000m
        });
        db.Invoices.Add(new Invoice
        {
            Id = 500, InvoiceNo = "INV-149", AgreementId = 50, CustomerId = 7, Status = InvoiceStatusConstants.Open,
            IssueDate = VnDay.AddDays(-5), DueDate = VnDay.AddDays(-1), TotalAmount = 300_000m, Currency = "VND"
        });
        await db.SaveChangesAsync();

        using var _ = BusinessDate.UseNowForTests(VnOneAm);
        var overdue = await new FacilityStaffService(db).GetOverdueAgreementsAsync(employeeUserId: 3, facilityId: 1);

        // Due 13/12, it is 14/12 in Vietnam: overdue. With the UTC date (13/12) it was not listed.
        var row = Assert.Single(overdue);
        Assert.Equal(50, row.AgreementId);
        Assert.Equal(300_000m, row.OutstandingBalance);
    }
}
