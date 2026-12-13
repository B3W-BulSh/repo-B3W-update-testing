using Microsoft.EntityFrameworkCore;
using SelfStorageSystem.Contracts.Operations;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Infrastructure.Common;
using SelfStorageSystem.Infrastructure.Persistence;
using SelfStorageSystem.Infrastructure.Services;
using Xunit;

namespace SelfStorageSystem.Tests;

// #27: runs the policy-version writes against the real schema, where valid_to is exclusive:
// CHECK (valid_to > valid_from) and trg_policy_version_no_overlap ([valid_from, valid_to)).
// The InMemory provider enforces neither, so these cases only fail here.
[Trait("Category", "LiveSql")]
public class PolicyVersionLiveSqlTests : IClassFixture<SqlServerCleanInstallFixture>
{
    // Seeded BOM-side user that created the seed policy rows (CleanInstall created_by = 5).
    private const long ActorId = 5;
    private readonly SqlServerCleanInstallFixture _fixture;

    public PolicyVersionLiveSqlTests(SqlServerCleanInstallFixture fixture) => _fixture = fixture;

    private SelfStorageDbContext CreateDb() =>
        new(new DbContextOptionsBuilder<SelfStorageDbContext>().UseSqlServer(_fixture.ConnectionString).Options);

    private static DateOnly Today() => DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(
        DateTimeOffset.UtcNow, TimeZoneHelper.ResolveTimeZone("Asia/Ho_Chi_Minh")).DateTime);

    private static OperationsCreatePolicyVersionRequest Request(string type, string version, DateOnly from, string content) =>
        new() { PolicyType = type, Version = version, ValidFrom = from, Content = content };

    private async Task<List<(string Version, DateOnly From, DateOnly? To)>> VersionsAsync(string type)
    {
        await using var db = CreateDb();
        return (await db.PolicyVersions.AsNoTracking().Where(p => p.PolicyType == type)
                .OrderBy(p => p.ValidFrom).ToListAsync())
            .Select(p => (p.Version, p.ValidFrom, p.ValidTo)).ToList();
    }

    private async Task<string?> ActiveVersionOnAsync(string type, DateOnly day)
    {
        // The schema's meaning of "in effect": valid_from <= day < valid_to (valid_to exclusive).
        var rows = (await VersionsAsync(type)).Where(r => r.From <= day && (r.To == null || r.To > day)).ToList();
        Assert.True(rows.Count <= 1, $"{rows.Count} {type} versions in effect on {day}");
        return rows.SingleOrDefault().Version;
    }

    [Fact]
    public async Task CreateToday_ThenTomorrow_BothSave_AndEachDayHasOneVersion()
    {
        const string type = "overdue";
        var today = Today();
        const string content = """{"grace_days":3,"default_after_days":30}""";

        await using (var db = CreateDb())
            await new BusinessOperationsService(db).CreatePolicyVersionAsync(Request(type, "live-today", today, content), ActorId);
        await using (var db = CreateDb())
            await new BusinessOperationsService(db).CreatePolicyVersionAsync(Request(type, "live-tomorrow", today.AddDays(1), content), ActorId);

        var rows = await VersionsAsync(type);
        Assert.Equal(new[] { "2026.1", "live-today", "live-tomorrow" }, rows.Select(r => r.Version).ToArray());
        Assert.Equal(today, rows[0].To);                 // seed closed at today (exclusive end)
        Assert.Equal(today.AddDays(1), rows[1].To);      // live-today covers exactly today
        Assert.Null(rows[2].To);

        Assert.Equal("2026.1", await ActiveVersionOnAsync(type, today.AddDays(-1)));
        Assert.Equal("live-today", await ActiveVersionOnAsync(type, today));
        Assert.Equal("live-tomorrow", await ActiveVersionOnAsync(type, today.AddDays(1)));

        // Replacing the not-yet-started version deletes it (the DELETE path on the real schema) and audits it.
        await using (var db = CreateDb())
            await new BusinessOperationsService(db).CreatePolicyVersionAsync(Request(type, "live-tomorrow-fix", today.AddDays(1), content), ActorId);

        rows = await VersionsAsync(type);
        Assert.Equal(new[] { "2026.1", "live-today", "live-tomorrow-fix" }, rows.Select(r => r.Version).ToArray());
        Assert.Equal(today.AddDays(1), rows[1].To);
        Assert.Equal("live-tomorrow-fix", await ActiveVersionOnAsync(type, today.AddDays(1)));

        await using (var db = CreateDb())
        {
            var actions = await db.AuditLogs.AsNoTracking()
                .Where(a => a.EntityType == "PolicyVersion").Select(a => a.Action).ToListAsync();
            Assert.Contains(AuditActionConstants.Delete, actions);
        }
    }

    [Fact]
    public async Task ActivateScheduledVersion_MovesItToToday_AndClosesCurrentAtToday()
    {
        const string type = "rental_terms";
        var today = Today();

        long scheduledId;
        await using (var db = CreateDb())
            scheduledId = (await new BusinessOperationsService(db).CreatePolicyVersionAsync(
                Request(type, "live-scheduled", today.AddDays(5), """{"minimum_months":1,"billing_cycle":"monthly"}"""), ActorId)).Id;

        Assert.Equal("2026.1", await ActiveVersionOnAsync(type, today));

        await using (var db = CreateDb())
            await new BusinessOperationsService(db).ActivatePolicyVersionAsync(scheduledId, ActorId);

        var rows = await VersionsAsync(type);
        Assert.Equal(2, rows.Count);
        Assert.Equal(("2026.1", new DateOnly(2026, 1, 1), (DateOnly?)today), rows[0]);
        Assert.Equal(("live-scheduled", today, (DateOnly?)null), rows[1]);
        Assert.Equal("live-scheduled", await ActiveVersionOnAsync(type, today));
        Assert.Equal("2026.1", await ActiveVersionOnAsync(type, today.AddDays(-1)));
    }
}
