using System.Globalization;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Domain.Enums;
using SelfStorageSystem.Infrastructure.Persistence;
using SelfStorageSystem.Infrastructure.Services;

namespace SelfStorageSystem.Infrastructure.Common;

internal static class LiquidationEligibilityHelper
{
    public const int DefaultLiquidationAfterDays = 30;
    public const string OverdueNoticeTemplateCode = "AGREEMENT_OVERDUE";

    public static (int GraceDays, int DefaultAfterDays) ParseOverduePolicy(string? policyContent)
    {
        int graceDays = 0;
        int defaultAfterDays = DefaultLiquidationAfterDays;

        if (!string.IsNullOrWhiteSpace(policyContent))
        {
            try
            {
                using var doc = JsonDocument.Parse(policyContent);
                if (doc.RootElement.TryGetProperty("grace_days", out var g) && g.TryGetInt32(out var gv))
                    graceDays = Math.Max(0, gv);
                if (doc.RootElement.TryGetProperty("default_after_days", out var d) && d.TryGetInt32(out var dv))
                    defaultAfterDays = Math.Max(1, dv);
            }
            catch (JsonException)
            {
                // Ignore malformed policy JSON and fall back to defaults.
            }
        }

        return (graceDays, defaultAfterDays);
    }

    public static async Task<(int GraceDays, int DefaultAfterDays)> LoadOverduePolicyAsync(
        SelfStorageDbContext db,
        DateOnly localToday,
        CancellationToken cancellationToken)
    {
        var policy = await PolicyVersionHelper.GetActivePolicyAsync(
            db,
            PolicyType.Overdue.ToDbValue(),
            localToday,
            cancellationToken);

        return ParseOverduePolicy(policy?.Content);
    }

    public static List<Invoice> GetEligiblePastDueInvoices(IEnumerable<Invoice> invoices, DateOnly localToday)
    {
        return invoices
            .Where(i =>
                i.Status is InvoiceStatusConstants.Overdue or InvoiceStatusConstants.Open or InvoiceStatusConstants.PartiallyPaid
                && i.DueDate < localToday
                && (i.TotalAmount - i.PaidAmount) > 0m
                && (i.BillingPeriod == null || !i.BillingPeriod.StartsWith(TransferConstants.BillingPeriodPrefix, StringComparison.OrdinalIgnoreCase))
                && !i.InvoiceNo.StartsWith("INV-PEN-", StringComparison.OrdinalIgnoreCase)
                && !i.InvoiceNo.StartsWith(TransferConstants.InvoicePrefix, StringComparison.OrdinalIgnoreCase))
            .OrderBy(i => i.DueDate)
            .ThenBy(i => i.Id)
            .ToList();
    }

    public static bool HasValidOverdueNoticeForCycle(
        long agreementId,
        long customerId,
        DateOnly oldestDueDate,
        TimeZoneInfo facilityTimeZone,
        IEnumerable<Notification> candidateNotices)
    {
        var expectedPrefix = $"overdue-cust-{agreementId}-";
        var cycleStartLocal = oldestDueDate.ToDateTime(TimeOnly.MinValue);
        var cycleStartOffset = new DateTimeOffset(cycleStartLocal, facilityTimeZone.GetUtcOffset(cycleStartLocal));

        foreach (var notice in candidateNotices)
        {
            if (notice.UserId != customerId)
                continue;
            if (!string.Equals(notice.TemplateCode, OverdueNoticeTemplateCode, StringComparison.Ordinal))
                continue;
            if (!string.Equals(notice.Status, "sent", StringComparison.OrdinalIgnoreCase))
                continue;
            if (!notice.SentAt.HasValue || notice.SentAt.Value < cycleStartOffset)
                continue;
            if (string.IsNullOrWhiteSpace(notice.DeduplicationKey) ||
                !notice.DeduplicationKey.StartsWith(expectedPrefix, StringComparison.Ordinal))
                continue;

            var suffix = notice.DeduplicationKey[expectedPrefix.Length..];
            if (suffix.Length == 8 &&
                DateOnly.TryParseExact(suffix, "yyyyMMdd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var noticeDate))
            {
                if (noticeDate < oldestDueDate)
                    continue;
            }

            return true;
        }

        return false;
    }

    public static bool IsEligible(
        RentalAgreement agreement,
        DateOnly localToday,
        TimeZoneInfo facilityTimeZone,
        int defaultAfterDays,
        IEnumerable<Notification> candidateNotices)
    {
        if (!string.Equals(agreement.Status, "defaulted", StringComparison.OrdinalIgnoreCase))
            return false;

        var pastDueInvoices = GetEligiblePastDueInvoices(agreement.Invoices, localToday);
        if (pastDueInvoices.Count == 0)
            return false;

        var oldestDueDate = pastDueInvoices[0].DueDate;
        var daysPastDue = localToday.DayNumber - oldestDueDate.DayNumber;
        if (daysPastDue <= defaultAfterDays)
            return false;

        return HasValidOverdueNoticeForCycle(
            agreement.Id,
            agreement.CustomerId,
            oldestDueDate,
            facilityTimeZone,
            candidateNotices);
    }
}
