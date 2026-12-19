namespace SelfStorageSystem.Contracts.Operations;

public record WarehouseEdit(string Revision, long?[][] Zones, bool DiscardDraft = false);
public record WarehouseType(long Id, string Code, string Name, decimal AreaM2, decimal? Rate, bool Bookable);
public record WarehouseUnit(long Id, string Code, long TypeId, string Status, bool IsListed, bool CanArchive = false);
public record WarehouseArchive(string Revision);
public record WarehousePlan(string Revision, WarehouseUnit?[][] Published, long?[][]? Draft, WarehouseType[] Types, DateOnly Today, Guid? LayoutVersion);
public record WarehouseFacility(long Id, string Name);
