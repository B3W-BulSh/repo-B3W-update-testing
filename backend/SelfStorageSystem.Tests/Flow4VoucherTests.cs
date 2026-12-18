using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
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

// #250: Voucher (FR-4-09) validation, rules[] contract, UsedCount tracking, and PricingEngine enforcement.
public class Flow4VoucherTests
{
    private const long ActorId = 99;

    private static SelfStorageDbContext CreateDbContext() => new(
        new DbContextOptionsBuilder<SelfStorageDbContext>()
            .UseInMemoryDatabase($"Flow4Voucher_{Guid.NewGuid():N}")
            .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning))
            .Options);

    private static async Task SeedTwoFacilitiesAsync(SelfStorageDbContext db)
    {
        var today = PolicyVersionHelper.GetBusinessToday();
        db.Users.Add(new User
        {
            Id = ActorId,
            Email = "bom@example.test",
            PasswordHash = "hash",
            Status = UserStatusConstants.Active
        });
        db.Facilities.AddRange(
            new Facility
            {
                Id = 1,
                Code = "HCM-TD",
                Name = "Gobox 1",
                AddressLine = "Thu Duc",
                City = "Ho Chi Minh City",
                Timezone = "Asia/Ho_Chi_Minh",
                Status = FacilityStatusConstants.Active
            },
            new Facility
            {
                Id = 2,
                Code = "HN-CG",
                Name = "Gobox 2",
                AddressLine = "Cau Giay",
                City = "Ha Noi",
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
        db.FacilityRates.AddRange(
            new FacilityRate
            {
                Id = 1,
                FacilityId = 1,
                UnitTypeId = 1,
                MonthlyRate = 1_000_000m,
                DepositAmount = 1_000_000m,
                BookingFee = 50_000m,
                ValidFrom = today.AddDays(-5),
                CreatedBy = ActorId
            },
            new FacilityRate
            {
                Id = 2,
                FacilityId = 2,
                UnitTypeId = 1,
                MonthlyRate = 1_000_000m,
                DepositAmount = 1_000_000m,
                BookingFee = 50_000m,
                ValidFrom = today.AddDays(-5),
                CreatedBy = ActorId
            });
        await db.SaveChangesAsync();
    }

    private static OperationsCreatePromotionRequest ValidRequest(string code = "CAUGIAY20") => new()
    {
        Code = code,
        Name = "Giảm giá Cầu Giấy",
        DiscountType = PromotionDiscountTypeConstants.Percentage,
        DiscountValue = 20m,
        MaxDiscountAmount = 300_000m,
        UsageLimit = 50,
        PerCustomerLimit = 2,
        ValidFrom = DateTimeOffset.UtcNow.AddDays(-1),
        ValidTo = DateTimeOffset.UtcNow.AddDays(30),
        IsActive = true,
        Rules = new List<OperationsCreatePromotionRuleRequest>()
    };

    [Theory]
    [InlineData("AB")]
    [InlineData("A")]
    [InlineData("THIS_VOUCHER_CODE_IS_OVER_30_CHARS")]
    [InlineData("BAD CODE")]
    [InlineData("BAD@CODE")]
    public async Task CreatePromotion_InvalidCodeLengthOrFormat_ThrowsValidationException(string invalidCode)
    {
        await using var db = CreateDbContext();
        await SeedTwoFacilitiesAsync(db);

        var service = new BusinessOperationsService(db);
        var req = ValidRequest(invalidCode);

        await Assert.ThrowsAsync<AppValidationException>(() => service.CreatePromotionAsync(req, ActorId));
    }

    [Fact]
    public async Task CreatePromotion_ValidFromGreaterOrEqualValidTo_ThrowsValidationException()
    {
        await using var db = CreateDbContext();
        await SeedTwoFacilitiesAsync(db);

        var service = new BusinessOperationsService(db);
        var now = DateTimeOffset.UtcNow;

        var equalReq = ValidRequest("SAME_TIME");
        equalReq.ValidFrom = now;
        equalReq.ValidTo = now;
        await Assert.ThrowsAsync<AppValidationException>(() => service.CreatePromotionAsync(equalReq, ActorId));

        var invertedReq = ValidRequest("INVERTED");
        invertedReq.ValidFrom = now.AddDays(5);
        invertedReq.ValidTo = now.AddDays(1);
        await Assert.ThrowsAsync<AppValidationException>(() => service.CreatePromotionAsync(invertedReq, ActorId));
    }

    [Fact]
    public async Task CreatePromotion_SavesRules_ReturnsActualUsedCountExcludingReleased()
    {
        await using var db = CreateDbContext();
        await SeedTwoFacilitiesAsync(db);

        var service = new BusinessOperationsService(db);
        var req = ValidRequest("hn_cg_3m");
        req.Rules = new List<OperationsCreatePromotionRuleRequest>
        {
            new() { RuleType = PromotionRuleTypeConstants.Facility, Operator = OperationsConstants.EqualOperator, RuleValue = "2" },
            new() { RuleType = PromotionRuleTypeConstants.UnitType, Operator = OperationsConstants.EqualOperator, RuleValue = "1" },
            new() { RuleType = OperationsConstants.MinMonthsRuleType, Operator = OperationsConstants.GreaterThanOrEqualOperator, RuleValue = "3" }
        };

        var created = await service.CreatePromotionAsync(req, ActorId);
        Assert.Equal("HN_CG_3M", created.Code);
        Assert.Equal(0, created.UsedCount);
        Assert.Equal(3, created.Rules.Count);

        // Record 2 active redemptions and 1 released redemption.
        db.PromotionRedemptions.AddRange(
            new PromotionRedemption { PromotionId = created.Id, CustomerId = 1, Status = PromotionRedemptionStatusConstants.Applied, DiscountAmount = 100_000m },
            new PromotionRedemption { PromotionId = created.Id, CustomerId = 2, Status = PromotionRedemptionStatusConstants.Reserved, DiscountAmount = 100_000m },
            new PromotionRedemption { PromotionId = created.Id, CustomerId = 3, Status = PromotionRedemptionStatusConstants.Released, DiscountAmount = 100_000m });
        await db.SaveChangesAsync();

        var page = await service.GetPromotionsAsync(new OperationsPromotionQueryParameters { Search = "HN_CG_3M" });
        var dto = Assert.Single(page.Items);
        Assert.Equal(2, dto.UsedCount);
        Assert.Equal(3, dto.Rules.Count);
        Assert.Contains(dto.Rules, r => r.RuleType == PromotionRuleTypeConstants.Facility && r.RuleValue == "2");
        Assert.Contains(dto.Rules, r => r.RuleType == OperationsConstants.MinMonthsRuleType && r.RuleValue == "3");
    }

    [Fact]
    public async Task PricingEngine_EnforcesFacilityAndMinMonthsRulesCreatedByBom()
    {
        await using var db = CreateDbContext();
        await SeedTwoFacilitiesAsync(db);

        var opsService = new BusinessOperationsService(db);
        var req = ValidRequest("CG_3M_20");
        req.Rules = new List<OperationsCreatePromotionRuleRequest>
        {
            new() { RuleType = PromotionRuleTypeConstants.Facility, Operator = OperationsConstants.EqualOperator, RuleValue = "2" },
            new() { RuleType = OperationsConstants.MinMonthsRuleType, Operator = OperationsConstants.GreaterThanOrEqualOperator, RuleValue = "3" }
        };
        await opsService.CreatePromotionAsync(req, ActorId);

        var engine = new PricingEngine(db);
        var today = PolicyVersionHelper.GetBusinessToday();

        // Wrong facility (1 != 2) -> rejected
        var wrongFacilityEx = await Assert.ThrowsAsync<AppValidationException>(() => engine.CalculateQuoteAsync(
            new PricingQuoteRequest
            {
                FacilityId = 1,
                UnitTypeId = 1,
                StartDate = today,
                DurationMonths = 3,
                PromotionCode = "CG_3M_20"
            }));
        Assert.Equal(CatalogErrors.InvalidVoucher.Code, wrongFacilityEx.Error.Code);

        // Insufficient duration (1 < 3) at right facility -> rejected
        var shortDurationEx = await Assert.ThrowsAsync<AppValidationException>(() => engine.CalculateQuoteAsync(
            new PricingQuoteRequest
            {
                FacilityId = 2,
                UnitTypeId = 1,
                StartDate = today,
                DurationMonths = 1,
                PromotionCode = "CG_3M_20"
            }));
        Assert.Equal(CatalogErrors.InvalidVoucher.Code, shortDurationEx.Error.Code);

        // Matching facility (2) + 3 months -> accepted (20% of 1st-month rent 1,000,000 = 200,000, <= MaxDiscountAmount 300,000)
        var quote = await engine.CalculateQuoteAsync(
            new PricingQuoteRequest
            {
                FacilityId = 2,
                UnitTypeId = 1,
                StartDate = today,
                DurationMonths = 3,
                PromotionCode = "CG_3M_20"
            });
        Assert.Equal("CG_3M_20", quote.AppliedPromotionCode);
        Assert.Equal(200_000m, quote.DiscountAmount);
    }

    [Fact]
    public async Task GetPromotionsAsync_HugePageNumber_ClampsWithoutOverflow()
    {
        await using var db = CreateDbContext();
        var sut = new BusinessOperationsService(db);

        var result = await sut.GetPromotionsAsync(new OperationsPromotionQueryParameters
        {
            PageNumber = int.MaxValue,
            PageSize = 20
        });

        Assert.Equal(int.MaxValue / 20, result.PageNumber);
        Assert.Equal(20, result.PageSize);
        Assert.Empty(result.Items);
    }
}
