using System.Text.Json;
using SelfStorageSystem.Contracts.Customer.Reservations;
using SelfStorageSystem.Domain.Common;
using SelfStorageSystem.Domain.Exceptions;
using SelfStorageSystem.Infrastructure.Persistence;

namespace SelfStorageSystem.Infrastructure.Services;

public static class BookingPolicy
{
    public sealed record InsurancePlanSpec(string Code, string Label, decimal MonthlyFee, decimal Limit);

    public static readonly IReadOnlyList<InsurancePlanSpec> DefaultInsurancePlans =
    [
        new("BASIC", "Cơ bản", 0m, 2_000_000m),
        new("ADVANCED", "Nâng cao", 20_000m, 10_000_000m),
        new("PREMIUM", "Cao cấp", 50_000m, 20_000_000m)
    ];

    public static int Discount(int months) => months switch
    {
        1 => 0, 3 => 5, 6 => 10, 12 => 15,
        _ => throw AppException.FromError(Error.Validation("Booking.Term", "Chỉ hỗ trợ kỳ thuê 1, 3, 6 hoặc 12 tháng."))
    };

    public static decimal Percent(decimal amount, decimal rate) =>
        Math.Round(amount * rate / 100m, 0, MidpointRounding.AwayFromZero);

    public static (decimal MonthlyFee, decimal Limit, string Label) Plan(string? code) => code switch
    {
        null => (0m, 0m, ""),
        "BASIC" => (0m, 2_000_000m, "Cơ bản"),
        "ADVANCED" => (20_000m, 10_000_000m, "Nâng cao"),
        "PREMIUM" => (50_000m, 20_000_000m, "Cao cấp"),
        _ => throw AppException.FromError(Error.Validation("Booking.Plan", "Gói bảo hiểm không hợp lệ."))
    };

    public static async Task<IReadOnlyList<InsurancePlanSpec>> ResolvePlansAsync(
        SelfStorageDbContext db,
        DateOnly today,
        CancellationToken ct = default)
    {
        var policy = await PolicyVersionHelper.GetActivePolicyAsync(db, "insurance", today, ct);
        if (policy == null || string.IsNullOrWhiteSpace(policy.Content))
            return DefaultInsurancePlans;

        try
        {
            using var doc = JsonDocument.Parse(policy.Content);
            if (!doc.RootElement.TryGetProperty("plans", out var plansEl) || plansEl.ValueKind != JsonValueKind.Array)
                return DefaultInsurancePlans;

            var parsed = new List<InsurancePlanSpec>();
            foreach (var item in plansEl.EnumerateArray())
            {
                var code = item.TryGetProperty("code", out var cEl) ? cEl.GetString()?.Trim().ToUpperInvariant() : null;
                var label = item.TryGetProperty("label", out var lEl) ? lEl.GetString()?.Trim() : null;
                var fee = item.TryGetProperty("monthlyFee", out var fEl) && fEl.TryGetDecimal(out var f) ? f : -1m;
                var cap = item.TryGetProperty("coverCap", out var capEl) && capEl.TryGetDecimal(out var cp) ? cp : 0m;
                if (!string.IsNullOrWhiteSpace(code) && !string.IsNullOrWhiteSpace(label) && fee >= 0m && cap > 0m)
                {
                    parsed.Add(new InsurancePlanSpec(code, label, fee, cap));
                }
            }
            return parsed.Count > 0 && parsed.Any(p => p.MonthlyFee == 0m) ? parsed : DefaultInsurancePlans;
        }
        catch
        {
            return DefaultInsurancePlans;
        }
    }

    public static async Task<(decimal MonthlyFee, decimal Limit, string Label)> ResolvePlanAsync(
        SelfStorageDbContext db,
        string? code,
        DateOnly today,
        CancellationToken ct = default)
    {
        if (code == null) return (0m, 0m, "");
        var plans = await ResolvePlansAsync(db, today, ct);
        var match = plans.FirstOrDefault(p => string.Equals(p.Code, code.Trim(), StringComparison.OrdinalIgnoreCase));
        if (match == null)
            throw AppException.FromError(Error.Validation("Booking.Plan", "Gói bảo hiểm không hợp lệ."));
        return (match.MonthlyFee, match.Limit, match.Label);
    }

    public static void Validate(CreateReservationRequest request)
    {
        var plan = Plan(request.InsurancePlan);
        ValidateWithPlan(request, plan);
    }

    public static async Task ValidateAsync(
        SelfStorageDbContext db,
        CreateReservationRequest request,
        DateOnly today,
        CancellationToken ct = default)
    {
        var plan = await ResolvePlanAsync(db, request.InsurancePlan, today, ct);
        ValidateWithPlan(request, plan);
    }

    private static void ValidateWithPlan(CreateReservationRequest request, (decimal MonthlyFee, decimal Limit, string Label) plan)
    {
        Discount(request.DurationMonths);
        // Legacy clients that send no declaration do not receive an insurance plan.
        if (request.InsurancePlan == null && request.DeclaredValue == null && request.EvidenceImages is { Count: 0 }) return;
        if (request.InsurancePlan == null || request.DeclaredValue is not (> 0 and <= 999_999_999_999_999m)
            || decimal.Truncate(request.DeclaredValue.Value) != request.DeclaredValue)
            throw AppException.FromError(Error.Validation("Booking.Value", "Giá trị hàng phải là số đồng dương."));
        if (request.DeclaredValue.Value > plan.Limit)
            throw AppException.FromError(Error.Validation("Booking.CoverageLimit", "Giá trị hàng vượt mức bảo hiểm tối đa của gói đã chọn."));
        if (request.EvidenceImages is not { Count: >= 1 and <= 5 } ||
            request.EvidenceImages.Any(file => !IsReceipt(file)))
            throw AppException.FromError(Error.Validation("Booking.Evidence", "Cần 1–5 chứng từ JPEG (tối đa 600 KiB) hoặc PDF (tối đa 3 MB)."));
    }

    private static bool IsReceipt(byte[]? file)
    {
        if (file is not { Length: >= 100 and <= 3_000_000 }) return false;
        if (file[0] == 255 && file[1] == 216 && file[2] == 255)
            return file.Length <= 614400 && file[^2] == 255 && file[^1] == 217;

        var bytes = file.AsSpan();
        return bytes.StartsWith("%PDF-"u8) && bytes.IndexOf("startxref"u8) >= 0
            && bytes[^Math.Min(1024, bytes.Length)..].TrimEnd(" \t\r\n"u8).EndsWith("%%EOF"u8);
    }
}
