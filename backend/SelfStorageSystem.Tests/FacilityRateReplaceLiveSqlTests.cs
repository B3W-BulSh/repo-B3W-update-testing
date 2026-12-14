using Microsoft.EntityFrameworkCore;
using SelfStorageSystem.Contracts.Operations;
using SelfStorageSystem.Infrastructure.Common;
using SelfStorageSystem.Infrastructure.Persistence;
using SelfStorageSystem.Infrastructure.Services;
using Xunit;

namespace SelfStorageSystem.Tests;

// #157: replacing the current facility rate runs against the real schema, where CHECK (valid_to > valid_from)
// and trg_facility_rate_no_overlap ([valid_from, valid_to)) apply. The InMemory provider enforces neither.
[Trait("Category", "LiveSql")]
public class FacilityRateReplaceLiveSqlTests : IClassFixture<SqlServerCleanInstallFixture>
{
    // Seeded BOM user (CleanInstall user 5).
    private const long ActorId = 5;
    private readonly SqlServerCleanInstallFixture _fixture;

    public FacilityRateReplaceLiveSqlTests(SqlServerCleanInstallFixture fixture) => _fixture = fixture;

    private SelfStorageDbContext CreateDb() =>
        new(new DbContextOptionsBuilder<SelfStorageDbContext>().UseSqlServer(_fixture.ConnectionString).Options);

    [Fact]
    public async Task ReplaceCurrentRate_ClosesTheSeededRate_AndInsertsTheNewOne_OnRealSqlServer()
    {
        var today = PolicyVersionHelper.GetBusinessToday();
        // Seed: facility 1, unit type 1, 900,000 from 2026-01-01, open-ended; price range 700,000-1,300,000.
        await using (var db = CreateDb())
        {
            await new BusinessOperationsService(db).UpsertRateAsync(new OperationsUpsertRateRequest
            {
                FacilityId = 1, UnitTypeId = 1, MonthlyRate = 1_000_000m, BookingFee = 50_000m,
                ValidFrom = today.AddDays(1), ReplaceCurrentRate = true
            }, ActorId);
        }

        // A second replacement starting the day after must also save (the first new row is closed after one day).
        await using (var db = CreateDb())
        {
            await new BusinessOperationsService(db).UpsertRateAsync(new OperationsUpsertRateRequest
            {
                FacilityId = 1, UnitTypeId = 1, MonthlyRate = 1_100_000m, BookingFee = 50_000m,
                ValidFrom = today.AddDays(2), ReplaceCurrentRate = true
            }, ActorId);
        }

        await using var check = CreateDb();
        var rows = await check.FacilityRates.AsNoTracking()
            .Where(r => r.FacilityId == 1 && r.UnitTypeId == 1).OrderBy(r => r.ValidFrom).ToListAsync();
        Assert.Equal(new[] { 900_000m, 1_000_000m, 1_100_000m }, rows.Select(r => r.MonthlyRate).ToArray());
        Assert.Equal(today.AddDays(1), rows[0].ValidTo);
        Assert.Equal(today.AddDays(2), rows[1].ValidTo);
        Assert.Null(rows[2].ValidTo);
        for (var d = today; d <= today.AddDays(5); d = d.AddDays(1))
            Assert.Equal(1, rows.Count(r => EffectivePeriod.Contains(r.ValidFrom, r.ValidTo, d)));
    }
}
