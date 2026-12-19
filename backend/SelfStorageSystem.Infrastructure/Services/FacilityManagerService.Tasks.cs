using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using SelfStorageSystem.Application.Interfaces;
using SelfStorageSystem.Contracts.Manager;
using SelfStorageSystem.Domain.Common;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Domain.Errors;
using SelfStorageSystem.Domain.Exceptions;

namespace SelfStorageSystem.Infrastructure.Services;

public partial class FacilityManagerService : IFacilityManagerService
{
    public async Task<IReadOnlyList<ManagerFacilityStaffDto>> GetFacilityStaffAsync(
        long facilityId,
        long currentUserId,
        bool isSystemAdmin,
        CancellationToken cancellationToken = default)
    {
        await EnsureFacilityAccessAsync(facilityId, currentUserId, isSystemAdmin, cancellationToken);

        var now = DateTimeOffset.UtcNow;
        var staff = await _dbContext.StaffFacilityAssignments
            .AsNoTracking()
            .Include(sfa => sfa.Employee)
                .ThenInclude(ep => ep.User)
            .Where(sfa => sfa.FacilityId == facilityId
                && sfa.StartsAt <= now && sfa.Employee.User.Status == "active"
                && (sfa.EndsAt == null || sfa.EndsAt > now)
                && sfa.AssignmentRole != RoleConstants.FacilityManager
                && sfa.AssignmentRole != "facility_manager"
                && sfa.Employee.UserId != currentUserId
                && !_dbContext.UserRoles.Any(ur => ur.UserId == sfa.Employee.UserId && (ur.Role.Code == RoleConstants.FacilityManager || ur.Role.Code == RoleConstants.SystemAdministrator)))
            .OrderBy(sfa => sfa.Employee.FullName)
            .Select(sfa => new ManagerFacilityStaffDto
            {
                EmployeeId = sfa.EmployeeId,
                EmployeeCode = sfa.Employee.EmployeeCode,
                FullName = sfa.Employee.FullName,
                AssignmentRole = sfa.AssignmentRole,
                EmploymentStatus = sfa.Employee.EmploymentStatus,
                Email = sfa.Employee.User.Email,
                PhoneNumber = sfa.Employee.User.PhoneNumber
            })
            .ToListAsync(cancellationToken);

        return staff;
    }


    public async Task<ManagerStaffTaskDto> CreateStaffTaskAsync(
        long facilityId,
        ManagerCreateStaffTaskRequest request,
        long currentUserId,
        bool isSystemAdmin,
        CancellationToken cancellationToken = default)
    {
        await EnsureFacilityAccessAsync(facilityId, currentUserId, isSystemAdmin, cancellationToken);

        var taskType = request.TaskType.Trim().ToLowerInvariant();
        var maintenance = taskType == StaffTaskTypeConstants.Maintenance &&
            !request.TicketId.HasValue && !request.MaintenanceWorkOrderId.HasValue;
        var internalOnly = request.InternalOnly || maintenance;
        string? location = null;
        if (maintenance)
        {
            location = request.MaintenanceLocation?.Trim();
            if (request.MaintenanceUnitId.HasValue == !string.IsNullOrEmpty(location) ||
                location?.Length > 255 || request.Title.Trim().Length > 255 || request.DueAt == null ||
                request.MaintenanceCategory is not ("door" or "lock" or "electrical" or "cooling" or "plumbing" or "fire_safety" or "other") ||
                request.MaintenanceDescription?.Trim().Length is null or < 10 or > 500)
                throw AppException.FromError(ManagerErrors.InvalidMaintenanceTask);
        }
        if (internalOnly)
        {
            if (taskType is not (StaffTaskTypeConstants.Maintenance or StaffTaskTypeConstants.Other) ||
                request.TicketId != null || request.MaintenanceWorkOrderId != null ||
                string.IsNullOrWhiteSpace(request.Title))
                throw AppException.FromError(ManagerErrors.InvalidTaskType);
            var current = DateTimeOffset.UtcNow;
            if (request.AssignedEmployeeId == null || !await _dbContext.StaffFacilityAssignments.AnyAsync(a =>
                a.FacilityId == facilityId && a.EmployeeId == request.AssignedEmployeeId &&
                a.AssignmentRole == StaffAssignmentRoles.FacilityStaff &&
                a.StartsAt <= current && (a.EndsAt == null || current < a.EndsAt) &&
                a.Employee.EmploymentStatus == "active" && a.Employee.User.Status == UserStatusConstants.Active, cancellationToken))
                throw AppException.FromError(ManagerErrors.StaffNotFound);
        }
        if (!StaffTaskTypeConstants.All.Contains(taskType))
        {
            throw AppException.FromError(ManagerErrors.InvalidTaskType);
        }

        EmployeeProfile? employee = null;
        if (request.AssignedEmployeeId.HasValue)
        {
            employee = await _dbContext.EmployeeProfiles
                .FirstOrDefaultAsync(ep => ep.UserId == request.AssignedEmployeeId.Value, cancellationToken);
            if (employee == null)
            {
                throw AppException.FromError(AdminErrors.EmployeeProfileNotFound);
            }
        }

        var status = !string.IsNullOrWhiteSpace(request.Status)
            ? request.Status.Trim().ToLowerInvariant()
            : StaffTaskStatusConstants.Todo;

        var progress = request.ProgressPercent ?? 0;
        if (status == StaffTaskStatusConstants.Done)
        {
            progress = 100;
        }

        var now = DateTimeOffset.UtcNow;
        if (request.TicketId.HasValue)
        {
            var existingTask = await _dbContext.StaffTasks
                .FirstOrDefaultAsync(t => t.TicketId == request.TicketId.Value, cancellationToken);
            if (existingTask != null)
            {
                existingTask.AssignedEmployeeId = request.AssignedEmployeeId;
                existingTask.TaskType = taskType;
                existingTask.Title = request.Title.Trim();
                existingTask.DueAt = request.DueAt;
                existingTask.Status = status;
                existingTask.ProgressPercent = progress;
                existingTask.UpdatedAt = now;
                await _dbContext.SaveChangesAsync(cancellationToken);
                return new ManagerStaffTaskDto
                {
                    Id = existingTask.Id,
                    FacilityId = existingTask.FacilityId,
                    AssignedEmployeeId = existingTask.AssignedEmployeeId,
                    AssignedEmployeeCode = employee?.EmployeeCode,
                    AssignedEmployeeName = employee?.FullName,
                    TicketId = existingTask.TicketId,
                    MaintenanceWorkOrderId = existingTask.MaintenanceWorkOrderId,
                    TaskType = existingTask.TaskType,
                    Title = existingTask.Title,
                    DueAt = existingTask.DueAt,
                    Status = existingTask.Status,
                    ProgressPercent = existingTask.ProgressPercent,
                    CreatedBy = existingTask.CreatedBy,
                    CreatedAt = existingTask.CreatedAt,
                    UpdatedAt = existingTask.UpdatedAt
                };
            }
        }
        // Share the builder's lock order. A soft delete keeps the FK valid, so the
        // active-unit lookup and the task insert must be one operation.
        var needsUnit = maintenance && request.MaintenanceUnitId.HasValue;
        await using var unitTransaction = needsUnit && _dbContext.Database.IsRelational()
            && _dbContext.Database.CurrentTransaction == null
            ? await _dbContext.Database.BeginTransactionAsync(cancellationToken) : null;
        if (needsUnit)
        {
            await WarehouseLayout.LockFacilityAsync(_dbContext, facilityId, cancellationToken);
            location = await _dbContext.StorageUnits.Where(u => u.Id == request.MaintenanceUnitId && u.FacilityId == facilityId)
                .Select(u => u.UnitCode).SingleOrDefaultAsync(cancellationToken)
                ?? throw AppException.FromError(ManagerErrors.InvalidMaintenanceTask);
        }
        var task = new StaffTask
        {
            FacilityId = facilityId,
            AssignedEmployeeId = request.AssignedEmployeeId,
            TicketId = request.TicketId,
            MaintenanceWorkOrderId = request.MaintenanceWorkOrderId,
            MaintenanceUnitId = maintenance ? request.MaintenanceUnitId : null,
            MaintenanceLocation = location,
            MaintenanceCategory = maintenance ? request.MaintenanceCategory : null,
            MaintenanceDescription = maintenance ? request.MaintenanceDescription!.Trim() : null,
            TaskType = taskType,
            Title = request.Title.Trim(),
            DueAt = request.DueAt,
            Status = status,
            ProgressPercent = progress,
            CreatedBy = currentUserId,
            CreatedAt = now,
            UpdatedAt = now
        };

        // Đồng bộ tạo SupportTicket để hiển thị trên API GET /api/staff/tickets của Staff
        if (!internalOnly && !request.TicketId.HasValue)
        {
            var isCurrentUserCustomer = await _dbContext.CustomerProfiles
                .AnyAsync(c => c.UserId == currentUserId, cancellationToken);
            long ticketCustomerId;
            if (isCurrentUserCustomer)
            {
                ticketCustomerId = currentUserId;
            }
            else
            {
                var customerId = await _dbContext.RentalAgreements
                    .Where(a => a.FacilityId == facilityId)
                    .Select(a => (long?)a.CustomerId)
                    .FirstOrDefaultAsync(cancellationToken)
                    ?? await _dbContext.Reservations
                        .Where(r => r.FacilityId == facilityId)
                        .Select(r => (long?)r.CustomerId)
                        .FirstOrDefaultAsync(cancellationToken)
                    ?? await _dbContext.CustomerProfiles
                        .Select(c => (long?)c.UserId)
                        .FirstOrDefaultAsync(cancellationToken);
                if (customerId.HasValue)
                {
                    ticketCustomerId = customerId.Value;
                }
                else
                {
                    var managerProfile = new CustomerProfile
                    {
                        UserId = currentUserId,
                        FullName = "Quản lý cơ sở",
                        CreatedAt = now,
                        UpdatedAt = now
                    };
                    _dbContext.CustomerProfiles.Add(managerProfile);
                    await _dbContext.SaveChangesAsync(cancellationToken);
                    ticketCustomerId = currentUserId;
                }
            }
            var syncTicket = new SupportTicket
            {
                TicketNo = TicketConstants.GenerateTicketNo(),
                FacilityId = facilityId,
                CustomerId = ticketCustomerId,
                Category = taskType,
                Priority = TicketPriorityConstants.Normal,
                Subject = request.Title.Trim(),
                Description = $"Nhiệm vụ điều phối từ Quản lý cơ sở: {request.Title.Trim()}",
                Status = TicketStatusConstants.Open,
                CreatedAt = now,
                UpdatedAt = now
            };
            _dbContext.SupportTickets.Add(syncTicket);
            await _dbContext.SaveChangesAsync(cancellationToken);
            task.TicketId = syncTicket.Id;

            if (request.AssignedEmployeeId.HasValue)
            {
                _dbContext.TicketAssignments.Add(new TicketAssignment
                {
                    TicketId = syncTicket.Id,
                    EmployeeId = request.AssignedEmployeeId.Value,
                    AssignedBy = currentUserId,
                    AssignedAt = now
                });
            }
        }

        _dbContext.StaffTasks.Add(task);
        await _dbContext.SaveChangesAsync(cancellationToken);
        if (unitTransaction != null) await unitTransaction.CommitAsync(cancellationToken);

        return new ManagerStaffTaskDto
        {
            Id = task.Id,
            FacilityId = task.FacilityId,
            AssignedEmployeeId = task.AssignedEmployeeId,
            AssignedEmployeeCode = employee?.EmployeeCode,
            AssignedEmployeeName = employee?.FullName,
            TicketId = task.TicketId,
            MaintenanceWorkOrderId = task.MaintenanceWorkOrderId,
            TaskType = task.TaskType,
            Title = task.Title,
            MaintenanceUnitId = task.MaintenanceUnitId,
            MaintenanceLocation = task.MaintenanceLocation,
            MaintenanceCategory = task.MaintenanceCategory,
            MaintenanceDescription = task.MaintenanceDescription,
            DueAt = task.DueAt,
            Status = task.Status,
            ProgressPercent = task.ProgressPercent,
            CreatedBy = task.CreatedBy,
            CreatedAt = task.CreatedAt,
            UpdatedAt = task.UpdatedAt
        };
    }
    public async Task CancelStaffTaskAsync(long facilityId, long taskId, CancelStaffTaskRequest request,
        long currentUserId, bool isSystemAdmin, CancellationToken cancellationToken = default)
    {
        await EnsureFacilityAccessAsync(facilityId, currentUserId, isSystemAdmin, cancellationToken);
        var reason = request.Reason?.Trim();
        if (string.IsNullOrEmpty(reason) || reason.Length > 500)
            throw AppException.FromError(Error.Validation("Manager.InvalidCancellationReason", "Provide a reason of 1–500 characters."));
        var task = await _dbContext.StaffTasks.SingleOrDefaultAsync(
            t => t.Id == taskId && t.FacilityId == facilityId, cancellationToken)
            ?? throw AppException.FromError(Error.NotFound("Manager.TaskNotFound", "Task not found."));
        var conflict = Error.Conflict("Manager.TaskNotCancellable", "Task cannot be cancelled. Refresh the board.");
        if (!task.CanCancel()) throw AppException.FromError(conflict);
        var previous = task.Status;
        task.Status = StaffTaskStatusConstants.Cancelled;
        task.UpdatedAt = DateTimeOffset.UtcNow;
        _dbContext.AuditLogs.Add(new AuditLog
        {
            ActorUserId = currentUserId, ActorRole = isSystemAdmin ? "admin" : "manager",
            EntitySchema = "core", EntityType = "staff_task", EntityId = task.Id.ToString(),
            Action = "staff_task_cancelled", OccurredAt = task.UpdatedAt,
            OldValues = JsonSerializer.Serialize(new { status = previous }),
            NewValues = JsonSerializer.Serialize(new { status = task.Status, facilityId, reason })
        });
        try
        {
            await _dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw AppException.FromError(conflict);
        }
        if (_realtimeNotifier != null && task.AssignedEmployeeId is long staffId)
        {
            try
            {
                await _realtimeNotifier.SendTaskAssignmentAsync(staffId, new { taskId, facilityId, status = task.Status });
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Could not notify staff of cancelled task {TaskId}", taskId);
            }
        }
    }
}
