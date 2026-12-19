using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using SelfStorageSystem.Contracts.Operations;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Domain.Errors;
using SelfStorageSystem.Domain.Exceptions;
using SelfStorageSystem.Infrastructure.Persistence;
using SelfStorageSystem.Infrastructure.Services;
using Xunit;

namespace SelfStorageSystem.Tests;

public class BusinessOperationsServiceTests
{
    private const long ActorId = 99;

    [Fact]
    public async Task WaiveLateFee_RecordsSqlCompatibleAction_AndRejectsRepeatForSameCase()
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        var overdueCase = new DelinquencyCase
        {
            Agreement = new RentalAgreement
            {
                AgreementNo = "AGR-WAIVER",
                FacilityId = 1,
                Customer = new CustomerProfile { UserId = 10, FullName = "Test Customer" },
                Status = RentalAgreementStatusConstants.Active
            },
            Status = DelinquencyCaseStatusConstants.Grace,
            OpenedAt = DateTimeOffset.UtcNow.AddDays(-2),
            OutstandingSnapshot = 3000m
        };
        db.DelinquencyCases.Add(overdueCase);
        await db.SaveChangesAsync();

        var service = new BusinessOperationsService(db);
        var request = new OperationsWaiveLateFeeRequest { Reason = "Cho miễn phí" };
        var result = await service.WaiveLateFeeAsync(overdueCase.AgreementId, request, ActorId);

        Assert.True(result.IsWaived);
        Assert.Equal(DelinquencyCaseStatusConstants.Waived, overdueCase.Status);
        var action = Assert.Single(await db.DelinquencyActions.ToListAsync());
        Assert.Equal("waived", action.ActionType); // SQL CHECK on core.delinquency_actions
        Assert.Equal(overdueCase.Id, action.DelinquencyCaseId);
        Assert.Equal(ActorId, action.PerformedBy);

        // The recorded action must still prevent a second waiver after a status change.
        overdueCase.Status = DelinquencyCaseStatusConstants.Delinquent;
        await db.SaveChangesAsync();
        await Assert.ThrowsAsync<AppConflictException>(() =>
            service.WaiveLateFeeAsync(overdueCase.AgreementId, request, ActorId));
        Assert.Single(await db.DelinquencyActions.ToListAsync());
    }

    [Fact]
    public async Task UpsertRate_RepeatingNaturalKey_PreservesOneRateAndDefaultsDepositToMonthlyRent()
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        var service = new BusinessOperationsService(db);
        var request = NewRate();

        var first = await service.UpsertRateAsync(request, ActorId);
        var second = await service.UpsertRateAsync(request, ActorId);

        Assert.Equal(first.Id, second.Id);
        Assert.Single(await db.FacilityRates.ToListAsync());
        Assert.Equal(request.MonthlyRate, second.DepositAmount);
        Assert.Equal(ActorId, second.CreatedBy);
        Assert.NotEmpty(await db.AuditLogs.ToListAsync());
    }

    [Fact]
    public async Task UpsertRate_OverlappingEffectivePeriods_RejectsWithoutWriting()
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        db.FacilityRates.Add(ExistingRate());
        await db.SaveChangesAsync();
        var service = new BusinessOperationsService(db);
        var request = NewRate();
        request.ValidFrom = new DateOnly(2026, 6, 29);
        request.ValidTo = new DateOnly(2026, 12, 31);

        await Assert.ThrowsAsync<AppConflictException>(() => service.UpsertRateAsync(request, ActorId));

        Assert.Single(await db.FacilityRates.ToListAsync());
        Assert.Empty(await db.AuditLogs.ToListAsync());
    }

    [Fact]
    public async Task UpsertRate_StartsExactlyAtPreviousExclusiveEnd_AllowsNewRate()
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        db.FacilityRates.Add(ExistingRate());
        await db.SaveChangesAsync();
        var request = NewRate();
        request.ValidFrom = new DateOnly(2026, 6, 30);

        var created = await new BusinessOperationsService(db).UpsertRateAsync(request, ActorId);

        Assert.Equal(2, await db.FacilityRates.CountAsync());
        Assert.Equal(new DateOnly(2026, 6, 30), created.ValidFrom);
    }

    [Theory]
    [InlineData(-1)]
    [InlineData(0.001)]
    [InlineData(1000000000000)]
    public async Task UpsertRate_InvalidMoney_RejectsWithoutSaving(double amount)
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        var request = NewRate();
        request.MonthlyRate = (decimal)amount;

        await Assert.ThrowsAsync<AppValidationException>(() => new BusinessOperationsService(db).UpsertRateAsync(request, ActorId));

        Assert.Empty(await db.FacilityRates.ToListAsync());
    }

    [Fact]
    public async Task UpsertRate_OutsideApprovedPriceRange_Rejects()
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        var request = NewRate();
        request.MonthlyRate = 2_000_001m;

        await Assert.ThrowsAsync<AppValidationException>(() => new BusinessOperationsService(db).UpsertRateAsync(request, ActorId));

        Assert.Empty(await db.FacilityRates.ToListAsync());
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task UpsertRate_UnknownFacilityOrUnitType_ReturnsNotFound(bool unknownFacility)
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        var request = NewRate();
        if (unknownFacility) request.FacilityId = 404;
        else request.UnitTypeId = 404;

        await Assert.ThrowsAsync<AppNotFoundException>(() => new BusinessOperationsService(db).UpsertRateAsync(request, ActorId));

        Assert.Empty(await db.FacilityRates.ToListAsync());
    }

    [Fact]
    public async Task UpsertRate_UnknownExplicitId_ReturnsNotFoundInsteadOfCreating()
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        var request = NewRate();
        request.Id = 404;

        await Assert.ThrowsAsync<AppNotFoundException>(() => new BusinessOperationsService(db).UpsertRateAsync(request, ActorId));

        Assert.Empty(await db.FacilityRates.ToListAsync());
    }

    [Fact]
    public async Task UpsertRate_ReferencedByReservation_RejectsRepricingButAllowsIdenticalRetry()
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        db.FacilityRates.Add(ExistingRate());
        db.Reservations.Add(new Reservation
        {
            Id = 1,
            ReservationCode = "RSV-EXISTING",
            CustomerId = 10,
            FacilityId = 1,
            UnitTypeId = 1,
            FacilityRateId = 1,
            StartDate = new DateOnly(2026, 5, 1),
            EndDate = new DateOnly(2026, 6, 1),
            MonthlyRateSnapshot = 1_000_000m,
            Status = "confirmed"
        });
        await db.SaveChangesAsync();
        var service = new BusinessOperationsService(db);
        var request = NewRate();
        request.Id = 1;
        request.ValidTo = new DateOnly(2026, 6, 30);
        request.MonthlyRate = 1_100_000m;

        await Assert.ThrowsAsync<AppConflictException>(() => service.UpsertRateAsync(request, ActorId));
        Assert.Equal(1_000_000m, (await db.FacilityRates.FindAsync(1L))!.MonthlyRate);

        request.MonthlyRate = 1_000_000m;
        var retried = await service.UpsertRateAsync(request, ActorId);
        Assert.Equal(1, retried.Id);
        Assert.Equal(1_000_000m, retried.MonthlyRate);
    }

    [Theory]
    [InlineData(1, false)]
    [InlineData(2, true)]
    public async Task UpsertRate_CloseReferencedPeriod_ProtectsReservationStartDate(int endDay, bool allowed)
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        var existing = ExistingRate();
        existing.ValidTo = null;
        db.FacilityRates.Add(existing);
        db.Reservations.Add(new Reservation
        {
            Id = 1,
            ReservationCode = "RSV-CLOSURE",
            CustomerId = 10,
            FacilityId = 1,
            UnitTypeId = 1,
            FacilityRateId = 1,
            StartDate = new DateOnly(2026, 5, 1),
            EndDate = new DateOnly(2026, 8, 1),
            MonthlyRateSnapshot = 1_000_000m,
            Status = "confirmed"
        });
        await db.SaveChangesAsync();
        var request = NewRate();
        request.Id = 1;
        request.ValidTo = new DateOnly(2026, 5, endDay);
        var service = new BusinessOperationsService(db);

        if (allowed)
        {
            var updated = await service.UpsertRateAsync(request, ActorId);
            Assert.Equal(request.ValidTo, updated.ValidTo);
            Assert.Equal(1_000_000m, updated.MonthlyRate);
        }
        else
        {
            await Assert.ThrowsAsync<AppConflictException>(() => service.UpsertRateAsync(request, ActorId));
            Assert.Null((await db.FacilityRates.FindAsync(1L))!.ValidTo);
        }
    }

    [Fact]
    public async Task UpsertFee_RepeatingNaturalKey_DoesNotDuplicateGlobalRule()
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        var service = new BusinessOperationsService(db);
        var request = NewFee();

        var first = await service.UpsertFeeAsync(request, ActorId);
        var second = await service.UpsertFeeAsync(request, ActorId);

        Assert.Equal(first.Id, second.Id);
        Assert.Single(await db.FeeRules.ToListAsync());
        Assert.Null(second.FacilityId);
    }

    [Theory]
    [InlineData("not-json")]
    [InlineData("null")]
    [InlineData("123")]
    public async Task UpsertFee_InvalidConditions_RejectsBeforeSaving(string conditions)
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        var request = NewFee();
        request.Conditions = conditions;

        await Assert.ThrowsAsync<AppValidationException>(() => new BusinessOperationsService(db).UpsertFeeAsync(request, ActorId));

        Assert.Empty(await db.FeeRules.ToListAsync());
    }

    [Fact]
    public async Task UpsertFee_PercentageWithoutRate_Rejects()
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        var request = NewFee();
        request.CalculationMethod = "percentage";
        request.Amount = null;
        request.RatePercent = null;

        await Assert.ThrowsAsync<AppValidationException>(() => new BusinessOperationsService(db).UpsertFeeAsync(request, ActorId));
    }

    [Fact]
    public async Task ExplicitCreate_DoesNotOverwriteFee()
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        var request = NewFee();
        request.CreateOnly = true;
        var service = new BusinessOperationsService(db);
        var first = await service.UpsertFeeAsync(request, ActorId);
        request.Amount = 999;
        var ex = await Assert.ThrowsAsync<AppConflictException>(() => service.UpsertFeeAsync(request, ActorId));
        Assert.Equal("Operations.FeeOverlap", ((IHasAppError)ex).Error.Code);
        Assert.Equal(first.Amount, (await db.FeeRules.SingleAsync()).Amount);
    }

    [Theory]
    [InlineData("\"1\"")]
    [InlineData("true")]
    [InlineData("null")]
    [InlineData("{}")]
    public async Task UpsertFee_LateFeeStartDayIsNotNumeric_ReturnsValidationError(string startDayJson)
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        var request = NewFee();
        request.FeeType = "late_fee";
        request.CalculationMethod = "percentage";
        request.Amount = null;
        request.RatePercent = 150m;
        request.Conditions = "{\"base\":\"daily_rent\",\"start_day\":" + startDayJson + "}";

        await Assert.ThrowsAsync<AppValidationException>(() => new BusinessOperationsService(db).UpsertFeeAsync(request, ActorId));

        Assert.Empty(await db.FeeRules.ToListAsync());
    }

    [Fact]
    public async Task CreatePromotion_PersistsScopeQuotaAndNormalizedCodeTogether()
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        var request = NewPromotion();
        request.Code = "  summer10  ";
        request.UsageLimit = 100;
        request.PerCustomerLimit = 1;
        request.Rules = new()
        {
            new() { RuleType = "facility", Operator = "eq", RuleValue = "1" },
            new() { RuleType = "unit_type", Operator = "eq", RuleValue = "1" },
            new() { RuleType = OperationsConstants.MinMonthsRuleType, Operator = "gte", RuleValue = "3" }
        };

        var result = await new BusinessOperationsService(db).CreatePromotionAsync(request, ActorId);

        Assert.Equal("SUMMER10", result.Code);
        Assert.Equal(100, result.UsageLimit);
        Assert.Equal(1, result.PerCustomerLimit);
        Assert.Equal(3, result.Rules.Count);
        Assert.Equal(3, await db.PromotionRules.CountAsync(r => r.PromotionId == result.Id));
        Assert.Single(await db.Promotions.ToListAsync());
    }

    [Fact]
    public async Task CreatePromotion_DuplicateCodeWithDifferentCaseAndWhitespace_Rejects()
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        var service = new BusinessOperationsService(db);
        await service.CreatePromotionAsync(NewPromotion(), ActorId);
        var duplicate = NewPromotion();
        duplicate.Code = " summer10 ";

        await Assert.ThrowsAsync<AppConflictException>(() => service.CreatePromotionAsync(duplicate, ActorId));

        Assert.Single(await db.Promotions.ToListAsync());
    }

    [Theory]
    [InlineData("facility")]
    [InlineData("unit_type")]
    public async Task CreatePromotion_UnknownScope_RejectsWithoutPartialPromotion(string ruleType)
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        var request = NewPromotion();
        request.Rules = new() { new() { RuleType = ruleType, Operator = "eq", RuleValue = "404" } };

        await Assert.ThrowsAsync<AppNotFoundException>(() => new BusinessOperationsService(db).CreatePromotionAsync(request, ActorId));

        Assert.Empty(await db.Promotions.ToListAsync());
        Assert.Empty(await db.PromotionRules.ToListAsync());
        Assert.Empty(await db.AuditLogs.ToListAsync());
    }

    [Fact]
    public async Task CreatePromotion_PercentageAboveOneHundred_Rejects()
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        var request = NewPromotion();
        request.DiscountValue = 100.01m;

        await Assert.ThrowsAsync<AppValidationException>(() => new BusinessOperationsService(db).CreatePromotionAsync(request, ActorId));
    }

    [Fact]
    public async Task CreatePromotion_PerCustomerLimitExceedsTotalQuota_Rejects()
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        var request = NewPromotion();
        request.UsageLimit = 2;
        request.PerCustomerLimit = 3;

        await Assert.ThrowsAsync<AppValidationException>(() => new BusinessOperationsService(db).CreatePromotionAsync(request, ActorId));
    }

    [Fact]
    public async Task UpdatePromotionStatus_DeactivatesPromotionWithoutDeletingItsRules()
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        var service = new BusinessOperationsService(db);
        var request = NewPromotion();
        request.Rules = new() { new() { RuleType = "facility", Operator = "eq", RuleValue = "1" } };
        var created = await service.CreatePromotionAsync(request, ActorId);

        var result = await service.UpdatePromotionStatusAsync(created.Id, new() { IsActive = false }, ActorId);

        Assert.False(result.IsActive);
        Assert.Single(await db.Promotions.ToListAsync());
        Assert.Single(await db.PromotionRules.ToListAsync());
    }

    [Fact]
    public async Task CreateFacility_InvalidTimezone_RejectsWithoutSaving()
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        var request = NewFacility();
        request.Timezone = "Invalid/Unknown_Zone";

        await Assert.ThrowsAsync<AppValidationException>(() => new BusinessOperationsService(db).CreateFacilityAsync(request, ActorId));

        Assert.Single(await db.Facilities.ToListAsync());
        Assert.Empty(await db.AuditLogs.ToListAsync());
    }

    [Fact]
    public async Task CreateFacility_DuplicateNormalizedCode_Rejects()
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        var request = NewFacility();
        request.Code = " hcm-01 ";

        await Assert.ThrowsAsync<AppConflictException>(() => new BusinessOperationsService(db).CreateFacilityAsync(request, ActorId));

        Assert.Single(await db.Facilities.ToListAsync());
    }

    [Fact]
    public async Task CreateFacility_PreservesCoordinatesHoursAndTimezone()
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        var request = NewFacility();
        request.Latitude = 10.762622m;
        request.Longitude = 106.660172m;
        request.OpeningTime = new TimeOnly(8, 0);
        request.ClosingTime = new TimeOnly(21, 30);

        var result = await new BusinessOperationsService(db).CreateFacilityAsync(request, ActorId);

        Assert.Equal("DN-01", result.Code);
        Assert.Equal(request.Latitude, result.Latitude);
        Assert.Equal(request.Longitude, result.Longitude);
        Assert.Equal(request.OpeningTime, result.OpeningTime);
        Assert.Equal(request.ClosingTime, result.ClosingTime);
        Assert.Equal("Asia/Ho_Chi_Minh", result.Timezone);
    }

    private static OperationsUpsertRateRequest NewRate() => new()
    {
        FacilityId = 1,
        UnitTypeId = 1,
        MonthlyRate = 1_000_000m,
        BookingFee = 50_000m,
        ValidFrom = new DateOnly(2026, 1, 1),
        ValidTo = new DateOnly(2026, 12, 31)
    };

    private static OperationsUpsertFeeRequest NewFee() => new()
    {
        Code = "LOST_KEY",
        FeeType = "lost_key_fee",
        CalculationMethod = "flat",
        Amount = 100_000m,
        Conditions = "{}",
        ValidFrom = new DateOnly(2026, 1, 1),
        ValidTo = new DateOnly(2026, 12, 31)
    };

    private static OperationsCreatePromotionRequest NewPromotion() => new()
    {
        Code = "SUMMER10",
        Name = "Summer promotion",
        DiscountType = PromotionDiscountTypeConstants.Percentage,
        DiscountValue = 10m,
        ValidFrom = DateTimeOffset.UtcNow.AddDays(-1),
        ValidTo = DateTimeOffset.UtcNow.AddMonths(1)
    };

    private static OperationsCreateFacilityRequest NewFacility() => new()
    {
        Code = "DN-01",
        Name = "Da Nang Warehouse",
        AddressLine = "123 Beach Street",
        City = "Da Nang",
        Timezone = "Asia/Ho_Chi_Minh",
        Status = FacilityStatusConstants.Active
    };

    private static SelfStorageDbContext CreateDbContext()
    {
        var options = new DbContextOptionsBuilder<SelfStorageDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning))
            .Options;
        return new SelfStorageDbContext(options);
    }

    private static async Task SeedRateScopeAsync(SelfStorageDbContext db)
    {
        db.Users.Add(new User
        {
            Id = ActorId,
            Email = "operations@example.com",
            PasswordHash = "hash",
            Status = UserStatusConstants.Active
        });
        db.Facilities.Add(new Facility
        {
            Id = 1,
            Code = "HCM-01",
            Name = "Ho Chi Minh City",
            AddressLine = "123 Main Street",
            City = "Ho Chi Minh City",
            Timezone = "Asia/Ho_Chi_Minh",
            Status = FacilityStatusConstants.Active
        });
        db.UnitTypes.Add(new UnitType
        {
            Id = 1,
            Code = "SMALL",
            Name = "Small unit",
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

    private static FacilityRate ExistingRate(long id = 1) => new()
    {
        Id = id,
        FacilityId = 1,
        UnitTypeId = 1,
        MonthlyRate = 1_000_000m,
        DepositAmount = 1_000_000m,
        BookingFee = 50_000m,
        ValidFrom = new DateOnly(2026, 1, 1),
        ValidTo = new DateOnly(2026, 6, 30),
        CreatedBy = ActorId
    };

    [Fact]
    public async Task GetFacilities_ReturnsFilteredAndPagedResults()
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        db.Facilities.Add(new Facility { Id = 2, Code = "FAC-HN", Name = "Hanoi Central", AddressLine = "123 Ba Dinh", City = "Ha Noi", Timezone = "Asia/Ho_Chi_Minh", Status = FacilityStatusConstants.Active });
        db.Facilities.Add(new Facility { Id = 3, Code = "FAC-DN", Name = "Danang Beach", AddressLine = "456 Son Tra", City = "Da Nang", Timezone = "Asia/Ho_Chi_Minh", Status = "maintenance" });
        await db.SaveChangesAsync();

        var service = new BusinessOperationsService(db);
        var resultAll = await service.GetFacilitiesAsync(new OperationsFacilityQueryParameters());
        Assert.Equal(3, resultAll.TotalCount);

        var resultFiltered = await service.GetFacilitiesAsync(new OperationsFacilityQueryParameters { Status = "maintenance" });
        Assert.Equal(1, resultFiltered.TotalCount);
        Assert.Equal("FAC-DN", resultFiltered.Items[0].Code);
    }

    [Fact]
    public async Task BulkUpsertRatesAsync_ValidBatch_ExecutesSuccessfullyAndAtomically()
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        var service = new BusinessOperationsService(db);

        var request = new BulkUpsertRatesRequest
        {
            FacilityId = 1,
            ValidFrom = new DateOnly(2026, 7, 1),
            ValidTo = new DateOnly(2026, 12, 31),
            Rates =
            [
                new BulkRateItemRequest
                {
                    UnitTypeId = 1,
                    MonthlyRate = 1_200_000m,
                    DepositAmount = 1_200_000m,
                    BookingFee = 50_000m
                }
            ]
        };

        var results = await service.BulkUpsertRatesAsync(request, ActorId);

        Assert.Single(results);
        Assert.Equal(1_200_000m, results[0].MonthlyRate);
        Assert.Equal(new DateOnly(2026, 7, 1), results[0].ValidFrom);
        Assert.Single(await db.FacilityRates.ToListAsync());
        Assert.NotEmpty(await db.AuditLogs.ToListAsync());
    }

    [Fact]
    public async Task CreatePolicyVersion_ShouldCloseCurrentVersion_AndKeepAgreementsOnOldVersion()
    {
        await using var db = CreateDbContext();
        var today = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));
        var oldPolicy = new PolicyVersion
        {
            PolicyType = "overdue",
            Version = "v1.0",
            Content = "{\"grace_days\":3,\"default_after_days\":30}",
            ValidFrom = today.AddDays(-10),
            ValidTo = null,
            CreatedAt = DateTimeOffset.UtcNow
        };
        db.PolicyVersions.Add(oldPolicy);
        await db.SaveChangesAsync();

        var agreement = new RentalAgreement
        {
            AgreementNo = "AGR-POL-1",
            FacilityId = 1,
            CustomerId = 1,
            PolicyVersionId = oldPolicy.Id,
            StartDate = today.AddDays(-5),
            EndDate = today.AddDays(25),
            MonthlyRateSnapshot = 1_000_000m,
            Status = RentalAgreementStatusConstants.Active
        };
        db.RentalAgreements.Add(agreement);
        await db.SaveChangesAsync();

        var service = new BusinessOperationsService(db);
        var nextFrom = today.AddDays(5);
        var created = await service.CreatePolicyVersionAsync(new OperationsCreatePolicyVersionRequest
        {
            PolicyType = "overdue",
            Version = "v2.0",
            Content = "{\"grace_days\":5,\"default_after_days\":21}",
            ValidFrom = nextFrom
        }, ActorId);

        Assert.Equal("v2.0", created.Version);
        var reloadedOld = await db.PolicyVersions.FindAsync(oldPolicy.Id);
        // valid_to is exclusive (schema CHECK valid_to > valid_from + overlap trigger): v1 ends before nextFrom.
        Assert.Equal(nextFrom, reloadedOld!.ValidTo);
        var reloadedAgreement = await db.RentalAgreements.FindAsync(agreement.Id);
        Assert.Equal(oldPolicy.Id, reloadedAgreement!.PolicyVersionId);
    }

    [Fact]
    public async Task CreatePolicyVersion_ShouldRejectBackdatedValidFrom()
    {
        await using var db = CreateDbContext();
        var today = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));
        var service = new BusinessOperationsService(db);

        await Assert.ThrowsAsync<AppValidationException>(() => service.CreatePolicyVersionAsync(new OperationsCreatePolicyVersionRequest
        {
            PolicyType = "overdue",
            Version = "v0.9",
            Content = "{\"grace_days\":2,\"default_after_days\":30}",
            ValidFrom = today.AddDays(-1)
        }, ActorId));
    }

    [Theory]
    [InlineData("overdue", "{\"grace_days\":-1,\"default_after_days\":30}")]
    [InlineData("overdue", "{\"grace_days\":3,\"default_after_days\":0}")]
    [InlineData("overdue", "{\"grace_days\":10,\"default_after_days\":5}")]
    public async Task CreatePolicyVersion_ShouldRejectValueOutOfRange(string policyType, string content)
    {
        await using var db = CreateDbContext();
        var service = new BusinessOperationsService(db);

        await Assert.ThrowsAsync<AppValidationException>(() => service.CreatePolicyVersionAsync(new OperationsCreatePolicyVersionRequest
        {
            PolicyType = policyType,
            Version = "v9.9",
            Content = content
        }, ActorId));
    }

    [Fact]
    public async Task CreatePolicyVersion_ShouldWriteAuditLog()
    {
        await using var db = CreateDbContext();
        var service = new BusinessOperationsService(db);

        await service.CreatePolicyVersionAsync(new OperationsCreatePolicyVersionRequest
        {
            PolicyType = "overdue",
            Version = "v1.1",
            Content = "{\"grace_days\":2,\"default_after_days\":30}"
        }, ActorId);

        var log = await db.AuditLogs.FirstOrDefaultAsync(a => a.EntityType == "PolicyVersion" && a.EntityId == "overdue:v1.1");
        Assert.NotNull(log);
        Assert.Equal(ActorId, log.ActorUserId);
    }

    [Fact]
    public async Task ActivatePolicyVersion_ShouldSwitchActiveVersion()
    {
        await using var db = CreateDbContext();
        var today = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));
        var p1 = new PolicyVersion
        {
            PolicyType = "overdue",
            Version = "v1.0",
            Content = "{\"grace_days\":0,\"default_after_days\":30}",
            ValidFrom = today.AddDays(-10),
            ValidTo = null,
            CreatedAt = DateTimeOffset.UtcNow
        };
        var p2 = new PolicyVersion
        {
            PolicyType = "overdue",
            Version = "v2.0",
            Content = "{\"grace_days\":5,\"default_after_days\":15}",
            ValidFrom = today.AddDays(5),
            ValidTo = null,
            CreatedAt = DateTimeOffset.UtcNow
        };
        db.PolicyVersions.AddRange(p1, p2);
        await db.SaveChangesAsync();

        var service = new BusinessOperationsService(db);
        var activated = await service.ActivatePolicyVersionAsync(p2.Id, ActorId);

        Assert.True(activated.IsActive);
        Assert.Null(activated.ValidTo);
        Assert.Equal(today, activated.ValidFrom);
        var oldReloaded = await db.PolicyVersions.FindAsync(p1.Id);
        Assert.Equal(today, oldReloaded!.ValidTo); // exclusive end: v1 covered every day up to yesterday
    }

    [Fact]
    public async Task ActivateOld_WhenFutureExists_NoOverlap()
    {
        await using var db = CreateDbContext();
        var today = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));
        var p1 = new PolicyVersion
        {
            PolicyType = "overdue",
            Version = "v1.0",
            Content = "{\"grace_days\":0,\"default_after_days\":30}",
            ValidFrom = today.AddDays(-10),
            ValidTo = null,
            CreatedAt = DateTimeOffset.UtcNow
        };
        var p2 = new PolicyVersion
        {
            PolicyType = "overdue",
            Version = "v2.0",
            Content = "{\"grace_days\":5,\"default_after_days\":15}",
            ValidFrom = today.AddDays(5),
            ValidTo = null,
            CreatedAt = DateTimeOffset.UtcNow
        };
        db.PolicyVersions.AddRange(p1, p2);
        await db.SaveChangesAsync();

        await new BusinessOperationsService(db).ActivatePolicyVersionAsync(p1.Id, ActorId);
        var day = today.AddDays(5);
        var activeOnDay = (await db.PolicyVersions.ToListAsync())
            .Count(p => PolicyVersionHelper.IsInEffect(p, day));
        Assert.Equal(1, activeOnDay);
    }

    // ---- #27 follow-up: exclusive valid_to, history kept, unapplied types locked ----

    private static DateOnly PolicyToday() => PolicyVersionHelper.GetBusinessToday();

    private static PolicyVersion Policy(string type, string version, DateOnly from, DateOnly? to = null) => new()
    {
        PolicyType = type,
        Version = version,
        Content = type == "overdue" ? "{\"grace_days\":0,\"default_after_days\":30}" : "{}",
        ValidFrom = from,
        ValidTo = to,
        CreatedAt = DateTimeOffset.UtcNow
    };

    private static string ErrorCode(Exception ex) => Assert.IsAssignableFrom<IHasAppError>(ex).Error.Code;

    private static OperationsCreatePolicyVersionRequest OverdueRequest(string version, DateOnly? from) => new()
    {
        PolicyType = "overdue",
        Version = version,
        Content = "{\"grace_days\":2,\"default_after_days\":30}",
        ValidFrom = from
    };

    [Fact]
    public async Task CreatePolicyVersion_FromTomorrow_WhenCurrentStartedToday_ClosesItAtTomorrow()
    {
        await using var db = CreateDbContext();
        var today = PolicyToday();
        var current = Policy("overdue", "today", today);
        db.PolicyVersions.Add(current);
        await db.SaveChangesAsync();

        await new BusinessOperationsService(db).CreatePolicyVersionAsync(OverdueRequest("tomorrow", today.AddDays(1)), ActorId);

        var reloaded = await db.PolicyVersions.FindAsync(current.Id);
        Assert.Equal(today.AddDays(1), reloaded!.ValidTo); // > valid_from, so the schema CHECK holds
        Assert.Equal("today", (await PolicyVersionHelper.GetActivePolicyAsync(db, "overdue", today))!.Version);
        Assert.Equal("tomorrow", (await PolicyVersionHelper.GetActivePolicyAsync(db, "overdue", today.AddDays(1)))!.Version);
    }

    [Fact]
    public async Task CreatePolicyVersion_FromToday_RemovesUnusedVersionStartingToday_AndAuditsTheDelete()
    {
        await using var db = CreateDbContext();
        var today = PolicyToday();
        var old = Policy("overdue", "old", today.AddDays(-30), today);
        var sameDay = Policy("overdue", "same-day", today);
        db.PolicyVersions.AddRange(old, sameDay);
        await db.SaveChangesAsync();

        await new BusinessOperationsService(db).CreatePolicyVersionAsync(OverdueRequest("fix", today), ActorId);

        var rows = await db.PolicyVersions.OrderBy(p => p.ValidFrom).ToListAsync();
        Assert.Equal(new[] { "old", "fix" }, rows.Select(p => p.Version).ToArray());
        Assert.Equal(today, rows[0].ValidTo); // untouched history
        var deleteLog = await db.AuditLogs.SingleAsync(a => a.Action == AuditActionConstants.Delete);
        Assert.Equal(sameDay.Id.ToString(), deleteLog.EntityId);
        Assert.Contains("same-day", deleteLog.OldValues);
    }

    [Fact]
    public async Task CreatePolicyVersion_FromToday_WhenVersionStartingTodayHasAgreement_IsRejected_AndNothingChanges()
    {
        await using var db = CreateDbContext();
        var today = PolicyToday();
        var sameDay = Policy("rental_terms", "same-day", today);
        db.PolicyVersions.Add(sameDay);
        await db.SaveChangesAsync();
        db.RentalAgreements.Add(new RentalAgreement
        {
            AgreementNo = "AGR-POL-TODAY", FacilityId = 1, CustomerId = 1, PolicyVersionId = sameDay.Id,
            StartDate = today, EndDate = today.AddDays(30), MonthlyRateSnapshot = 1_000_000m,
            Status = RentalAgreementStatusConstants.Active
        });
        await db.SaveChangesAsync();

        var ex = await Assert.ThrowsAsync<AppConflictException>(() => new BusinessOperationsService(db)
            .CreatePolicyVersionAsync(new OperationsCreatePolicyVersionRequest
            {
                PolicyType = "rental_terms", Version = "replace", Content = "{}", ValidFrom = today
            }, ActorId));

        Assert.Equal(OperationsErrors.PolicyVersionInUse.Code, ErrorCode(ex));
        var rows = await db.PolicyVersions.AsNoTracking().ToListAsync();
        Assert.Single(rows);
        Assert.Null(rows[0].ValidTo);
        Assert.Empty(await db.AuditLogs.ToListAsync());
    }

    [Fact]
    public async Task CreatePolicyVersion_WithExistingVersionName_IsRejectedAsDuplicate()
    {
        await using var db = CreateDbContext();
        var today = PolicyToday();
        db.PolicyVersions.Add(Policy("overdue", "v1", today.AddDays(-3)));
        await db.SaveChangesAsync();

        var ex = await Assert.ThrowsAsync<AppConflictException>(() =>
            new BusinessOperationsService(db).CreatePolicyVersionAsync(OverdueRequest("v1", today.AddDays(1)), ActorId));

        Assert.Equal(OperationsErrors.PolicyVersionDuplicate.Code, ErrorCode(ex));
        Assert.Single(await db.PolicyVersions.ToListAsync());
    }

    [Fact]
    public async Task CreatePolicyVersion_WithValidTo_IsRejected()
    {
        await using var db = CreateDbContext();
        var today = PolicyToday();
        var request = OverdueRequest("bounded", today.AddDays(1));
        request.ValidTo = today.AddDays(10);

        var ex = await Assert.ThrowsAsync<AppValidationException>(() =>
            new BusinessOperationsService(db).CreatePolicyVersionAsync(request, ActorId));

        Assert.Equal(OperationsErrors.PolicyValidToNotSupported.Code, ErrorCode(ex));
        Assert.Empty(await db.PolicyVersions.ToListAsync());
    }

    [Theory]
    // deposit (#151), renewal (#153) and cancellation (#152) are applied; move_out stays locked (#154).
    [InlineData("move_out", "{\"refund_percent\":100}")]
    public async Task CreatePolicyVersion_ForTypeNotReadByBusinessLogic_IsRejected(string policyType, string content)
    {
        await using var db = CreateDbContext();

        var ex = await Assert.ThrowsAsync<AppValidationException>(() => new BusinessOperationsService(db)
            .CreatePolicyVersionAsync(new OperationsCreatePolicyVersionRequest
            {
                PolicyType = policyType, Version = "v2", Content = content
            }, ActorId));

        Assert.Equal(OperationsErrors.PolicyTypeNotApplied.Code, ErrorCode(ex));
        Assert.Empty(await db.PolicyVersions.ToListAsync());
    }

    [Fact]
    public async Task ActivatePolicyVersion_ForTypeNotReadByBusinessLogic_IsRejected()
    {
        await using var db = CreateDbContext();
        var today = PolicyToday();
        // move_out stays locked (BR-FIN-02 is a fixed rule, #154).
        var current = Policy("move_out", "v1", today.AddDays(-10));
        var scheduled = Policy("move_out", "v2", today.AddDays(3));
        db.PolicyVersions.AddRange(current, scheduled);
        await db.SaveChangesAsync();

        var ex = await Assert.ThrowsAsync<AppValidationException>(() =>
            new BusinessOperationsService(db).ActivatePolicyVersionAsync(scheduled.Id, ActorId));

        Assert.Equal(OperationsErrors.PolicyTypeNotApplied.Code, ErrorCode(ex));
        Assert.Null((await db.PolicyVersions.AsNoTracking().SingleAsync(p => p.Id == current.Id)).ValidTo);
    }

    [Fact]
    public async Task ActivatePolicyVersion_Expired_IsRejected_AndHistoryIsUnchanged()
    {
        await using var db = CreateDbContext();
        var today = PolicyToday();
        var v1 = Policy("overdue", "v1", today.AddDays(-30), today.AddDays(-10));
        var v2 = Policy("overdue", "v2", today.AddDays(-10));
        db.PolicyVersions.AddRange(v1, v2);
        await db.SaveChangesAsync();

        var ex = await Assert.ThrowsAsync<AppValidationException>(() =>
            new BusinessOperationsService(db).ActivatePolicyVersionAsync(v1.Id, ActorId));

        Assert.Equal(OperationsErrors.PolicyVersionExpired.Code, ErrorCode(ex));
        var rows = await db.PolicyVersions.AsNoTracking().OrderBy(p => p.ValidFrom).ToListAsync();
        Assert.Equal(today.AddDays(-10), rows[0].ValidTo);
        Assert.Null(rows[1].ValidTo);
    }

    [Fact]
    public async Task ActivatePolicyVersion_Scheduled_DropsLaterSchedules_AndBecomesOpenEnded()
    {
        await using var db = CreateDbContext();
        var today = PolicyToday();
        var current = Policy("overdue", "current", today.AddDays(-10), today.AddDays(5));
        var next = Policy("overdue", "next", today.AddDays(5), today.AddDays(9));
        var later = Policy("overdue", "later", today.AddDays(9));
        db.PolicyVersions.AddRange(current, next, later);
        await db.SaveChangesAsync();

        var result = await new BusinessOperationsService(db).ActivatePolicyVersionAsync(next.Id, ActorId);

        Assert.Equal(today, result.ValidFrom);
        Assert.Null(result.ValidTo);
        Assert.Equal(PolicyVersionHelper.StateActive, result.State);
        var rows = await db.PolicyVersions.AsNoTracking().OrderBy(p => p.ValidFrom).ToListAsync();
        Assert.Equal(new[] { "current", "next" }, rows.Select(p => p.Version).ToArray());
        Assert.Equal(today, rows[0].ValidTo);
        for (var d = today.AddDays(-10); d <= today.AddDays(20); d = d.AddDays(1))
            Assert.Equal(1, rows.Count(p => PolicyVersionHelper.IsInEffect(p, d)));
    }

    [Fact]
    public async Task GetActivePolicy_UsesExclusiveEnd_AndNeverReturnsAFutureVersion()
    {
        await using var db = CreateDbContext();
        var today = PolicyToday();
        db.PolicyVersions.AddRange(
            Policy("overdue", "ended-today", today.AddDays(-5), today),
            Policy("overdue", "from-today", today),
            Policy("rental_terms", "future-only", today.AddDays(2)));
        await db.SaveChangesAsync();

        Assert.Equal("ended-today", (await PolicyVersionHelper.GetActivePolicyAsync(db, "overdue", today.AddDays(-1)))!.Version);
        Assert.Equal("from-today", (await PolicyVersionHelper.GetActivePolicyAsync(db, "overdue", today))!.Version);
        Assert.Null(await PolicyVersionHelper.GetActivePolicyAsync(db, "rental_terms", today));
    }

    [Fact]
    public async Task GetPolicyVersions_ReportsStateAndWhetherTheTypeIsApplied()
    {
        await using var db = CreateDbContext();
        var today = PolicyToday();
        db.PolicyVersions.AddRange(
            Policy("overdue", "expired", today.AddDays(-20), today.AddDays(-5)),
            Policy("overdue", "active", today.AddDays(-5), today.AddDays(3)),
            Policy("overdue", "scheduled", today.AddDays(3)),
            Policy("move_out", "stored", today.AddDays(-20)));
        await db.SaveChangesAsync();

        var list = await new BusinessOperationsService(db).GetPolicyVersionsAsync(null);
        var byVersion = list.ToDictionary(p => p.Version);

        Assert.Equal(PolicyVersionHelper.StateExpired, byVersion["expired"].State);
        Assert.Equal(PolicyVersionHelper.StateActive, byVersion["active"].State);
        Assert.True(byVersion["active"].IsActive);
        Assert.Equal(PolicyVersionHelper.StateScheduled, byVersion["scheduled"].State);
        Assert.False(byVersion["scheduled"].IsActive);
        Assert.True(byVersion["active"].IsApplied);
        Assert.False(byVersion["stored"].IsApplied);
    }

    // ---- #151: deposit policy (BR-FIN-01, FR-4-06) ----

    private static PolicyVersion DepositPolicy(int months, DateOnly from, DateOnly? to = null) => new()
    {
        PolicyType = "deposit", Version = $"dep-{months}-{from:yyyyMMdd}", Content = $"{{\"deposit_months\":{months}}}",
        ValidFrom = from, ValidTo = to, CreatedAt = DateTimeOffset.UtcNow
    };

    [Fact]
    public async Task UpsertRate_WithoutDeposit_UsesDepositMonthsFromThePolicyInEffectOnValidFrom()
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        db.PolicyVersions.Add(DepositPolicy(3, new DateOnly(2025, 12, 1)));
        await db.SaveChangesAsync();

        var rate = await new BusinessOperationsService(db).UpsertRateAsync(NewRate(), ActorId);

        Assert.Equal(3_000_000m, rate.DepositAmount); // 1,000,000 x 3
        Assert.Equal(3_000_000m, (await db.FacilityRates.SingleAsync()).DepositAmount);
    }

    [Fact]
    public async Task UpsertRate_WithItsOwnDeposit_KeepsIt_WhateverThePolicy()
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        db.PolicyVersions.Add(DepositPolicy(3, new DateOnly(2025, 12, 1)));
        await db.SaveChangesAsync();
        var request = NewRate();
        request.DepositAmount = 750_000m;

        var rate = await new BusinessOperationsService(db).UpsertRateAsync(request, ActorId);

        Assert.Equal(750_000m, rate.DepositAmount);
    }

    [Fact]
    public async Task UpsertRate_UsesThePolicyOfTheRateStartDate_NotAnEndedOrLaterOne()
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        // NewRate() starts 2026-01-01: the 2-month version covers it; the 3-month one starts later.
        db.PolicyVersions.AddRange(
            DepositPolicy(1, new DateOnly(2025, 6, 1), new DateOnly(2025, 12, 1)),
            DepositPolicy(2, new DateOnly(2025, 12, 1), new DateOnly(2026, 2, 1)),
            DepositPolicy(3, new DateOnly(2026, 2, 1)));
        await db.SaveChangesAsync();

        var rate = await new BusinessOperationsService(db).UpsertRateAsync(NewRate(), ActorId);

        Assert.Equal(2_000_000m, rate.DepositAmount);
    }

    [Theory]
    [InlineData("{\"deposit_months\":1}")]
    [InlineData("{\"deposit_months\":3}")]
    [InlineData("{\"refund_after_checkout\":1,\"manager_approval\":1}")] // seed content, no deposit_months
    public async Task CreateDepositVersion_AcceptsWholeMonthsOneToThree(string content)
    {
        await using var db = CreateDbContext();
        var created = await new BusinessOperationsService(db).CreatePolicyVersionAsync(
            new OperationsCreatePolicyVersionRequest { PolicyType = "deposit", Version = "v2", Content = content }, ActorId);

        Assert.True(created.IsApplied);
    }

    [Theory]
    [InlineData("{\"deposit_months\":0}")]
    [InlineData("{\"deposit_months\":4}")]
    [InlineData("{\"deposit_months\":1.5}")]
    [InlineData("{\"deposit_months\":\"2\"}")]
    public async Task CreateDepositVersion_RejectsOtherValues(string content)
    {
        await using var db = CreateDbContext();
        var ex = await Assert.ThrowsAsync<AppValidationException>(() => new BusinessOperationsService(db).CreatePolicyVersionAsync(
            new OperationsCreatePolicyVersionRequest { PolicyType = "deposit", Version = "v2", Content = content }, ActorId));

        Assert.Equal(OperationsErrors.PolicyValueOutOfRange.Code, ErrorCode(ex));
        Assert.Empty(await db.PolicyVersions.ToListAsync());
    }

    [Theory]
    [InlineData(null, 1)]
    [InlineData("", 1)]
    [InlineData("not json", 1)]
    [InlineData("{}", 1)]
    [InlineData("{\"deposit_months\":2}", 2)]
    [InlineData("{\"deposit_months\":5}", 1)]
    [InlineData("{\"deposit_months\":2.5}", 1)]
    public void DepositPolicyReader_FallsBackToOneMonthForMissingOrBadValues(string? content, int expected)
    {
        Assert.Equal(expected, DepositPolicyReader.ParseMonths(content));
    }

    [Fact]
    public async Task CreateAndClosePriceRange_ShouldVersionCleanly_AndIncludeRangeInOutsideRangeError()
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        db.PriceRanges.RemoveRange(db.PriceRanges);
        var today = PolicyVersionHelper.GetBusinessToday();
        db.PriceRanges.Add(new PriceRange
        {
            UnitTypeId = 1,
            MinMonthlyRate = 2_000m,
            MaxMonthlyRate = 2_000m,
            ValidFrom = today.AddDays(-5),
            ValidTo = null,
            CreatedBy = ActorId,
            CreatedAt = DateTimeOffset.UtcNow
        });
        await db.SaveChangesAsync();

        var service = new BusinessOperationsService(db);

        // 1. Out-of-range error includes effective min/max
        var ex = await Assert.ThrowsAsync<AppValidationException>(() => service.UpsertRateAsync(new OperationsUpsertRateRequest
        {
            FacilityId = 1,
            UnitTypeId = 1,
            MonthlyRate = 5_000m,
            BookingFee = 0m,
            ValidFrom = today,
            ReplaceCurrentRate = true
        }, ActorId));
        Assert.Equal(OperationsErrors.PriceOutsideRange.Code, ErrorCode(ex));
        Assert.Contains("2,000", ex.Message);

        // 2. Creating a new range closes the previous one at today and allows the new rate
        var created = await service.CreatePriceRangeAsync(new OperationsCreatePriceRangeRequest
        {
            UnitTypeId = 1,
            MinMonthlyRate = 2_000m,
            MaxMonthlyRate = 10_000m,
            ValidFrom = today,
            ReplaceCurrentRange = true
        }, ActorId);
        Assert.Equal(10_000m, created.MaxMonthlyRate);
        Assert.Null(created.ValidTo);

        var list = await service.GetPriceRangesAsync(1, null);
        Assert.Equal(2, list.Count);
        Assert.Equal(today, list.Single(r => r.Id != created.Id).ValidTo);

        var rate = await service.UpsertRateAsync(new OperationsUpsertRateRequest
        {
            FacilityId = 1,
            UnitTypeId = 1,
            MonthlyRate = 5_000m,
            BookingFee = 0m,
            ValidFrom = today,
            ReplaceCurrentRate = true
        }, ActorId);
        Assert.Equal(5_000m, rate.MonthlyRate);

        // 3. Closing a range sets ValidTo without modifying historical Min/Max/ValidFrom
        var tomorrow = today.AddDays(1);
        var closed = await service.ClosePriceRangeAsync(created.Id, new OperationsClosePriceRangeRequest { ValidTo = tomorrow }, ActorId);
        Assert.Equal(tomorrow, closed.ValidTo);
        Assert.Equal(2_000m, closed.MinMonthlyRate);
        Assert.Equal(10_000m, closed.MaxMonthlyRate);
    }

    // #219 / PR #228: "Đóng" on a range that started today stops it from tomorrow;
    // on a range that has not started it cancels the range; it never strands facility rates.
    [Fact]
    public async Task ClosePriceRange_WithoutDate_StopsActiveFromTomorrow_CancelsFuture_AndProtectsRates()
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        db.PriceRanges.RemoveRange(db.PriceRanges);
        db.FacilityRates.RemoveRange(db.FacilityRates);
        var today = PolicyVersionHelper.GetBusinessToday();
        PriceRange Range(DateOnly from, DateOnly? to = null) => new()
        {
            UnitTypeId = 1, MinMonthlyRate = 1_000m, MaxMonthlyRate = 9_000m,
            ValidFrom = from, ValidTo = to, CreatedBy = ActorId, CreatedAt = DateTimeOffset.UtcNow
        };
        var startedToday = Range(today, today.AddDays(10));
        var future = Range(today.AddDays(10), today.AddDays(20));
        var futureWithRate = Range(today.AddDays(20));
        db.PriceRanges.AddRange(startedToday, future, futureWithRate);
        db.FacilityRates.Add(new FacilityRate
        {
            FacilityId = 1, UnitTypeId = 1, MonthlyRate = 5_000m, DepositAmount = 5_000m, BookingFee = 0m,
            ValidFrom = today.AddDays(25), CreatedBy = ActorId
        });
        await db.SaveChangesAsync();
        var service = new BusinessOperationsService(db);

        // 1. Started today: still applies today, stops from tomorrow.
        var closed = await service.ClosePriceRangeAsync(startedToday.Id, null, ActorId);
        Assert.Equal(today.AddDays(1), closed.ValidTo);

        // 2. Closing it again is rejected: it already ends tomorrow.
        var again = await Assert.ThrowsAsync<AppValidationException>(
            () => service.ClosePriceRangeAsync(startedToday.Id, null, ActorId));
        Assert.Equal(OperationsErrors.PriceRangeCloseInvalid.Code, ErrorCode(again));

        // 3. Not started: cancelled (removed) with a DELETE audit row keeping the old values.
        var cancelled = await service.ClosePriceRangeAsync(future.Id, new OperationsClosePriceRangeRequest(), ActorId);
        Assert.Equal(future.Id, cancelled.Id);
        Assert.False(await db.PriceRanges.AnyAsync(p => p.Id == future.Id));
        var audit = await db.AuditLogs.SingleAsync(a => a.EntityType == nameof(PriceRange) &&
            a.EntityId == future.Id.ToString() && a.Action == AuditActionConstants.Delete);
        Assert.Contains("9000", audit.OldValues);

        // 4. A facility rate starts inside the future range: cancelling would strand it, so 409.
        var blocked = await Assert.ThrowsAsync<AppConflictException>(
            () => service.ClosePriceRangeAsync(futureWithRate.Id, null, ActorId));
        Assert.Equal(OperationsErrors.PriceRangeHasRates.Code, ErrorCode(blocked));
        Assert.True(await db.PriceRanges.AnyAsync(p => p.Id == futureWithRate.Id));
    }

    // Cancelling a scheduled replacement gives the previous range its old end back (no gap without a range).
    [Fact]
    public async Task ClosePriceRange_CancellingScheduledReplacement_ReopensPreviousRange()
    {
        await using var db = CreateDbContext();
        await SeedRateScopeAsync(db);
        db.PriceRanges.RemoveRange(db.PriceRanges);
        db.FacilityRates.RemoveRange(db.FacilityRates);
        var today = PolicyVersionHelper.GetBusinessToday();
        var current = new PriceRange
        {
            UnitTypeId = 1, MinMonthlyRate = 1_000m, MaxMonthlyRate = 9_000m,
            ValidFrom = today.AddDays(-30), CreatedBy = ActorId, CreatedAt = DateTimeOffset.UtcNow
        };
        db.PriceRanges.Add(current);
        await db.SaveChangesAsync();
        var service = new BusinessOperationsService(db);

        var scheduled = await service.CreatePriceRangeAsync(new OperationsCreatePriceRangeRequest
        {
            UnitTypeId = 1, MinMonthlyRate = 2_000m, MaxMonthlyRate = 8_000m,
            ValidFrom = today.AddDays(40), ReplaceCurrentRange = true
        }, ActorId);
        Assert.Equal(today.AddDays(40), (await db.PriceRanges.SingleAsync(p => p.Id == current.Id)).ValidTo);

        await service.ClosePriceRangeAsync(scheduled.Id, null, ActorId);

        var ranges = await service.GetPriceRangesAsync(1, null);
        var only = Assert.Single(ranges);
        Assert.Equal(current.Id, only.Id);
        Assert.Null(only.ValidTo);
    }
}
