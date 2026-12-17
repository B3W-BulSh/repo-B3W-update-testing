using System.Text.Json;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Infrastructure.Persistence;

namespace SelfStorageSystem.Infrastructure.Services;

/// <summary>
/// #152 / BR-RSV-05: refund tiers when a customer cancels a paid reservation before check-in.
/// Notice is counted in whole days before the start date: at least <see cref="FullRefundMinDays"/> days =
/// 100 % of the rent, at least <see cref="PartialRefundMinDays"/> days = <see cref="PartialRefundPercent"/> %,
/// otherwise (the start date itself) 0 %. The deposit is always refunded in full; the booking fee never.
/// </summary>
public sealed record CancellationPolicy(int FullRefundMinDays, int PartialRefundMinDays, int PartialRefundPercent)
{
    public int RentRefundPercent(int daysBeforeStart) =>
        daysBeforeStart >= FullRefundMinDays ? 100
        : daysBeforeStart >= PartialRefundMinDays ? PartialRefundPercent
        : 0;
}

/// <summary>What a cancellation refunds, split so the customer can see it before confirming.</summary>
public sealed record CancellationRefundBreakdown(
    int DaysBeforeStart,
    int RentRefundPercent,
    decimal DepositRefund,
    decimal RentPaid,
    decimal RentRefund,
    decimal NonRefundable,
    decimal RefundTotal,
    decimal InsuranceRefund = 0m);

public static class CancellationRefundPolicy
{
    public const int DefaultFullRefundMinDays = 3;
    public const int DefaultPartialRefundMinDays = 1;
    public const int DefaultPartialRefundPercent = 50;
    public const int MaxNoticeDays = 60;

    public static CancellationPolicy Defaults { get; } =
        new(DefaultFullRefundMinDays, DefaultPartialRefundMinDays, DefaultPartialRefundPercent);

    /// <summary>
    /// Keys: full_refund_min_days (1-60; the seed's free_before_start_days is read as the same value),
    /// partial_refund_min_days (1..full_refund_min_days), partial_refund_percent (0-100).
    /// Missing or invalid values fall back to the defaults (3 / 1 / 50).
    /// </summary>
    public static CancellationPolicy Parse(string? content)
    {
        if (string.IsNullOrWhiteSpace(content)) return Defaults;
        try
        {
            using var doc = JsonDocument.Parse(content);
            if (doc.RootElement.ValueKind != JsonValueKind.Object) return Defaults;
            var root = doc.RootElement;

            var full = ReadInt(root, "full_refund_min_days", 1, MaxNoticeDays)
                ?? ReadInt(root, "free_before_start_days", 1, MaxNoticeDays)
                ?? DefaultFullRefundMinDays;
            var partial = ReadInt(root, "partial_refund_min_days", 1, MaxNoticeDays) ?? Math.Min(DefaultPartialRefundMinDays, full);
            if (partial > full) partial = Math.Min(DefaultPartialRefundMinDays, full);
            var percent = ReadInt(root, "partial_refund_percent", 0, 100) ?? DefaultPartialRefundPercent;
            return new CancellationPolicy(full, partial, percent);
        }
        catch (JsonException)
        {
            return Defaults;
        }
    }

    public static async Task<CancellationPolicy> LoadAsync(SelfStorageDbContext db, DateOnly day, CancellationToken ct = default)
    {
        var policy = await PolicyVersionHelper.GetActivePolicyAsync(db, "cancellation", day, ct);
        return Parse(policy?.Content);
    }

    /// <summary>
    /// Splits the paid reservation invoices into deposit (refunded in full), rent plus its share of VAT
    /// (refunded at the tier percentage) and booking fee plus its share of VAT (not refunded).
    /// VAT is charged on (rent - discount) + booking fee (PricingEngine), so it is split by that ratio.
    /// An invoice without lines (older data) is treated as rent. The total is capped at <paramref name="refundableCap"/>,
    /// the paid amount not refunded yet.
    /// </summary>
    public static CancellationRefundBreakdown Compute(
        IEnumerable<Invoice> invoices, int daysBeforeStart, CancellationPolicy policy, decimal refundableCap,
        BookingTerms? terms = null)
    {
        var percent = policy.RentRefundPercent(daysBeforeStart);
        decimal deposit = 0m, premium = 0m, rentPaid = 0m, feePaid = 0m;

        foreach (var invoice in invoices)
        {
            var lines = invoice.InvoiceLines;
            if (lines.Count == 0)
            {
                rentPaid += Math.Max(0m, invoice.PaidAmount);
                continue;
            }

            var invoiceDeposit = lines.Where(l => l.LineType == InvoiceLineTypeConstants.Deposit).Sum(l => l.LineAmount ?? 0m);
            var invoiceFee = lines.Where(l => l.LineType == InvoiceLineTypeConstants.BookingFee).Sum(l => l.LineAmount ?? 0m);
            // #181. The caller rejects checked-in reservations. Premium has no VAT or rent tier.
            var insurance = lines.Where(l => l.LineType == InvoiceLineTypeConstants.Service &&
                InsurancePremiumLine.Matches(l.Metadata, terms is { Premium: > 0 } &&
                    terms.ReservationId == invoice.ReservationId && terms.Months == l.Quantity &&
                    terms.Premium == l.LineAmount)).Sum(l => l.LineAmount ?? 0m);
            premium += insurance;
            // #172: the voucher is stored twice - as a negative "discount" line and as invoice.DiscountAmount.
            // Exclude the line here so the discount is subtracted once, below.
            var invoiceRent = lines.Where(l => l.LineType != InvoiceLineTypeConstants.Deposit
                                            && l.LineType != InvoiceLineTypeConstants.BookingFee
                                            && l.LineType != InvoiceLineTypeConstants.Discount)
                .Sum(l => l.LineAmount ?? 0m);

            var netRent = Math.Max(0m, invoiceRent - insurance - invoice.DiscountAmount);
            var taxable = netRent + invoiceFee;
            var rentTax = taxable > 0m
                ? decimal.Round(invoice.TaxAmount * netRent / taxable, 0, MidpointRounding.AwayFromZero)
                : 0m;

            deposit += invoiceDeposit;
            rentPaid += netRent + rentTax;
            feePaid += invoiceFee + (invoice.TaxAmount - rentTax);
        }

        var rentRefund = decimal.Round(rentPaid * percent / 100m, 0, MidpointRounding.AwayFromZero);
        var total = Math.Min(Math.Max(0m, refundableCap), deposit + premium + rentRefund);
        var nonRefundable = Math.Max(0m, rentPaid - rentRefund) + Math.Max(0m, feePaid);
        return new CancellationRefundBreakdown(daysBeforeStart, percent, deposit, rentPaid, rentRefund, nonRefundable, total, premium);
    }

    private static int? ReadInt(JsonElement root, string name, int min, int max) =>
        root.TryGetProperty(name, out var value)
        && value.ValueKind == JsonValueKind.Number
        && value.TryGetInt32(out var number)
        && number >= min && number <= max
            ? number
            : null;
}
