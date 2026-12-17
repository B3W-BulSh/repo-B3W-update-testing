using System.ComponentModel.DataAnnotations;

namespace SelfStorageSystem.Contracts.Manager;

public class ManagerCreateStaffTaskRequest
{
    public bool InternalOnly { get; set; }
    public long? AssignedEmployeeId { get; set; }
    public long? TicketId { get; set; }
    public long? MaintenanceWorkOrderId { get; set; }

    public long? MaintenanceUnitId { get; set; }
    public string? MaintenanceLocation { get; set; }
    public string? MaintenanceCategory { get; set; }
    public string? MaintenanceDescription { get; set; }

    [Required]
    public string TaskType { get; set; } = string.Empty; // check_in, check_out, inspection, maintenance, support, other

    [Required]
    public string Title { get; set; } = string.Empty;

    public DateTimeOffset? DueAt { get; set; }

    public string? Status { get; set; }

    public short? ProgressPercent { get; set; }
}

public class ManagerStaffTaskDto
{
    public long Id { get; set; }
    public long FacilityId { get; set; }
    public long? AssignedEmployeeId { get; set; }
    public string? AssignedEmployeeCode { get; set; }
    public string? AssignedEmployeeName { get; set; }
    public long? TicketId { get; set; }
    public long? MaintenanceWorkOrderId { get; set; }
    public long? MaintenanceUnitId { get; set; }
    public string? MaintenanceLocation { get; set; }
    public string? MaintenanceCategory { get; set; }
    public string? MaintenanceDescription { get; set; }
    public string TaskType { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public DateTimeOffset? DueAt { get; set; }
    public string Status { get; set; } = string.Empty;
    public short ProgressPercent { get; set; }
    public long CreatedBy { get; set; }
    public DateTimeOffset CreatedAt { get; set; }
    public DateTimeOffset UpdatedAt { get; set; }
}


public class ManagerFacilityStaffDto
{
    public long EmployeeId { get; set; }
    public string EmployeeCode { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public string AssignmentRole { get; set; } = string.Empty;
    public string EmploymentStatus { get; set; } = string.Empty;
    public string? Email { get; set; }
    public string? PhoneNumber { get; set; }
}

public record CancelStaffTaskRequest([Required, MaxLength(500)] string Reason);
