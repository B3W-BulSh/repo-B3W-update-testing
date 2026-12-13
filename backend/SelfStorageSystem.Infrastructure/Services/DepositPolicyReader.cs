using System.Text.Json;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Infrastructure.Persistence;

namespace SelfStorageSystem.Infrastructure.Services;

/// <summary>
/// Reads deposit_months (integer 1-3, BR-FIN-01 / FR-4-06) from the "deposit" policy version (#151).
/// A missing, malformed or out-of-range value falls back to 1 month, the previous behaviour.
/// </summary>
public static class DepositPolicyReader
{
    public static int ParseMonths(string? content)
    {
        if (string.IsNullOrWhiteSpace(content)) return RentalPolicyConstants.DefaultDepositMonths;
        try
        {
            using var doc = JsonDocument.Parse(content);
            return doc.RootElement.ValueKind == JsonValueKind.Object
                && doc.RootElement.TryGetProperty("deposit_months", out var value)
                && value.ValueKind == JsonValueKind.Number
                && value.TryGetInt32(out var months)
                && months >= RentalPolicyConstants.MinDepositMonths
                && months <= RentalPolicyConstants.MaxDepositMonths
                    ? months
                    : RentalPolicyConstants.DefaultDepositMonths;
        }
        catch (JsonException)
        {
            return RentalPolicyConstants.DefaultDepositMonths;
        }
    }

    public static async Task<int> LoadMonthsAsync(SelfStorageDbContext db, DateOnly day, CancellationToken cancellationToken = default)
    {
        var policy = await PolicyVersionHelper.GetActivePolicyAsync(db, "deposit", day, cancellationToken);
        return ParseMonths(policy?.Content);
    }
}
