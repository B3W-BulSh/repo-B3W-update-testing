using System.Globalization;
using SelfStorageSystem.Domain.Common;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Domain.Exceptions;

namespace SelfStorageSystem.Infrastructure.Common;

public static class CheckInAppointmentHelper
{
    public const string AppointmentTypeCheckIn = "check_in";
    public const string StatusScheduled = "scheduled";
    public const string StatusConfirmed = "confirmed";
    public const string StatusCompleted = "completed";
    public const string StatusCancelled = "cancelled";
    public const string StatusNoShow = "no_show";

    public static readonly TimeOnly DefaultArrivalTime = new(9, 0);
    public static readonly TimeOnly DefaultOpeningTime = new(7, 0);
    public static readonly TimeOnly DefaultClosingTime = new(21, 0);

    public static TimeOnly ResolveAndValidateArrivalTime(string? rawArrivalTime, Facility facility)
    {
        var open = facility.OpeningTime ?? DefaultOpeningTime;
        var close = facility.ClosingTime ?? DefaultClosingTime;
        var latestStart = close.AddHours(-1);
        if (latestStart < open)
            latestStart = open;

        if (string.IsNullOrWhiteSpace(rawArrivalTime))
        {
            if (DefaultArrivalTime < open) return open;
            if (DefaultArrivalTime > latestStart) return latestStart;
            return DefaultArrivalTime;
        }

        var trimmed = rawArrivalTime.Trim();
        if (!TimeOnly.TryParseExact(trimmed, new[] { "HH:mm", "H:mm" }, CultureInfo.InvariantCulture, DateTimeStyles.None, out var parsed))
        {
            throw AppException.FromError(Error.Validation(
                "Reservation.InvalidArrivalTime",
                "Giờ đến dự kiến không hợp lệ (định dạng HH:mm) / Invalid expected arrival time format (expected HH:mm)."));
        }

        if (parsed < open || parsed > latestStart)
        {
            throw AppException.FromError(Error.Validation(
                "Reservation.ArrivalTimeOutOfHours",
                $"Giờ đến dự kiến phải nằm trong khung giờ mở cửa của cơ sở ({open:HH:mm} – {latestStart:HH:mm}) / Expected arrival time must be between {open:HH:mm} and {latestStart:HH:mm}."));
        }

        return parsed;
    }

    public static DateTimeOffset BuildStartsAt(DateOnly startDate, TimeOnly arrivalTime, string? timezone)
    {
        var tz = TimeZoneHelper.ResolveTimeZone(timezone);
        var localDateTime = startDate.ToDateTime(arrivalTime, DateTimeKind.Unspecified);
        var offset = tz.GetUtcOffset(localDateTime);
        return new DateTimeOffset(localDateTime, offset);
    }

    public static (string? ExpectedArrivalTime, DateTimeOffset? AppointmentStartsAt) ExtractCheckInArrival(
        IEnumerable<Appointment>? appointments,
        string? timezone)
    {
        var appt = appointments?
            .Where(a => string.Equals(a.AppointmentType, AppointmentTypeCheckIn, StringComparison.OrdinalIgnoreCase))
            .OrderByDescending(a => a.Id)
            .FirstOrDefault();

        if (appt == null)
            return (null, null);

        var tz = TimeZoneHelper.ResolveTimeZone(timezone);
        var local = TimeZoneInfo.ConvertTime(appt.StartsAt, tz);
        return (local.ToString("HH:mm", CultureInfo.InvariantCulture), appt.StartsAt);
    }
}
