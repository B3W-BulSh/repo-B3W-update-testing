using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using SelfStorageSystem.Contracts.Auth;
using SelfStorageSystem.Contracts.Common;
using SelfStorageSystem.Contracts.Customer.Facilities;
using SelfStorageSystem.Contracts.Operations;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Domain.Errors;
using SelfStorageSystem.Domain.Exceptions;
using SelfStorageSystem.Infrastructure.Persistence;
using SelfStorageSystem.Infrastructure.Services;
using Xunit;

namespace SelfStorageSystem.Tests;

// #252: PricingConfigController removed; FacilityRates + PriceRanges is the single pricing source
// and late_fee stays locked at 150%/day from day 1 for BOM/Admin only.
public class PricingConfigControllerTests
{
    private const long ActorId = 99;

    private static SelfStorageDbContext CreateDbContext() => new(
        new DbContextOptionsBuilder<SelfStorageDbContext>()
            .UseInMemoryDatabase($"Flow4Pricing_{Guid.NewGuid():N}")
            .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning))
            .Options);

    private static async Task SeedScopeAsync(SelfStorageDbContext db)
    {
        db.Users.Add(new User
        {
            Id = ActorId,
            Email = "bom@example.test",
            PasswordHash = "hash",
            Status = UserStatusConstants.Active
        });
        db.Facilities.Add(new Facility
        {
            Id = 1,
            Code = "HCM-TD",
            Name = "Gobox 1",
            AddressLine = "123 Thu Duc",
            City = "Ho Chi Minh City",
            Timezone = "Asia/Ho_Chi_Minh",
            Status = FacilityStatusConstants.Active
        });
        db.UnitTypes.Add(new UnitType
        {
            Id = 1,
            Code = "STD-S",
            Name = "Kho thường Nhỏ",
            WidthM = 2,
            LengthM = 2,
            HeightM = 2,
            IsActive = true
        });
        db.PriceRanges.Add(new PriceRange
        {
            Id = 1,
            UnitTypeId = 1,
            MinMonthlyRate = 500_000m,
            MaxMonthlyRate = 2_000_000m,
            ValidFrom = new DateOnly(2025, 1, 1),
            CreatedBy = ActorId
        });
        await db.SaveChangesAsync();
    }

    [Fact]
    public async Task LegacyPricingConfigAndStorageCategoryEndpoints_Return404NotFound()
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();

        using var client = factory.CreateClient();

        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/api/v1/pricing-config")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/api/v1/admin/pricing-config")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,
            (await client.PutAsJsonAsync("/api/v1/pricing-config", new { pricePerSquareMeter = 120m })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,
            (await client.PutAsJsonAsync("/api/v1/admin/pricing-config", new { pricePerSquareMeter = 120m })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,
            (await client.PostAsJsonAsync("/api/v1/storage-categories", new { name = "Legacy", surchargeAmount = 10m })).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound,
            (await client.PostAsJsonAsync("/api/v1/admin/storage-categories", new { name = "Legacy", surchargeAmount = 10m })).StatusCode);
    }

    [Fact]
    public async Task UpsertRate_OutsidePriceRange_ThrowsPriceOutsideRange422()
    {
        await using var db = CreateDbContext();
        await SeedScopeAsync(db);
        var today = PolicyVersionHelper.GetBusinessToday();

        var service = new BusinessOperationsService(db);
        var request = new OperationsUpsertRateRequest
        {
            FacilityId = 1,
            UnitTypeId = 1,
            MonthlyRate = 2_500_000m, // > MaxMonthlyRate (2,000,000)
            DepositAmount = 2_500_000m,
            BookingFee = 50_000m,
            ValidFrom = today
        };

        var ex = await Assert.ThrowsAsync<AppValidationException>(() => service.UpsertRateAsync(request, ActorId));
        Assert.Equal(OperationsErrors.PriceOutsideRange.Code, ex.Error.Code);
    }

    [Fact]
    public async Task ReplaceRate_ClosesPreviousVersion_WritesAudit_UpdatesPricingEngine_PreservesOldSnapshots()
    {
        await using var db = CreateDbContext();
        await SeedScopeAsync(db);
        var today = PolicyVersionHelper.GetBusinessToday();
        var effectiveTomorrow = today.AddDays(1);

        var oldRate = new FacilityRate
        {
            Id = 10,
            FacilityId = 1,
            UnitTypeId = 1,
            MonthlyRate = 1_000_000m,
            DepositAmount = 1_000_000m,
            BookingFee = 50_000m,
            ValidFrom = today.AddDays(-10),
            ValidTo = null,
            CreatedBy = ActorId
        };
        var existingReservation = new Reservation
        {
            Id = 100,
            ReservationCode = "RSV-OLD-252",
            CustomerId = ActorId,
            FacilityId = 1,
            UnitTypeId = 1,
            FacilityRateId = 10,
            StartDate = today,
            EndDate = today.AddMonths(1),
            MonthlyRateSnapshot = 1_000_000m,
            DepositSnapshot = 1_000_000m,
            BookingFeeSnapshot = 50_000m,
            QuotedTotal = 2_050_000m,
            Status = ReservationStatusConstants.Confirmed
        };
        db.FacilityRates.Add(oldRate);
        db.Reservations.Add(existingReservation);
        await db.SaveChangesAsync();

        var opsService = new BusinessOperationsService(db);
        await opsService.UpsertRateAsync(new OperationsUpsertRateRequest
        {
            FacilityId = 1,
            UnitTypeId = 1,
            MonthlyRate = 1_500_000m,
            DepositAmount = 1_500_000m,
            BookingFee = 50_000m,
            ValidFrom = effectiveTomorrow,
            ReplaceCurrentRate = true
        }, ActorId);

        var rates = await db.FacilityRates.AsNoTracking().OrderBy(r => r.ValidFrom).ToListAsync();
        Assert.Equal(2, rates.Count);
        Assert.Equal(effectiveTomorrow, rates[0].ValidTo);
        Assert.Equal(1_500_000m, rates[1].MonthlyRate);
        Assert.Null(rates[1].ValidTo);
        Assert.Equal(2, await db.AuditLogs.CountAsync(a => a.EntityType == nameof(FacilityRate)));

        // PricingEngine picks old rate for today, new rate for tomorrow.
        var engine = new PricingEngine(db);
        var quoteToday = await engine.CalculateQuoteAsync(new PricingQuoteRequest
        {
            FacilityId = 1,
            UnitTypeId = 1,
            StartDate = today,
            DurationMonths = 1
        });
        var quoteTomorrow = await engine.CalculateQuoteAsync(new PricingQuoteRequest
        {
            FacilityId = 1,
            UnitTypeId = 1,
            StartDate = effectiveTomorrow,
            DurationMonths = 1
        });

        Assert.Equal(1_000_000m, quoteToday.BaseMonthlyRate);
        Assert.Equal(1_500_000m, quoteTomorrow.BaseMonthlyRate);

        // Existing reservation snapshot must remain untouched.
        var savedReservation = await db.Reservations.AsNoTracking().SingleAsync(r => r.Id == 100);
        Assert.Equal(1_000_000m, savedReservation.MonthlyRateSnapshot);
    }

    [Fact]
    public async Task UpsertFee_LateFeeLockedAt150PercentFromDay1_AndWritesAuditLog()
    {
        await using var db = CreateDbContext();
        await SeedScopeAsync(db);
        var today = PolicyVersionHelper.GetBusinessToday();
        var service = new BusinessOperationsService(db);

        // Reject rate != 150%
        var badRateEx = await Assert.ThrowsAsync<AppValidationException>(() => service.UpsertFeeAsync(
            new OperationsUpsertFeeRequest
            {
                Code = "LATE_FEE_BAD",
                FeeType = OperationsConstants.LateFeeType,
                CalculationMethod = OperationsConstants.PercentageCalculationMethod,
                RatePercent = 100m,
                GraceDays = 0,
                Conditions = """{"base":"daily_rent","start_day":1}""",
                ValidFrom = today,
                IsActive = true
            }, ActorId));
        Assert.Equal(OperationsErrors.InvalidLateFee.Code, badRateEx.Error.Code);

        // Reject graceDays != 0
        var badGraceEx = await Assert.ThrowsAsync<AppValidationException>(() => service.UpsertFeeAsync(
            new OperationsUpsertFeeRequest
            {
                Code = "LATE_FEE_BAD_GRACE",
                FeeType = OperationsConstants.LateFeeType,
                CalculationMethod = OperationsConstants.PercentageCalculationMethod,
                RatePercent = 150m,
                GraceDays = 2,
                Conditions = """{"base":"daily_rent","start_day":1}""",
                ValidFrom = today,
                IsActive = true
            }, ActorId));
        Assert.Equal(OperationsErrors.InvalidLateFee.Code, badGraceEx.Error.Code);

        // Accept 150%/day from day 1 and write AuditLog
        var saved = await service.UpsertFeeAsync(
            new OperationsUpsertFeeRequest
            {
                Code = "LATE_FEE_STANDARD",
                FeeType = OperationsConstants.LateFeeType,
                CalculationMethod = OperationsConstants.PercentageCalculationMethod,
                RatePercent = 150m,
                GraceDays = 0,
                Conditions = """{"base":"daily_rent","start_day":1}""",
                ValidFrom = today,
                IsActive = true
            }, ActorId);

        Assert.Equal(150m, saved.RatePercent);
        Assert.Equal(0, saved.GraceDays);
        var audit = await db.AuditLogs.SingleAsync(a => a.EntityType == nameof(FeeRule));
        Assert.Equal(ActorId, audit.ActorUserId);
        Assert.Equal(AuditActionConstants.Create, audit.Action);
    }

    [Fact]
    public async Task PutManagerPricingFees_AllowsBom_RejectsFacilityManager()
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();

        // Seed a BusinessOperationsManager account in the test factory DB.
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            var bomRole = await db.Roles.FirstOrDefaultAsync(r => r.Code == RoleConstants.BusinessOperationsManager);
            if (bomRole is null)
            {
                bomRole = new Role
                {
                    Id = 5,
                    Code = RoleConstants.BusinessOperationsManager,
                    DisplayName = "Business Operations Manager"
                };
                db.Roles.Add(bomRole);
            }
            var bomUser = new User
            {
                Id = 40,
                Email = "bom1@test.local",
                PhoneNumber = "0904000040",
                PasswordHash = BCrypt.Net.BCrypt.HashPassword("Pass@123"),
                Status = UserStatusConstants.Active
            };
            db.Users.Add(bomUser);
            db.UserRoles.Add(new UserRole { UserId = bomUser.Id, RoleId = bomRole.Id });
            await db.SaveChangesAsync();
        }

        var jsonOpts = new JsonSerializerOptions { PropertyNameCaseInsensitive = true };
        using var anonClient = factory.CreateClient();

        async Task<HttpClient> LoginAsAsync(string email)
        {
            var loginResp = await anonClient.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest
            {
                Email = email,
                Password = "Pass@123"
            });
            loginResp.EnsureSuccessStatusCode();
            var token = (await loginResp.Content.ReadFromJsonAsync<ApiResponse<AuthResponse>>(jsonOpts))!.Data!.AccessToken;
            var c = factory.CreateClient();
            c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
            return c;
        }

        var payload = new OperationsUpsertFeeRequest
        {
            Code = "LATE_FEE_252",
            FeeType = OperationsConstants.LateFeeType,
            CalculationMethod = OperationsConstants.PercentageCalculationMethod,
            RatePercent = 150m,
            GraceDays = 0,
            Conditions = """{"base":"daily_rent","start_day":1}""",
            ValidFrom = PolicyVersionHelper.GetBusinessToday(),
            IsActive = true
        };

        using var managerClient = await LoginAsAsync("mgr1@test.local");
        var managerResp = await managerClient.PutAsJsonAsync("/api/manager/pricing/fees", payload);
        Assert.Equal(HttpStatusCode.Forbidden, managerResp.StatusCode);

        using var bomClient = await LoginAsAsync("bom1@test.local");
        var bomResp = await bomClient.PutAsJsonAsync("/api/manager/pricing/fees", payload);
        Assert.Equal(HttpStatusCode.OK, bomResp.StatusCode);
    }
}
