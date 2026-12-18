using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Domain.Enums;
using SelfStorageSystem.Infrastructure.Common;
using SelfStorageSystem.Infrastructure.Persistence;

namespace SelfStorageSystem.Infrastructure.Services;

// BR-REN-04. The list is advisory. POST rebuilds this snapshot under the write transaction.
internal sealed class LiquidationEligibility
{
    private readonly HashSet<long> _conflicts;
    private readonly ILookup<long, Notification> _notices;
    private readonly int _limit;
    private readonly DateTimeOffset _now;

    private LiquidationEligibility(HashSet<long> conflicts, ILookup<long, Notification> notices,
        int limit, DateTimeOffset now) =>
        (_conflicts, _notices, _limit, _now) = (conflicts, notices, limit, now);

    internal static List<Invoice> OverdueRent(RentalAgreement agreement, DateOnly today) =>
        agreement.Invoices
            .Where(i => i.Status is InvoiceStatusConstants.Overdue or InvoiceStatusConstants.Open or InvoiceStatusConstants.PartiallyPaid
                && i.DueDate < today && i.TotalAmount > i.PaidAmount
                && i.BillingPeriod?.StartsWith(TransferConstants.BillingPeriodPrefix, StringComparison.OrdinalIgnoreCase) != true
                && !i.InvoiceNo.StartsWith("INV-PEN-", StringComparison.OrdinalIgnoreCase)
                && !i.InvoiceNo.StartsWith(TransferConstants.InvoicePrefix, StringComparison.OrdinalIgnoreCase))
            .OrderBy(i => i.DueDate).ThenBy(i => i.Id).ToList();

    internal static bool PastLimit(Invoice invoice, DateOnly today, int days) =>
        today.DayNumber - invoice.DueDate.DayNumber > days;

    internal static bool IsOpen(DelinquencyCase c) => c.ResolvedAt == null &&
        c.Status is not (DelinquencyCaseStatusConstants.Cured or DelinquencyCaseStatusConstants.Waived);

    internal static string WarningPrefix(DelinquencyCase c, Invoice invoice) =>
        $"overdue-cust-{c.AgreementId}-{c.Id}-{invoice.Id}-";

    internal static async Task<LiquidationEligibility> LoadAsync(SelfStorageDbContext db,
        IEnumerable<RentalAgreement> agreements, DateTimeOffset now, CancellationToken ct)
    {
        var candidates = agreements.Where(a => a.Status == RentalAgreementStatusConstants.Defaulted).ToList();
        var customers = candidates.Select(a => a.CustomerId).Distinct().ToArray();
        var units = candidates.SelectMany(a => a.UnitAllocations)
            .Where(u => u.Status == AllocationStatusConstants.Active).Select(u => u.StorageUnitId).Distinct().ToArray();
        var conflicts = await db.UnitAllocations.AsNoTracking()
            .Where(u => units.Contains(u.StorageUnitId) && u.Status == AllocationStatusConstants.Active)
            .GroupBy(u => u.StorageUnitId).Where(g => g.Count() > 1).Select(g => g.Key).ToListAsync(ct);
        var notices = await db.Notifications.AsNoTracking().Where(n => customers.Contains(n.UserId)
            && n.Channel == "in_app" && n.TemplateCode == "AGREEMENT_OVERDUE"
            && n.Status == "sent" && n.SentAt != null && n.SentAt <= now).ToListAsync(ct);
        var policy = await LoadPolicyAsync(db, BusinessDate.FromInstant(now), ct);
        return new(conflicts.ToHashSet(), notices.ToLookup(n => n.UserId), policy.DefaultAfterDays, now);
    }

    internal string? BlockReason(RentalAgreement a, DelinquencyCase? current)
    {
        if (a.Status != RentalAgreementStatusConstants.Defaulted) return "NOT_DEFAULTED";
        var tz = TimeZoneHelper.ResolveTimeZone(a.Facility?.Timezone);
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(_now, tz).DateTime);
        var target = OverdueRent(a, today).FirstOrDefault();
        if (target == null) return "NO_DEBT";
        if (!PastLimit(target, today, _limit)) return "BELOW_THRESHOLD";
        if (current == null || !IsOpen(current) || current.InvoiceId != target.Id) return "CASE_MISMATCH";
        var active = a.UnitAllocations.Where(u => u.Status == AllocationStatusConstants.Active).ToList();
        if (active.Count != 1 || active[0].StorageUnit == null || _conflicts.Contains(active[0].StorageUnitId))
            return "INVALID_UNIT";

        var prefix = WarningPrefix(current, target);
        // The durable in-app notice is the evidence, not delivery of the optional email or push.
        if (!_notices[a.CustomerId].Any(n => n.DeduplicationKey?.StartsWith(prefix, StringComparison.Ordinal) == true
            && n.CreatedAt >= current.OpenedAt && n.SentAt >= n.CreatedAt
            && DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(n.SentAt!.Value, tz).DateTime) > target.DueDate))
            return "NO_NOTICE";
        return null;
    }

    internal static async Task<(int GraceDays, int DefaultAfterDays)> LoadPolicyAsync(
        SelfStorageDbContext db, DateOnly today, CancellationToken cancellationToken)
    {
        var policy = await PolicyVersionHelper.GetActivePolicyAsync(db, PolicyType.Overdue.ToDbValue(), today, cancellationToken);

        int graceDays = 0;
        int defaultAfterDays = 30;
        if (!string.IsNullOrWhiteSpace(policy?.Content))
        {
            try
            {
                using var doc = JsonDocument.Parse(policy.Content);
                if (doc.RootElement.TryGetProperty("grace_days", out var g) && g.TryGetInt32(out var gv))
                    graceDays = Math.Max(0, gv);
                if (doc.RootElement.TryGetProperty("default_after_days", out var d) && d.TryGetInt32(out var dv))
                    defaultAfterDays = Math.Max(1, dv);
            }
            catch (JsonException)
            {
                // Ignore malformed policy JSON
            }
        }
        return (graceDays, defaultAfterDays);
    }
}
