using System.Text.Json;
using SelfStorageSystem.Application.Settings;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Infrastructure.Persistence;

namespace SelfStorageSystem.Infrastructure.Services;

/// <summary>Values the BOM controls through the active "renewal" policy version (#153, BR-REN-01).</summary>
public sealed record RenewalPolicy(int InvoiceDaysBeforeExpiry, int MinMonths, int MaxMonths);

/// <summary>
/// Reads the renewal policy. Keys: invoice_days_before_expiry (1–14), min_months and max_months (1–12, min &lt;= max).
/// A missing, malformed or out-of-range value falls back to <see cref="RentalSettings"/> (and 7 days), so a bad
/// stored row can never stop renewals or the lifecycle worker. The renewal invoice hold stays in RentalSettings.
/// </summary>
public static class RenewalPolicyReader
{
    public static RenewalPolicy Defaults(RentalSettings settings) => new(
        RentalPolicyConstants.DefaultRenewalInvoiceDaysBefore,
        settings.MinRenewalMonths,
        settings.MaxRenewalMonths);

    public static RenewalPolicy Parse(string? content, RentalSettings settings)
    {
        var defaults = Defaults(settings);
        if (string.IsNullOrWhiteSpace(content)) return defaults;

        try
        {
            using var doc = JsonDocument.Parse(content);
            if (doc.RootElement.ValueKind != JsonValueKind.Object) return defaults;
            var root = doc.RootElement;

            var days = ReadInt(root, "invoice_days_before_expiry",
                RentalPolicyConstants.MinRenewalInvoiceDaysBefore, RentalPolicyConstants.MaxRenewalInvoiceDaysBefore)
                ?? defaults.InvoiceDaysBeforeExpiry;
            var min = ReadInt(root, "min_months", RentalPolicyConstants.MinRenewalMonths, RentalPolicyConstants.MaxRenewalMonths)
                ?? defaults.MinMonths;
            var max = ReadInt(root, "max_months", RentalPolicyConstants.MinRenewalMonths, RentalPolicyConstants.MaxRenewalMonths)
                ?? defaults.MaxMonths;
            if (min > max) (min, max) = (defaults.MinMonths, defaults.MaxMonths);

            return new RenewalPolicy(days, min, max);
        }
        catch (JsonException)
        {
            return defaults;
        }
    }

    public static async Task<RenewalPolicy> LoadAsync(
        SelfStorageDbContext db,
        DateOnly today,
        RentalSettings settings,
        CancellationToken cancellationToken = default)
    {
        var policy = await PolicyVersionHelper.GetActivePolicyAsync(db, "renewal", today, cancellationToken);
        return Parse(policy?.Content, settings);
    }

    private static int? ReadInt(JsonElement root, string name, int min, int max) =>
        root.TryGetProperty(name, out var value)
        && value.ValueKind == JsonValueKind.Number
        && value.TryGetInt32(out var number)
        && number >= min && number <= max
            ? number
            : null;
}
