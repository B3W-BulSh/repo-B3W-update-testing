using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SelfStorageSystem.Contracts.Customer.Reservations;
using SelfStorageSystem.Domain.Common;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Domain.Exceptions;
using SelfStorageSystem.Infrastructure.Common;
using SelfStorageSystem.Infrastructure.Persistence;

namespace SelfStorageSystem.Infrastructure.Services;

internal static class RentalContractSnapshot
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private static readonly JsonElement Text = LoadTerms();

    private static JsonElement LoadTerms()
    {
        using var stream = typeof(RentalContractSnapshot).Assembly.GetManifestResourceStream("RentalTerms.json")
            ?? throw new InvalidOperationException("Missing rental terms.");
        return JsonSerializer.Deserialize<JsonElement>(stream);
    }

    // The browser identifies what was displayed. Only server-owned wording and prices are retained.
    internal static async Task<string?> AcceptAsync(SelfStorageDbContext db, CreateReservationRequest request,
        DateTimeOffset acceptedAt, CancellationToken ct, Contracts.Customer.Facilities.PricingQuoteDto quote)
    {
        if (request.AcceptedTermsVersion == null && request.AcceptedPlans == null && request.AcceptedContract == null)
            return null; // legacy callers have no proof of acceptance

        var day = BusinessDate.FromInstant(acceptedAt);
        var plans = (await BookingPolicy.ResolvePlansAsync(db, day, ct)).OrderBy(p => p.Limit)
            .Select(p => new CreateReservationRequest.AcceptedPlan(p.Code, p.Label, p.MonthlyFee, p.Limit)).ToList();
        var prices = new CreateReservationRequest.ReviewedPrices(quote.BaseMonthlyRate, quote.DepositAmount,
            quote.InsuranceAmount, quote.DailyLateFee, quote.FirstPaymentAmount);
        if (request.AcceptedContract != prices || request.AcceptedTermsVersion != Text.GetProperty("version").GetString() ||
            request.AcceptedPlans == null || !plans.SequenceEqual(request.AcceptedPlans))
            throw AppException.FromError(Error.Conflict("Reservation.TermsChanged",
                "Điều khoản hoặc biểu phí đã thay đổi. Vui lòng tải lại và xác nhận lại / Please reload and accept the updated terms."));

        var policy = await PolicyVersionHelper.GetActivePolicyAsync(db, "rental_terms", day, ct);
        return JsonSerializer.Serialize(new
        {
            acceptedAt, policyId = policy?.Id, policyVersion = policy?.Version, policyContent = policy?.Content,
            text = Text, plans, prices, planCode = request.InsurancePlan,
            declaredValue = request.DeclaredValue
        }, Json);
    }

    // Called once, before inserting an agreement. Later handover, renewal and settlement must not rewrite it.
    internal static async Task CaptureAsync(SelfStorageDbContext db, RentalAgreement agreement,
        DateTimeOffset signedAt, long? unitId, CancellationToken ct)
    {
        if (agreement.ContractSnapshotJson != null) return;
        var reservationId = agreement.ReservationId;
        var accepted = await db.BookingTerms.AsNoTracking().Where(t => t.ReservationId == reservationId)
            .Select(t => t.AcceptedTermsJson).SingleOrDefaultAsync(ct);
        if (accepted == null) return;
        static Exception MissingUnit() => AppException.FromError(Error.Conflict("Reservation.MissingUnit",
            "Chưa có ô kho hợp lệ để lập hợp đồng / A valid unit assignment is required for the contract."));
        unitId ??= await db.UnitAllocations.AsNoTracking().Where(a => a.ReservationId == reservationId)
            .OrderByDescending(a => a.Id).Select(a => (long?)a.StorageUnitId).FirstOrDefaultAsync(ct);
        if (unitId == null)
            throw MissingUnit();
        var unit = await db.StorageUnits.AsNoTracking().Include(u => u.UnitType)
            .SingleOrDefaultAsync(u => u.Id == unitId && u.FacilityId == agreement.FacilityId, ct)
            ?? throw MissingUnit();
        var terms = JsonSerializer.Deserialize<JsonElement>(accepted);
        if (terms.GetProperty("policyId") is { ValueKind: JsonValueKind.Number } id && id.TryGetInt64(out var policyId))
            agreement.PolicyVersionId = policyId;

        var contact = await db.BookingContacts.AsNoTracking().Where(c => c.ReservationId == reservationId)
            .Select(c => new { c.FullName, c.Email, PhoneNumber = (string?)c.PhoneNumber, Address = (string?)c.Address }).SingleOrDefaultAsync(ct)
            ?? await db.CustomerProfiles.AsNoTracking().Where(c => c.UserId == agreement.CustomerId)
                .Select(c => new { c.FullName, c.User.Email, c.User.PhoneNumber, c.Address }).SingleAsync(ct);
        var facility = await db.Facilities.AsNoTracking().SingleAsync(f => f.Id == agreement.FacilityId, ct);
        var type = unit.UnitType;
        agreement.SignedAt = signedAt;
        agreement.ContractSnapshotJson = JsonSerializer.Serialize(new
        {
            schema = 1, signedAt, signedDate = BusinessDate.FromInstant(signedAt), terms,
            customer = contact,
            lessor = new { organisation = "GoBox Self Storage", name = "Nguyễn Ngọc Thạch",
                roleVi = "Đại diện Bên cho thuê", roleEn = "Lessor representative" },
            rental = new
            {
                agreement.AgreementNo, agreement.StartDate, agreement.EndDate,
                monthlyRate = agreement.MonthlyRateSnapshot, agreement.DepositSnapshot,
                facilityName = facility.Name, facilityAddress = facility.AddressLine, facilityCity = facility.City,
                unit.UnitCode, unit.FloorLabel, unit.ZoneLabel, unitTypeName = type.Name,
                dimensions = FormattableString.Invariant($"{type.WidthM:F1}m x {type.LengthM:F1}m x {type.HeightM:F1}m"),
                type.AreaM2, type.VolumeM3
            }
        }, Json);
    }
}
