using Microsoft.EntityFrameworkCore;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Infrastructure.Common;
using SelfStorageSystem.Infrastructure.Persistence;
using SelfStorageSystem.Infrastructure.Services;
using Xunit;

namespace SelfStorageSystem.Tests;

public class RevenueReportTests
{
    private static readonly DateTimeOffset Midnight = new(2026, 1, 1, 0, 0, 0, TimeSpan.FromHours(7));
    private static SelfStorageDbContext Database() => new(new DbContextOptionsBuilder<SelfStorageDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

    private static Payment Receipt(long id, decimal amount, DateTimeOffset time) => new()
    {
        Id = id, Status = "succeeded", PaidAt = time, CreatedAt = time.AddDays(-1), Amount = amount,
        Method = "bank_transfer", Provider = "SePay", Currency = "VND", IdempotencyKey = $"p{id}", Metadata = "{}"
    };

    private static Invoice Bill(params Payment[] payments)
    {
        InvoiceLine Line(string type, decimal amount, string description = "") => new()
        {
            LineType = type, LineAmount = amount, UnitPrice = amount, Quantity = 1, Description = description, Metadata = "{}"
        };
        var premium = Line("service", 2000, "Goods protection");
        premium.Metadata = """{"serviceKind":"goods_insurance"}""";
        return new Invoice
        {
            Id = 1, InvoiceNo = "I1", Status = "paid", Currency = "VND", ReservationId = 3, Payments = payments.ToList(),
            TotalAmount = 7200, TaxAmount = 300, DiscountAmount = 100,
            InvoiceLines = [Line("rent", 2000), Line("deposit", 2000), Line("booking_fee", 1000),
                premium, Line("discount", -100)]
        };
    }

    [Theory]
    [InlineData("{}", 1, 2000)]
    [InlineData("{}", 3, 0)]
    [InlineData("""{"serviceKind":"delivery"}""", 1, 0)]
    public async Task LegacyPremiumUsesBookingSnapshotOnlyForUntaggedMatchingServices(string metadata, int months, int expected)
    {
        using var clock = BusinessDate.UseNowForTests(Midnight);
        await using var db = Database();
        var bill = Bill(Receipt(1, 7200, Midnight));
        var service = bill.InvoiceLines.Single(l => l.LineType == "service");
        service.Metadata = metadata;
        service.Description = expected == 0 ? "Bảo hiểm hàng hóa" : "Legacy line";
        db.BookingTerms.Add(new BookingTerms { ReservationId = 3, Months = months, Premium = 2000 });
        db.Invoices.Add(bill);
        await db.SaveChangesAsync();

        var report = await RevenueReport.CalculateAsync(db, null, default);
        Assert.Equal(expected, report.Lifetime.InsurancePremium);
        Assert.Equal(3000 - expected, report.Lifetime.FeeIncome);
        Assert.Equal(4900, report.Lifetime.NetRevenue);
    }

    private static Refund Refund(long id, decimal amount, string key, string status = "completed") => new()
    {
        Id = id, PaymentId = 1, Status = status, Amount = amount, Currency = "VND", IdempotencyKey = key,
        Provider = "bank", Reason = "test", RefundedAt = Midnight.AddMinutes(1), CreatedAt = Midnight.AddDays(-1)
    };

    [Fact]
    public async Task DateFilterDoesNotEraseYearlySeriesOrDoubleCountRollingTrend()
    {
        using var clock = BusinessDate.UseNowForTests(Midnight.AddMinutes(5));
        await using var db = Database();
        db.Invoices.Add(Bill(Receipt(1, 3600, Midnight.AddSeconds(-1)), Receipt(2, 3600, Midnight)));
        await db.SaveChangesAsync();
        var date = new DateOnly(2026, 1, 1);
        var report = await RevenueReport.CalculateAsync(db, null, default, from: date, to: date);

        Assert.Equal(3600m, report.Lifetime.GrossReceipts);
        Assert.Equal(2450m, report.Lifetime.NetRevenue);
        Assert.Equal(12, report.MonthlyTrend.Count);
        Assert.Equal(4900m, report.MonthlyTrend.Sum(t => t.Breakdown.NetRevenue));
        var yearly = report.MonthlyRevenue();
        Assert.Equal(2450m, yearly[2025][11]);
        Assert.Equal(2450m, yearly[2026][0]);
        Assert.Null(yearly[2026][1]);
    }

    [Fact]
    public async Task SplitsDecemberAndJanuaryAtVietnamMidnightAndCountsDiscountOnce()
    {
        using var clock = BusinessDate.UseNowForTests(Midnight.AddMinutes(5));
        await using var db = Database();
        var failed = Receipt(3, 7200, Midnight);
        failed.Status = "failed";
        db.Invoices.Add(Bill(Receipt(1, 3600, Midnight.AddSeconds(-1)), Receipt(2, 3600, Midnight), failed));
        await db.SaveChangesAsync();
        var result = await RevenueReport.CalculateAsync(db, null, default);
        Assert.Equal(7200, result.Lifetime.GrossReceipts);
        Assert.Equal(2000, result.DepositHeld);
        Assert.Equal(300, result.Lifetime.TaxCollected);
        Assert.Equal(3900, result.Lifetime.RentalRevenue);
        Assert.Equal(2000, result.Lifetime.InsurancePremium);
        Assert.Equal(1000, result.Lifetime.FeeIncome);
        Assert.Equal(2450, result.LastMonth.NetRevenue);
        Assert.Equal(2450, result.ThisMonth.NetRevenue);
    }

    [Fact]
    public async Task CompletedRefundHitsPayoutMonthOnlyAndReturnedDepositIsNotSubtractedTwice()
    {
        using var clock = BusinessDate.UseNowForTests(Midnight.AddHours(2));
        await using var db = Database();
        db.Invoices.Add(Bill(Receipt(1, 7200, Midnight.AddDays(-1))));
        db.Refunds.AddRange(Refund(1, 2000, "REFUND-MOVEOUT-1"), Refund(2, 500, "rent"),
            Refund(3, 500, "waiting", "pending"), Refund(4, 100, "approved", "approved"));
        await db.SaveChangesAsync();
        var result = await RevenueReport.CalculateAsync(db, null, default);
        Assert.Equal(4900, result.LastMonth.NetRevenue);
        Assert.Equal(-500, result.ThisMonth.NetRevenue);
        Assert.Equal(2500, result.ThisMonth.Refunded);
        Assert.Equal(0, result.DepositHeld);
        Assert.Equal(4400, result.Lifetime.NetRevenue);
    }

    [Fact]
    public async Task FacilityScopeAndDamageDeductionNeverCreateExtraCash()
    {
        using var clock = BusinessDate.UseNowForTests(Midnight.AddHours(3));
        await using var db = Database();
        var bill = Bill(Receipt(1, 7200, Midnight.AddDays(-1)));
        bill.Agreement = new RentalAgreement { Id = 8, ReservationId = 3, FacilityId = 22,
            Status = "completed", AgreementNo = "A8", DepositSnapshot = 2000 };
        db.Invoices.Add(bill);
        db.MoveOutRequests.Add(new MoveOutRequest { AgreementId = 8, Status = "completed", FinalizedAt = Midnight,
            DamageDeductionAmount = 3000, OverdueDeductionAmount = 500 });
        await db.SaveChangesAsync();
        var result = await RevenueReport.CalculateAsync(db, 22, default);
        Assert.Equal(0, result.DepositHeld);
        Assert.Equal(0, result.ThisMonth.GrossReceipts);
        Assert.Equal(500, result.ThisMonth.RentalRevenue);
        Assert.Equal(1500, result.ThisMonth.FeeIncome);
        Assert.Equal(6900, result.Lifetime.NetRevenue);
        Assert.Equal(0, (await RevenueReport.CalculateAsync(db, 23, default)).Lifetime.NetRevenue);
    }

    [Theory]
    [InlineData(4000, 0)]
    [InlineData(5600, 150)]
    public async Task CancellationReturnsDepositAndPremiumBeforeAllocatingVat(decimal amount, decimal tax)
    {
        using var clock = BusinessDate.UseNowForTests(Midnight.AddHours(2));
        await using var db = Database();
        db.Invoices.Add(Bill(Receipt(1, 7200, Midnight)));
        db.Refunds.Add(Refund(1, amount, "REFUND-CANCEL-RSV-3-1"));
        await db.SaveChangesAsync();
        var report = await RevenueReport.CalculateAsync(db, null, default);
        Assert.Equal(tax, report.Lifetime.TaxReturned);
        Assert.Equal(4900m - (amount - 2000m - tax), report.Lifetime.NetRevenue);
    }

    [Fact]
    public async Task ExtraPaymentAndItsRefundDoNotInflateRevenue()
    {
        using var clock = BusinessDate.UseNowForTests(Midnight.AddHours(3));
        await using var db = Database();
        db.Invoices.Add(Bill(Receipt(1, 8000, Midnight)));
        db.Refunds.Add(Refund(1, 800, "REFUND-OVERPAY-1"));
        await db.SaveChangesAsync();
        var result = await RevenueReport.CalculateAsync(db, null, default);
        Assert.Equal(800, result.Lifetime.UnallocatedReceipts);
        Assert.Equal(800, result.Lifetime.UnallocatedReturned);
        Assert.Equal(4900, result.Lifetime.NetRevenue);
    }

    [Fact]
    public async Task ReconciliationIsHistoricalPrincipalNotNewIncome()
    {
        using var clock = BusinessDate.UseNowForTests(Midnight.AddHours(3));
        await using var db = Database();
        var payment = Receipt(1, 2000, Midnight);
        payment.Provider = "system_deposit_reconciliation";
        var bill = Bill(payment);
        bill.InvoiceLines.Clear();
        bill.TaxAmount = 0;
        db.Invoices.Add(bill);
        db.Refunds.Add(Refund(1, 2000, "REFUND-AGR-3"));
        await db.SaveChangesAsync();
        var result = await RevenueReport.CalculateAsync(db, null, default);
        Assert.Equal(0, result.Lifetime.GrossReceipts);
        Assert.Equal(0, result.Lifetime.NetRevenue);
        Assert.Equal(0, result.DepositHeld);
    }

    [Fact]
    public async Task FullCancellationReturnsTaxAndDepositOnlyOnce()
    {
        using var clock = BusinessDate.UseNowForTests(Midnight.AddHours(3));
        await using var db = Database();
        db.Invoices.Add(Bill(Receipt(1, 7200, Midnight)));
        db.Refunds.Add(Refund(1, 7200, "REFUND-EMERGENCY-CANCEL-3"));
        await db.SaveChangesAsync();
        var result = await RevenueReport.CalculateAsync(db, null, default);
        Assert.Equal(300, result.Lifetime.TaxReturned);
        Assert.Equal(0, result.Lifetime.NetRevenue);
        Assert.Equal(0, result.DepositHeld);
    }
}
