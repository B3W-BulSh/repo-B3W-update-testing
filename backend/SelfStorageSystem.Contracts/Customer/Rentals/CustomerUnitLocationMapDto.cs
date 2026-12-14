namespace SelfStorageSystem.Contracts.Customer.Rentals;

/// <summary>
/// Read-only, privacy-sanitized facility diagram data for locating a customer's own rented unit.
/// Uses saved <c>unit_map_positions</c> coordinates for the assigned unit's area when available,
/// falling back to the 3x4 illustrative facility diagram when no position data exists.
/// Displays unit codes without exposing other tenants, rental statuses, PINs, or management metadata.
/// </summary>
public sealed class CustomerUnitLocationMapDto
{
    public long AgreementId { get; set; }
    public string AgreementNo { get; set; } = string.Empty;
    public long FacilityId { get; set; }
    public string FacilityName { get; set; } = string.Empty;
    public string FacilityAddress { get; set; } = string.Empty;
    public bool HasAssignedUnit { get; set; }
    public long? AssignedUnitId { get; set; }
    public string? AssignedUnitCode { get; set; }
    public string? FloorLabel { get; set; }
    public string? ZoneLabel { get; set; }
    public long? AssignedAreaId { get; set; }
    public string? AssignedAreaCode { get; set; }
    public string? AssignedAreaName { get; set; }
    public string? ParentAreaName { get; set; }
    public bool HasMapLayout { get; set; }
    public bool IsIllustrative { get; set; } = true;
    public int Rows { get; set; } = 3;
    public int Columns { get; set; } = 4;
    public int ExpectedUnitCount { get; set; } = 12;
    public int ActualUnitCount { get; set; }
    public string? LayoutIssueCode { get; set; }
    public List<CustomerUnitMapSlotDto> Units { get; set; } = new();
}

public sealed class CustomerUnitMapSlotDto
{
    public long UnitId { get; set; }
    public string UnitCode { get; set; } = string.Empty;
    public int RowIndex { get; set; }
    public int ColIndex { get; set; }
    public decimal? X { get; set; }
    public decimal? Y { get; set; }
    public decimal? Width { get; set; }
    public decimal? Height { get; set; }
    public decimal RotationDegrees { get; set; }
    public bool IsCustomerUnit { get; set; }
}
