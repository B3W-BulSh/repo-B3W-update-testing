using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Logging.Abstractions;
using SelfStorageSystem.Contracts.Manager;
using SelfStorageSystem.Domain.Exceptions;
using SelfStorageSystem.Infrastructure.Persistence;
using SelfStorageSystem.Infrastructure.Services;

namespace SelfStorageSystem.Tests;

[Trait("Category", "LiveSql")]
public class WarehouseArchiveLiveSqlTests(SqlServerCleanInstallFixture fixture)
    : IClassFixture<SqlServerCleanInstallFixture>
{
    private SelfStorageDbContext Open(params IInterceptor[] interceptors) =>
        new(new DbContextOptionsBuilder<SelfStorageDbContext>().UseSqlServer(fixture.ConnectionString)
            .AddInterceptors(interceptors).Options);

    private static Task Assign(SelfStorageDbContext db, long unitId) =>
        new FacilityManagerService(db, NullLogger<FacilityManagerService>.Instance).CreateStaffTaskAsync(
            1, new ManagerCreateStaffTaskRequest
            {
                TaskType = "maintenance", Title = "Check door", AssignedEmployeeId = 3,
                MaintenanceUnitId = unitId, MaintenanceCategory = "door",
                MaintenanceDescription = "Check the door hinges", DueAt = DateTimeOffset.UtcNow.AddDays(1)
            }, 4, false);

    [Fact]
    public async Task AssignmentAndArchiveCannotBothSucceed()
    {
        await using var db = Open();
        var plans = new WarehousePlanService(db);
        var plan = await plans.ReadAsync(1, true, default);
        var ids = plan.Published.SelectMany(z => z).Where(u => u?.CanArchive == true).Select(u => u!.Id).ToArray();
        var removed = await plans.ArchiveAsync(1, ids[0], plan.Revision, 4, default);
        await using var after = Open();
        await Assert.ThrowsAsync<AppValidationException>(() => Assign(after, ids[0]));

        // Exactly between validation and INSERT, try the actual archive on a second connection.
        var gate = new BeforeSave(async () =>
        {
            await using var competing = Open();
            await competing.Database.OpenConnectionAsync();
            await competing.Database.ExecuteSqlRawAsync("SET LOCK_TIMEOUT 500");
            var error = await Assert.ThrowsAsync<SqlException>(() =>
                new WarehousePlanService(competing).ArchiveAsync(1, ids[1], removed.Revision, 4, default));
            Assert.Equal(1222, error.Number);
        });
        await using var manager = Open(gate);
        await Assign(manager, ids[1]);
        Assert.True(gate.Checked);
        await Assert.ThrowsAsync<AppConflictException>(() =>
            plans.ArchiveAsync(1, ids[1], removed.Revision, 4, default));
        Assert.True(await db.StorageUnits.AnyAsync(u => u.Id == ids[1]));
        Assert.Single(await db.StaffTasks.Where(t => t.MaintenanceUnitId == ids[1]).ToListAsync());
    }

    [Fact]
    public async Task ManagerEditingUnitArchivedBeforeSaveGetsConflict()
    {
        await using var db = Open();
        var plans = new WarehousePlanService(db);
        var plan = await plans.ReadAsync(1, true, default);
        var unit = plan.Published.SelectMany(z => z).First(u => u?.CanArchive == true)!;
        var gate = new BeforeSave(() => plans.ArchiveAsync(1, unit.Id, plan.Revision, 4, default));
        await using var manager = Open(gate);
        var service = new FacilityManagerService(manager, NullLogger<FacilityManagerService>.Instance);
        var error = await Assert.ThrowsAsync<AppConflictException>(() => service.UpdateUnitAsync(
            unit.Id, new ManagerUpdateStorageUnitRequest { Notes = "Concurrent change" }, 4, false));
        Assert.True(gate.Checked);
        Assert.Equal("Manager.UnitChanged", error.Error.Code);
        Assert.IsType<DbUpdateConcurrencyException>(error.InnerException);
        var archived = await db.StorageUnits.IgnoreQueryFilters().AsNoTracking().SingleAsync(u => u.Id == unit.Id);
        Assert.NotNull(archived.ArchivedAt);
        Assert.NotEqual("Concurrent change", archived.Notes);
    }

    private sealed class BeforeSave(Func<Task> check) : SaveChangesInterceptor
    {
        public bool Checked { get; private set; }
        public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default)
        {
            await check();
            Checked = true;
            return result;
        }
    }
}
