using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using SelfStorageSystem.Application.Settings;
using SelfStorageSystem.Contracts.Customer.Rentals;
using SelfStorageSystem.Contracts.Operations;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Domain.Errors;
using SelfStorageSystem.Domain.Exceptions;
using SelfStorageSystem.Infrastructure.Common;
using SelfStorageSystem.Infrastructure.Persistence;
using SelfStorageSystem.Infrastructure.Services;
using Xunit;

namespace SelfStorageSystem.Tests;

// #153: the active "renewal" policy version sets the invoice lead time (T-N, 1-14 days, default 7)
// and the allowed renewal length (min_months/max_months, 1-12).
public class RenewalPolicyTests
{
    private static readonly RentalSettings Settings = new();

    private static DateOnly VnToday() => DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(
        DateTimeOffset.UtcNow, TimeZoneHelper.ResolveTimeZone("Asia/Ho_Chi_Minh")).DateTime);

    private static SelfStorageDbContext CreateDb() => new(new DbContextOptionsBuilder<SelfStorageDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString())
        .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning))
        .Options);

    private static PolicyVersion RenewalVersion(string content, DateOnly from) => new()
    {
        PolicyType = "renewal", Version = "test", Content = content, ValidFrom = from, CreatedAt = DateTimeOffset.UtcNow
    };

    private static string ErrorCode(Exception ex) => Assert.IsAssignableFrom<IHasAppError>(ex).Error.Code;

    // ---- reader ----

    [Fact]
    public void Parse_UsesStoredValues()
    {
        var policy = RenewalPolicyReader.Parse("""{"invoice_days_before_expiry":3,"min_months":2,"max_months":6}""", Settings);
        Assert.Equal(new RenewalPolicy(3, 2, 6), policy);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("not json")]
    [InlineData("[]")]
    [InlineData("{}")]
    [InlineData("""{"invoice_days_before_expiry":7}""")] // seed content
    public void Parse_FallsBackToDefaults(string? content)
    {
        Assert.Equal(new RenewalPolicy(7, 1, 12), RenewalPolicyReader.Parse(content, Settings));
    }

    [Theory]
    [InlineData("""{"invoice_days_before_expiry":0}""", 7, 1, 12)]
    [InlineData("""{"invoice_days_before_expiry":15}""", 7, 1, 12)]
    [InlineData("""{"invoice_days_before_expiry":"5"}""", 7, 1, 12)]
    [InlineData("""{"min_months":0,"max_months":13}""", 7, 1, 12)]
    [InlineData("""{"min_months":8,"max_months":3}""", 7, 1, 12)]
    [InlineData("""{"invoice_days_before_expiry":14,"max_months":6}""", 14, 1, 6)]
    public void Parse_IgnoresBadValues_AndKeepsTheValidOnes(string content, int days, int min, int max)
    {
        Assert.Equal(new RenewalPolicy(days, min, max), RenewalPolicyReader.Parse(content, Settings));
    }

    [Fact]
    public async Task LoadAsync_ReadsTheVersionInEffect_NotAScheduledOne()
    {
        await using var db = CreateDb();
        var today = VnToday();
        db.PolicyVersions.AddRange(
            new PolicyVersion { PolicyType = "renewal", Version = "now", Content = """{"invoice_days_before_expiry":3}""", ValidFrom = today.AddDays(-5), ValidTo = today.AddDays(2), CreatedAt = DateTimeOffset.UtcNow },
            new PolicyVersion { PolicyType = "renewal", Version = "later", Content = """{"invoice_days_before_expiry":10}""", ValidFrom = today.AddDays(2), CreatedAt = DateTimeOffset.UtcNow });
        await db.SaveChangesAsync();

        Assert.Equal(3, (await RenewalPolicyReader.LoadAsync(db, today, Settings)).InvoiceDaysBeforeExpiry);
        Assert.Equal(10, (await RenewalPolicyReader.LoadAsync(db, today.AddDays(2), Settings)).InvoiceDaysBeforeExpiry);
    }

    // ---- BOM create ----

    [Theory]
    [InlineData("""{"invoice_days_before_expiry":1}""")]
    [InlineData("""{"invoice_days_before_expiry":14,"min_months":1,"max_months":12}""")]
    [InlineData("""{"min_months":3,"max_months":3}""")]
    public async Task CreateRenewalVersion_AcceptsValuesInRange(string content)
    {
        await using var db = CreateDb();
        var created = await new BusinessOperationsService(db).CreatePolicyVersionAsync(
            new OperationsCreatePolicyVersionRequest { PolicyType = "renewal", Version = "v2", Content = content }, 99);

        Assert.True(created.IsApplied);
        Assert.Equal(PolicyVersionHelper.StateActive, created.State);
    }

    [Theory]
    [InlineData("""{"invoice_days_before_expiry":0}""")]
    [InlineData("""{"invoice_days_before_expiry":15}""")]
    [InlineData("""{"invoice_days_before_expiry":2.5}""")]
    [InlineData("""{"invoice_days_before_expiry":"7"}""")]
    [InlineData("""{"min_months":0}""")]
    [InlineData("""{"max_months":13}""")]
    [InlineData("""{"min_months":6,"max_months":3}""")]
    public async Task CreateRenewalVersion_RejectsValuesOutOfRange(string content)
    {
        await using var db = CreateDb();
        var ex = await Assert.ThrowsAsync<AppValidationException>(() => new BusinessOperationsService(db).CreatePolicyVersionAsync(
            new OperationsCreatePolicyVersionRequest { PolicyType = "renewal", Version = "v2", Content = content }, 99));

        Assert.Equal(OperationsErrors.PolicyValueOutOfRange.Code, ErrorCode(ex));
        Assert.Empty(await db.PolicyVersions.ToListAsync());
    }

    // ---- customer renewal length ----

    private static async Task<long> SeedAgreementForRenewalAsync(SelfStorageDbContext db, DateOnly today)
    {
        var now = DateTimeOffset.UtcNow;
        var unit = new StorageUnit { Id = 11, FacilityId = 1, UnitTypeId = 2, UnitCode = "U-11", PhysicalStatus = StorageUnitStatusConstants.Occupied, CreatedAt = now, UpdatedAt = now };
        var agreement = new RentalAgreement
        {
            Id = 88, AgreementNo = "AGR-153", CustomerId = 7, FacilityId = 1, Status = RentalAgreementStatusConstants.Active,
            StartDate = today.AddMonths(-1), EndDate = today, MonthlyRateSnapshot = 1_000_000m, DepositSnapshot = 1_000_000m,
            CreatedAt = now.AddMonths(-1), UpdatedAt = now.AddMonths(-1)
        };
        db.StorageUnits.Add(unit);
        db.RentalAgreements.Add(agreement);
        db.UnitAllocations.Add(new UnitAllocation
        {
            Id = 99, AgreementId = agreement.Id, StorageUnitId = unit.Id, StorageUnit = unit, AllocationKind = "rental",
            Status = AllocationStatusConstants.Active, CreatedAt = now.AddMonths(-1)
        });
        await db.SaveChangesAsync();
        return agreement.Id;
    }

    private static CustomerRentalService RentalService(SelfStorageDbContext db) => new(
        db,
        new MemoryCache(new MemoryCacheOptions()),
        Options.Create(new JwtSettings { Secret = "Secret123456789012345678901234567890" }),
        new NullLogger<CustomerRentalService>(),
        Options.Create(new RentalSettings()));

    [Fact]
    public async Task Renew_RejectsMoreMonthsThanThePolicyMax_WithTheAllowedRange()
    {
        await using var db = CreateDb();
        var today = VnToday();
        var agreementId = await SeedAgreementForRenewalAsync(db, today);
        db.PolicyVersions.Add(RenewalVersion("""{"min_months":2,"max_months":3}""", today.AddDays(-1)));
        await db.SaveChangesAsync();

        var tooLong = await Assert.ThrowsAsync<AppValidationException>(() =>
            RentalService(db).RenewAgreementAsync(7, agreementId, new RenewAgreementRequest(4), CancellationToken.None));
        Assert.Equal(RentalErrors.InvalidRenewalMonths.Code, ErrorCode(tooLong));
        Assert.Contains("between 2 and 3", tooLong.Message);

        var tooShort = await Assert.ThrowsAsync<AppValidationException>(() =>
            RentalService(db).RenewAgreementAsync(7, agreementId, new RenewAgreementRequest(1), CancellationToken.None));
        Assert.Equal(RentalErrors.InvalidRenewalMonths.Code, ErrorCode(tooShort));

        var ok = await RentalService(db).RenewAgreementAsync(7, agreementId, new RenewAgreementRequest(3), CancellationToken.None);
        Assert.Equal(3_000_000m, ok.TotalRenewalAmount);
    }

    [Fact]
    public async Task Renew_WithoutARenewalPolicy_KeepsTheConfiguredOneToTwelveMonths()
    {
        await using var db = CreateDb();
        var agreementId = await SeedAgreementForRenewalAsync(db, VnToday());

        var ok = await RentalService(db).RenewAgreementAsync(7, agreementId, new RenewAgreementRequest(12), CancellationToken.None);
        Assert.Equal(12_000_000m, ok.TotalRenewalAmount);
    }

    // ---- lifecycle worker lead time ----

    private static async Task<RentalAgreement> SeedAgreementEndingAsync(SelfStorageDbContext db, DateOnly start, DateOnly end)
    {
        var now = DateTimeOffset.UtcNow;
        db.Facilities.Add(new Facility { Id = 1, Code = "F1", Name = "F1", AddressLine = "1 St", City = "HCM", Status = "active", Timezone = "Asia/Ho_Chi_Minh" });
        var agreement = new RentalAgreement
        {
            Id = 300, AgreementNo = "AGR-153-W", CustomerId = 7, FacilityId = 1, Status = RentalAgreementStatusConstants.Active,
            StartDate = start, EndDate = end, MonthlyRateSnapshot = 1_000_000m, DepositSnapshot = 1_000_000m, DepositBalance = 1_000_000m,
            CreatedAt = now.AddMonths(-1), UpdatedAt = now.AddMonths(-1)
        };
        db.RentalAgreements.Add(agreement);
        await db.SaveChangesAsync();
        return agreement;
    }

    private static async Task<(string Status, List<string?> Periods)> RunWorkerAsync(SelfStorageDbContext db, long agreementId)
    {
        await new StorageLifecycleService(db).RunCycleAsync();
        var status = (await db.RentalAgreements.AsNoTracking().SingleAsync(a => a.Id == agreementId)).Status;
        var periods = await db.Invoices.AsNoTracking().Where(i => i.AgreementId == agreementId).Select(i => i.BillingPeriod).ToListAsync();
        return (status, periods);
    }

    [Theory]
    [InlineData(null, 5, true)]   // default 7 days: an agreement ending in 5 days gets its renewal invoice
    [InlineData(3, 5, false)]     // policy 3 days: 5 days is too early
    [InlineData(3, 3, true)]      // exactly T-3
    [InlineData(14, 14, true)]
    public async Task Worker_RenewalInvoiceAndExpiringSoon_FollowThePolicyLeadTime(int? leadDays, int daysToEnd, bool expected)
    {
        await using var db = CreateDb();
        var today = VnToday();
        if (leadDays.HasValue)
            db.PolicyVersions.Add(RenewalVersion($$"""{"invoice_days_before_expiry":{{leadDays}}}""", today.AddDays(-1)));
        var agreement = await SeedAgreementEndingAsync(db, today.AddDays(daysToEnd - 30), today.AddDays(daysToEnd));

        var (status, periods) = await RunWorkerAsync(db, agreement.Id);

        var autoPeriod = $"AUTO-RNW-{agreement.EndDate:yyyyMMdd}";
        Assert.Equal(expected, periods.Contains(autoPeriod));
        Assert.Equal(expected ? RentalAgreementStatusConstants.ExpiringSoon : RentalAgreementStatusConstants.Active, status);
    }

    [Theory]
    [InlineData(null, false)] // default 7 days: a monthly anniversary 10 days away is not invoiced yet
    [InlineData(14, true)]    // policy 14 days: it is
    public async Task Worker_MonthlyInstallmentInvoice_FollowsThePolicyLeadTime(int? leadDays, bool expected)
    {
        await using var db = CreateDb();
        var today = VnToday();
        if (leadDays.HasValue)
            db.PolicyVersions.Add(RenewalVersion($$"""{"invoice_days_before_expiry":{{leadDays}}}""", today.AddDays(-1)));
        var firstAnniversary = today.AddDays(10);
        var start = firstAnniversary.AddMonths(-1);
        Assert.Equal(firstAnniversary, start.AddMonths(1)); // guard: the setup really puts the anniversary 10 days ahead
        var agreement = await SeedAgreementEndingAsync(db, start, start.AddMonths(3));

        var (_, periods) = await RunWorkerAsync(db, agreement.Id);

        Assert.Equal(expected, periods.Contains($"AUTO-MTH-{firstAnniversary:yyyyMMdd}"));
    }
}
