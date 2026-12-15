namespace SelfStorageSystem.Contracts.Customer.Rentals;

/// <summary>
/// Read-only, privacy-sanitized 3x4 illustrative facility diagram data for locating a customer's own rented unit.
/// Displays unit codes for the facility's canonical listed units without exposing other tenants, rental statuses,
/// PINs, maintenance notes, or management-only metadata.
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
    public string? UnitTypeCode { get; set; }
    public int RowIndex { get; set; }
    public int ColIndex { get; set; }
    public bool IsCustomerUnit { get; set; }
}
