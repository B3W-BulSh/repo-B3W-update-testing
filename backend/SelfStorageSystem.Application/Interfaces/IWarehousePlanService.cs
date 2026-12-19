using SelfStorageSystem.Contracts.Operations;

namespace SelfStorageSystem.Application.Interfaces;

public interface IWarehousePlanService
{
    Task<List<WarehouseFacility>> FacilitiesAsync(long? staffId, CancellationToken ct);
    Task<WarehousePlan> ReadAsync(long facilityId, bool editor, CancellationToken ct);
    Task<WarehousePlan> ArchiveAsync(long facilityId, long unitId, string revision, long actor, CancellationToken ct);
    Task<WarehousePlan> SaveAsync(long facilityId, WarehouseEdit edit, long actor, bool publish, CancellationToken ct);
}
