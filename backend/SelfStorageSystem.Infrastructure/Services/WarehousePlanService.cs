using System.Data;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SelfStorageSystem.Application.Interfaces;
using SelfStorageSystem.Contracts.Operations;
using SelfStorageSystem.Domain.Common;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Domain.Errors;
using SelfStorageSystem.Domain.Exceptions;
using SelfStorageSystem.Infrastructure.Common;
using SelfStorageSystem.Infrastructure.Persistence;

namespace SelfStorageSystem.Infrastructure.Services;

// A private section holds immutable unit IDs by position and a separate type-only draft.
// Legacy zone geometry and current rentals are never rewritten.
internal record WarehouseLayout(long?[][] Published, long?[][]? Draft, Guid Version)
{
    internal const string Key = "GB3D-PLAN-V1";
    internal const int Capacity = 12;
    internal const int MaxZones = 2;
    internal const int MaxUnits = Capacity * MaxZones;

    // Both legacy creation and publishing take this lock inside their transaction.
    internal static async Task LockFacilityAsync(SelfStorageDbContext db, long facilityId, CancellationToken ct)
    {
        if (db.Database.IsSqlServer())
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"SELECT id FROM core.facilities WITH (UPDLOCK, HOLDLOCK) WHERE id = {facilityId}", ct);
    }

    internal static async Task<WarehouseLayout?> FindAsync(SelfStorageDbContext db, long id, CancellationToken ct)
    {
        var json = await db.FacilityAreas.AsNoTracking()
            .Where(a => a.FacilityId == id && a.Code == Key && a.AreaType == "section")
            .Select(a => a.MapMetadata).SingleOrDefaultAsync(ct);
        if (json is null) return null;
        try
        {
            var layout = JsonSerializer.Deserialize<WarehouseLayout>(json);
            if (layout?.Published is null ||
                layout.Published.Any(zone => zone is not { Length: Capacity }) ||
                layout.Draft?.Any(zone => zone is not { Length: Capacity }) == true)
                throw new JsonException();
            var ids = layout.Published.SelectMany(zone => zone).OfType<long>();
            if (ids.Distinct().Count() != ids.Count()) throw new JsonException();
            return layout;
        }
        catch (JsonException)
        {
            throw AppException.FromError(Error.Conflict("Layout.InvalidMetadata",
                "Dữ liệu mặt bằng không hợp lệ. Vui lòng liên hệ quản trị viên để kiểm tra."));
        }
    }

    internal Dictionary<long, int> Positions() => Published.SelectMany(z => z)
        .Select((id, slot) => (id, slot)).Where(x => x.id.HasValue).ToDictionary(x => x.id!.Value, x => x.slot);
}

public sealed class WarehousePlanService(SelfStorageDbContext db) : IWarehousePlanService
{
    public Task<List<WarehouseFacility>> FacilitiesAsync(long? staffId, CancellationToken ct)
    {
        var now = DateTimeOffset.UtcNow;
        return db.Facilities.Where(f => staffId == null || f.StaffFacilityAssignments.Any(a =>
            a.EmployeeId == staffId && a.StartsAt <= now && (a.EndsAt == null || a.EndsAt > now)))
            .OrderBy(f => f.Name).Select(f => new WarehouseFacility(f.Id, f.Name)).ToListAsync(ct);
    }

    public async Task<WarehousePlan> ReadAsync(long facilityId, bool editor, CancellationToken ct)
    {
        var facility = await db.Facilities.AsNoTracking().SingleOrDefaultAsync(f => f.Id == facilityId, ct)
            ?? throw AppException.FromError(ManagerErrors.FacilityNotFound);
        var layout = await WarehouseLayout.FindAsync(db, facilityId, ct);
        var inventory = await db.StorageUnits.AsNoTracking().Where(u => u.FacilityId == facilityId)
            .Select(u => new WarehouseUnit(u.Id, u.UnitCode, u.UnitTypeId, u.PhysicalStatus, u.IsListed)).ToListAsync(ct);
        var byId = inventory.ToDictionary(u => u.Id);
        var zones = layout?.Published.Select(zone => zone.Select(id => id.HasValue
            ? byId.GetValueOrDefault(id.Value) : null).ToArray()).ToList() ?? [];
        var known = layout?.Positions() ?? [];
        foreach (var group in inventory.Where(u => !known.ContainsKey(u.Id))
                     .OrderBy(u => u.Code, StringComparer.Ordinal).ThenBy(u => u.Id).Chunk(WarehouseLayout.Capacity))
        {
            var zone = new WarehouseUnit?[WarehouseLayout.Capacity];
            group.CopyTo(zone, 0);
            zones.Add(zone);
        }

        if (zones.Count > WarehouseLayout.MaxZones)
            throw AppException.FromError(Error.Conflict("Layout.CapacityExceeded",
                $"Cơ sở có {inventory.Count} ô và cần {zones.Count} khu, vượt giới hạn {WarehouseLayout.MaxZones} khu ({WarehouseLayout.MaxUnits} ô). Vui lòng kiểm tra lại mặt bằng."));

        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(DateTimeOffset.UtcNow,
            TimeZoneHelper.ResolveTimeZone(facility.Timezone)).DateTime);
        var types = await db.UnitTypes.AsNoTracking().OrderBy(t => t.Code)
            .Select(t => new WarehouseType(t.Id, t.Code, t.Name, t.AreaM2 ?? t.LengthM * t.WidthM,
                db.FacilityRates.Where(r => r.FacilityId == facilityId && r.UnitTypeId == t.Id &&
                    r.ValidFrom <= today && (r.ValidTo == null || r.ValidTo > today))
                    .OrderByDescending(r => r.ValidFrom).ThenByDescending(r => r.Id)
                    .Select(r => (decimal?)r.MonthlyRate).FirstOrDefault(), t.IsActive && t.IsBookable))
            .ToArrayAsync(ct);
        var revision = Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(new
        {
            facilityId, layout?.Version, types, units = inventory.OrderBy(u => u.Id).Select(u => new { u.Id, u.TypeId, u.Code })
        })));
        return new(revision, zones.ToArray(), editor ? layout?.Draft : null, types, today, layout?.Version);
    }

    public async Task<WarehousePlan> SaveAsync(long facilityId, WarehouseEdit edit, long actor, bool publish, CancellationToken ct)
    {
        if (edit.Zones is { Length: > WarehouseLayout.MaxZones })
            throw Invalid($"Mỗi cơ sở có tối đa {WarehouseLayout.MaxZones} khu, kể cả khu nháp.");

        await using var transaction = db.Database.IsRelational()
            ? await db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct) : null;
        await WarehouseLayout.LockFacilityAsync(db, facilityId, ct);

        var plan = await ReadAsync(facilityId, true, ct);
        if (edit.Revision != plan.Revision)
            throw AppException.FromError(Error.Conflict("Layout.Stale", "Dữ liệu đã thay đổi. Vui lòng tải lại mặt bằng."));
        if (edit.DiscardDraft)
        {
            if (publish || edit.Zones is not { Length: 0 })
                throw Invalid("Không thể vừa xóa bản nháp vừa gửi mặt bằng.");
            var area = await db.FacilityAreas.SingleOrDefaultAsync(a => a.FacilityId == facilityId && a.Code == WarehouseLayout.Key, ct);
            var layout = await WarehouseLayout.FindAsync(db, facilityId, ct);
            if (area != null && layout?.Draft != null)
            {
                area.MapMetadata = JsonSerializer.Serialize(layout with { Draft = null, Version = Guid.NewGuid() });
                await db.SaveChangesAsync(ct);
            }
            var cleared = await ReadAsync(facilityId, true, ct);
            if (transaction != null) await transaction.CommitAsync(ct);
            return cleared;
        }
        if (edit.Zones == null || edit.Zones.Length < Math.Max(1, plan.Published.Length) ||
            edit.Zones.Any(zone => zone == null || zone.Length != WarehouseLayout.Capacity))
            throw Invalid("Mỗi khu phải có đúng 12 vị trí và không được xóa khu đã xuất bản.");

        var stored = await WarehouseLayout.FindAsync(db, facilityId, ct);
        var live = plan.Published.Select(z => z.Select(u => u?.Id).ToArray()).ToList();
        if (stored?.Positions().Keys.Except(live.SelectMany(z => z).OfType<long>()).Any() == true)
            throw AppException.FromError(Error.Conflict("Layout.MissingUnit", "Không tìm thấy ô đã xuất bản tại cơ sở. Vui lòng kiểm tra lại mặt bằng."));

        var types = plan.Types.ToDictionary(t => t.Id);
        var additions = new List<(int Zone, int Slot, StorageUnit Unit)>();
        var now = DateTimeOffset.UtcNow;
        for (int z = 0; z < edit.Zones.Length; z++)
        {
            if (publish && edit.Zones[z].All(t => t == null))
                throw Invalid("Mỗi khu xuất bản phải có ít nhất một ô kho.");
            for (int i = 0; i < WarehouseLayout.Capacity; i++)
            {
                var typeId = edit.Zones[z][i];
                var existing = plan.Published.ElementAtOrDefault(z)?[i];
                if (existing != null)
                {
                    if (typeId != existing.TypeId) throw Invalid("Không thể thay đổi ô kho đã xuất bản.");
                    continue;
                }
                if (!typeId.HasValue) continue;
                if (!types.TryGetValue(typeId.Value, out var type) || !type.Bookable)
                    throw Invalid("Loại kho không còn được phép cho thuê.");
                if (!publish) continue;
                if (type.Rate is not > 0) throw Invalid($"Chưa có giá hiệu lực cho {type.Name}.");
                additions.Add((z, i, new StorageUnit
                {
                    FacilityId = facilityId, UnitTypeId = type.Id, ZoneLabel = $"Z{z + 1:D2}",
                    UnitCode = $"GB{facilityId}-Z{z + 1:D2}-{i + 1:D2}", GridRow = i / 4, GridCol = i % 4,
                    PhysicalStatus = StorageUnitStatusConstants.Available, IsListed = true,
                    CreatedAt = now, UpdatedAt = now
                }));
            }
        }

        if (publish)
        {
            if (additions.Count == 0) throw Invalid("Chưa có ô mới để xuất bản.");
            var codes = additions.Select(a => a.Unit.UnitCode).ToArray();
            if (await db.StorageUnits.AnyAsync(u => u.FacilityId == facilityId && codes.Contains(u.UnitCode), ct))
                throw Invalid("Mã ô kho đã tồn tại tại cơ sở.");
            db.StorageUnits.AddRange(additions.Select(a => a.Unit));
            await db.SaveChangesAsync(ct);
            while (live.Count < edit.Zones.Length) live.Add(new long?[WarehouseLayout.Capacity]);
            foreach (var (zone, slot, unit) in additions) live[zone][slot] = unit.Id;
            db.AuditLogs.Add(new AuditLog
            {
                ActorUserId = actor, ActorRole = RoleConstants.BusinessOperationsManager,
                EntitySchema = "core", EntityType = "facilities", EntityId = facilityId.ToString(),
                Action = "warehouse.publish", OccurredAt = now,
                NewValues = JsonSerializer.Serialize(additions.Select(a => new { a.Zone, a.Slot, a.Unit.Id, a.Unit.UnitCode, a.Unit.UnitTypeId }))
            });
        }

        var section = await db.FacilityAreas.SingleOrDefaultAsync(a => a.FacilityId == facilityId && a.Code == WarehouseLayout.Key, ct);
        if (section == null)
        {
            section = new FacilityArea { FacilityId = facilityId, AreaType = "section", Name = "GoBox 3D",
                Code = WarehouseLayout.Key, IsActive = false };
            db.FacilityAreas.Add(section);
        }
        else if (section.AreaType != "section" || stored == null)
            throw Invalid("Mã cấu hình mặt bằng đã được sử dụng.");
        section.MapMetadata = JsonSerializer.Serialize(new WarehouseLayout(publish ? live.ToArray() : stored?.Published ?? [], publish ? null : edit.Zones, Guid.NewGuid()));
        await db.SaveChangesAsync(ct);
        var updated = await ReadAsync(facilityId, true, ct);
        if (transaction != null) await transaction.CommitAsync(ct);
        return updated;
    }

    private static Exception Invalid(string message) => AppException.FromError(Error.Validation("Layout.Invalid", message));
}
