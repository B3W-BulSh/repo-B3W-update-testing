using Microsoft.EntityFrameworkCore;
using SelfStorageSystem.Contracts.Manager;
using SelfStorageSystem.Domain.Constants;

namespace SelfStorageSystem.Infrastructure.Services;

public partial class FacilityManagerService
{
    // Project operational records directly until they have linked board tasks (FR-5-09).
    private async Task<List<ManagerWorkItemDto>> ReadWorkAsync(long facilityId, TimeOnly closing, CancellationToken ct)
    {
        var zone = TimeSpan.FromHours(7);
        DateTimeOffset Deadline(DateTimeOffset created, DateOnly? appointment = null)
        {
            var day = DateOnly.FromDateTime(created.ToOffset(zone).DateTime);
            var due = new DateTimeOffset((appointment > day ? appointment.Value : day).ToDateTime(closing), zone);
            return due < created ? due.AddDays(1) : due;
        }

        var items = new List<ManagerWorkItemDto>();
        var arrivals = await _dbContext.Reservations.Where(r => r.FacilityId == facilityId &&
                r.Status == ReservationStatusConstants.Confirmed && r.AssignedStaffId == null)
            .Select(r => new { r.Id, r.ReservationCode, UnitCode = r.UnitAllocation == null ? null : r.UnitAllocation.StorageUnit.UnitCode, r.Customer.FullName, r.StartDate, r.ConfirmedAt, r.CreatedAt })
            .ToListAsync(ct);
        foreach (var r in arrivals)
            items.Add(new("reservation", r.Id, "check_in", string.Join(" · ", new[] { r.ReservationCode, r.UnitCode, r.FullName }.Where(v => !string.IsNullOrWhiteSpace(v))),
                Deadline(r.ConfirmedAt ?? r.CreatedAt, r.StartDate), "todo", null));

        var returns = await _dbContext.MoveOutRequests.Where(m => m.Agreement.FacilityId == facilityId &&
                m.Status != MoveOutStatusConstants.Cancelled && m.Status != MoveOutStatusConstants.Completed &&
                m.Status != MoveOutStatusConstants.SettlementPending)
            .Select(m => new { m.Id, m.Agreement.AgreementNo, m.RequestedMoveOutDate, m.CreatedAt, m.Status,
                Inspection = m.Agreement.Inspections.Where(i => i.FacilityId == facilityId &&
                    (i.InspectionType == InspectionTypeConstants.MoveOut || i.InspectionType == InspectionTypeConstants.CheckOut))
                    .OrderByDescending(i => i.Id).Select(i => new { i.Status, i.InspectedByNavigation.FullName }).FirstOrDefault() })
            .ToListAsync(ct);
        foreach (var m in returns)
        {
            // A move-out with a pending inspection occupies one row, never both categories.
            var inspect = m.Inspection?.Status == InspectionStatusConstants.Draft || m.Status == MoveOutStatusConstants.InspectionPending;
            items.Add(new("return", m.Id, inspect ? "inspection" : "check_out", m.AgreementNo,
                Deadline(m.CreatedAt, m.RequestedMoveOutDate), m.Status == MoveOutStatusConstants.InProgress ? "in_progress" : "todo",
                m.Inspection?.FullName));
        }

        var tickets = await _dbContext.SupportTickets.Where(t => t.FacilityId == facilityId &&
                t.Status != TicketStatusConstants.Resolved && t.Status != TicketStatusConstants.Closed &&
                t.Status != TicketStatusConstants.Cancelled)
            .Select(t => new { t.Id, t.TicketNo, t.Subject, t.CreatedAt, t.Priority, t.Status,
                Staff = t.TicketAssignment == null || t.TicketAssignment.EndedAt != null ? null : t.TicketAssignment.Employee.FullName,
                Task = t.StaffTasks.Where(a => a.FacilityId == facilityId && a.Status != StaffTaskStatusConstants.Done &&
                    a.Status != StaffTaskStatusConstants.Cancelled).OrderByDescending(a => a.Id)
                    .Select(a => new { a.DueAt, a.Status, Staff = a.AssignedEmployee == null ? null : a.AssignedEmployee.FullName }).FirstOrDefault() })
            .ToListAsync(ct);
        foreach (var t in tickets)
            items.Add(new("ticket", t.Id, "support", $"{t.TicketNo} · {t.Subject}", t.Task?.DueAt ?? Deadline(t.CreatedAt),
                t.Status == TicketStatusConstants.InProgress ? "in_progress" : t.Task?.Status ?? "todo",
                t.Staff ?? t.Task?.Staff, t.Priority == TicketPriorityConstants.Urgent));

        var tasks = await _dbContext.StaffTasks.Where(a => a.FacilityId == facilityId && a.TicketId == null &&
                a.Status != StaffTaskStatusConstants.Done && a.Status != StaffTaskStatusConstants.Cancelled &&
                (a.TaskType != StaffTaskTypeConstants.CheckIn || a.AssignedEmployeeId == null))
            .Select(a => new { Task = a, Staff = a.AssignedEmployee == null ? null : a.AssignedEmployee.FullName }).ToListAsync(ct);
        foreach (var row in tasks)
        {
            var a = row.Task;
            items.Add(new("task", a.Id, a.TaskType, a.Title, a.DueAt ?? Deadline(a.CreatedAt), a.Status, row.Staff, false,
                a.MaintenanceUnitId, a.MaintenanceLocation, a.MaintenanceCategory, a.MaintenanceDescription, a.CanCancel()));
        }
        return items;
    }
}
