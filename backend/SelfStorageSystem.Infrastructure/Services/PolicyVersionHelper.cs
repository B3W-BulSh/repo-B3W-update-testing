using Microsoft.EntityFrameworkCore;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Infrastructure.Persistence;

namespace SelfStorageSystem.Infrastructure.Services;

/// <summary>
/// Reads policy versions with the schema's period rule: a version is in effect on day D when
/// valid_from &lt;= D &lt; valid_to (valid_to is exclusive, NULL = open-ended). This matches
/// CHECK (valid_to &gt; valid_from) and trg_policy_version_no_overlap in the clean-install script.
/// </summary>
public static class PolicyVersionHelper
{
    public const string StateActive = "active";
    public const string StateScheduled = "scheduled";
    public const string StateExpired = "expired";

    /// <summary>Policy types whose content the business logic reads today (#27, renewal: #153, deposit: #151, cancellation: #152).</summary>
    public static readonly IReadOnlySet<string> AppliedPolicyTypes =
        new HashSet<string>(StringComparer.Ordinal) { "overdue", "rental_terms", "renewal", "deposit", "cancellation", "insurance" };

    // Asia/Ho_Chi_Minh is UTC+7 with no daylight saving time.
    public static DateOnly GetBusinessToday() =>
        DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));

    public static bool IsInEffect(PolicyVersion p, DateOnly day) =>
        p.ValidFrom <= day && (p.ValidTo == null || p.ValidTo > day);

    public static string GetState(PolicyVersion p, DateOnly today) =>
        p.ValidFrom > today ? StateScheduled
        : IsInEffect(p, today) ? StateActive
        : StateExpired;

    /// <summary>
    /// The version in effect on <paramref name="today"/>. When the timeline has a gap on that day,
    /// falls back to the latest version that has already started. Never returns a version that
    /// has not started yet.
    /// </summary>
    public static async Task<PolicyVersion?> GetActivePolicyAsync(
        SelfStorageDbContext db,
        string policyType,
        DateOnly today,
        CancellationToken cancellationToken = default)
    {
        return await db.PolicyVersions
            .AsNoTracking()
            .Where(p => p.PolicyType == policyType
                     && p.ValidFrom <= today
                     && (p.ValidTo == null || p.ValidTo > today))
            .OrderByDescending(p => p.ValidFrom)
            .ThenByDescending(p => p.Id)
            .FirstOrDefaultAsync(cancellationToken)
            ?? await db.PolicyVersions
                .AsNoTracking()
                .Where(p => p.PolicyType == policyType && p.ValidFrom <= today)
                .OrderByDescending(p => p.ValidFrom)
                .ThenByDescending(p => p.Id)
                .FirstOrDefaultAsync(cancellationToken);
    }

    public static async Task<long> GetActivePolicyIdAsync(
        SelfStorageDbContext db,
        string policyType,
        DateOnly today,
        CancellationToken cancellationToken = default)
    {
        var policy = await GetActivePolicyAsync(db, policyType, today, cancellationToken);
        if (policy != null) return policy.Id;

        var anyPolicyId = await db.PolicyVersions
            .AsNoTracking()
            .Where(p => p.ValidFrom <= today)
            .OrderByDescending(p => p.ValidFrom)
            .ThenByDescending(p => p.Id)
            .Select(p => p.Id)
            .FirstOrDefaultAsync(cancellationToken);

        return anyPolicyId > 0 ? anyPolicyId : 1;
    }
}
