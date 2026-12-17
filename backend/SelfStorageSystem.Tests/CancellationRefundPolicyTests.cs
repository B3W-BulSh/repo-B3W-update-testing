using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using SelfStorageSystem.Application.Settings;
using SelfStorageSystem.Contracts.Operations;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Domain.Errors;
using SelfStorageSystem.Domain.Exceptions;
using SelfStorageSystem.Infrastructure.Persistence;
using SelfStorageSystem.Infrastructure.Services;
using Xunit;

namespace SelfStorageSystem.Tests;

// #152 / BR-RSV-05: cancelling a paid reservation before check-in refunds the deposit in full plus a tier
// percentage of the rent (with its VAT): >= 3 days before the start date 100 %, 1-2 days 50 %, the start date 0 %.
// The booking fee (with its VAT) is never refunded.
public class CancellationRefundPolicyTests
{
    // First invoice: rent 1,000,000 + deposit 1,000,000 + booking fee 50,000, VAT 10 % on (rent + fee) = 105,000.
    // Paid 2,155,000. VAT share: rent 100,000, fee 5,000.
    private static Invoice PaidInvoice(long id = 1, decimal discount = 0m, decimal tax = 105_000m)
    {
        var invoice = new Invoice
        {
            Id = id, InvoiceNo = $"INV-{id}", Status = InvoiceStatusConstants.Paid, DiscountAmount = discount, TaxAmount = tax,
            SubtotalAmount = 2_050_000m, TotalAmount = 2_050_000m - discount + tax, PaidAmount = 2_050_000m - discount + tax, Currency = "VND"
        };
        invoice.InvoiceLines.Add(new InvoiceLine { LineType = InvoiceLineTypeConstants.Rent, Description = "Rent", Quantity = 1, UnitPrice = 1_000_000m, LineAmount = 1_000_000m, Metadata = "{}" });
        invoice.InvoiceLines.Add(new InvoiceLine { LineType = InvoiceLineTypeConstants.Deposit, Description = "Deposit", Quantity = 1, UnitPrice = 1_000_000m, LineAmount = 1_000_000m, Metadata = "{}" });
        invoice.InvoiceLines.Add(new InvoiceLine { LineType = InvoiceLineTypeConstants.BookingFee, Description = "Booking fee", Quantity = 1, UnitPrice = 50_000m, LineAmount = 50_000m, Metadata = "{}" });
        return invoice;
    }

    [Fact]
    public void InvoiceWithTermDiscountLine_DeductsDiscountOnce()
    {
        var invoice = PaidInvoice(discount: 50_000m, tax: 100_000m);
        invoice.InvoiceLines.Add(new InvoiceLine { LineType = InvoiceLineTypeConstants.Discount,
            Quantity = 1, UnitPrice = -50_000m, LineAmount = -50_000m });
        var result = CancellationRefundPolicy.Compute(new[] { invoice }, 5, CancellationRefundPolicy.Defaults, invoice.PaidAmount);
        Assert.Equal(2_045_000m, result.RefundTotal);
    }

    // ---- tiers and amounts ----

    [Theory]
    [InlineData(10, 100)]
    [InlineData(3, 100)]
    [InlineData(2, 50)]
    [InlineData(1, 50)]
    [InlineData(0, 0)]
    public void DefaultTiers(int daysBefore, int expected)
    {
        Assert.Equal(expected, CancellationRefundPolicy.Defaults.RentRefundPercent(daysBefore));
    }

    [Theory]
    [InlineData(3, 2_100_000, 55_000)]   // deposit 1,000,000 + rent with VAT 1,100,000; booking fee + its VAT kept
    [InlineData(2, 1_550_000, 605_000)]  // deposit + 50 % of 1,100,000
    [InlineData(0, 1_000_000, 1_155_000)] // deposit only
    public void Compute_RefundsDepositInFull_TierOfRentWithItsVat_AndKeepsTheBookingFee(int daysBefore, decimal refund, decimal kept)
    {
        var result = CancellationRefundPolicy.Compute(new[] { PaidInvoice() }, daysBefore, CancellationRefundPolicy.Defaults, 2_155_000m);

        Assert.Equal(1_000_000m, result.DepositRefund);
        Assert.Equal(1_100_000m, result.RentPaid);
        Assert.Equal(refund, result.RefundTotal);
        Assert.Equal(kept, result.NonRefundable);
        Assert.Equal(2_155_000m, result.RefundTotal + result.NonRefundable);
    }

    [Fact]
    public void Compute_SplitsVatByTheDiscountedRent()
    {
        // Discount 200,000: VAT on (800,000 + 50,000) = 85,000; rent share round(85,000 x 800/850) = 80,000.
        var result = CancellationRefundPolicy.Compute(new[] { PaidInvoice(discount: 200_000m, tax: 85_000m) }, 2,
            CancellationRefundPolicy.Defaults, 1_935_000m);

        Assert.Equal(880_000m, result.RentPaid);
        Assert.Equal(440_000m, result.RentRefund);
        Assert.Equal(1_440_000m, result.RefundTotal);
        Assert.Equal(1_935_000m, result.RefundTotal + result.NonRefundable);
    }

    // #172: production stores the voucher as invoice.DiscountAmount AND a negative "discount" line
    // (CustomerReservationService). The discount must be subtracted from the rent only once.
    [Theory]
    [InlineData(5, 3_500)] // >= 3 days: deposit 2,000 + 100 % of (rent 2,000 - discount 500)
    [InlineData(2, 2_750)] // 1-2 days: deposit 2,000 + 50 % of 1,500
    [InlineData(0, 2_000)] // start date: deposit only
    public void Compute_WithVoucherDiscountLine_SubtractsTheDiscountOnce(int daysBefore, decimal expected)
    {
        // Demo prices: rent 2,000 + deposit 2,000 + booking fee 1,000, voucher -500, no VAT; paid 4,500.
        var invoice = new Invoice
        {
            Id = 7, InvoiceNo = "INV-172", Status = InvoiceStatusConstants.Paid, DiscountAmount = 500m, TaxAmount = 0m,
            SubtotalAmount = 5_000m, TotalAmount = 4_500m, PaidAmount = 4_500m, Currency = "VND"
        };
        invoice.InvoiceLines.Add(new InvoiceLine { LineType = InvoiceLineTypeConstants.Rent, Description = "Rent", Quantity = 1, UnitPrice = 2_000m, LineAmount = 2_000m, Metadata = "{}" });
        invoice.InvoiceLines.Add(new InvoiceLine { LineType = InvoiceLineTypeConstants.Deposit, Description = "Deposit", Quantity = 1, UnitPrice = 2_000m, LineAmount = 2_000m, Metadata = "{}" });
        invoice.InvoiceLines.Add(new InvoiceLine { LineType = InvoiceLineTypeConstants.BookingFee, Description = "Booking fee", Quantity = 1, UnitPrice = 1_000m, LineAmount = 1_000m, Metadata = "{}" });
        invoice.InvoiceLines.Add(new InvoiceLine { LineType = InvoiceLineTypeConstants.Discount, Description = "Voucher", Quantity = 1, UnitPrice = -500m, LineAmount = -500m, Metadata = "{}" });

        var result = CancellationRefundPolicy.Compute(new[] { invoice }, daysBefore, CancellationRefundPolicy.Defaults, 4_500m);

        Assert.Equal(1_500m, result.RentPaid);
        Assert.Equal(expected, result.RefundTotal);
        Assert.Equal(4_500m, result.RefundTotal + result.NonRefundable); // refunded + kept = paid
    }

    [Fact]
    public void Compute_NeverRefundsMoreThanIsStillRefundable()
    {
        var result = CancellationRefundPolicy.Compute(new[] { PaidInvoice() }, 5, CancellationRefundPolicy.Defaults, 600_000m);
        Assert.Equal(600_000m, result.RefundTotal);
    }

    [Fact]
    public void Compute_InvoiceWithoutLines_IsTreatedAsRent()
    {
        var invoice = new Invoice { Id = 9, InvoiceNo = "INV-OLD", Status = InvoiceStatusConstants.Paid, TotalAmount = 2_000_000m, PaidAmount = 2_000_000m };
        Assert.Equal(1_000_000m, CancellationRefundPolicy.Compute(new[] { invoice }, 1, CancellationRefundPolicy.Defaults, 2_000_000m).RefundTotal);
        Assert.Equal(2_000_000m, CancellationRefundPolicy.Compute(new[] { invoice }, 5, CancellationRefundPolicy.Defaults, 2_000_000m).RefundTotal);
    }

    // ---- policy content ----

    [Theory]
    [InlineData(null, 3, 1, 50)]
    [InlineData("not json", 3, 1, 50)]
    [InlineData("{}", 3, 1, 50)]
    [InlineData("{\"free_before_start_days\":3}", 3, 1, 50)] // seed content
    [InlineData("{\"full_refund_min_days\":7,\"partial_refund_min_days\":2,\"partial_refund_percent\":30}", 7, 2, 30)]
    [InlineData("{\"full_refund_min_days\":0}", 3, 1, 50)]
    [InlineData("{\"partial_refund_percent\":150}", 3, 1, 50)]
    [InlineData("{\"full_refund_min_days\":2,\"partial_refund_min_days\":5}", 2, 1, 50)]
    public void Parse_ReadsTheTiers_AndFallsBackOnBadValues(string? content, int full, int partial, int percent)
    {
        Assert.Equal(new CancellationPolicy(full, partial, percent), CancellationRefundPolicy.Parse(content));
    }

    [Theory]
    [InlineData("{\"full_refund_min_days\":7,\"partial_refund_min_days\":2,\"partial_refund_percent\":30}", true)]
    [InlineData("{\"free_before_start_days\":3}", true)]
    [InlineData("{\"full_refund_min_days\":0}", false)]
    [InlineData("{\"full_refund_min_days\":61}", false)]
    [InlineData("{\"partial_refund_percent\":101}", false)]
    [InlineData("{\"partial_refund_percent\":50.5}", false)]
    [InlineData("{\"full_refund_min_days\":2,\"partial_refund_min_days\":3}", false)]
    public async Task CreateCancellationVersion_ChecksTheTiers(string content, bool accepted)
    {
        await using var db = CreateDb();
        var create = () => new BusinessOperationsService(db).CreatePolicyVersionAsync(
            new OperationsCreatePolicyVersionRequest { PolicyType = "cancellation", Version = "v2", Content = content }, 99);

        if (accepted)
            Assert.True((await create()).IsApplied);
        else
            Assert.Equal(OperationsErrors.PolicyValueOutOfRange.Code,
                Assert.IsAssignableFrom<IHasAppError>(await Assert.ThrowsAsync<AppValidationException>(create)).Error.Code);
    }

    // ---- customer cancels ----

    private static SelfStorageDbContext CreateDb() => new(new DbContextOptionsBuilder<SelfStorageDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString())
        .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning))
        .Options);

    private static CustomerReservationService Service(SelfStorageDbContext db) =>
        new(db, Options.Create(new ReservationSettings()), NullLogger<CustomerReservationService>.Instance);

    private const long CustomerId = 50;
    private const long ReservationId = 106;

    private static async Task SeedPaidReservationAsync(SelfStorageDbContext db, DateOnly start, params decimal[] payments)
    {
        db.Users.Add(new User { Id = CustomerId, Email = "cancel@example.test", PasswordHash = "hash", Status = "active" });
        db.CustomerProfiles.Add(new CustomerProfile { UserId = CustomerId, FullName = "Customer" });
        db.Facilities.Add(new Facility { Id = 6, Code = "F06", Name = "F6", AddressLine = "6 St", City = "HCM", Timezone = "Asia/Ho_Chi_Minh", Status = "active" });
        db.UnitTypes.Add(new UnitType { Id = 6, Name = "Small", Code = "SML", IsActive = true });
        db.StorageUnits.Add(new StorageUnit { Id = 601, FacilityId = 6, UnitTypeId = 6, UnitCode = "U-601", PhysicalStatus = StorageUnitStatusConstants.Reserved });
        db.Reservations.Add(new Reservation
        {
            Id = ReservationId, CustomerId = CustomerId, FacilityId = 6, UnitTypeId = 6, FacilityRateId = 6, ReservationCode = "RSV-152",
            StartDate = start, EndDate = start.AddMonths(1), Status = ReservationStatusConstants.Confirmed
        });
        db.UnitAllocations.Add(new UnitAllocation
        {
            Id = 1, StorageUnitId = 601, ReservationId = ReservationId, AllocationKind = "reservation_hold",
            AllocationStartDate = start, AllocationEndDate = start.AddMonths(1), Status = AllocationStatusConstants.Active
        });
        db.RentalAgreements.Add(new RentalAgreement
        {
            Id = 70, AgreementNo = "AGR-152", ReservationId = ReservationId, CustomerId = CustomerId, FacilityId = 6,
            StartDate = start, EndDate = start.AddMonths(1), MonthlyRateSnapshot = 1_000_000m, Status = RentalAgreementStatusConstants.Draft
        });
        db.AccessCredentials.Add(new AccessCredential
        {
            Id = 80, AgreementId = 70, CredentialType = CredentialTypeConstants.Pin, SecretDigest = "x",
            Status = CredentialStatusConstants.Pending, IssuedAt = DateTimeOffset.UtcNow, CreatedAt = DateTimeOffset.UtcNow
        });
        var invoice = PaidInvoice();
        invoice.ReservationId = ReservationId;
        invoice.CustomerId = CustomerId;
        db.Invoices.Add(invoice);
        var id = 900L;
        foreach (var amount in payments)
            db.Payments.Add(new Payment
            {
                Id = id++, CustomerId = CustomerId, TargetInvoiceId = invoice.Id, Amount = amount, Currency = "VND",
                Provider = "sepay", Method = "bank_transfer", IdempotencyKey = $"PAY-152-{id}", Metadata = "{}",
                Status = PaymentConstants.StatusSucceeded, CreatedAt = DateTimeOffset.UtcNow
            });
        await db.SaveChangesAsync();
    }

    [Theory]
    [InlineData(5, 2_100_000, 100)]
    [InlineData(2, 1_550_000, 50)]
    [InlineData(0, 1_000_000, 0)]
    public async Task Cancel_PaidReservation_CreatesTheTieredRefund_RevokesThePin_AndPreviewMatches(int daysBefore, decimal refund, int percent)
    {
        await using var db = CreateDb();
        await SeedPaidReservationAsync(db, PolicyVersionHelper.GetBusinessToday().AddDays(daysBefore), 2_155_000m);

        var preview = await Service(db).GetCancellationPreviewAsync(CustomerId, ReservationId);
        Assert.True(preview.CanCancel);
        Assert.Equal(refund, preview.RefundTotal);
        Assert.Equal(percent, preview.RentRefundPercent);

        var result = await Service(db).CancelReservationWithResultAsync(CustomerId, ReservationId, "changed plans");

        Assert.Equal(refund, result.RefundAmount);
        Assert.Equal(percent, result.RentRefundPercent);
        var row = await db.Refunds.SingleAsync();
        Assert.Equal(refund, row.Amount);
        Assert.Equal(RefundStatusConstants.Pending, row.Status);
        Assert.Equal(70, row.AgreementId);
        Assert.Equal(CustomerId, row.RequestedBy);
        Assert.Contains($"{percent}% of rent", row.Reason);
        Assert.Equal(CredentialStatusConstants.Revoked, (await db.AccessCredentials.SingleAsync()).Status);
        Assert.Equal(ReservationStatusConstants.Cancelled, (await db.Reservations.SingleAsync()).Status);
    }

    [Theory]
    [InlineData(3, 100, 2_124_000)]
    [InlineData(2, 50, 1_574_000)]
    [InlineData(0, 0, 1_024_000)]
    [InlineData(0, 0, 1_024_000, true)]
    public async Task PaidPremiumIsReturnedBeforeCheckInWithoutVat(int days, int percent, decimal expected, bool legacy = false)
    {
        await using var db = CreateDb();
        await SeedPaidReservationAsync(db, PolicyVersionHelper.GetBusinessToday().AddDays(days), 2_179_000m);
        var invoice = await db.Invoices.SingleAsync();
        invoice.PaidAmount = invoice.TotalAmount = 2_179_000m;
        invoice.SubtotalAmount += 24_000m;
        invoice.InvoiceLines.Add(new InvoiceLine
        {
            LineType = "service", Description = "Goods protection", Quantity = 12,
            UnitPrice = 2000, LineAmount = 24_000,
            Metadata = legacy ? "{}" : """{"serviceKind":"goods_insurance"}"""
        });
        if (legacy) db.BookingTerms.Add(new BookingTerms { ReservationId = ReservationId, Months = 12, Premium = 24_000 });
        await db.SaveChangesAsync();

        var preview = await Service(db).GetCancellationPreviewAsync(CustomerId, ReservationId);
        Assert.Equal(24_000m, preview.InsuranceRefund);
        Assert.Equal(1_100_000m, preview.RentPaid);
        Assert.Equal(percent, preview.RentRefundPercent);
        Assert.Equal(expected, preview.RefundTotal);
        Assert.Equal(invoice.PaidAmount, preview.RefundTotal + preview.NonRefundable);
        var result = await Service(db).CancelReservationWithResultAsync(CustomerId, ReservationId);
        Assert.Equal(expected, result.RefundAmount);
        Assert.Equal(expected, (await db.Refunds.SingleAsync()).Amount);
    }

    [Fact]
    public async Task CheckedInAtBlocksCancellationEvenForDraftAgreement()
    {
        await using var db = CreateDb();
        await SeedPaidReservationAsync(db, PolicyVersionHelper.GetBusinessToday(), 2_155_000m);
        (await db.RentalAgreements.SingleAsync()).CheckedInAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync();
        var preview = await Service(db).GetCancellationPreviewAsync(CustomerId, ReservationId);
        Assert.False(preview.CanCancel);
        Assert.Equal(0m, preview.RefundTotal);
        await Assert.ThrowsAsync<AppConflictException>(() =>
            Service(db).CancelReservationWithResultAsync(CustomerId, ReservationId));
        Assert.Empty(await db.Refunds.ToListAsync());
    }

    [Fact]
    public async Task Cancel_SpreadsTheRefundOverPaymentsOldestFirst()
    {
        await using var db = CreateDb();
        await SeedPaidReservationAsync(db, PolicyVersionHelper.GetBusinessToday(), 600_000m, 1_555_000m);

        await Service(db).CancelReservationWithResultAsync(CustomerId, ReservationId);

        var refunds = await db.Refunds.OrderBy(r => r.PaymentId).ToListAsync();
        Assert.Equal(new[] { 600_000m, 400_000m }, refunds.Select(r => r.Amount).ToArray()); // 1,000,000 deposit only
    }

    [Fact]
    public async Task Cancel_AfterTheStartDate_IsRefused_AndNothingChanges()
    {
        await using var db = CreateDb();
        await SeedPaidReservationAsync(db, PolicyVersionHelper.GetBusinessToday().AddDays(-1), 2_155_000m);

        var preview = await Service(db).GetCancellationPreviewAsync(CustomerId, ReservationId);
        Assert.False(preview.CanCancel);
        Assert.Equal(ReservationErrors.CancelAfterStartDate.Description, preview.BlockedReason);

        var ex = await Assert.ThrowsAsync<AppConflictException>(() =>
            Service(db).CancelReservationWithResultAsync(CustomerId, ReservationId));
        Assert.Equal(ReservationErrors.CancelAfterStartDate.Code, ex.Error.Code);
        Assert.Equal(ReservationStatusConstants.Confirmed, (await db.Reservations.SingleAsync()).Status);
        Assert.Empty(await db.Refunds.ToListAsync());
        Assert.Equal(CredentialStatusConstants.Pending, (await db.AccessCredentials.SingleAsync()).Status);
    }

    [Fact]
    public async Task Cancel_UsesTheBomCancellationPolicyInEffect()
    {
        await using var db = CreateDb();
        var today = PolicyVersionHelper.GetBusinessToday();
        await SeedPaidReservationAsync(db, today.AddDays(5), 2_155_000m);
        db.PolicyVersions.Add(new PolicyVersion
        {
            PolicyType = "cancellation", Version = "strict", ValidFrom = today.AddDays(-1), CreatedAt = DateTimeOffset.UtcNow,
            Content = "{\"full_refund_min_days\":7,\"partial_refund_min_days\":2,\"partial_refund_percent\":30}"
        });
        await db.SaveChangesAsync();

        var result = await Service(db).CancelReservationWithResultAsync(CustomerId, ReservationId);

        Assert.Equal(30, result.RentRefundPercent);
        Assert.Equal(1_330_000m, result.RefundAmount); // 1,000,000 + 30 % of 1,100,000
    }
}
