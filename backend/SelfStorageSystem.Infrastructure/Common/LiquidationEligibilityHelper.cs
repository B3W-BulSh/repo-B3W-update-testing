using System.Globalization;
using System.Text.Json;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Domain.Enums;
using SelfStorageSystem.Infrastructure.Persistence;
using SelfStorageSystem.Infrastructure.Services;

namespace SelfStorageSystem.Infrastructure.Common;

internal static class LiquidationEligibilityHelper
{
    public const int DefaultLiquidationAfterDays = 4;
    public const string OverdueNoticeTemplateCode = "AGREEMENT_OVERDUE";
    public const string CallTicketPrefix = "TCK-CALL-";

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
        DateOnly cycleStartDate,
        TimeZoneInfo facilityTimeZone,
        IEnumerable<Notification> candidateNotices)
    {
        var expectedPrefix = $"overdue-cust-{agreementId}-";
        var cycleStartLocal = cycleStartDate.ToDateTime(TimeOnly.MinValue);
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
                if (noticeDate < cycleStartDate)
                    continue;
            }

            return true;
        }

        return false;
    }

    // A move-out the customer requested on time (RequestMoveOutAsync only accepts dates up to EndDate for
    // non-expired agreements) and that the facility has not finished. The delay is the facility's, so the
    // agreement is not treated as holding the unit past EndDate.
    public static bool HasOnTimeMoveOutInProgress(RentalAgreement agreement)
    {
        var request = agreement.MoveOutRequest;
        return request != null
            && request.Status is not (MoveOutStatusConstants.Completed or MoveOutStatusConstants.Cancelled)
            && request.RequestedMoveOutDate <= agreement.EndDate;
    }

    public static bool IsEligible(
        RentalAgreement agreement,
        DateOnly localToday,
        TimeZoneInfo facilityTimeZone,
        int defaultAfterDays,
        IEnumerable<Notification> candidateNotices,
        bool hasOtherActiveOwner = false)
    {
        if (!string.Equals(agreement.Status, "defaulted", StringComparison.OrdinalIgnoreCase))
            return false;

        if (HasOnTimeMoveOutInProgress(agreement))
            return false;

        var daysPastEndDate = localToday.DayNumber - agreement.EndDate.DayNumber;
        if (daysPastEndDate <= defaultAfterDays)
            return false;

        var activeAlloc = agreement.UnitAllocations.FirstOrDefault(ua => ua.Status == AllocationStatusConstants.Active);
        if (activeAlloc == null || activeAlloc.StorageUnit == null || hasOtherActiveOwner)
            return false;

        var pastDueInvoices = GetEligiblePastDueInvoices(agreement.Invoices, localToday);
        var hasUncompletedUnitHold = agreement.MoveOutRequest?.Status != MoveOutStatusConstants.Completed;
        if (pastDueInvoices.Count == 0 && !hasUncompletedUnitHold)
            return false;

        var cycleStartDate = pastDueInvoices.Count > 0 && pastDueInvoices[0].DueDate < agreement.EndDate
            ? pastDueInvoices[0].DueDate
            : agreement.EndDate;

        return HasValidOverdueNoticeForCycle(
            agreement.Id,
            agreement.CustomerId,
            cycleStartDate,
            facilityTimeZone,
            candidateNotices);
    }
}
