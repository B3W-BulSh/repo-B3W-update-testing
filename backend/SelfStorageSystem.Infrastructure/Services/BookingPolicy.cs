using SelfStorageSystem.Contracts.Customer.Reservations;
using SelfStorageSystem.Domain.Common;
using SelfStorageSystem.Domain.Exceptions;

namespace SelfStorageSystem.Infrastructure.Services;

internal static class BookingPolicy
{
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
        "BASIC" => (0m, 100_000m, "Cơ bản"),
        "ADVANCED" => (2_000m, 500_000m, "Nâng cao"),
        "PREMIUM" => (5_000m, 1_000_000m, "Cao cấp"),
        _ => throw AppException.FromError(Error.Validation("Booking.Plan", "Gói bảo hiểm không hợp lệ."))
    };

    public static void Validate(CreateReservationRequest request)
    {
        Discount(request.DurationMonths);
        var plan = Plan(request.InsurancePlan);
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
