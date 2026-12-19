using System.ComponentModel.DataAnnotations;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using SelfStorageSystem.Application.Interfaces;
using SelfStorageSystem.Contracts.Common;
using SelfStorageSystem.Contracts.Operations;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Domain.Errors;
using SelfStorageSystem.Domain.Exceptions;
using SelfStorageSystem.Infrastructure.Persistence;

namespace SelfStorageSystem.Infrastructure.Services;

public sealed class BusinessOperationsService(SelfStorageDbContext db) : IBusinessOperationsService
{
    public async Task<PagedResult<OperationsRateDto>> GetRatesAsync(
        OperationsRateQueryParameters query, CancellationToken ct = default)
    {
        var rows = db.FacilityRates.AsNoTracking().Include(r => r.Facility).Include(r => r.UnitType).AsQueryable();
        if (query.FacilityId.HasValue) rows = rows.Where(r => r.FacilityId == query.FacilityId);
        if (query.UnitTypeId.HasValue) rows = rows.Where(r => r.UnitTypeId == query.UnitTypeId);
        if (query.EffectiveOn.HasValue)
            rows = rows.Where(r => r.ValidFrom <= query.EffectiveOn && (r.ValidTo == null || r.ValidTo > query.EffectiveOn));
        return await PageAsync(rows.OrderBy(r => r.FacilityId).ThenBy(r => r.UnitTypeId)
            .ThenByDescending(r => r.ValidFrom).ThenBy(r => r.Id), query.PageNumber, query.PageSize, MapRate, ct);
    }

    public async Task<OperationsRateDto> UpsertRateAsync(
        OperationsUpsertRateRequest request, long actorUserId, CancellationToken ct = default)
    {
        Validate(request);
        await EnsureActorAsync(actorUserId, ct);
        var facility = await GetFacilityAsync(request.FacilityId, ct);
        var unitType = await db.UnitTypes.FirstOrDefaultAsync(t => t.Id == request.UnitTypeId && t.IsActive, ct)
            ?? throw AppException.FromError(OperationsErrors.UnitTypeNotFound);
        var existing = request.Id.HasValue
            ? await db.FacilityRates.FirstOrDefaultAsync(r => r.Id == request.Id, ct)
            : await db.FacilityRates.FirstOrDefaultAsync(r => r.FacilityId == request.FacilityId &&
                r.UnitTypeId == request.UnitTypeId && r.ValidFrom == request.ValidFrom, ct);
        if (request.Id.HasValue && existing is null)
            throw AppException.FromError(OperationsErrors.RateNotFound);

        // Builder pricing must never edit an existing version with the same start date.
        if (request.CreateOnly && (existing is not null || request.ReplaceCurrentRate))
            throw AppException.FromError(OperationsErrors.RateOverlap);

        // #151 / BR-FIN-01: without its own deposit, a rate gets monthly rent x deposit months from the
        // deposit policy in effect on the rate's start date. Saved rates keep their amount (FR-4-04).
        var deposit = request.DepositAmount
            ?? request.MonthlyRate * await DepositPolicyReader.LoadMonthsAsync(db, request.ValidFrom, ct);
        var unchanged = existing is not null && existing.FacilityId == request.FacilityId &&
            existing.UnitTypeId == request.UnitTypeId && existing.MonthlyRate == request.MonthlyRate &&
            existing.DepositAmount == deposit && existing.BookingFee == request.BookingFee &&
            existing.ValidFrom == request.ValidFrom && existing.ValidTo == request.ValidTo;
        if (unchanged)
        {
            existing!.Facility = facility;
            existing.UnitType = unitType;
            return MapRate(existing);
        }

        // #157: a new version replaces the current one from ValidFrom, never in the past and open-ended.
        var replaceCurrent = request.ReplaceCurrentRate && existing is null;
        if (replaceCurrent && (request.Id.HasValue || request.ValidTo.HasValue ||
                               request.ValidFrom < PolicyVersionHelper.GetBusinessToday()))
            throw AppException.FromError(OperationsErrors.RateReplaceInvalid);

        if (existing is not null && await db.Reservations.AnyAsync(r => r.FacilityRateId == existing.Id, ct))
        {
            // Historical snapshots stay immutable, but an operator can close a version
            // and introduce a new one without invalidating any reservation's start date.
            if (existing.FacilityId != request.FacilityId || existing.UnitTypeId != request.UnitTypeId ||
                existing.MonthlyRate != request.MonthlyRate || existing.DepositAmount != deposit ||
                existing.BookingFee != request.BookingFee || existing.ValidFrom != request.ValidFrom ||
                (request.ValidTo.HasValue && await db.Reservations.AnyAsync(r =>
                    r.FacilityRateId == existing.Id && r.StartDate >= request.ValidTo.Value, ct)))
                throw AppException.FromError(OperationsErrors.RateInUse);
        }
        var effectiveRange = await db.PriceRanges
            .AsNoTracking()
            .Where(p => p.UnitTypeId == request.UnitTypeId &&
                p.ValidFrom <= request.ValidFrom && (p.ValidTo == null || p.ValidTo > request.ValidFrom))
            .OrderByDescending(p => p.ValidFrom)
            .FirstOrDefaultAsync(ct);
        if (effectiveRange is null ||
            request.MonthlyRate < effectiveRange.MinMonthlyRate ||
            request.MonthlyRate > effectiveRange.MaxMonthlyRate)
        {
            var detail = effectiveRange is null
                ? "Chưa có khung giá hiệu lực cho loại kho này vào ngày áp dụng."
                : $"Tiền thuê tháng phải nằm trong khung giá hiệu lực ({effectiveRange.MinMonthlyRate:N0} - {effectiveRange.MaxMonthlyRate:N0} đ).";
            throw AppException.FromError(SelfStorageSystem.Domain.Common.Error.Validation(
                OperationsErrors.PriceOutsideRange.Code, detail));
        }

        await using var replaceTransaction = replaceCurrent && db.Database.IsSqlServer() && db.Database.CurrentTransaction is null
            ? await db.Database.BeginTransactionAsync(ct)
            : null;
        if (replaceCurrent)
            await CloseCurrentRatesAtAsync(request.FacilityId, request.UnitTypeId, request.ValidFrom, actorUserId, ct);

        var id = existing?.Id ?? 0;
        // Effective periods use [ValidFrom, ValidTo), matching the SQL triggers.
        if (await db.FacilityRates.AnyAsync(r => r.Id != id && r.FacilityId == request.FacilityId &&
            r.UnitTypeId == request.UnitTypeId && (r.ValidTo == null || request.ValidFrom < r.ValidTo) &&
            (request.ValidTo == null || r.ValidFrom < request.ValidTo), ct))
            throw AppException.FromError(OperationsErrors.RateOverlap);

        var old = existing is null ? null : JsonSerializer.Serialize(MapRate(existing));
        var rate = existing ?? new FacilityRate { CreatedAt = DateTimeOffset.UtcNow, CreatedBy = actorUserId };
        rate.FacilityId = facility.Id;
        rate.Facility = facility;
        rate.UnitTypeId = unitType.Id;
        rate.UnitType = unitType;
        rate.MonthlyRate = request.MonthlyRate;
        rate.DepositAmount = deposit;
        rate.BookingFee = request.BookingFee;
        rate.ValidFrom = request.ValidFrom;
        rate.ValidTo = request.ValidTo;
        if (existing is null) db.FacilityRates.Add(rate);
        await SaveWithAuditAsync(actorUserId, nameof(FacilityRate), existing?.Id.ToString() ??
            $"{rate.FacilityId}:{rate.UnitTypeId}:{rate.ValidFrom:yyyy-MM-dd}", old, MapRate(rate), ct);
        if (replaceTransaction != null)
            await replaceTransaction.CommitAsync(ct);
        return MapRate(rate);
    }

    /// <summary>
    /// #157: ends every rate of this facility and unit type that is still in effect on <paramref name="from"/>
    /// (valid_to is exclusive, so it ends at <paramref name="from"/>). A rate that starts on or after
    /// <paramref name="from"/> is not touched: the call is rejected with RateOverlap before anything changes. A rate used by a reservation
    /// that starts on or after <paramref name="from"/> cannot be shortened (RateInUse). Saved before the new
    /// row is inserted so the no-overlap trigger never sees two open rates.
    /// </summary>
    private async Task CloseCurrentRatesAtAsync(long facilityId, long unitTypeId, DateOnly from, long actorUserId, CancellationToken ct)
    {
        // Check first, so nothing is closed when the new version would overlap a scheduled one anyway.
        if (await db.FacilityRates.AnyAsync(r => r.FacilityId == facilityId && r.UnitTypeId == unitTypeId && r.ValidFrom >= from, ct))
            throw AppException.FromError(OperationsErrors.RateOverlap);

        var current = await db.FacilityRates
            .Where(r => r.FacilityId == facilityId && r.UnitTypeId == unitTypeId &&
                        r.ValidFrom < from && (r.ValidTo == null || r.ValidTo > from))
            .ToListAsync(ct);
        foreach (var rate in current)
        {
            if (await db.Reservations.AnyAsync(r => r.FacilityRateId == rate.Id && r.StartDate >= from, ct))
                throw AppException.FromError(OperationsErrors.RateInUse);
            var before = JsonSerializer.Serialize(MapRate(rate));
            rate.ValidTo = from;
            await SaveWithAuditAsync(actorUserId, nameof(FacilityRate), rate.Id.ToString(), before, MapRate(rate), ct);
        }
    }

    public async Task<IReadOnlyList<OperationsRateDto>> BulkUpsertRatesAsync(
        BulkUpsertRatesRequest request, long actorUserId, CancellationToken ct = default)
    {
        if (request == null || request.Rates == null || request.Rates.Count == 0)
            throw AppException.FromError(OperationsErrors.InvalidRequest);

        await EnsureActorAsync(actorUserId, ct);
        var facility = await GetFacilityAsync(request.FacilityId, ct);

        // Pre-validate all unit types exist in 1 batch query
        var unitTypeIds = request.Rates.Select(r => r.UnitTypeId).Distinct().ToList();
        var existingUnitTypeIds = await db.UnitTypes
            .Where(t => unitTypeIds.Contains(t.Id) && t.IsActive)
            .Select(t => t.Id)
            .ToListAsync(ct);

        if (existingUnitTypeIds.Count != unitTypeIds.Count)
            throw AppException.FromError(OperationsErrors.UnitTypeNotFound);

        // Atomic transaction boundary for the entire bulk batch
        IDbContextTransaction? transaction = null;
        if (db.Database.IsSqlServer())
        {
            transaction = await db.Database.BeginTransactionAsync(ct);
        }

        try
        {
            var results = new List<OperationsRateDto>();
            foreach (var rateItem in request.Rates)
            {
                var singleRequest = new OperationsUpsertRateRequest
                {
                    FacilityId = request.FacilityId,
                    UnitTypeId = rateItem.UnitTypeId,
                    MonthlyRate = rateItem.MonthlyRate,
                    DepositAmount = rateItem.DepositAmount,
                    BookingFee = rateItem.BookingFee,
                    ValidFrom = request.ValidFrom,
                    ValidTo = request.ValidTo
                };
                var result = await UpsertRateAsync(singleRequest, actorUserId, ct);
                results.Add(result);
            }

            if (transaction != null)
            {
                await transaction.CommitAsync(ct);
            }

            return results;
        }
        catch
        {
            if (transaction != null)
            {
                await transaction.RollbackAsync(ct);
            }
            throw;
        }
        finally
        {
            if (transaction != null)
            {
                await transaction.DisposeAsync();
            }
        }
    }

    public async Task<PagedResult<OperationsFeeDto>> GetFeesAsync(
        OperationsFeeQueryParameters query, CancellationToken ct = default)
    {
        var rows = db.FeeRules.AsNoTracking().Include(r => r.Facility).AsQueryable();
        if (query.GlobalOnly) rows = rows.Where(r => r.FacilityId == null);
        else if (query.FacilityId.HasValue) rows = rows.Where(r => r.FacilityId == query.FacilityId || r.FacilityId == null);
        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var search = query.Search.Trim().ToUpperInvariant();
            rows = rows.Where(r => r.Code.ToUpper().Contains(search));
        }
        if (!string.IsNullOrWhiteSpace(query.FeeType))
        {
            var type = query.FeeType.Trim().ToLowerInvariant();
            rows = rows.Where(r => r.FeeType == type);
        }
        if (query.IsActive.HasValue) rows = rows.Where(r => r.IsActive == query.IsActive);
        if (query.EffectiveOn.HasValue)
            rows = rows.Where(r => r.ValidFrom <= query.EffectiveOn && (r.ValidTo == null || r.ValidTo > query.EffectiveOn));
        return await PageAsync(rows.OrderBy(r => r.Code).ThenBy(r => r.FacilityId)
            .ThenByDescending(r => r.ValidFrom).ThenBy(r => r.Id), query.PageNumber, query.PageSize, MapFee, ct);
    }

    public async Task<OperationsFeeDto> UpsertFeeAsync(
        OperationsUpsertFeeRequest request, long actorUserId, CancellationToken ct = default)
    {
        Validate(request);
        await EnsureActorAsync(actorUserId, ct);
        var facility = request.FacilityId.HasValue ? await GetFacilityAsync(request.FacilityId.Value, ct) : null;
        var code = request.Code.Trim().ToUpperInvariant();
        var type = request.FeeType.Trim().ToLowerInvariant();
        var method = request.CalculationMethod.Trim().ToLowerInvariant();
        var conditions = ValidateFeeConditions(request, type, method);
        var existing = request.Id.HasValue
            ? await db.FeeRules.FirstOrDefaultAsync(f => f.Id == request.Id, ct)
            : await db.FeeRules.FirstOrDefaultAsync(f => f.FacilityId == request.FacilityId &&
                f.Code.ToUpper() == code && f.ValidFrom == request.ValidFrom, ct);
        if (request.CreateOnly && existing is not null)
            throw AppException.FromError(OperationsErrors.FeeOverlap);
        if (request.Id.HasValue && existing is null)
            throw AppException.FromError(OperationsErrors.FeeNotFound);
        var id = existing?.Id ?? 0;
        if (await db.FeeRules.AnyAsync(f => f.Id != id && f.FacilityId == request.FacilityId &&
            f.Code.ToUpper() == code && (f.ValidTo == null || request.ValidFrom < f.ValidTo) &&
            (request.ValidTo == null || f.ValidFrom < request.ValidTo), ct))
            throw AppException.FromError(OperationsErrors.FeeOverlap);
        var old = existing is null ? null : JsonSerializer.Serialize(MapFee(existing));
        var fee = existing ?? new FeeRule { CreatedAt = DateTimeOffset.UtcNow, CreatedBy = actorUserId };
        fee.FacilityId = request.FacilityId;
        fee.Facility = facility;
        fee.Code = code;
        fee.FeeType = type;
        fee.CalculationMethod = method;
        fee.Amount = request.Amount;
        fee.RatePercent = request.RatePercent;
        fee.GraceDays = request.GraceDays;
        fee.Conditions = conditions;
        fee.ValidFrom = request.ValidFrom;
        fee.ValidTo = request.ValidTo;
        fee.IsActive = request.IsActive;
        if (existing is null) db.FeeRules.Add(fee);
        await SaveWithAuditAsync(actorUserId, nameof(FeeRule), existing?.Id.ToString() ??
            $"{request.FacilityId}:{code}:{request.ValidFrom:yyyy-MM-dd}", old, MapFee(fee), ct);
        return MapFee(fee);
    }

    public async Task<PagedResult<OperationsPromotionDto>> GetPromotionsAsync(
        OperationsPromotionQueryParameters query, CancellationToken ct = default)
    {
        var rows = db.Promotions.AsNoTracking().Include(p => p.PromotionRules).AsQueryable();
        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var search = query.Search.Trim().ToUpperInvariant();
            rows = rows.Where(p => p.Code.ToUpper().Contains(search) || p.Name.ToUpper().Contains(search));
        }
        if (!string.IsNullOrWhiteSpace(query.DiscountType))
        {
            var type = query.DiscountType.Trim().ToLowerInvariant();
            rows = rows.Where(p => p.DiscountType == type);
        }
        if (query.IsActive.HasValue) rows = rows.Where(p => p.IsActive == query.IsActive);
        if (query.EffectiveAt.HasValue)
            rows = rows.Where(p => p.ValidFrom <= query.EffectiveAt && p.ValidTo >= query.EffectiveAt);
        var ordered = rows.OrderByDescending(p => p.CreatedAt).ThenBy(p => p.Id);
        var pageSize = query.PageSize <= 0
            ? OperationsConstants.DefaultPageSize
            : Math.Min(query.PageSize, OperationsConstants.MaxPageSize);
        var pageNumber = Math.Clamp(
            query.PageNumber <= 0 ? OperationsConstants.DefaultPageNumber : query.PageNumber,
            1,
            int.MaxValue / pageSize);
        var totalCount = await ordered.CountAsync(ct);
        var entities = await ordered.Skip((pageNumber - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        var promoIds = entities.Select(p => p.Id).ToList();
        var usedCounts = promoIds.Count == 0
            ? new Dictionary<long, int>()
            : await db.PromotionRedemptions.AsNoTracking()
                .Where(pr => promoIds.Contains(pr.PromotionId) && pr.Status != PromotionRedemptionStatusConstants.Released)
                .GroupBy(pr => pr.PromotionId)
                .Select(g => new { PromotionId = g.Key, Count = g.Count() })
                .ToDictionaryAsync(x => x.PromotionId, x => x.Count, ct);
        return new PagedResult<OperationsPromotionDto>
        {
            Items = entities.Select(p => MapPromotion(p, usedCounts.GetValueOrDefault(p.Id))).ToList(),
            PageNumber = pageNumber,
            PageSize = pageSize,
            TotalCount = totalCount
        };
    }

    public async Task<OperationsPromotionDto> CreatePromotionAsync(
        OperationsCreatePromotionRequest request, long actorUserId, CancellationToken ct = default)
    {
        Validate(request);
        await EnsureActorAsync(actorUserId, ct);
        var code = request.Code.Trim().ToUpperInvariant();
        if (await db.Promotions.AnyAsync(p => p.Code.ToUpper() == code, ct))
            throw AppException.FromError(OperationsErrors.DuplicatePromotionCode);
        var rules = new List<PromotionRule>();
        var types = new HashSet<string>(StringComparer.Ordinal);
        foreach (var rule in request.Rules)
        {
            if (rule is null) throw AppException.FromError(OperationsErrors.InvalidPromotionRule);
            Validate(rule);
            var type = rule.RuleType.Trim().ToLowerInvariant();
            var op = rule.Operator.Trim().ToLowerInvariant();
            if (!types.Add(type) || !long.TryParse(rule.RuleValue, NumberStyles.None, CultureInfo.InvariantCulture, out var value) || value <= 0)
                throw AppException.FromError(OperationsErrors.InvalidPromotionRule);
            if (type == PromotionRuleTypeConstants.Facility && op == OperationsConstants.EqualOperator)
                await GetFacilityAsync(value, ct);
            else if (type == PromotionRuleTypeConstants.UnitType && op == OperationsConstants.EqualOperator)
            {
                if (!await db.UnitTypes.AnyAsync(t => t.Id == value && t.IsActive, ct))
                    throw AppException.FromError(OperationsErrors.UnitTypeNotFound);
            }
            else if (type != OperationsConstants.MinMonthsRuleType ||
                op != OperationsConstants.GreaterThanOrEqualOperator || value > 12)
                throw AppException.FromError(OperationsErrors.InvalidPromotionRule);
            rules.Add(new PromotionRule { RuleType = type, Operator = op, RuleValue = value.ToString(CultureInfo.InvariantCulture) });
        }
        var promotion = new Promotion
        {
            Code = code, Name = request.Name.Trim(), Description = request.Description?.Trim(),
            DiscountType = request.DiscountType.Trim().ToLowerInvariant(), DiscountValue = request.DiscountValue,
            MaxDiscountAmount = request.MaxDiscountAmount, UsageLimit = request.UsageLimit,
            PerCustomerLimit = request.PerCustomerLimit, ValidFrom = request.ValidFrom, ValidTo = request.ValidTo,
            IsActive = request.IsActive, CreatedBy = actorUserId, CreatedAt = DateTimeOffset.UtcNow,
            PromotionRules = rules
        };
        db.Promotions.Add(promotion);
        await SaveWithAuditAsync(actorUserId, nameof(Promotion), code, null, MapPromotion(promotion), ct);
        return MapPromotion(promotion);
    }

    public async Task<OperationsPromotionDto> UpdatePromotionStatusAsync(long id,
        OperationsUpdatePromotionStatusRequest request, long actorUserId, CancellationToken ct = default)
    {
        Validate(request);
        await EnsureActorAsync(actorUserId, ct);
        var promotion = await db.Promotions.Include(p => p.PromotionRules).FirstOrDefaultAsync(p => p.Id == id, ct)
            ?? throw AppException.FromError(OperationsErrors.PromotionNotFound);
        var old = JsonSerializer.Serialize(MapPromotion(promotion));
        promotion.IsActive = request.IsActive!.Value;
        var usedCount = await db.PromotionRedemptions.AsNoTracking()
            .CountAsync(pr => pr.PromotionId == promotion.Id && pr.Status != PromotionRedemptionStatusConstants.Released, ct);
        var updatedDto = MapPromotion(promotion, usedCount);
        await SaveWithAuditAsync(actorUserId, nameof(Promotion), id.ToString(), old, updatedDto, ct);
        return updatedDto;
    }

    public async Task<OperationsFacilityDto> CreateFacilityAsync(
        OperationsCreateFacilityRequest request, long actorUserId, CancellationToken ct = default)
    {
        Validate(request);
        await EnsureActorAsync(actorUserId, ct);
        ValidateTimezone(request.Timezone);
        var code = request.Code.Trim().ToUpperInvariant();
        if (await db.Facilities.AnyAsync(f => f.Code.ToUpper() == code, ct))
            throw AppException.FromError(OperationsErrors.DuplicateFacilityCode);
        var facility = new Facility { CreatedAt = DateTimeOffset.UtcNow };
        ApplyFacility(facility, request);
        db.Facilities.Add(facility);
        await SaveWithAuditAsync(actorUserId, nameof(Facility), code, null, MapFacility(facility), ct);
        return MapFacility(facility);
    }

    public async Task<OperationsFacilityDto> UpdateFacilityAsync(
        OperationsUpdateFacilityRequest request, long actorUserId, CancellationToken ct = default)
    {
        Validate(request);
        await EnsureActorAsync(actorUserId, ct);
        ValidateTimezone(request.Timezone);
        var facility = await GetFacilityAsync(request.Id, ct);
        var code = request.Code.Trim().ToUpperInvariant();
        if (await db.Facilities.AnyAsync(f => f.Id != request.Id && f.Code.ToUpper() == code, ct))
            throw AppException.FromError(OperationsErrors.DuplicateFacilityCode);
        var old = JsonSerializer.Serialize(MapFacility(facility));
        ApplyFacility(facility, request);
        await SaveWithAuditAsync(actorUserId, nameof(Facility), facility.Id.ToString(), old, MapFacility(facility), ct);
        return MapFacility(facility);
    }

    public async Task<PagedResult<OperationsFacilityDto>> GetFacilitiesAsync(
        OperationsFacilityQueryParameters query, CancellationToken ct = default)
    {
        var rows = db.Facilities.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            var search = query.Search.Trim().ToLower();
            rows = rows.Where(f => f.Code.ToLower().Contains(search) || f.Name.ToLower().Contains(search) || f.City.ToLower().Contains(search));
        }
        if (!string.IsNullOrWhiteSpace(query.Status))
        {
            var status = query.Status.Trim().ToLower();
            rows = rows.Where(f => f.Status.ToLower() == status);
        }
        if (!string.IsNullOrWhiteSpace(query.City))
        {
            var city = query.City.Trim().ToLower();
            rows = rows.Where(f => f.City.ToLower().Contains(city));
        }

        return await PageAsync(rows.OrderBy(f => f.City).ThenBy(f => f.Name).ThenBy(f => f.Id),
            query.PageNumber, query.PageSize, MapFacility, ct);
    }

    private static void ApplyFacility(Facility facility, OperationsCreateFacilityRequest request)
    {
        facility.Code = request.Code.Trim().ToUpperInvariant();
        facility.Name = request.Name.Trim();
        facility.AddressLine = request.AddressLine.Trim();
        facility.City = request.City.Trim();
        facility.Ward = request.Ward?.Trim();
        facility.District = request.District?.Trim();
        facility.Latitude = request.Latitude;
        facility.Longitude = request.Longitude;
        facility.Timezone = request.Timezone.Trim();
        facility.OpeningTime = request.OpeningTime;
        facility.ClosingTime = request.ClosingTime;
        facility.Status = request.Status.Trim().ToLowerInvariant();
        facility.UpdatedAt = DateTimeOffset.UtcNow;
    }

    private async Task EnsureActorAsync(long actorUserId, CancellationToken ct)
    {
        if (!await db.Users.AnyAsync(u => u.Id == actorUserId && u.Status == UserStatusConstants.Active, ct))
            throw AppException.FromError(SelfStorageSystem.Domain.Common.Error.Forbidden(
                "Operations.ActorInactive", "The acting user must be an active account."));
    }

    private async Task<Facility> GetFacilityAsync(long id, CancellationToken ct) =>
        await db.Facilities.FirstOrDefaultAsync(f => f.Id == id, ct)
            ?? throw AppException.FromError(OperationsErrors.FacilityNotFound);

    private static void Validate(object request)
    {
        var results = new List<ValidationResult>();
        if (!Validator.TryValidateObject(request, new ValidationContext(request), results, true))
            throw AppException.FromError(SelfStorageSystem.Domain.Common.Error.Validation(
                OperationsErrors.InvalidRequest.Code, string.Join(" ", results.Select(r => r.ErrorMessage))));
    }

    private static void ValidateTimezone(string timezone)
    {
        try { TimeZoneInfo.FindSystemTimeZoneById(timezone.Trim()); }
        catch (TimeZoneNotFoundException) { throw AppException.FromError(OperationsErrors.InvalidTimezone); }
        catch (InvalidTimeZoneException) { throw AppException.FromError(OperationsErrors.InvalidTimezone); }
    }

    private static string ValidateFeeConditions(OperationsUpsertFeeRequest request, string type, string method)
    {
        try
        {
            using var doc = JsonDocument.Parse(request.Conditions);
            if (doc.RootElement.ValueKind != JsonValueKind.Object) throw AppException.FromError(OperationsErrors.InvalidRequest);
            if (type == OperationsConstants.LateFeeType &&
                (method != OperationsConstants.PercentageCalculationMethod ||
                 request.RatePercent != OperationsConstants.DefaultLateFeeRatePercent || request.GraceDays != 0 ||
                 !doc.RootElement.TryGetProperty("base", out var basis) || basis.ValueKind != JsonValueKind.String ||
                 basis.GetString() != "daily_rent" ||
                 (doc.RootElement.TryGetProperty("start_day", out var day) &&
                  (day.ValueKind != JsonValueKind.Number || !day.TryGetInt32(out var start) || start != 1))))
                throw AppException.FromError(OperationsErrors.InvalidLateFee);
            return doc.RootElement.GetRawText();
        }
        catch (JsonException) { throw AppException.FromError(OperationsErrors.InvalidRequest); }
    }

    private async Task<string?> ResolveActorRoleAsync(long actorUserId, CancellationToken ct)
    {
        var roleCodes = await db.UserRoles
            .AsNoTracking()
            .Where(ur => ur.UserId == actorUserId)
            .Select(ur => ur.Role.Code)
            .ToListAsync(ct);

        if (roleCodes.Count == 0)
            return null;

        string[] priority =
        [
            RoleConstants.BusinessOperationsManager,
            RoleConstants.SystemAdministrator,
            RoleConstants.FacilityManager,
            RoleConstants.FacilityStaff,
            RoleConstants.Customer
        ];

        foreach (var candidate in priority)
        {
            if (roleCodes.Any(c => string.Equals(c, candidate, StringComparison.OrdinalIgnoreCase)))
                return candidate;
        }

        return roleCodes[0];
    }

    private async Task SaveWithAuditAsync(long actorUserId, string entityType, string entityId,
        string? oldValues, object newValues, CancellationToken ct, string? action = null)
    {
        if (entityId.Length > 255) entityId = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(entityId)));
        var actorRole = await ResolveActorRoleAsync(actorUserId, ct);
        // A single SaveChanges makes the configuration change and its audit record atomic.
        db.AuditLogs.Add(new AuditLog
        {
            ActorUserId = actorUserId, ActorRole = actorRole, EntitySchema = AdminConstants.DefaultAuditSchema,
            EntityType = entityType, EntityId = entityId,
            Action = action ?? (oldValues is null ? AuditActionConstants.Create : AuditActionConstants.Update),
            OldValues = oldValues, NewValues = JsonSerializer.Serialize(newValues), OccurredAt = DateTimeOffset.UtcNow
        });
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException ex) when (ex.InnerException is SqlException sql &&
            sql.Number is 2601 or 2627 or 51003 or 51004 or 51005)
        {
            throw AppException.FromError(OperationsErrors.Conflict, ex);
        }
        catch (DbUpdateException ex) when (ex.InnerException is SqlException sql && sql.Number is 547 or 51022)
        {
            throw AppException.FromError(OperationsErrors.InvalidRequest, ex);
        }
    }

    private static DateOnly GetBusinessToday() => PolicyVersionHelper.GetBusinessToday();

    public async Task<IReadOnlyList<OperationsPolicyVersionDto>> GetPolicyVersionsAsync(
        string? policyType,
        CancellationToken cancellationToken = default)
    {
        var today = GetBusinessToday();
        var query = db.PolicyVersions.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(policyType))
        {
            var normalized = policyType.Trim().ToLowerInvariant();
            query = query.Where(p => p.PolicyType == normalized);
        }

        var items = await query
            .OrderBy(p => p.PolicyType)
            .ThenByDescending(p => p.ValidFrom)
            .ThenByDescending(p => p.Id)
            .ToListAsync(cancellationToken);

        return items.Select(p => MapPolicy(p, today)).ToList();
    }

    public async Task<OperationsPolicyVersionDto> CreatePolicyVersionAsync(
        OperationsCreatePolicyVersionRequest request,
        long actorUserId,
        CancellationToken cancellationToken = default)
    {
        var policyType = NormalizePolicyType(request.PolicyType);
        EnsurePolicyTypeApplied(policyType);
        var version = (request.Version ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(version))
            throw AppException.FromError(OperationsErrors.InvalidRequest);

        var today = GetBusinessToday();
        var validFrom = request.ValidFrom ?? today;
        if (validFrom < today)
            throw AppException.FromError(OperationsErrors.InvalidDates);
        // A version runs until the next one replaces it; an end date would leave a gap in the timeline.
        if (request.ValidTo.HasValue)
            throw AppException.FromError(OperationsErrors.PolicyValidToNotSupported);

        var normalizedContent = ValidateAndNormalizePolicyContent(policyType, request.Content ?? string.Empty);

        var duplicateVersion = await db.PolicyVersions.AnyAsync(
            p => p.PolicyType == policyType && p.Version == version,
            cancellationToken);
        if (duplicateVersion)
            throw AppException.FromError(OperationsErrors.PolicyVersionDuplicate);

        await using var transaction = db.Database.IsSqlServer()
            ? await db.Database.BeginTransactionAsync(cancellationToken)
            : null;

        await ClearTimelineFromAsync(policyType, validFrom, keepId: null, actorUserId, cancellationToken);

        var entity = new PolicyVersion
        {
            PolicyType = policyType,
            Version = version,
            Content = normalizedContent,
            ValidFrom = validFrom,
            ValidTo = null,
            CreatedBy = actorUserId,
            CreatedAt = DateTimeOffset.UtcNow
        };
        db.PolicyVersions.Add(entity);

        await SaveWithAuditAsync(actorUserId, "PolicyVersion", $"{policyType}:{version}", null,
            new { entity.PolicyType, entity.Version, entity.ValidFrom, entity.ValidTo, entity.Content },
            cancellationToken);

        if (transaction != null)
            await transaction.CommitAsync(cancellationToken);

        return MapPolicy(entity, today);
    }

    public async Task<OperationsPolicyVersionDto> ActivatePolicyVersionAsync(
        long id,
        long actorUserId,
        CancellationToken cancellationToken = default)
    {
        var entity = await db.PolicyVersions.FirstOrDefaultAsync(p => p.Id == id, cancellationToken)
            ?? throw AppException.FromError(OperationsErrors.PolicyNotFound);
        EnsurePolicyTypeApplied(entity.PolicyType);

        var today = GetBusinessToday();
        // Re-opening an ended version would overlap the versions that ran after it and rewrite history.
        if (PolicyVersionHelper.GetState(entity, today) == PolicyVersionHelper.StateExpired)
            throw AppException.FromError(OperationsErrors.PolicyVersionExpired);

        var oldValues = JsonSerializer.Serialize(new { entity.ValidFrom, entity.ValidTo });
        var from = entity.ValidFrom > today ? today : entity.ValidFrom;

        await using var transaction = db.Database.IsSqlServer()
            ? await db.Database.BeginTransactionAsync(cancellationToken)
            : null;

        // From today on, this version is the only one: close the current one, drop later schedules.
        await ClearTimelineFromAsync(entity.PolicyType, today, keepId: entity.Id, actorUserId, cancellationToken);

        entity.ValidFrom = from;
        entity.ValidTo = null;

        await SaveWithAuditAsync(actorUserId, "PolicyVersion", entity.Id.ToString(), oldValues,
            new { entity.Id, entity.PolicyType, entity.Version, entity.ValidFrom, entity.ValidTo },
            cancellationToken);

        if (transaction != null)
            await transaction.CommitAsync(cancellationToken);

        return MapPolicy(entity, today);
    }

    /// <summary>
    /// Makes room for a version that starts on <paramref name="from"/> and runs open-ended
    /// (valid_to is exclusive). A version that started earlier is closed at <paramref name="from"/>;
    /// a version that starts on or after it was never applied before that day, so it is removed,
    /// unless an agreement already uses it. Saved before the caller writes its own row, so the
    /// overlap trigger never sees two open versions.
    /// </summary>
    private async Task ClearTimelineFromAsync(string policyType, DateOnly from, long? keepId,
        long actorUserId, CancellationToken ct)
    {
        var overlapping = await db.PolicyVersions
            .Where(p => p.PolicyType == policyType
                     && (keepId == null || p.Id != keepId)
                     && (p.ValidTo == null || p.ValidTo > from))
            .ToListAsync(ct);
        if (overlapping.Count == 0) return;

        var replacedIds = overlapping.Where(p => p.ValidFrom >= from).Select(p => p.Id).ToList();
        if (replacedIds.Count > 0 &&
            await db.RentalAgreements.AnyAsync(a => replacedIds.Contains(a.PolicyVersionId), ct))
            throw AppException.FromError(OperationsErrors.PolicyVersionInUse);

        var now = DateTimeOffset.UtcNow;
        var actorRole = await ResolveActorRoleAsync(actorUserId, ct);
        foreach (var existing in overlapping)
        {
            var before = JsonSerializer.Serialize(new { existing.Id, existing.Version, existing.ValidFrom, existing.ValidTo });
            string action;
            if (existing.ValidFrom >= from)
            {
                db.PolicyVersions.Remove(existing);
                action = AuditActionConstants.Delete;
            }
            else
            {
                existing.ValidTo = from;
                action = AuditActionConstants.Update;
            }

            db.AuditLogs.Add(new AuditLog
            {
                ActorUserId = actorUserId, ActorRole = actorRole, EntitySchema = AdminConstants.DefaultAuditSchema,
                EntityType = "PolicyVersion", EntityId = existing.Id.ToString(), Action = action,
                OldValues = before,
                NewValues = action == AuditActionConstants.Delete
                    ? null
                    : JsonSerializer.Serialize(new { existing.Id, existing.Version, existing.ValidFrom, existing.ValidTo }),
                OccurredAt = now
            });
        }

        await SavePolicyTimelineAsync(ct);
    }

    private async Task SavePolicyTimelineAsync(CancellationToken ct)
    {
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException ex) when (ex.InnerException is SqlException sql && sql.Number is 547)
        {
            // A row being removed got an agreement after the check above.
            throw AppException.FromError(OperationsErrors.PolicyVersionInUse, ex);
        }
        catch (DbUpdateException ex) when (ex.InnerException is SqlException sql && sql.Number is 51004)
        {
            throw AppException.FromError(OperationsErrors.Conflict, ex);
        }
    }

    private static void EnsurePolicyTypeApplied(string policyType)
    {
        if (!PolicyVersionHelper.AppliedPolicyTypes.Contains(policyType))
            throw AppException.FromError(OperationsErrors.PolicyTypeNotApplied);
    }

    private static string NormalizePolicyType(string policyType)
    {
        var normalized = (policyType ?? string.Empty).Trim().ToLowerInvariant();
        if (normalized is "rental_terms" or "deposit" or "cancellation" or "renewal" or "move_out" or "overdue" or "insurance")
            return normalized;
        throw AppException.FromError(OperationsErrors.InvalidRequest);
    }

    private static string ValidateAndNormalizePolicyContent(string policyType, string content)
    {
        if (string.IsNullOrWhiteSpace(content))
            throw AppException.FromError(OperationsErrors.InvalidRequest);

        try
        {
            using var doc = JsonDocument.Parse(content);
            if (doc.RootElement.ValueKind != JsonValueKind.Object)
                throw AppException.FromError(OperationsErrors.InvalidRequest);

            var root = doc.RootElement;
            if (policyType == "overdue")
            {
                int? gVal = null;
                int? dVal = null;
                if (root.TryGetProperty("grace_days", out var grace))
                {
                    if (grace.ValueKind != JsonValueKind.Number || !grace.TryGetInt32(out var g) || g < 0 || g > 90)
                        throw AppException.FromError(OperationsErrors.PolicyValueOutOfRange);
                    gVal = g;
                }
                if (root.TryGetProperty("default_after_days", out var defDays))
                {
                    if (defDays.ValueKind != JsonValueKind.Number || !defDays.TryGetInt32(out var d) || d < 1 || d > 365)
                        throw AppException.FromError(OperationsErrors.PolicyValueOutOfRange);
                    dVal = d;
                }
                if (gVal.HasValue && dVal.HasValue && gVal.Value > dVal.Value)
                    throw AppException.FromError(OperationsErrors.PolicyValueOutOfRange);
            }
            else if (policyType == "renewal")
            {
                // #153: lead time 1-14 days (monthly installments stop 15 days before the end date), months 1-12, min <= max.
                ReadPolicyInt(root, "invoice_days_before_expiry",
                    RentalPolicyConstants.MinRenewalInvoiceDaysBefore, RentalPolicyConstants.MaxRenewalInvoiceDaysBefore);
                var minMonths = ReadPolicyInt(root, "min_months", RentalPolicyConstants.MinRenewalMonths, RentalPolicyConstants.MaxRenewalMonths);
                var maxMonths = ReadPolicyInt(root, "max_months", RentalPolicyConstants.MinRenewalMonths, RentalPolicyConstants.MaxRenewalMonths);
                if ((minMonths ?? RentalPolicyConstants.MinRenewalMonths) > (maxMonths ?? RentalPolicyConstants.MaxRenewalMonths))
                    throw AppException.FromError(OperationsErrors.PolicyValueOutOfRange);
            }
            else if (policyType == "deposit")
            {
                // #151: whole months only, 1-3 (FR-4-06).
                if (root.TryGetProperty("deposit_months", out var dep) &&
                    (dep.ValueKind != JsonValueKind.Number || !dep.TryGetInt32(out var m) ||
                     m < RentalPolicyConstants.MinDepositMonths || m > RentalPolicyConstants.MaxDepositMonths))
                    throw AppException.FromError(OperationsErrors.PolicyValueOutOfRange);
            }
            else if (policyType == "cancellation")
            {
                // #152 / BR-RSV-05: full_refund_min_days 1-60, partial_refund_min_days 1..full, partial_refund_percent 0-100.
                int? full = null, partial = null;
                foreach (var (name, max) in new[] { ("full_refund_min_days", CancellationRefundPolicy.MaxNoticeDays),
                                                    ("partial_refund_min_days", CancellationRefundPolicy.MaxNoticeDays),
                                                    ("partial_refund_percent", 100) })
                {
                    if (!root.TryGetProperty(name, out var el)) continue;
                    var min = name == "partial_refund_percent" ? 0 : 1;
                    if (el.ValueKind != JsonValueKind.Number || !el.TryGetInt32(out var v) || v < min || v > max)
                        throw AppException.FromError(OperationsErrors.PolicyValueOutOfRange);
                    if (name == "full_refund_min_days") full = v;
                    if (name == "partial_refund_min_days") partial = v;
                }
                if ((partial ?? CancellationRefundPolicy.DefaultPartialRefundMinDays) > (full ?? CancellationRefundPolicy.DefaultFullRefundMinDays))
                    throw AppException.FromError(OperationsErrors.PolicyValueOutOfRange);
            }
            else if (policyType == "rental_terms")
            {
                ReadPolicyInt(root, "minimum_months", 1, 12);
            }
            else if (policyType == "insurance")
            {
                if (!root.TryGetProperty("plans", out var plansEl) || plansEl.ValueKind != JsonValueKind.Array || plansEl.GetArrayLength() == 0)
                    throw AppException.FromError(OperationsErrors.PolicyValueOutOfRange);

                var seenCodes = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                var hasFreePlan = false;
                foreach (var item in plansEl.EnumerateArray())
                {
                    if (item.ValueKind != JsonValueKind.Object)
                        throw AppException.FromError(OperationsErrors.PolicyValueOutOfRange);
                    var code = item.TryGetProperty("code", out var cEl) ? cEl.GetString()?.Trim() : null;
                    var label = item.TryGetProperty("label", out var lEl) ? lEl.GetString()?.Trim() : null;
                    if (string.IsNullOrWhiteSpace(code) || string.IsNullOrWhiteSpace(label) || !seenCodes.Add(code))
                        throw AppException.FromError(OperationsErrors.PolicyValueOutOfRange);
                    if (!item.TryGetProperty("monthlyFee", out var feeEl) || feeEl.ValueKind != JsonValueKind.Number || !feeEl.TryGetDecimal(out var fee) || fee < 0m)
                        throw AppException.FromError(OperationsErrors.PolicyValueOutOfRange);
                    if (!item.TryGetProperty("coverCap", out var capEl) || capEl.ValueKind != JsonValueKind.Number || !capEl.TryGetDecimal(out var cap) || cap <= 0m)
                        throw AppException.FromError(OperationsErrors.PolicyValueOutOfRange);
                    if (fee == 0m) hasFreePlan = true;
                }
                if (!hasFreePlan)
                    throw AppException.FromError(OperationsErrors.PolicyValueOutOfRange);
            }
            else if (policyType is "move_out")
            {
                if (root.TryGetProperty("refund_percent", out var pct))
                {
                    if (pct.ValueKind != JsonValueKind.Number || !pct.TryGetDecimal(out var p) || p < 0m || p > 100m)
                        throw AppException.FromError(OperationsErrors.PolicyValueOutOfRange);
                }
            }

            return root.GetRawText();
        }
        catch (JsonException)
        {
            throw AppException.FromError(OperationsErrors.InvalidRequest);
        }
    }

    // A present key must be an integer within [min, max]; a missing key is allowed (the reader uses its default).
    private static int? ReadPolicyInt(JsonElement root, string name, int min, int max)
    {
        if (!root.TryGetProperty(name, out var value)) return null;
        if (value.ValueKind != JsonValueKind.Number || !value.TryGetInt32(out var number) || number < min || number > max)
            throw AppException.FromError(OperationsErrors.PolicyValueOutOfRange);
        return number;
    }

    private static OperationsPolicyVersionDto MapPolicy(PolicyVersion p, DateOnly today) => new()
    {
        Id = p.Id,
        PolicyType = p.PolicyType,
        Version = p.Version,
        Content = p.Content,
        ValidFrom = p.ValidFrom,
        ValidTo = p.ValidTo,
        CreatedBy = p.CreatedBy,
        CreatedAt = p.CreatedAt,
        IsActive = PolicyVersionHelper.IsInEffect(p, today),
        State = PolicyVersionHelper.GetState(p, today),
        IsApplied = PolicyVersionHelper.AppliedPolicyTypes.Contains(p.PolicyType)
    };

    private static async Task<PagedResult<TDto>> PageAsync<TEntity, TDto>(IQueryable<TEntity> rows,
        int pageNumber, int pageSize, Func<TEntity, TDto> map, CancellationToken ct) where TEntity : class
    {
        pageSize = pageSize < 1 ? OperationsConstants.DefaultPageSize : Math.Min(pageSize, OperationsConstants.MaxPageSize);
        pageNumber = Math.Clamp(pageNumber, 1, int.MaxValue / pageSize);
        var total = await rows.CountAsync(ct);
        var items = await rows.Skip((pageNumber - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        return new PagedResult<TDto>(items.Select(map).ToList(), total, pageNumber, pageSize);
    }

    public async Task<IReadOnlyList<OperationsPriceRangeDto>> GetPriceRangesAsync(
        long? unitTypeId = null, DateOnly? effectiveOn = null, CancellationToken ct = default)
    {
        var rows = db.PriceRanges.AsNoTracking().Include(p => p.UnitType).AsQueryable();
        if (unitTypeId.HasValue) rows = rows.Where(p => p.UnitTypeId == unitTypeId.Value);
        if (effectiveOn.HasValue)
            rows = rows.Where(p => p.ValidFrom <= effectiveOn.Value && (p.ValidTo == null || p.ValidTo > effectiveOn.Value));
        var items = await rows
            .OrderBy(p => p.UnitTypeId)
            .ThenByDescending(p => p.ValidFrom)
            .ThenByDescending(p => p.Id)
            .ToListAsync(ct);
        return items.Select(MapPriceRange).ToList();
    }

    public async Task<OperationsPriceRangeDto> CreatePriceRangeAsync(
        OperationsCreatePriceRangeRequest request, long actorUserId, CancellationToken ct = default)
    {
        var today = PolicyVersionHelper.GetBusinessToday();
        if (request.MinMonthlyRate < 0 || request.MaxMonthlyRate < request.MinMonthlyRate ||
            request.ValidFrom == default || request.ValidFrom < today)
            throw AppException.FromError(OperationsErrors.PriceRangeInvalid);

        await EnsureActorAsync(actorUserId, ct);
        var unitType = await db.UnitTypes.FirstOrDefaultAsync(t => t.Id == request.UnitTypeId && t.IsActive, ct)
            ?? throw AppException.FromError(OperationsErrors.UnitTypeNotFound);

        await using var tx = request.ReplaceCurrentRange && db.Database.IsSqlServer() && db.Database.CurrentTransaction is null
            ? await db.Database.BeginTransactionAsync(ct)
            : null;

        if (request.ReplaceCurrentRange)
        {
            if (await db.PriceRanges.AnyAsync(p => p.UnitTypeId == request.UnitTypeId && p.ValidFrom >= request.ValidFrom, ct))
                throw AppException.FromError(OperationsErrors.PriceRangeOverlap);

            var current = await db.PriceRanges
                .Where(p => p.UnitTypeId == request.UnitTypeId &&
                            p.ValidFrom < request.ValidFrom && (p.ValidTo == null || p.ValidTo > request.ValidFrom))
                .ToListAsync(ct);
            foreach (var existing in current)
            {
                existing.UnitType = unitType;
                var before = JsonSerializer.Serialize(MapPriceRange(existing));
                existing.ValidTo = request.ValidFrom;
                await SaveWithAuditAsync(actorUserId, nameof(PriceRange), existing.Id.ToString(), before, MapPriceRange(existing), ct);
            }
        }
        else if (await db.PriceRanges.AnyAsync(p => p.UnitTypeId == request.UnitTypeId &&
            (p.ValidTo == null || p.ValidTo > request.ValidFrom), ct))
        {
            throw AppException.FromError(OperationsErrors.PriceRangeOverlap);
        }

        var range = new PriceRange
        {
            UnitTypeId = unitType.Id,
            UnitType = unitType,
            MinMonthlyRate = request.MinMonthlyRate,
            MaxMonthlyRate = request.MaxMonthlyRate,
            ValidFrom = request.ValidFrom,
            ValidTo = null,
            CreatedBy = actorUserId,
            CreatedAt = DateTimeOffset.UtcNow
        };
        db.PriceRanges.Add(range);
        await SaveWithAuditAsync(actorUserId, nameof(PriceRange), $"{range.UnitTypeId}:{range.ValidFrom:yyyy-MM-dd}", null, MapPriceRange(range), ct);
        if (tx is not null)
            await tx.CommitAsync(ct);
        return MapPriceRange(range);
    }

    public async Task<OperationsPriceRangeDto> ClosePriceRangeAsync(
        long id, OperationsClosePriceRangeRequest? request, long actorUserId, CancellationToken ct = default)
    {
        await EnsureActorAsync(actorUserId, ct);
        var range = await db.PriceRanges.Include(p => p.UnitType).FirstOrDefaultAsync(p => p.Id == id, ct)
            ?? throw AppException.FromError(OperationsErrors.PriceRangeNotFound);

        var today = PolicyVersionHelper.GetBusinessToday();
        var before = JsonSerializer.Serialize(MapPriceRange(range));

        // #219: closing a range that has not started yet cancels it. The schema requires valid_to > valid_from,
        // so a range that never applied is removed; the audit row keeps its values.
        if (request?.ValidTo is null && range.ValidFrom > today)
        {
            await EnsureNoRatesUnderRangeFromAsync(range, range.ValidFrom, ct);
            var cancelled = MapPriceRange(range);
            await using var tx = db.Database.IsSqlServer() && db.Database.CurrentTransaction is null
                ? await db.Database.BeginTransactionAsync(ct)
                : null;

            // Remove first: the SQL trigger rejects overlapping ranges, so the previous range is extended afterwards.
            var reopenUntil = range.ValidTo;
            var previous = await db.PriceRanges.Include(p => p.UnitType)
                .FirstOrDefaultAsync(p => p.UnitTypeId == range.UnitTypeId && p.ValidTo == range.ValidFrom, ct);
            db.PriceRanges.Remove(range);
            await SaveWithAuditAsync(actorUserId, nameof(PriceRange), range.Id.ToString(), before,
                new { Cancelled = true }, ct, AuditActionConstants.Delete);

            // Undo the replacement: the range that CreatePriceRange ended at this start date runs on again.
            if (previous is not null)
            {
                var previousBefore = JsonSerializer.Serialize(MapPriceRange(previous));
                previous.ValidTo = reopenUntil;
                await SaveWithAuditAsync(actorUserId, nameof(PriceRange), previous.Id.ToString(), previousBefore,
                    MapPriceRange(previous), ct);
            }
            if (tx is not null)
                await tx.CommitAsync(ct);
            return cancelled;
        }

        // Default: the range still applies today and stops from tomorrow.
        var closeDate = request?.ValidTo ?? today.AddDays(1);
        if (closeDate < today || closeDate <= range.ValidFrom || (range.ValidTo.HasValue && closeDate >= range.ValidTo.Value))
            throw AppException.FromError(OperationsErrors.PriceRangeCloseInvalid);
        await EnsureNoRatesUnderRangeFromAsync(range, closeDate, ct);

        range.ValidTo = closeDate;
        await SaveWithAuditAsync(actorUserId, nameof(PriceRange), range.Id.ToString(), before, MapPriceRange(range), ct);
        return MapPriceRange(range);
    }

    // A facility rate starting on or after `from` inside this range would be left without a range.
    private async Task EnsureNoRatesUnderRangeFromAsync(PriceRange range, DateOnly from, CancellationToken ct)
    {
        if (await db.FacilityRates.AnyAsync(r => r.UnitTypeId == range.UnitTypeId && r.ValidFrom >= from &&
                r.ValidFrom >= range.ValidFrom && (range.ValidTo == null || r.ValidFrom < range.ValidTo), ct))
            throw AppException.FromError(OperationsErrors.PriceRangeHasRates);
    }

    private static OperationsPriceRangeDto MapPriceRange(PriceRange p) => new()
    {
        Id = p.Id,
        UnitTypeId = p.UnitTypeId,
        UnitTypeCode = p.UnitType?.Code ?? string.Empty,
        UnitTypeName = p.UnitType?.Name ?? string.Empty,
        MinMonthlyRate = p.MinMonthlyRate,
        MaxMonthlyRate = p.MaxMonthlyRate,
        ValidFrom = p.ValidFrom,
        ValidTo = p.ValidTo,
        CreatedBy = p.CreatedBy,
        CreatedAt = p.CreatedAt
    };

    private static OperationsRateDto MapRate(FacilityRate rate) => new()
    {
        Id = rate.Id, FacilityId = rate.FacilityId, FacilityName = rate.Facility?.Name ?? string.Empty,
        UnitTypeId = rate.UnitTypeId, UnitTypeName = rate.UnitType?.Name ?? string.Empty,
        MonthlyRate = rate.MonthlyRate, DepositAmount = rate.DepositAmount, BookingFee = rate.BookingFee,
        ValidFrom = rate.ValidFrom, ValidTo = rate.ValidTo, CreatedBy = rate.CreatedBy, CreatedAt = rate.CreatedAt
    };

    private static OperationsFeeDto MapFee(FeeRule fee) => new()
    {
        Id = fee.Id, FacilityId = fee.FacilityId, FacilityName = fee.Facility?.Name,
        Code = fee.Code, FeeType = fee.FeeType, CalculationMethod = fee.CalculationMethod,
        Amount = fee.Amount, RatePercent = fee.RatePercent, GraceDays = fee.GraceDays,
        Conditions = fee.Conditions, ValidFrom = fee.ValidFrom, ValidTo = fee.ValidTo,
        IsActive = fee.IsActive, CreatedBy = fee.CreatedBy, CreatedAt = fee.CreatedAt
    };

    private static OperationsPromotionDto MapPromotion(Promotion p, int usedCount = 0) => new()
    {
        Id = p.Id, Code = p.Code, Name = p.Name, Description = p.Description,
        DiscountType = p.DiscountType, DiscountValue = p.DiscountValue, MaxDiscountAmount = p.MaxDiscountAmount,
        UsageLimit = p.UsageLimit, UsedCount = usedCount, PerCustomerLimit = p.PerCustomerLimit,
        ValidFrom = p.ValidFrom, ValidTo = p.ValidTo,
        IsActive = p.IsActive, CreatedBy = p.CreatedBy, CreatedAt = p.CreatedAt,
        Rules = p.PromotionRules.OrderBy(r => r.RuleType).Select(r => new OperationsPromotionRuleDto
        { Id = r.Id, RuleType = r.RuleType, Operator = r.Operator, RuleValue = r.RuleValue }).ToList()
    };

    private static OperationsFacilityDto MapFacility(Facility f) => new()
    {
        Id = f.Id, Code = f.Code, Name = f.Name, AddressLine = f.AddressLine, City = f.City,
        Ward = f.Ward, District = f.District, Latitude = f.Latitude, Longitude = f.Longitude,
        Timezone = f.Timezone, OpeningTime = f.OpeningTime, ClosingTime = f.ClosingTime,
        Status = f.Status, CreatedAt = f.CreatedAt, UpdatedAt = f.UpdatedAt
    };

    // ==========================================
    // UnitType CRUD (FR-4-02)
    // ==========================================

    public async Task<IReadOnlyList<OperationsUnitTypeDto>> GetUnitTypesAsync(CancellationToken cancellationToken = default)
    {
        return await db.UnitTypes
            .AsNoTracking()
            .OrderBy(u => u.Id)
            .Select(u => new OperationsUnitTypeDto
            {
                Id = u.Id,
                Code = u.Code,
                Name = u.Name,
                StorageMode = u.StorageMode,
                SizeCode = u.SizeCode,
                IsBookable = u.IsBookable,
                WidthM = u.WidthM,
                LengthM = u.LengthM,
                HeightM = u.HeightM,
                AreaM2 = u.AreaM2 ?? (u.WidthM * u.LengthM),
                VolumeM3 = u.VolumeM3 ?? (u.WidthM * u.LengthM * u.HeightM),
                ClimateControlled = u.ClimateControlled,
                MaxWeightKg = u.MaxWeightKg,
                Description = u.Description,
                IsActive = u.IsActive
            })
            .ToListAsync(cancellationToken);
    }

    public async Task<OperationsUnitTypeDto> CreateUnitTypeAsync(
        OperationsUpsertUnitTypeRequest request,
        long actorUserId,
        CancellationToken cancellationToken = default)
    {
        var code = request.Code.Trim().ToUpperInvariant();
        var name = request.Name.Trim();

        var duplicate = await db.UnitTypes.AnyAsync(
            u => u.Code.ToLower() == code.ToLower() || u.Name.ToLower() == name.ToLower(),
            cancellationToken);
        if (duplicate)
            throw AppException.FromError(OperationsErrors.Conflict);

        var now = DateTimeOffset.UtcNow;
        var entity = new UnitType
        {
            Code = code,
            Name = name,
            StorageMode = string.IsNullOrWhiteSpace(request.StorageMode) ? null : request.StorageMode.Trim().ToUpperInvariant(),
            SizeCode = string.IsNullOrWhiteSpace(request.SizeCode) ? null : request.SizeCode.Trim().ToUpperInvariant(),
            IsBookable = request.IsBookable,
            WidthM = request.WidthM,
            LengthM = request.LengthM,
            HeightM = request.HeightM,
            AreaM2 = request.AreaM2 ?? decimal.Round(request.WidthM * request.LengthM, 2),
            VolumeM3 = request.VolumeM3 ?? decimal.Round(request.WidthM * request.LengthM * request.HeightM, 2),
            ClimateControlled = request.ClimateControlled,
            MaxWeightKg = request.MaxWeightKg,
            Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim(),
            IsActive = request.IsActive,
            CreatedAt = now,
            UpdatedAt = now
        };

        db.UnitTypes.Add(entity);
        await SaveWithAuditAsync(actorUserId, nameof(UnitType), code, null,
            new { entity.Code, entity.Name, entity.WidthM, entity.LengthM, entity.HeightM, entity.IsActive, entity.IsBookable },
            cancellationToken);

        return MapUnitType(entity);
    }

    public async Task<OperationsUnitTypeDto> UpdateUnitTypeAsync(
        long id,
        OperationsUpsertUnitTypeRequest request,
        long actorUserId,
        CancellationToken cancellationToken = default)
    {
        var entity = await db.UnitTypes.FirstOrDefaultAsync(u => u.Id == id, cancellationToken)
            ?? throw AppException.FromError(OperationsErrors.UnitTypeNotFound);

        var code = request.Code.Trim().ToUpperInvariant();
        var name = request.Name.Trim();

        var duplicate = await db.UnitTypes.AnyAsync(
            u => u.Id != id && (u.Code.ToLower() == code.ToLower() || u.Name.ToLower() == name.ToLower()),
            cancellationToken);
        if (duplicate)
            throw AppException.FromError(OperationsErrors.Conflict);

        var oldValues = JsonSerializer.Serialize(new
        {
            entity.Code, entity.Name, entity.WidthM, entity.LengthM, entity.HeightM, entity.IsActive, entity.IsBookable
        });

        entity.Code = code;
        entity.Name = name;
        entity.StorageMode = string.IsNullOrWhiteSpace(request.StorageMode) ? null : request.StorageMode.Trim().ToUpperInvariant();
        entity.SizeCode = string.IsNullOrWhiteSpace(request.SizeCode) ? null : request.SizeCode.Trim().ToUpperInvariant();
        entity.IsBookable = request.IsBookable;
        entity.WidthM = request.WidthM;
        entity.LengthM = request.LengthM;
        entity.HeightM = request.HeightM;
        entity.AreaM2 = request.AreaM2 ?? decimal.Round(request.WidthM * request.LengthM, 2);
        entity.VolumeM3 = request.VolumeM3 ?? decimal.Round(request.WidthM * request.LengthM * request.HeightM, 2);
        entity.ClimateControlled = request.ClimateControlled;
        entity.MaxWeightKg = request.MaxWeightKg;
        entity.Description = string.IsNullOrWhiteSpace(request.Description) ? null : request.Description.Trim();
        entity.IsActive = request.IsActive;
        entity.UpdatedAt = DateTimeOffset.UtcNow;

        await SaveWithAuditAsync(actorUserId, nameof(UnitType), entity.Id.ToString(), oldValues,
            new { entity.Code, entity.Name, entity.WidthM, entity.LengthM, entity.HeightM, entity.IsActive, entity.IsBookable },
            cancellationToken);

        return MapUnitType(entity);
    }

    private static OperationsUnitTypeDto MapUnitType(UnitType u) => new()
    {
        Id = u.Id,
        Code = u.Code,
        Name = u.Name,
        StorageMode = u.StorageMode,
        SizeCode = u.SizeCode,
        IsBookable = u.IsBookable,
        WidthM = u.WidthM,
        LengthM = u.LengthM,
        HeightM = u.HeightM,
        AreaM2 = u.AreaM2 ?? (u.WidthM * u.LengthM),
        VolumeM3 = u.VolumeM3 ?? (u.WidthM * u.LengthM * u.HeightM),
        ClimateControlled = u.ClimateControlled,
        MaxWeightKg = u.MaxWeightKg,
        Description = u.Description,
        IsActive = u.IsActive
    };

    // ==========================================
    // BOM Delinquent Waive Late Fee (FR-4-12) & Compensation Claims (FR-4-16)
    // ==========================================

    public async Task<IReadOnlyList<OperationsDelinquentCaseDto>> GetDelinquentCasesAsync(
        long? facilityId = null,
        string? status = null,
        CancellationToken cancellationToken = default)
    {
        var query = db.DelinquencyCases
            .AsNoTracking()
            .Include(d => d.Agreement)
                .ThenInclude(a => a.Facility)
            .Include(d => d.Agreement)
                .ThenInclude(a => a.Customer)
            .AsQueryable();

        if (facilityId.HasValue)
            query = query.Where(d => d.Agreement.FacilityId == facilityId.Value);

        if (!string.IsNullOrWhiteSpace(status))
        {
            var s = status.Trim().ToLowerInvariant();
            query = query.Where(d => d.Status == s);
        }

        var cases = await query
            .OrderByDescending(d => d.OpenedAt)
            .Take(200)
            .ToListAsync(cancellationToken);

        var agreementIds = cases.Select(c => c.AgreementId).Distinct().ToList();
        var lateFeesByAgreement = await db.Invoices
            .AsNoTracking()
            .Where(i => i.AgreementId != null && agreementIds.Contains(i.AgreementId.Value))
            .SelectMany(i => i.InvoiceLines.Select(l => new { AgreementId = i.AgreementId!.Value, l.LineType, Amount = l.LineAmount ?? 0m }))
            .Where(x => x.LineType == InvoiceLineTypeConstants.LateFee)
            .GroupBy(x => x.AgreementId)
            .Select(g => new { AgreementId = g.Key, Total = g.Sum(x => x.Amount) })
            .ToDictionaryAsync(x => x.AgreementId, x => x.Total, cancellationToken);

        var today = GetBusinessToday();
        return cases.Select(c =>
        {
            var sinceDate = DateOnly.FromDateTime(c.OpenedAt.UtcDateTime.AddHours(7));
            var overdueDays = Math.Max(0, today.DayNumber - sinceDate.DayNumber);
            return new OperationsDelinquentCaseDto
            {
                DelinquencyCaseId = c.Id,
                AgreementId = c.AgreementId,
                AgreementNumber = c.Agreement.AgreementNo,
                FacilityId = c.Agreement.FacilityId,
                FacilityCode = c.Agreement.Facility.Code,
                FacilityName = c.Agreement.Facility.Name,
                CustomerId = c.Agreement.CustomerId,
                CustomerName = c.Agreement.Customer?.FullName ?? string.Empty,
                Status = c.Status,
                OverdueDays = overdueDays,
                OverdueAmount = c.OutstandingSnapshot,
                LateFeeAmount = lateFeesByAgreement.GetValueOrDefault(c.AgreementId, 0m),
                IsWaived = string.Equals(c.Status, DelinquencyCaseStatusConstants.Waived, StringComparison.OrdinalIgnoreCase),
                OpenedAt = c.OpenedAt
            };
        }).ToList();
    }

    public async Task<OperationsDelinquentCaseDto> WaiveLateFeeAsync(
        long agreementId,
        OperationsWaiveLateFeeRequest request,
        long actorUserId,
        CancellationToken cancellationToken = default)
    {
        var reason = (request.Reason ?? string.Empty).Trim();
        if (reason.Length < 5 || reason.Length > 400)
            throw AppException.FromError(OperationsErrors.InvalidRequest);

        var dc = await db.DelinquencyCases
            .Include(d => d.Agreement)
                .ThenInclude(a => a.Facility)
            .Include(d => d.Agreement)
                .ThenInclude(a => a.Customer)
            .OrderByDescending(d => d.OpenedAt)
            .FirstOrDefaultAsync(d => d.AgreementId == agreementId, cancellationToken)
            ?? throw AppException.FromError(OperationsErrors.DelinquencyCaseNotFound);

        const string waivedActionType = "late_fee_waived";
        if (string.Equals(dc.Status, DelinquencyCaseStatusConstants.Waived, StringComparison.OrdinalIgnoreCase) ||
            await db.DelinquencyActions.AnyAsync(a =>
                a.DelinquencyCaseId == dc.Id &&
                a.ActionType == waivedActionType, cancellationToken))
        {
            throw AppException.FromError(OperationsErrors.Conflict);
        }

        var oldStatus = dc.Status;
        var now = DateTimeOffset.UtcNow;
        dc.Status = DelinquencyCaseStatusConstants.Waived;
        dc.ResolvedAt = now;

        db.DelinquencyActions.Add(new DelinquencyAction
        {
            DelinquencyCaseId = dc.Id,
            ActionType = waivedActionType,
            Details = JsonSerializer.Serialize(new { reason, waivedBy = actorUserId }),
            PerformedBy = actorUserId,
            OccurredAt = now
        });

        await SaveWithAuditAsync(actorUserId, nameof(DelinquencyCase), dc.Id.ToString(),
            JsonSerializer.Serialize(new { Status = oldStatus, AgreementId = agreementId }),
            new { Status = dc.Status, AgreementId = agreementId, Reason = reason },
            cancellationToken);

        var today = GetBusinessToday();
        var sinceDate = DateOnly.FromDateTime(dc.OpenedAt.UtcDateTime.AddHours(7));
        return new OperationsDelinquentCaseDto
        {
            DelinquencyCaseId = dc.Id,
            AgreementId = dc.AgreementId,
            AgreementNumber = dc.Agreement.AgreementNo,
            FacilityId = dc.Agreement.FacilityId,
            FacilityCode = dc.Agreement.Facility.Code,
            FacilityName = dc.Agreement.Facility.Name,
            CustomerId = dc.Agreement.CustomerId,
            CustomerName = dc.Agreement.Customer?.FullName ?? string.Empty,
            Status = dc.Status,
            OverdueDays = Math.Max(0, today.DayNumber - sinceDate.DayNumber),
            OverdueAmount = dc.OutstandingSnapshot,
            LateFeeAmount = 0m,
            IsWaived = true,
            OpenedAt = dc.OpenedAt
        };
    }

    public async Task<IReadOnlyList<OperationsCompensationClaimDto>> GetCompensationClaimsAsync(
        long? facilityId = null,
        CancellationToken cancellationToken = default)
    {
        var ticketsQuery = db.SupportTickets
            .AsNoTracking()
            .Include(t => t.Facility)
            .Include(t => t.Agreement)
            .Include(t => t.Customer)
            .Where(t => t.Category == TicketCategoryConstants.StoredItem ||
                        t.Subject.ToLower().Contains("bồi thường") ||
                        t.Subject.ToLower().Contains("compensation"));

        if (facilityId.HasValue)
            ticketsQuery = ticketsQuery.Where(t => t.FacilityId == facilityId.Value);

        var tickets = await ticketsQuery
            .OrderByDescending(t => t.CreatedAt)
            .Take(200)
            .ToListAsync(cancellationToken);

        var agreementIds = tickets.Where(t => t.AgreementId.HasValue).Select(t => t.AgreementId!.Value).Distinct().ToList();
        var refundsByAgreement = await db.Refunds
            .AsNoTracking()
            .Where(r => r.Payment != null && r.Payment.TargetInvoice != null &&
                        r.Payment.TargetInvoice.AgreementId != null &&
                        agreementIds.Contains(r.Payment.TargetInvoice.AgreementId.Value))
            .Select(r => new
            {
                AgreementId = r.Payment!.TargetInvoice!.AgreementId!.Value,
                r.Amount,
                r.Status,
                r.RefundedAt
            })
            .ToListAsync(cancellationToken);

        return tickets.Select(t =>
        {
            var paidRefund = t.AgreementId.HasValue
                ? refundsByAgreement
                    .Where(r => r.AgreementId == t.AgreementId.Value && r.Status == RefundStatusConstants.Completed)
                    .OrderByDescending(r => r.RefundedAt)
                    .FirstOrDefault()
                : null;

            return new OperationsCompensationClaimDto
            {
                TicketId = t.Id,
                TicketCode = t.TicketNo,
                FacilityId = t.FacilityId,
                FacilityName = t.Facility.Name,
                AgreementId = t.AgreementId,
                AgreementNumber = t.Agreement?.AgreementNo,
                CustomerName = t.Customer.FullName,
                Subject = t.Subject,
                Status = t.Status,
                ClaimedAmount = null,
                ApprovedAmount = paidRefund?.Amount,
                PaidAmount = paidRefund?.Amount,
                PaidAt = paidRefund?.RefundedAt,
                CreatedAt = t.CreatedAt
            };
        }).ToList();
    }
}
