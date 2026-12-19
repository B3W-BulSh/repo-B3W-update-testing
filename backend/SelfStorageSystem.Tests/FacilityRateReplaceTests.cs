using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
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

// #157: UpsertRateAsync with ReplaceCurrentRate closes the rate in effect at the new start date in one call.
public class FacilityRateReplaceTests
{
    private const long ActorId = 99;

    private static SelfStorageDbContext CreateDbContext() => new(new DbContextOptionsBuilder<SelfStorageDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString())
        .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning))
        .Options);

    private static string ErrorCode(Exception ex) => Assert.IsAssignableFrom<IHasAppError>(ex).Error.Code;

    // Facility 1, unit type 1, price range 500,000-2,000,000 from 2025-01-01 (same scope as BusinessOperationsServiceTests).
    private static async Task SeedRateScopeAsync(SelfStorageDbContext db)
    {
        db.Users.Add(new User { Id = ActorId, Email = "operations@example.com", PasswordHash = "hash", Status = UserStatusConstants.Active });
        db.Facilities.Add(new Facility
        {
            Id = 1, Code = "HCM-01", Name = "Ho Chi Minh City", AddressLine = "123 Main Street", City = "Ho Chi Minh City",
            Timezone = "Asia/Ho_Chi_Minh", Status = FacilityStatusConstants.Active
        });
        db.UnitTypes.Add(new UnitType { Id = 1, Code = "SMALL", Name = "Small unit", WidthM = 2, LengthM = 2, HeightM = 2, IsActive = true });
        db.PriceRanges.Add(new PriceRange
        {
            Id = 1, UnitTypeId = 1, MinMonthlyRate = 500_000m, MaxMonthlyRate = 2_000_000m, ValidFrom = new DateOnly(2025, 1, 1), CreatedBy = ActorId
        });
        await db.SaveChangesAsync();
    }


    private static DateOnly RateToday() => PolicyVersionHelper.GetBusinessToday();

    private static FacilityRate OpenRate(long id, DateOnly from, DateOnly? to = null) => new()
    {
        Id = id, FacilityId = 1, UnitTypeId = 1, MonthlyRate = 1_000_000m, DepositAmount = 1_000_000m,
        BookingFee = 50_000m, ValidFrom = from, ValidTo = to, CreatedBy = ActorId
    };

    private static OperationsUpsertRateRequest ReplaceRequest(DateOnly from) => new()
    {
        FacilityId = 1, UnitTypeId = 1, MonthlyRate = 1_200_000m, DepositAmount = 1_200_000m, BookingFee = 50_000m,
        ValidFrom = from, ReplaceCurrentRate = true
    };

    [Fact]
    public async Task BuilderQuickRateCannotOverwriteAnotherOperatorsNewRate()
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        var today = RateToday();
        db.FacilityRates.Add(OpenRate(1, today));
        await db.SaveChangesAsync();
        var request = ReplaceRequest(today);
        request.CreateOnly = true;
        request.ReplaceCurrentRate = false;
        await Assert.ThrowsAsync<AppConflictException>(() =>
            new BusinessOperationsService(db).UpsertRateAsync(request, ActorId));
        Assert.Equal(1_000_000m, (await db.FacilityRates.AsNoTracking().SingleAsync()).MonthlyRate);
    }

    [Fact]
    public async Task UpsertRate_ReplaceCurrent_ClosesTheOpenRateAtTheNewStart_AndAddsTheNewVersion()
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        var today = RateToday();
        db.FacilityRates.Add(OpenRate(1, today.AddDays(-30)));
        await db.SaveChangesAsync();

        var created = await new BusinessOperationsService(db).UpsertRateAsync(ReplaceRequest(today.AddDays(1)), ActorId);

        var rows = await db.FacilityRates.AsNoTracking().OrderBy(r => r.ValidFrom).ToListAsync();
        Assert.Equal(2, rows.Count);
        Assert.Equal(today.AddDays(1), rows[0].ValidTo);  // exclusive end: old rate covers up to today
        Assert.Equal(created.Id, rows[1].Id);
        Assert.Equal(1_200_000m, rows[1].MonthlyRate);
        Assert.Null(rows[1].ValidTo);
        for (var d = today.AddDays(-30); d <= today.AddDays(30); d = d.AddDays(1))
            Assert.Equal(1, rows.Count(r => EffectivePeriod.Contains(r.ValidFrom, r.ValidTo, d)));
        Assert.Equal(2, await db.AuditLogs.CountAsync(a => a.EntityType == nameof(FacilityRate)));
    }

    [Fact]
    public async Task UpsertRate_ReplaceCurrent_FromToday_WhenTheOpenRateStartedEarlier()
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        var today = RateToday();
        db.FacilityRates.Add(OpenRate(1, today.AddDays(-1)));
        await db.SaveChangesAsync();

        await new BusinessOperationsService(db).UpsertRateAsync(ReplaceRequest(today), ActorId);

        Assert.Equal(today, (await db.FacilityRates.AsNoTracking().SingleAsync(r => r.Id == 1)).ValidTo);
    }

    [Fact]
    public async Task UpsertRate_WithoutTheFlag_StillRejectsAnOverlap()
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        var today = RateToday();
        db.FacilityRates.Add(OpenRate(1, today.AddDays(-30)));
        await db.SaveChangesAsync();
        var request = ReplaceRequest(today.AddDays(1));
        request.ReplaceCurrentRate = false;

        var ex = await Assert.ThrowsAsync<AppConflictException>(() => new BusinessOperationsService(db).UpsertRateAsync(request, ActorId));

        Assert.Equal(OperationsErrors.RateOverlap.Code, ErrorCode(ex));
        Assert.Null((await db.FacilityRates.AsNoTracking().SingleAsync()).ValidTo);
    }

    [Theory]
    [InlineData(-1, false)] // starts yesterday
    [InlineData(1, true)]   // has an end date
    public async Task UpsertRate_ReplaceCurrent_RejectsAPastStartOrAnEndDate(int startOffset, bool withEnd)
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        var today = RateToday();
        db.FacilityRates.Add(OpenRate(1, today.AddDays(-30)));
        await db.SaveChangesAsync();
        var request = ReplaceRequest(today.AddDays(startOffset));
        if (withEnd) request.ValidTo = today.AddDays(40);

        var ex = await Assert.ThrowsAsync<AppValidationException>(() => new BusinessOperationsService(db).UpsertRateAsync(request, ActorId));

        Assert.Equal(OperationsErrors.RateReplaceInvalid.Code, ErrorCode(ex));
        Assert.Single(await db.FacilityRates.ToListAsync());
        Assert.Null((await db.FacilityRates.AsNoTracking().SingleAsync()).ValidTo);
    }

    [Fact]
    public async Task UpsertRate_ReplaceCurrent_RejectsWhenAReservationOnTheOldRateStartsOnOrAfterTheNewStart()
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        var today = RateToday();
        db.FacilityRates.Add(OpenRate(1, today.AddDays(-30)));
        db.Reservations.Add(new Reservation
        {
            Id = 1, ReservationCode = "RSV-157", CustomerId = 10, FacilityId = 1, UnitTypeId = 1, FacilityRateId = 1,
            StartDate = today.AddDays(5), EndDate = today.AddDays(35), MonthlyRateSnapshot = 1_000_000m, Status = "confirmed"
        });
        await db.SaveChangesAsync();

        var ex = await Assert.ThrowsAsync<AppConflictException>(() =>
            new BusinessOperationsService(db).UpsertRateAsync(ReplaceRequest(today.AddDays(5)), ActorId));

        Assert.Equal(OperationsErrors.RateInUse.Code, ErrorCode(ex));
        Assert.Null((await db.FacilityRates.AsNoTracking().SingleAsync()).ValidTo);
    }

    [Fact]
    public async Task UpsertRate_ReplaceCurrent_RejectsWhenARateIsAlreadyScheduledFromThatDayOrLater_WithoutClosingAnything()
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        var today = RateToday();
        db.FacilityRates.AddRange(OpenRate(1, today.AddDays(-30), today.AddDays(10)), OpenRate(2, today.AddDays(10)));
        await db.SaveChangesAsync();

        var ex = await Assert.ThrowsAsync<AppConflictException>(() =>
            new BusinessOperationsService(db).UpsertRateAsync(ReplaceRequest(today.AddDays(3)), ActorId));

        Assert.Equal(OperationsErrors.RateOverlap.Code, ErrorCode(ex));
        Assert.Equal(today.AddDays(10), (await db.FacilityRates.AsNoTracking().SingleAsync(r => r.Id == 1)).ValidTo);
        Assert.Equal(2, await db.FacilityRates.CountAsync());
    }

    [Fact]
    public async Task UpsertRate_ReplaceCurrent_WithNoCurrentRate_JustCreatesIt()
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);

        var created = await new BusinessOperationsService(db).UpsertRateAsync(ReplaceRequest(RateToday()), ActorId);

        Assert.Equal(1_200_000m, (await db.FacilityRates.SingleAsync()).MonthlyRate);
        Assert.Null(created.ValidTo);
    }
}
