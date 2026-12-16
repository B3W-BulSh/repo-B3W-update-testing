using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using SelfStorageSystem.Application.Settings;
using SelfStorageSystem.Contracts.Customer.Rentals;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Infrastructure.Common;
using SelfStorageSystem.Infrastructure.Persistence;
using SelfStorageSystem.Infrastructure.Services;
using Xunit;

namespace SelfStorageSystem.Tests;

// #145: price_ranges, facility_rates and fee_rules treat valid_to as exclusive ([valid_from, valid_to)),
// like the schema CHECK and the trg_*_no_overlap triggers. On the day a row's valid_to falls,
// that row is no longer in effect.
public class EffectivePeriodTests
{
    private static DateOnly VnToday() => DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(
        DateTimeOffset.UtcNow, TimeZoneHelper.ResolveTimeZone("Asia/Ho_Chi_Minh")).DateTime);

    private static SelfStorageDbContext CreateDb() => new(new DbContextOptionsBuilder<SelfStorageDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString())
        .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning))
        .Options);

    private static CustomerRentalService RentalService(SelfStorageDbContext db) => new(
        db,
        new MemoryCache(new MemoryCacheOptions()),
        Options.Create(new JwtSettings { Secret = "Secret123456789012345678901234567890" }),
        new NullLogger<CustomerRentalService>(),
        Options.Create(new RentalSettings { CrossFacilityCleaningFee = 0m, MaxTransfersPerAgreement = 2 }));

    [Theory]
    [InlineData(-1, true)]   // the last day in effect is valid_to - 1
    [InlineData(0, false)]   // valid_to itself is excluded
    [InlineData(1, false)]
    public void Contains_TreatsValidToAsExclusive(int offsetFromValidTo, bool expected)
    {
        var validTo = new DateOnly(2026, 12, 20);
        Assert.Equal(expected, EffectivePeriod.Contains(new DateOnly(2026, 12, 1), validTo, validTo.AddDays(offsetFromValidTo)));
    }

    [Fact]
    public void Contains_StartsOnValidFrom_AndOpenEndedHasNoEnd()
    {
        var from = new DateOnly(2026, 12, 1);
        Assert.False(EffectivePeriod.Contains(from, null, from.AddDays(-1)));
        Assert.True(EffectivePeriod.Contains(from, null, from));
        Assert.True(EffectivePeriod.Contains(from, null, from.AddYears(5)));
    }

    [Fact]
    public async Task FacilityRateOn_AndPriceRangeOn_SwitchExactlyOnTheBoundaryDay()
    {
        await using var db = CreateDb();
        var day = new DateOnly(2026, 12, 13);
        db.FacilityRates.AddRange(
            new FacilityRate { Id = 1, FacilityId = 1, UnitTypeId = 1, MonthlyRate = 100m, DepositAmount = 100m, ValidFrom = day.AddDays(-10), ValidTo = day },
            new FacilityRate { Id = 2, FacilityId = 1, UnitTypeId = 1, MonthlyRate = 200m, DepositAmount = 200m, ValidFrom = day });
        db.PriceRanges.AddRange(
            new PriceRange { Id = 1, UnitTypeId = 1, MinMonthlyRate = 10m, MaxMonthlyRate = 20m, ValidFrom = day.AddDays(-10), ValidTo = day },
            new PriceRange { Id = 2, UnitTypeId = 1, MinMonthlyRate = 30m, MaxMonthlyRate = 40m, ValidFrom = day });
        await db.SaveChangesAsync();

        Assert.Equal(new[] { 1L }, await db.FacilityRates.Where(EffectivePeriod.FacilityRateOn(day.AddDays(-1))).Select(r => r.Id).ToArrayAsync());
        Assert.Equal(new[] { 2L }, await db.FacilityRates.Where(EffectivePeriod.FacilityRateOn(day)).Select(r => r.Id).ToArrayAsync());
        Assert.Equal(new[] { 1L }, await db.PriceRanges.Where(EffectivePeriod.PriceRangeOn(day.AddDays(-1))).Select(r => r.Id).ToArrayAsync());
        Assert.Equal(new[] { 2L }, await db.PriceRanges.Where(EffectivePeriod.PriceRangeOn(day)).Select(r => r.Id).ToArrayAsync());
    }

    [Fact]
    public void ResolveLateFeeRule_FacilityRuleEndingToday_GivesWayToTheGlobalRule()
    {
        var day = new DateOnly(2026, 12, 13);
        var facilityRule = new FeeRule { Id = 1, FacilityId = 1, Code = "LATE-FAC", FeeType = "late_fee", IsActive = true, ValidFrom = day.AddDays(-30), ValidTo = day };
        var globalRule = new FeeRule { Id = 2, FacilityId = null, Code = "LATE-ALL", FeeType = "late_fee", IsActive = true, ValidFrom = day };
        var rules = new List<FeeRule> { facilityRule, globalRule };

        Assert.Equal(1, StorageLifecycleService.ResolveLateFeeRule(rules, 1, day.AddDays(-1))!.Id);
        Assert.Equal(2, StorageLifecycleService.ResolveLateFeeRule(rules, 1, day)!.Id);
    }

    private static async Task<(long CustomerId, long AgreementId)> SeedTransferAsync(SelfStorageDbContext db, DateOnly today)
    {
        const long customerId = 1001;
        const long agreementId = 701;
        var facility1 = new Facility { Id = 1, Name = "Facility A", Status = "active", Code = "FA", AddressLine = "1 St", City = "HCM", Timezone = "Asia/Ho_Chi_Minh" };
        var facility2 = new Facility { Id = 2, Name = "Facility B", Status = "active", Code = "FB", AddressLine = "2 St", City = "HCM", Timezone = "Asia/Ho_Chi_Minh" };
        var small = new UnitType { Id = 10, Code = "SM", Name = "Small" };
        var large = new UnitType { Id = 20, Code = "LG", Name = "Large" };
        var current = new StorageUnit { Id = 101, FacilityId = 1, UnitTypeId = 10, UnitCode = "A-101", PhysicalStatus = StorageUnitStatusConstants.Occupied };
        var target = new StorageUnit { Id = 201, FacilityId = 2, UnitTypeId = 20, UnitCode = "B-201", PhysicalStatus = StorageUnitStatusConstants.Available, IsListed = true };
        var agreement = new RentalAgreement
        {
            Id = agreementId, AgreementNo = "AGR-145", CustomerId = customerId, FacilityId = 1,
            Status = RentalAgreementStatusConstants.Active, StartDate = today.AddDays(-10), EndDate = today.AddDays(20),
            MonthlyRateSnapshot = 1000m, DepositBalance = 1000m, CheckedInAt = DateTimeOffset.UtcNow.AddDays(-10), Facility = facility1
        };
        var allocation = new UnitAllocation
        {
            Id = 1, AgreementId = agreementId, StorageUnitId = 101, AllocationKind = "rental",
            Status = AllocationStatusConstants.Active, StorageUnit = current
        };
        // The only target rate ended yesterday: valid_to = today is exclusive, so it is not in effect today.
        var endedRate = new FacilityRate
        {
            Id = 1, FacilityId = 2, UnitTypeId = 20, MonthlyRate = 4000m, DepositAmount = 4000m,
            ValidFrom = today.AddDays(-30), ValidTo = today
        };
        db.Facilities.AddRange(facility1, facility2);
        db.UnitTypes.AddRange(small, large);
        db.StorageUnits.AddRange(current, target);
        db.RentalAgreements.Add(agreement);
        db.UnitAllocations.Add(allocation);
        db.FacilityRates.Add(endedRate);
        await db.SaveChangesAsync();
        return (customerId, agreementId);
    }

    [Fact]
    public async Task GetTransferPreview_IgnoresARateWhoseValidToIsToday()
    {
        await using var db = CreateDb();
        var today = VnToday();
        var (customerId, agreementId) = await SeedTransferAsync(db, today);

        var preview = await RentalService(db).GetTransferPreviewAsync(
            customerId, agreementId, requestedFacilityId: 2, requestedUnitTypeId: 20, moveOutDate: today, CancellationToken.None);

        // No target rate in effect today -> falls back to the agreement's own rate and deposit.
        Assert.Equal(0m, preview.DiffDepositAmount);
        Assert.Equal(0m, preview.DiffRentAmount);
    }

    [Fact]
    public async Task RequestUnitTransfer_IgnoresARateWhoseValidToIsToday()
    {
        await using var db = CreateDb();
        var today = VnToday();
        var (customerId, agreementId) = await SeedTransferAsync(db, today);

        var result = await RentalService(db).RequestUnitTransferAsync(customerId, agreementId,
            new CreateTransferRequest(RequestedUnitTypeId: 20, RequestedFacilityId: 2, MoveOutDate: today, MoveInDate: today, Reason: "Need a larger unit"),
            CancellationToken.None);

        Assert.Equal(0m, result.DiffDepositAmount);
        Assert.Equal(0m, result.DiffRentAmount);
    }

    [Fact]
    public async Task RequestUnitTransfer_CrossCity_ThrowsValidationException()
    {
        await using var db = CreateDb();
        var today = VnToday();
        var (customerId, agreementId) = await SeedTransferAsync(db, today);
        var f2 = await db.Facilities.FindAsync(2L);
        f2!.City = "HN";
        await db.SaveChangesAsync();

        await Assert.ThrowsAsync<SelfStorageSystem.Domain.Exceptions.AppException>(() =>
            RentalService(db).RequestUnitTransferAsync(customerId, agreementId,
                new CreateTransferRequest(RequestedUnitTypeId: 20, RequestedFacilityId: 2, MoveOutDate: today, MoveInDate: today, Reason: "Cross city"),
                CancellationToken.None));
    }

    [Fact]
    public async Task RenewAgreement_IgnoresARateWhoseValidToIsToday()
    {
        await using var db = CreateDb();
        var now = DateTimeOffset.UtcNow;
        var today = VnToday();
        var unit = new StorageUnit { Id = 11, FacilityId = 1, UnitTypeId = 2, UnitCode = "U-11", PhysicalStatus = StorageUnitStatusConstants.Occupied, CreatedAt = now, UpdatedAt = now };
        var agreement = new RentalAgreement
        {
            Id = 88, AgreementNo = "AGR-145-R", CustomerId = 7, FacilityId = 1, Status = RentalAgreementStatusConstants.Active,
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
        db.FacilityRates.Add(new FacilityRate
        {
            Id = 1, FacilityId = 1, UnitTypeId = 2, MonthlyRate = 1_400_000m, DepositAmount = 1_400_000m,
            ValidFrom = today.AddDays(-10), ValidTo = today, CreatedAt = now
        });
        await db.SaveChangesAsync();

        var response = await RentalService(db).RenewAgreementAsync(7, agreement.Id, new RenewAgreementRequest(2), CancellationToken.None);

        // The 1,400,000 rate ended yesterday, so the renewal keeps the agreement's own rate.
        Assert.Equal(1_000_000m, response.MonthlyRate);
        Assert.Equal(2_000_000m, response.TotalRenewalAmount);
    }
}
