using System.Text.Json;
using SelfStorageSystem.Domain.Constants;

namespace SelfStorageSystem.Infrastructure.Services;

// #167, #181. Paid invoice lines are immutable. Only old untagged lines
// may fall back to the original booking's premium and term.
internal static class InsurancePremiumLine
{
    internal static bool Matches(string metadata, bool matchesLegacyTerms)
    {
        if (metadata == "{}") return matchesLegacyTerms;
        using var json = JsonDocument.Parse(metadata);
        var root = json.RootElement;
        return root.ValueKind == JsonValueKind.Object &&
            root.TryGetProperty("serviceKind", out var kind) &&
            kind.ValueKind == JsonValueKind.String && kind.ValueEquals(InvoiceServiceKind.GoodsInsurance);
    }
}
