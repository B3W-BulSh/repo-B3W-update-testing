using Microsoft.EntityFrameworkCore;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Domain.Exceptions;
using SelfStorageSystem.Infrastructure.Persistence;
using SelfStorageSystem.Infrastructure.Services;

namespace SelfStorageSystem.Tests;

public class WarehousePlanTests
{
    [Theory]
    [InlineData("cancelled reservation")]
    [InlineData("ended rental")]
    [InlineData("inspection")]
    [InlineData("transfer out")]
    [InlineData("transfer in")]
    [InlineData("ticket")]
    [InlineData("work order")]
    public async Task AvailableUnitWithOneHistoricalReferenceCannotBeArchived(string source)
    {
        await using var db = new SelfStorageDbContext(new DbContextOptionsBuilder<SelfStorageDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.Facilities.Add(new Facility { Id = 1, Code = "F", Name = "Test", AddressLine = "1", City = "HN",
            Status = "active", Timezone = "Asia/Ho_Chi_Minh" });
        db.UnitTypes.Add(new UnitType { Id = 1, Name = "Small", Code = "STD-S", IsActive = true, IsBookable = true });
        db.StorageUnits.Add(new StorageUnit { Id = 1, FacilityId = 1, UnitTypeId = 1, UnitCode = "A1",
            PhysicalStatus = StorageUnitStatusConstants.Available, IsListed = true });
        await db.SaveChangesAsync();
        var service = new WarehousePlanService(db);
        var before = await service.ReadAsync(1, true, default);
        Assert.True(before.Published[0][0]!.CanArchive);

        // No status history or other reference may mask a missing predicate in Unused().
        object reference = source switch
        {
            "cancelled reservation" => new UnitAllocation { StorageUnitId = 1, ReservationId = 2,
                AllocationKind = AllocationKindConstants.Reservation, Status = AllocationStatusConstants.Cancelled, EndedAt = DateTimeOffset.UtcNow },
            "ended rental" => new UnitAllocation { StorageUnitId = 1, AgreementId = 2,
                AllocationKind = AllocationKindConstants.Rental, Status = AllocationStatusConstants.Completed, EndedAt = DateTimeOffset.UtcNow },
            "inspection" => new Inspection { StorageUnitId = 1, FacilityId = 1, InspectionType = "check_out", Status = "completed" },
            "transfer out" => new UnitTransferRequest { FromUnitId = 1, ToUnitId = 2, Reason = "Move", Status = "completed" },
            "transfer in" => new UnitTransferRequest { FromUnitId = 2, ToUnitId = 1, Reason = "Move", Status = "completed" },
            "ticket" => new SupportTicket { StorageUnitId = 1, FacilityId = 1, TicketNo = "T1", Category = "other",
                Subject = "Door", Description = "Check door", Priority = "normal", Status = "closed" },
            "work order" => new MaintenanceWorkOrder { StorageUnitId = 1, FacilityId = 1, WorkOrderNo = "W1",
                Title = "Door", Description = "Check door", Priority = "normal", Status = "completed" },
            _ => throw new ArgumentOutOfRangeException(nameof(source))
        };
        db.Add(reference);
        await db.SaveChangesAsync();
        var current = await service.ReadAsync(1, true, default);
        Assert.False(current.Published[0][0]!.CanArchive);
        var error = await Assert.ThrowsAsync<AppConflictException>(() =>
            service.ArchiveAsync(1, 1, current.Revision, 10, default));
        Assert.Equal("Layout.UnitInUse", error.Error.Code);
        Assert.Null((await db.StorageUnits.IgnoreQueryFilters().SingleAsync()).ArchivedAt);
        Assert.Empty(db.AuditLogs);
    }

    [Fact]
    public async Task ArchiveChecksHistoryAndRevisionAndPreservesOtherSlotsAndDraft()
    {
        await using var db = new SelfStorageDbContext(new DbContextOptionsBuilder<SelfStorageDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.Facilities.Add(new Facility { Id = 1, Code = "F", Name = "Test", AddressLine = "1", City = "HN",
            Status = "active", Timezone = "Asia/Ho_Chi_Minh" });
        db.UnitTypes.Add(new UnitType { Id = 1, Name = "Small", Code = "STD-S", IsActive = true, IsBookable = true });
        await db.SaveChangesAsync();
        var service = new WarehousePlanService(db);
        db.FacilityRates.Add(new FacilityRate { FacilityId = 1, UnitTypeId = 1, MonthlyRate = 100,
            ValidFrom = new DateOnly(2020, 1, 1) });
        await db.SaveChangesAsync();
        var row = new long?[12];
        row[0] = row[1] = 1;
        var current = await service.ReadAsync(1, true, default);
        var live = await service.SaveAsync(1, new(current.Revision, [row]), 10, true, default);
        var first = live.Published[0][0]!;
        var second = live.Published[0][1]!;
        row[2] = 1;
        var saved = await service.SaveAsync(1, new(live.Revision, [row]), 10, false, default);
        await Assert.ThrowsAsync<AppConflictException>(() => service.ArchiveAsync(1, first.Id, live.Revision, 10, default));
        db.UnitStatusHistories.Add(new UnitStatusHistory { StorageUnitId = second.Id, OldStatus = "maintenance", NewStatus = "available" });
        await db.SaveChangesAsync();
        await Assert.ThrowsAsync<AppConflictException>(() => service.ArchiveAsync(1, second.Id, saved.Revision, 10, default));
        var removed = await service.ArchiveAsync(1, first.Id, saved.Revision, 10, default);
        Assert.Null(removed.Published[0][0]);
        Assert.Null(removed.Draft![0][0]);
        Assert.Equal(1L, removed.Draft[0][2]);
        Assert.Equal(second.Id, removed.Published[0][1]!.Id);
        Assert.False(removed.Published[0][1]!.CanArchive);
        Assert.Single(db.StorageUnits);
        Assert.NotNull((await db.StorageUnits.IgnoreQueryFilters().SingleAsync(u => u.Id == first.Id)).ArchivedAt);
        Assert.Single(db.AuditLogs.Where(a => a.Action == "warehouse.archive"));
        var replacement = await service.SaveAsync(1, new(removed.Revision, [row]), 10, true, default);
        Assert.NotEqual(first.Id, replacement.Published[0][0]!.Id);
        Assert.Equal(first.Code, replacement.Published[0][0]!.Code);
    }

    [Fact]
    public async Task HiddenUnitsKeepLegacyAndPublishedSlotsAcrossDraftPublishAndRelist()
    {
        await using var db = new SelfStorageDbContext(new DbContextOptionsBuilder<SelfStorageDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.Facilities.Add(new Facility { Id = 1, Code = "F", Name = "Test", AddressLine = "1", City = "HN",
            Status = "active", Timezone = "Asia/Ho_Chi_Minh" });
        db.UnitTypes.Add(new UnitType { Id = 1, Name = "Small", Code = "STD-S", IsActive = true, IsBookable = true });
        await db.SaveChangesAsync();
        var service = new WarehousePlanService(db);
        db.FacilityRates.Add(new FacilityRate { FacilityId = 1, UnitTypeId = 1, MonthlyRate = 100,
            ValidFrom = new DateOnly(2020, 1, 1) });
        var units = Enumerable.Range(1, 12).Select(i => new StorageUnit
        {
            Id = i, FacilityId = 1, UnitTypeId = 1, UnitCode = $"L-{i:D2}",
            PhysicalStatus = "available", IsListed = i != 5
        }).ToArray();
        db.StorageUnits.AddRange(units);
        await db.SaveChangesAsync();

        var legacy = await service.ReadAsync(1, true, default);
        var first = Assert.Single(legacy.Published);
        Assert.Equal("L-05", first[4]!.Code);
        Assert.False(first[4]!.IsListed);
        Assert.Equal("L-12", first[11]!.Code);
        var existing = Enumerable.Repeat<long?>(1, 12).ToArray();
        var next = new long?[12];
        next[0] = 1;
        var live = await service.SaveAsync(1, new(legacy.Revision, [existing, next]), 10, true, default);
        units[4].IsListed = true;
        units[0].IsListed = false;
        await db.SaveChangesAsync();

        var staff = await service.ReadAsync(1, false, default);
        Assert.False(staff.Published[0][0]!.IsListed);
        Assert.True(staff.Published[0][4]!.IsListed);
        next[1] = 1;
        var draft = await service.SaveAsync(1, new(live.Revision, [existing, next]), 10, false, default);
        var expanded = await service.SaveAsync(1, new(draft.Revision, [existing, next]), 10, true, default);
        Assert.False(expanded.Published[0][0]!.IsListed);
        units[0].IsListed = true;
        await db.SaveChangesAsync();
        var restored = await service.ReadAsync(1, true, default);
        Assert.Equal(2, restored.Published.Length);
        Assert.Equal(units.Select(u => u.Id), restored.Published[0].Select(u => u!.Id));
        Assert.Equal(14, await db.StorageUnits.CountAsync());

        db.StorageUnits.Remove(units[0]);
        await db.SaveChangesAsync();
        var missing = await service.ReadAsync(1, true, default);
        var error = await Assert.ThrowsAsync<AppConflictException>(() =>
            service.SaveAsync(1, new(missing.Revision, [existing, next]), 10, false, default));
        Assert.Equal("Layout.MissingUnit", error.Error.Code);
    }

    [Fact]
    public async Task DraftIsPrivateAndPublishValidatesCurrentPricesPositionsAndRevision()
    {
        await using var db = new SelfStorageDbContext(new DbContextOptionsBuilder<SelfStorageDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.Facilities.Add(new Facility { Id = 1, Code = "F", Name = "Test", AddressLine = "1", City = "HN",
            Status = "active", Timezone = "Asia/Ho_Chi_Minh" });
        db.UnitTypes.Add(new UnitType { Id = 1, Name = "Small", Code = "STD-S", IsActive = true, IsBookable = true });
        await db.SaveChangesAsync();
        var service = new WarehousePlanService(db);
        var initial = await service.ReadAsync(1, true, default);
        var zone = new long?[12];
        zone[11] = 1;
        await Assert.ThrowsAsync<AppValidationException>(() =>
            service.SaveAsync(1, new(initial.Revision, [new long?[13]]), 10, false, default));
        var draft = await service.SaveAsync(1, new(initial.Revision, [zone]), 10, false, default);
        Assert.Empty(db.StorageUnits);
        Assert.Equal(1L, draft.Draft![0][11]);
        Assert.Null((await service.ReadAsync(1, false, default)).Draft);
        await Assert.ThrowsAsync<AppConflictException>(() =>
            service.SaveAsync(1, new(initial.Revision, [zone]), 10, true, default));
        await Assert.ThrowsAsync<AppValidationException>(() =>
            service.SaveAsync(1, new(draft.Revision, [zone]), 10, true, default));
        Assert.Empty(db.AuditLogs);
        db.FacilityRates.Add(new FacilityRate { FacilityId = 1, UnitTypeId = 1, MonthlyRate = 100,
            ValidFrom = new DateOnly(2020,1,1) });
        await db.SaveChangesAsync();
        var current = await service.ReadAsync(1, true, default);
        var live = await service.SaveAsync(1, new(current.Revision, [zone]), 10, true, default);
        Assert.Null(live.Draft);
        Assert.Equal("GB1-Z01-12", live.Published[0][11]!.Code);
        Assert.Equal(10, (await db.AuditLogs.SingleAsync()).ActorUserId);
        zone[0] = 1;
        var expanded = await service.SaveAsync(1, new(live.Revision, [zone]), 10, true, default);
        Assert.Equal(live.Published[0][11]!.Id, expanded.Published[0][11]!.Id);
        var pending = await service.SaveAsync(1, new(expanded.Revision, [zone, new long?[12]]), 10, false, default);
        await Assert.ThrowsAsync<AppConflictException>(() =>
            service.SaveAsync(1, new(expanded.Revision, [], true), 10, false, default));
        await Assert.ThrowsAsync<AppValidationException>(() =>
            service.SaveAsync(1, new(pending.Revision, [], true), 10, true, default));
        expanded = await service.SaveAsync(1, new(pending.Revision, [], true), 10, false, default);
        Assert.Null(expanded.Draft);
        Assert.Equal(live.Published[0][11]!.Id, expanded.Published[0][11]!.Id);
        Assert.Single(expanded.Published);
        zone[11] = null;
        await Assert.ThrowsAsync<AppValidationException>(() =>
            service.SaveAsync(1, new(expanded.Revision, [zone]), 10, true, default));
        zone[11] = 1;
        foreach (var publish in new[] { false, true })
            await Assert.ThrowsAsync<AppValidationException>(() =>
                service.SaveAsync(1, new(expanded.Revision, [zone, zone, zone]), 10, publish, default));
        Assert.Equal(2, await db.StorageUnits.CountAsync());
        var two = await service.SaveAsync(1, new(expanded.Revision, [zone, zone]), 10, true, default);
        Assert.Equal(2, two.Published.Length);
        var section = await db.FacilityAreas.SingleAsync(a => a.Code == "GB3D-PLAN-V1");
        foreach (var invalid in new[] { "{", "null", "{}", "{\"Published\":[null]}" })
        {
            section.MapMetadata = invalid;
            await db.SaveChangesAsync();
            await Assert.ThrowsAsync<AppConflictException>(() => service.ReadAsync(1, true, default));
        }
    }
}
