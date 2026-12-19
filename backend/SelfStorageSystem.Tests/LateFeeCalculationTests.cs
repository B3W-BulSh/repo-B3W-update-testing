using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Infrastructure.Services;
using Xunit;

namespace SelfStorageSystem.Tests;

// BR-REN-02: the late fee per day overdue is a percentage of the DAILY rent.
// The BOM API only stores late_fee rules as percentage 150 with conditions.base = daily_rent
// (BusinessOperationsService.ValidateFeeConditions). Daily rent = monthly rent / 30, as in
// PricingEngine (free days) and CustomerRentalService (proration). Issue #306.
public class LateFeeCalculationTests
{
    private static FeeRule PercentageRule(decimal ratePercent, string method = "percentage") => new()
    {
        Id = 1,
        Code = "LATE-150",
        FeeType = "late_fee",
        CalculationMethod = method,
        RatePercent = ratePercent,
        Conditions = "{\"base\":\"daily_rent\",\"start_day\":1}",
        IsActive = true
    };

    [Theory]
    [InlineData(2_000_000, 100_000)]
    [InlineData(1_500_000, 75_000)]
    [InlineData(1_000_000, 50_000)]
    [InlineData(1_234_567, 61_728)] // 1,234,567 x 150 % / 30 = 61,728.35
    [InlineData(1_000_001, 50_000)] // 50,000.05 rounds down
    [InlineData(1_000_010, 50_001)] // 50,000.5 rounds away from zero
    public void PercentageRule_Uses150PercentOfDailyRent(decimal monthlyRate, decimal expected)
    {
        Assert.Equal(expected, StorageLifecycleService.ComputeDailyLateFee(PercentageRule(150m), monthlyRate));
    }

    [Theory]
    [InlineData("percentage")]
    [InlineData(" Percentage ")]
    [InlineData("percent")]
    public void PercentageRule_AcceptsMethodSpellings(string method)
    {
        Assert.Equal(100_000m, StorageLifecycleService.ComputeDailyLateFee(PercentageRule(150m, method), 2_000_000m));
    }

    [Fact]
    public void PercentageRule_NeverChargesTheMonthlyRentPerDay()
    {
        var fee = StorageLifecycleService.ComputeDailyLateFee(PercentageRule(150m), 2_000_000m);

        Assert.True(fee < 2_000_000m, $"Daily late fee {fee} must be below the monthly rent.");
    }

    [Fact]
    public void PercentageRule_WithoutRate_IsZero()
    {
        var rule = PercentageRule(150m);
        rule.RatePercent = null;

        Assert.Equal(0m, StorageLifecycleService.ComputeDailyLateFee(rule, 2_000_000m));
    }

    [Fact]
    public void PerDayRule_KeepsTheFixedAmount()
    {
        var rule = new FeeRule { Id = 2, Code = "LATE-FIX", FeeType = "late_fee", CalculationMethod = "per_day", Amount = 50_000m, Conditions = "{}", IsActive = true };

        Assert.Equal(50_000m, StorageLifecycleService.ComputeDailyLateFee(rule, 2_000_000m));
    }

    [Fact]
    public void NoRule_IsZero()
    {
        Assert.Equal(0m, StorageLifecycleService.ComputeDailyLateFee(null, 2_000_000m));
    }
}
