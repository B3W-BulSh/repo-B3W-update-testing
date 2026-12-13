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
        "BASIC" => (0m, 20_000_000m, "Cơ bản"),
        "ADVANCED" => (50_000m, 200_000_000m, "Nâng cao"),
        "PREMIUM" => (120_000m, 500_000_000m, "Cao cấp"),
        _ => throw AppException.FromError(Error.Validation("Booking.Plan", "Gói bảo hiểm không hợp lệ."))
    };

    public static void Validate(CreateReservationRequest request)
    {
        Discount(request.DurationMonths);
        Plan(request.InsurancePlan);
        // Legacy clients that send no declaration do not receive an insurance plan.
        if (request.InsurancePlan == null && request.DeclaredValue == null && request.EvidenceImages is { Count: 0 }) return;
        if (request.InsurancePlan == null || request.DeclaredValue is not (> 0 and <= 999_999_999_999_999m)
            || decimal.Truncate(request.DeclaredValue.Value) != request.DeclaredValue)
            throw AppException.FromError(Error.Validation("Booking.Value", "Giá trị hàng phải là số đồng dương."));
        if (request.EvidenceImages is not { Count: >= 1 and <= 5 } ||
            request.EvidenceImages.Any(image => image is not { Length: >= 100 and <= 614400 }
                || image[0] != 255 || image[1] != 216 || image[2] != 255 || image[^2] != 255 || image[^1] != 217))
            throw AppException.FromError(Error.Validation("Booking.Evidence", "Cần từ 1 đến 5 ảnh JPEG, tối đa 600 KB mỗi ảnh."));
    }
}
