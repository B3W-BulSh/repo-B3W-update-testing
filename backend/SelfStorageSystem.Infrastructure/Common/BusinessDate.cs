namespace SelfStorageSystem.Infrastructure.Common;

/// <summary>
/// #149: the business calendar day. Facilities run in Asia/Ho_Chi_Minh (UTC+7), so "today" for hire dates,
/// invoice issue/due dates, overdue checks, move-out end dates, unit allocations and rate lookups is the
/// Vietnam date, not the UTC date (00:00-06:59 Vietnam time is still the previous day in UTC).
/// </summary>
public static class BusinessDate
{
    public const string TimeZoneId = "Asia/Ho_Chi_Minh";

    private static readonly TimeZoneInfo Zone = TimeZoneHelper.ResolveTimeZone(TimeZoneId);

    // Test-only clock: AsyncLocal keeps each test's value to its own async flow, so parallel tests do not interfere.
    private static readonly AsyncLocal<DateTimeOffset?> NowOverride = new();

    public static DateOnly FromInstant(DateTimeOffset instant) =>
        DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(instant, Zone).DateTime);

    public static DateOnly Today() => FromInstant(NowOverride.Value ?? DateTimeOffset.UtcNow);

    /// <summary>Makes <see cref="Today"/> use <paramref name="instant"/> until the returned scope is disposed (tests only).</summary>
    internal static IDisposable UseNowForTests(DateTimeOffset instant)
    {
        var previous = NowOverride.Value;
        NowOverride.Value = instant;
        return new Scope(previous);
    }

    private sealed class Scope(DateTimeOffset? previous) : IDisposable
    {
        public void Dispose() => NowOverride.Value = previous;
    }
}
