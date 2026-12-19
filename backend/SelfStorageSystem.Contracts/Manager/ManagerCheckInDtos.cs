using SelfStorageSystem.Contracts.Staff;

namespace SelfStorageSystem.Contracts.Manager;

public sealed record ManagerCheckInReservationDto(
    long ReservationId,
    string ReservationCode,
    long CustomerId,
    string CustomerName,
    string? CustomerPhone,
    string? CustomerEmail,
    long FacilityId,
    string FacilityCode,
    long UnitTypeId,
    string UnitTypeName,
    long? AssignedUnitId,
    string? AssignedUnitCode,
    DateOnly StartDate,
    DateOnly EndDate,
    string Status,
    decimal QuotedTotal,
    decimal DepositSnapshot,
    DateTimeOffset CreatedAt,
    long? AssignedStaffId,
    string? AssignedStaffName,
    DateTimeOffset? AssignedAt,
    string[] GoodsCategories,
    string? GoodsDescription,
    List<BackupStorageUnitDto> AvailableBackupUnits,
    string? ExpectedArrivalTime = null,
    DateTimeOffset? AppointmentStartsAt = null
);

public sealed record ManagerAssignCheckInStaffRequest(
    long? StaffUserId,
    string? Note = null
);

public sealed record ManagerAssignCheckInStaffResponse(
    long ReservationId,
    string ReservationCode,
    long? AssignedStaffId,
    string? AssignedStaffName,
    DateTimeOffset? AssignedAt
);

public sealed record ManagerAssignReservationUnitRequest(
    long StorageUnitId,
    string? Reason = null
);

public sealed record ManagerAssignReservationUnitResponse(
    long ReservationId,
    string ReservationCode,
    long? OldUnitId,
    string? OldUnitCode,
    long NewUnitId,
    string NewUnitCode,
    string UnitStatus,
    bool CustomerNotifiedByEmail
);

public sealed record ManagerRescheduleCheckInRequest(
    DateTimeOffset StartsAt,
    string? Reason = null
);

public sealed record ManagerRescheduleCheckInResponse(
    long ReservationId,
    string ReservationCode,
    long AppointmentId,
    DateTimeOffset StartsAt,
    DateTimeOffset EndsAt,
    string? ExpectedArrivalTime,
    bool CustomerNotifiedByEmail
);
