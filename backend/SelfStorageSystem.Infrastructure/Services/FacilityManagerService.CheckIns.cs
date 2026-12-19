using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Microsoft.Extensions.Logging;
using SelfStorageSystem.Application.Settings;
using SelfStorageSystem.Contracts.Manager;
using SelfStorageSystem.Contracts.Staff;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Domain.Enums;
using SelfStorageSystem.Domain.Errors;
using SelfStorageSystem.Domain.Exceptions;
using SelfStorageSystem.Infrastructure.Common;

namespace SelfStorageSystem.Infrastructure.Services;

public partial class FacilityManagerService
{
    public async Task<IReadOnlyList<ManagerCheckInReservationDto>> GetFacilityCheckInsAsync(
        long facilityId,
        string? status,
        DateOnly? date,
        long currentUserId,
        bool isSystemAdmin,
        CancellationToken cancellationToken = default)
    {
        await EnsureFacilityAccessAsync(facilityId, currentUserId, isSystemAdmin, cancellationToken);

        var normalizedStatus = string.IsNullOrWhiteSpace(status)
            ? ReservationStatusConstants.Confirmed
            : status.Trim().ToLowerInvariant();

        var q = _dbContext.Reservations
            .AsNoTracking()
            .Include(r => r.Customer).ThenInclude(c => c.User)
            .Include(r => r.Facility)
            .Include(r => r.UnitType)
            .Include(r => r.AssignedStaff)
            .Include(r => r.UnitAllocation).ThenInclude(a => a!.StorageUnit)
            .Include(r => r.Appointments)
            .Where(r => r.FacilityId == facilityId);

        if (normalizedStatus != "all")
            q = q.Where(r => r.Status.ToLower() == normalizedStatus);

        if (date.HasValue)
        {
            var dayStart = new DateTimeOffset(date.Value.ToDateTime(TimeOnly.MinValue), TimeSpan.FromHours(7));
            var dayEnd = dayStart.AddDays(1);
            q = q.Where(r =>
                r.Appointments.Any(a =>
                    a.AppointmentType == CheckInAppointmentHelper.AppointmentTypeCheckIn &&
                    a.Status == CheckInAppointmentHelper.StatusScheduled &&
                    a.StartsAt >= dayStart && a.StartsAt < dayEnd)
                || (!r.Appointments.Any(a =>
                    a.AppointmentType == CheckInAppointmentHelper.AppointmentTypeCheckIn &&
                    a.Status == CheckInAppointmentHelper.StatusScheduled)
                    && r.StartDate == date.Value));
        }

        var list = await q
            .OrderBy(r => r.StartDate)
            .ThenByDescending(r => r.CreatedAt)
            .Take(100)
            .ToListAsync(cancellationToken);

        var availableUnits = await _dbContext.StorageUnits
            .AsNoTracking()
            .Include(u => u.UnitType)
            .Where(u => u.FacilityId == facilityId &&
                        u.IsListed &&
                        u.PhysicalStatus == StorageUnitStatusConstants.Available)
            .OrderBy(u => u.UnitCode)
            .ToListAsync(cancellationToken);

        return list.Select(r =>
        {
            var backupUnits = availableUnits
                .Where(u => u.UnitTypeId == r.UnitTypeId && u.Id != r.UnitAllocation?.StorageUnitId)
                .Select(u => new BackupStorageUnitDto(
                    u.Id,
                    u.UnitCode,
                    u.UnitTypeId,
                    u.UnitType.Name,
                    u.UnitType.WidthM,
                    u.UnitType.LengthM,
                    u.UnitType.HeightM,
                    u.UnitType.AreaM2,
                    u.FloorLabel,
                    u.ZoneLabel,
                    u.PhysicalStatus))
                .ToList();

            var (expectedArrivalTime, appointmentStartsAt) = CheckInAppointmentHelper.ExtractCheckInArrival(r.Appointments, r.Facility?.Timezone);

            return new ManagerCheckInReservationDto(
                r.Id,
                r.ReservationCode,
                r.CustomerId,
                r.Customer.FullName,
                r.Customer.User?.PhoneNumber,
                r.Customer.User?.Email,
                r.FacilityId,
                r.Facility.Code,
                r.UnitTypeId,
                r.UnitType.Name,
                r.UnitAllocation?.StorageUnitId,
                r.UnitAllocation?.StorageUnit?.UnitCode,
                r.StartDate,
                r.EndDate,
                r.Status,
                r.QuotedTotal,
                r.DepositSnapshot,
                r.CreatedAt,
                r.AssignedStaffId,
                r.AssignedStaff?.FullName,
                r.AssignedAt,
                r.GoodsCategories,
                r.GoodsDescription,
                backupUnits,
                expectedArrivalTime,
                appointmentStartsAt);
        }).ToList();
    }

    public async Task<ManagerAssignCheckInStaffResponse> AssignCheckInStaffAsync(
        long reservationId,
        ManagerAssignCheckInStaffRequest request,
        long currentUserId,
        bool isSystemAdmin,
        CancellationToken cancellationToken = default)
    {
        var reservation = await _dbContext.Reservations
            .Include(r => r.Facility)
            .Include(r => r.Customer)
            .Include(r => r.UnitAllocation).ThenInclude(a => a!.StorageUnit)
            .FirstOrDefaultAsync(r => r.Id == reservationId, cancellationToken)
            ?? throw AppException.FromError(StaffErrors.ReservationNotFound);

        await EnsureFacilityAccessAsync(reservation.FacilityId, currentUserId, isSystemAdmin, cancellationToken);

        if (!string.Equals(reservation.Status, ReservationStatusConstants.Confirmed, StringComparison.OrdinalIgnoreCase))
            throw AppException.FromError(StaffErrors.ReservationNotConfirmed);

        var now = DateTimeOffset.UtcNow;
        string? assignedStaffName = null;

        var checkInAppointments = await _dbContext.Appointments
            .Where(a => a.ReservationId == reservation.Id
                && a.AppointmentType == CheckInAppointmentHelper.AppointmentTypeCheckIn
                && a.Status != CheckInAppointmentHelper.StatusCompleted
                && a.Status != CheckInAppointmentHelper.StatusCancelled)
            .ToListAsync(cancellationToken);

        if (request.StaffUserId.HasValue)
        {
            var staffId = request.StaffUserId.Value;
            var staffProfile = await _dbContext.EmployeeProfiles
                .AsNoTracking()
                .Include(e => e.User)
                .FirstOrDefaultAsync(e => e.UserId == staffId, cancellationToken)
                ?? throw AppException.FromError(ManagerErrors.StaffNotFound);

            // FR-2-01: expected arrival orders the queue. FR-5-14 checks eligibility now.
            if (staffProfile.EmploymentStatus != "active" || staffProfile.User.Status != UserStatusConstants.Active ||
                !await _dbContext.StaffFacilityAssignments.AsNoTracking().AnyAsync(a =>
                    a.EmployeeId == staffId && a.FacilityId == reservation.FacilityId &&
                    a.AssignmentRole == StaffAssignmentRoles.FacilityStaff &&
                    a.StartsAt <= now && (a.EndsAt == null || now < a.EndsAt), cancellationToken))
                throw AppException.FromError(ManagerErrors.StaffUnavailableAtCheckIn);

            reservation.AssignedStaffId = staffId;
            reservation.AssignedAt = now;
            assignedStaffName = staffProfile.FullName;

            var unitCode = reservation.UnitAllocation?.StorageUnit?.UnitCode ?? "Chưa gán";
            _dbContext.Notifications.Add(new Notification
            {
                UserId = staffId,
                Channel = NotificationChannel.InApp.ToDbValue(),
                TemplateCode = "checkin_assigned_staff",
                Subject = $"Giao việc nhận kho: {reservation.ReservationCode}",
                Payload = JsonSerializer.Serialize(new
                {
                    reservationId = reservation.Id,
                    reservationCode = reservation.ReservationCode,
                    customerName = reservation.Customer.FullName,
                    unitCode,
                    startDate = reservation.StartDate,
                    note = request.Note?.Trim()
                }),
                Status = NotificationStatus.Sent.ToDbValue(),
                ScheduledAt = now,
                SentAt = now,
                Attempts = 1,
                DeduplicationKey = $"checkin-assign-{reservation.Id}-{staffId}-{now.ToUnixTimeSeconds()}",
                CreatedAt = now
            });
        }
        else
        {
            reservation.AssignedStaffId = null;
            reservation.AssignedAt = null;
        }

        reservation.UpdatedAt = now;

        foreach (var appt in checkInAppointments)
        {
            appt.AssignedStaffId = reservation.AssignedStaffId;
            appt.UpdatedAt = now;
        }

        try
        {
            await _dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException ex) when (ex.InnerException is Microsoft.Data.SqlClient.SqlException { Number: 51029 })
        {
            // The assignment can change between validation and the SQL write.
            throw AppException.FromError(ManagerErrors.StaffUnavailableAtCheckIn, ex);
        }

        if (_realtimeNotifier != null && request.StaffUserId.HasValue)
        {
            await _realtimeNotifier.SendNotificationToUserAsync(
                request.StaffUserId.Value,
                $"Việc nhận kho mới: {reservation.ReservationCode}",
                $"Quản lý cơ sở đã giao đơn nhận kho {reservation.ReservationCode} ({reservation.Customer.FullName}, ngày {reservation.StartDate:dd/MM/yyyy}) cho bạn.",
                new { reservationId = reservation.Id, reservationCode = reservation.ReservationCode, facilityId = reservation.FacilityId });
        }

        return new ManagerAssignCheckInStaffResponse(
            reservation.Id,
            reservation.ReservationCode,
            reservation.AssignedStaffId,
            assignedStaffName,
            reservation.AssignedAt);
    }

    public async Task<ManagerAssignReservationUnitResponse> AssignReservationUnitAsync(
        long reservationId,
        ManagerAssignReservationUnitRequest request,
        long currentUserId,
        bool isSystemAdmin,
        CancellationToken cancellationToken = default)
    {
        IDbContextTransaction? transaction = _dbContext.Database.IsRelational() && _dbContext.Database.CurrentTransaction == null
            ? await _dbContext.Database.BeginTransactionAsync(cancellationToken)
            : null;

        try
        {
            var reservation = await _dbContext.Reservations
                .Include(r => r.Facility)
                .Include(r => r.UnitType)
                .Include(r => r.Customer).ThenInclude(c => c.User)
                .Include(r => r.UnitAllocation).ThenInclude(a => a!.StorageUnit)
                .FirstOrDefaultAsync(r => r.Id == reservationId, cancellationToken)
                ?? throw AppException.FromError(StaffErrors.ReservationNotFound);

            await EnsureFacilityAccessAsync(reservation.FacilityId, currentUserId, isSystemAdmin, cancellationToken);

            if (!string.Equals(reservation.Status, ReservationStatusConstants.Confirmed, StringComparison.OrdinalIgnoreCase))
                throw AppException.FromError(StaffErrors.ReservationNotConfirmed);

            StorageUnit? newUnit;
            if (_dbContext.Database.IsSqlServer())
            {
                newUnit = await _dbContext.StorageUnits
                    .FromSqlInterpolated($"SELECT * FROM [core].[storage_units] WITH (UPDLOCK, ROWLOCK) WHERE id = {request.StorageUnitId}")
                    .FirstOrDefaultAsync(cancellationToken);
            }
            else
            {
                newUnit = await _dbContext.StorageUnits
                    .FirstOrDefaultAsync(u => u.Id == request.StorageUnitId, cancellationToken);
            }

            if (newUnit == null)
                throw AppException.FromError(StaffErrors.UnitNotFound);

            if (newUnit.FacilityId != reservation.FacilityId)
                throw AppException.FromError(StaffErrors.FacilityMismatch);

            if (newUnit.UnitTypeId != reservation.UnitTypeId)
                throw AppException.FromError(StaffErrors.UnitTypeMismatch);

            if (!newUnit.IsListed ||
                (!string.Equals(newUnit.PhysicalStatus, StorageUnitStatusConstants.Available, StringComparison.OrdinalIgnoreCase) &&
                 !string.Equals(newUnit.PhysicalStatus, StorageUnitStatusConstants.Reserved, StringComparison.OrdinalIgnoreCase)))
            {
                throw AppException.FromError(StaffErrors.UnitNotAvailable);
            }

            var hasOverlap = await _dbContext.UnitAllocations.AnyAsync(a =>
                a.StorageUnitId == newUnit.Id &&
                a.Status == AllocationStatusConstants.Active &&
                a.ReservationId != reservation.Id &&
                a.AllocationStartDate < reservation.EndDate &&
                a.AllocationEndDate > reservation.StartDate, cancellationToken);

            if (hasOverlap)
                throw AppException.FromError(StaffErrors.UnitNotAvailable);

            var now = DateTimeOffset.UtcNow;
            var oldUnit = reservation.UnitAllocation?.StorageUnit;
            long? oldUnitId = oldUnit?.Id;
            string? oldUnitCode = oldUnit?.UnitCode;

            if (oldUnit != null && oldUnit.Id != newUnit.Id)
            {
                var hasOtherActiveAlloc = await _dbContext.UnitAllocations.AnyAsync(a =>
                    a.StorageUnitId == oldUnit.Id &&
                    a.Id != reservation.UnitAllocation!.Id &&
                    a.Status == AllocationStatusConstants.Active, cancellationToken);

                if (!hasOtherActiveAlloc && string.Equals(oldUnit.PhysicalStatus, StorageUnitStatusConstants.Reserved, StringComparison.OrdinalIgnoreCase))
                {
                    oldUnit.PhysicalStatus = StorageUnitStatusConstants.Available;
                    oldUnit.UpdatedAt = now;
                    _dbContext.UnitStatusHistories.Add(new UnitStatusHistory
                    {
                        StorageUnitId = oldUnit.Id,
                        OldStatus = StorageUnitStatusConstants.Reserved,
                        NewStatus = StorageUnitStatusConstants.Available,
                        Reason = request.Reason?.Trim() ?? $"FM swapped away during reservation {reservation.ReservationCode}.",
                        ChangedBy = currentUserId,
                        ChangedAt = now
                    });
                }
            }

            if (reservation.UnitAllocation != null)
            {
                reservation.UnitAllocation.StorageUnitId = newUnit.Id;
            }
            else
            {
                _dbContext.UnitAllocations.Add(new UnitAllocation
                {
                    StorageUnitId = newUnit.Id,
                    ReservationId = reservation.Id,
                    AllocationKind = AllocationKindConstants.Reservation,
                    AllocationStartDate = reservation.StartDate,
                    AllocationEndDate = reservation.EndDate,
                    Status = AllocationStatusConstants.Active,
                    CreatedAt = now
                });
            }

            if (!string.Equals(newUnit.PhysicalStatus, StorageUnitStatusConstants.Reserved, StringComparison.OrdinalIgnoreCase))
            {
                var prev = newUnit.PhysicalStatus;
                newUnit.PhysicalStatus = StorageUnitStatusConstants.Reserved;
                newUnit.UpdatedAt = now;
                _dbContext.UnitStatusHistories.Add(new UnitStatusHistory
                {
                    StorageUnitId = newUnit.Id,
                    OldStatus = prev,
                    NewStatus = StorageUnitStatusConstants.Reserved,
                    Reason = request.Reason?.Trim() ?? $"FM assigned to reservation {reservation.ReservationCode}.",
                    ChangedBy = currentUserId,
                    ChangedAt = now
                });
            }

            _dbContext.Notifications.Add(new Notification
            {
                UserId = reservation.CustomerId,
                Channel = NotificationChannel.InApp.ToDbValue(),
                TemplateCode = "reservation_unit_changed",
                Subject = $"Cập nhật ô kho cho đơn {reservation.ReservationCode}",
                Payload = JsonSerializer.Serialize(new
                {
                    reservationId = reservation.Id,
                    reservationCode = reservation.ReservationCode,
                    oldUnitCode,
                    newUnitCode = newUnit.UnitCode,
                    reason = request.Reason?.Trim()
                }),
                Status = NotificationStatus.Sent.ToDbValue(),
                ScheduledAt = now,
                SentAt = now,
                Attempts = 1,
                DeduplicationKey = $"rsv-unit-swap-{reservation.Id}-{newUnit.Id}-{now.ToUnixTimeSeconds()}",
                CreatedAt = now
            });

            await _dbContext.SaveChangesAsync(cancellationToken);

            if (transaction != null)
                await transaction.CommitAsync(cancellationToken);

            if (_realtimeNotifier != null)
            {
                await _realtimeNotifier.SendUnitStatusChangeAsync(reservation.FacilityId, new
                {
                    unitId = newUnit.Id,
                    unitCode = newUnit.UnitCode,
                    physicalStatus = newUnit.PhysicalStatus,
                    reservationId = reservation.Id
                });

                await _realtimeNotifier.SendNotificationToUserAsync(
                    reservation.CustomerId,
                    $"Đơn {reservation.ReservationCode} đã được đổi ô kho",
                    $"Quản lý cơ sở đã cập nhật ô kho của bạn từ {oldUnitCode ?? "chưa gán"} sang {newUnit.UnitCode}.",
                    new { reservationId = reservation.Id, oldUnitCode, newUnitCode = newUnit.UnitCode });
            }

            var customerNotifiedByEmail = false;
            var customerEmail = reservation.Customer.User?.Email;
            if (_emailService != null && !string.IsNullOrWhiteSpace(customerEmail))
            {
                try
                {
                    var subject = $"[Self-Storage] Cập nhật ô kho cho đơn {reservation.ReservationCode}";
                    var body = $@"
                        <h3>Kính chào {reservation.Customer.FullName},</h3>
                        <p>Quản lý cơ sở <strong>{reservation.Facility.Name}</strong> đã cập nhật ô kho cho đơn đặt chỗ <strong>{reservation.ReservationCode}</strong> của bạn:</p>
                        <ul>
                            <li><strong>Ô kho mới:</strong> {newUnit.UnitCode} ({reservation.UnitType.Name})</li>
                            <li><strong>Ô kho cũ:</strong> {oldUnitCode ?? "Chưa gán"}</li>
                            <li><strong>Ngày nhận kho:</strong> {reservation.StartDate:dd/MM/yyyy}</li>
                            {(string.IsNullOrWhiteSpace(request.Reason) ? string.Empty : $"<li><strong>Lý do:</strong> {System.Net.WebUtility.HtmlEncode(request.Reason.Trim())}</li>")}
                        </ul>
                        <p>Vui lòng xuất trình email này cùng CCCD khi đến nhận kho.</p>";
                    await _emailService.SendEmailAsync(customerEmail, subject, body, cancellationToken);
                    customerNotifiedByEmail = true;
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "Failed to send unit reassignment email to {Email} for reservation {Code}.", customerEmail, reservation.ReservationCode);
                }
            }

            return new ManagerAssignReservationUnitResponse(
                reservation.Id,
                reservation.ReservationCode,
                oldUnitId,
                oldUnitCode,
                newUnit.Id,
                newUnit.UnitCode,
                newUnit.PhysicalStatus,
                customerNotifiedByEmail);
        }
        catch (DbUpdateConcurrencyException)
        {
            if (transaction != null) await transaction.RollbackAsync(cancellationToken);
            throw AppException.FromError(StaffErrors.UnitNotAvailable);
        }
        catch
        {
            if (transaction != null) await transaction.RollbackAsync(cancellationToken);
            throw;
        }
        finally
        {
            if (transaction != null) await transaction.DisposeAsync();
        }
    }

    public async Task<ManagerRescheduleCheckInResponse> RescheduleCheckInAsync(
        long reservationId,
        ManagerRescheduleCheckInRequest request,
        long currentUserId,
        bool isSystemAdmin,
        CancellationToken cancellationToken = default)
    {
        var reservation = await _dbContext.Reservations
            .Include(r => r.Facility)
            .Include(r => r.Customer).ThenInclude(c => c.User)
            .Include(r => r.Appointments)
            .FirstOrDefaultAsync(r => r.Id == reservationId, cancellationToken)
            ?? throw AppException.FromError(StaffErrors.ReservationNotFound);

        await EnsureFacilityAccessAsync(reservation.FacilityId, currentUserId, isSystemAdmin, cancellationToken);

        if (!string.Equals(reservation.Status, ReservationStatusConstants.Confirmed, StringComparison.OrdinalIgnoreCase))
            throw AppException.FromError(StaffErrors.ReservationNotConfirmed);

        var tz = TimeZoneHelper.ResolveTimeZone(reservation.Facility?.Timezone, TimezoneConstants.DefaultVietnam);
        var now = DateTimeOffset.UtcNow;
        var facilityToday = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, tz).DateTime);
        var localStartsAt = TimeZoneInfo.ConvertTime(request.StartsAt, tz);
        var newDate = DateOnly.FromDateTime(localStartsAt.DateTime);
        var newTime = TimeOnly.FromDateTime(localStartsAt.DateTime);

        var maxDate = reservation.StartDate.AddDays(ReservationSettings.DefaultCheckInGraceDays);
        var minDate = reservation.StartDate > facilityToday ? reservation.StartDate : facilityToday;
        var upperDate = maxDate < reservation.EndDate ? maxDate : reservation.EndDate.AddDays(-1);
        if (newDate < minDate || newDate > upperDate)
            throw AppException.FromError(SelfStorageSystem.Domain.Common.Error.Validation(
                "CheckIn.RescheduleDateOutOfRange",
                $"Ngày hẹn nhận kho phải nằm trong khoảng {minDate:dd/MM/yyyy} - {upperDate:dd/MM/yyyy}."));

        var openingTime = reservation.Facility?.OpeningTime ?? CheckInAppointmentHelper.DefaultOpeningTime;
        var closingTime = reservation.Facility?.ClosingTime ?? CheckInAppointmentHelper.DefaultClosingTime;
        var is24x7 = openingTime == closingTime;
        if (!is24x7 && (newTime < openingTime || newTime >= closingTime))
            throw AppException.FromError(SelfStorageSystem.Domain.Common.Error.Validation(
                "CheckIn.RescheduleTimeOutsideOpeningHours",
                $"Giờ hẹn nhận kho phải nằm trong giờ mở cửa cơ sở ({openingTime:HH\\:mm} - {closingTime:HH\\:mm})."));
        var appointment = reservation.Appointments
            .Where(a => a.AppointmentType == CheckInAppointmentHelper.AppointmentTypeCheckIn
                && a.Status == CheckInAppointmentHelper.StatusScheduled)
            .OrderByDescending(a => a.CreatedAt)
            .FirstOrDefault();

        var newEndsAt = request.StartsAt.AddHours(1);
        if (appointment == null)
        {
            appointment = new Appointment
            {
                ReservationId = reservation.Id,
                FacilityId = reservation.FacilityId,
                AssignedStaffId = reservation.AssignedStaffId,
                AppointmentType = CheckInAppointmentHelper.AppointmentTypeCheckIn,
                Status = CheckInAppointmentHelper.StatusScheduled,
                StartsAt = request.StartsAt,
                EndsAt = newEndsAt,
                Notes = request.Reason?.Trim(),
                CreatedAt = now,
                UpdatedAt = now
            };
            _dbContext.Appointments.Add(appointment);
        }
        else
        {
            appointment.StartsAt = request.StartsAt;
            appointment.EndsAt = newEndsAt;
            if (!string.IsNullOrWhiteSpace(request.Reason))
                appointment.Notes = request.Reason.Trim();
            appointment.UpdatedAt = now;
        }

        reservation.UpdatedAt = now;

        _dbContext.Notifications.Add(new Notification
        {
            UserId = reservation.Customer.UserId,
            Channel = NotificationChannel.InApp.ToDbValue(),
            TemplateCode = "checkin_rescheduled",
            Subject = $"Cập nhật lịch hẹn nhận kho: {reservation.ReservationCode}",
            Payload = JsonSerializer.Serialize(new
            {
                reservationId = reservation.Id,
                reservationCode = reservation.ReservationCode,
                startsAt = request.StartsAt,
                reason = request.Reason?.Trim()
            }),
            Status = NotificationStatus.Sent.ToDbValue(),
            ScheduledAt = now,
            SentAt = now,
            Attempts = 1,
            DeduplicationKey = $"checkin-reschedule-{reservation.Id}-{now.ToUnixTimeSeconds()}",
            CreatedAt = now
        });

        _dbContext.AuditLogs.Add(new AuditLog
        {
            ActorUserId = currentUserId,
            ActorRole = isSystemAdmin ? "admin" : "manager",
            EntitySchema = "core",
            Action = "checkin_rescheduled",
            EntityType = "reservation",
            EntityId = reservation.Id.ToString(),
            OldValues = null,
            NewValues = JsonSerializer.Serialize(new
            {
                startsAt = request.StartsAt,
                endsAt = newEndsAt,
                reason = request.Reason?.Trim()
            }),
            OccurredAt = now
        });

        await _dbContext.SaveChangesAsync(cancellationToken);

        if (_realtimeNotifier != null)
        {
            var payload = new
            {
                reservationId = reservation.Id,
                reservationCode = reservation.ReservationCode,
                startsAt = request.StartsAt
            };
            var notifTitle = $"Cập nhật lịch hẹn nhận kho: {reservation.ReservationCode}";
            var notifBody = $"Lịch hẹn nhận kho cho đơn {reservation.ReservationCode} đã được dời sang {localStartsAt:dd/MM/yyyy HH:mm}.";
            await _realtimeNotifier.SendNotificationToUserAsync(
                reservation.Customer.UserId,
                notifTitle,
                notifBody,
                payload);
            if (reservation.AssignedStaffId.HasValue)
            {
                await _realtimeNotifier.SendNotificationToUserAsync(
                    reservation.AssignedStaffId.Value,
                    notifTitle,
                    notifBody,
                    payload);
            }
        }

        var customerNotifiedByEmail = false;
        var customerEmail = reservation.Customer.User?.Email;
        if (_emailService != null && !string.IsNullOrWhiteSpace(customerEmail))
        {
            try
            {
                var subject = $"[SelfStorage] Cập nhật lịch hẹn nhận kho - {reservation.ReservationCode}";
                var body = $@"
                    <p>Xin chào <strong>{System.Net.WebUtility.HtmlEncode(reservation.Customer.FullName)}</strong>,</p>
                    <p>Quản lý cơ sở <strong>{System.Net.WebUtility.HtmlEncode(reservation.Facility?.Name ?? "")}</strong> đã dời lịch hẹn nhận kho cho đơn <strong>{reservation.ReservationCode}</strong>:</p>
                    <ul>
                        <li><strong>Thời gian mới:</strong> {localStartsAt:dd/MM/yyyy HH:mm}</li>
                        {(string.IsNullOrWhiteSpace(request.Reason) ? string.Empty : $"<li><strong>Lý do:</strong> {System.Net.WebUtility.HtmlEncode(request.Reason.Trim())}</li>")}
                    </ul>
                    <p>Thời hạn hợp đồng gốc ({reservation.StartDate:dd/MM/yyyy} - {reservation.EndDate:dd/MM/yyyy}) vẫn được giữ nguyên.</p>";
                await _emailService.SendEmailAsync(customerEmail, subject, body, cancellationToken);
                customerNotifiedByEmail = true;
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed to send reschedule email to {Email} for reservation {Code}.", customerEmail, reservation.ReservationCode);
            }
        }

        return new ManagerRescheduleCheckInResponse(
            reservation.Id,
            reservation.ReservationCode,
            appointment.Id,
            appointment.StartsAt,
            appointment.EndsAt,
            newTime.ToString("HH:mm"),
            customerNotifiedByEmail);
    }
}
