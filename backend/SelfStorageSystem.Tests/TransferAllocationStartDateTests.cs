using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Moq;
using SelfStorageSystem.Application.Interfaces;
using SelfStorageSystem.Application.Settings;
using SelfStorageSystem.Contracts.Customer.Payments;
using SelfStorageSystem.Contracts.Customer.Rentals;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Infrastructure.Common;
using SelfStorageSystem.Infrastructure.Persistence;
using SelfStorageSystem.Infrastructure.Services;

namespace SelfStorageSystem.Tests;

// #216: the DB trigger core.trg_unit_allocations_validate_scope (51027) rejects an active allocation that starts
// before its agreement. A transfer must therefore start the new allocation at max(business today, agreement start).
public class TransferAllocationStartDateTests
{
    private static SelfStorageDbContext CreateDb() => new(new DbContextOptionsBuilder<SelfStorageDbContext>()
        .UseInMemoryDatabase(Guid.NewGuid().ToString())
        .ConfigureWarnings(x => x.Ignore(InMemoryEventId.TransactionIgnoredWarning))
        .Options);

    private static async Task<(RentalAgreement Agreement, UnitTransferRequest Transfer, Invoice Invoice)> SeedPaidTransferAsync(
        SelfStorageDbContext db, DateOnly agreementStart)
    {
        var facility = new Facility { Id = 1, Name = "F", Code = "F1", AddressLine = "1 St", City = "HCM", Timezone = "Asia/Ho_Chi_Minh", Status = "active" };
        var fromUnit = new StorageUnit { Id = 101, FacilityId = 1, UnitTypeId = 10, UnitCode = "A-101", PhysicalStatus = StorageUnitStatusConstants.Occupied };
        var toUnit = new StorageUnit { Id = 201, FacilityId = 1, UnitTypeId = 20, UnitCode = "B-201", PhysicalStatus = StorageUnitStatusConstants.Reserved };
        var agreement = new RentalAgreement
        {
            Id = 501, AgreementNo = "AGR-216", CustomerId = 7, FacilityId = 1,
            Status = RentalAgreementStatusConstants.Active,
            StartDate = agreementStart, EndDate = agreementStart.AddDays(60),
            MonthlyRateSnapshot = 1000m, DepositBalance = 1000m, Facility = facility
        };
        var allocation = new UnitAllocation
        {
            Id = 1, AgreementId = 501, StorageUnitId = 101, AllocationKind = AllocationKindConstants.Rental,
            Status = AllocationStatusConstants.Active, AllocationStartDate = agreementStart, AllocationEndDate = agreement.EndDate
        };
        var transfer = new UnitTransferRequest
        {
            Id = 8, AgreementId = 501, FromUnitId = 101, ToUnitId = 201,
            RequestedUnitTypeId = 20, RequestedFacilityId = 1, Reason = "Upgrade",
            TransferType = "upgrade", TotalPaidAmount = 3000m, DiffRentAmount = 2000m, DiffDepositAmount = 1000m,
            Status = TransferRequestStatusConstants.PendingPayment, RequestedBy = 7
        };
        var invoice = new Invoice
        {
            Id = 900, InvoiceNo = "INV-TRF-216", CustomerId = 7, AgreementId = 501,
            Status = InvoiceStatusConstants.Open, Currency = "VND", TotalAmount = 3000m, SubtotalAmount = 3000m,
            BillingPeriod = $"{TransferConstants.BillingPeriodPrefix}8"
        };
        db.CustomerProfiles.Add(new CustomerProfile
        {
            UserId = 7, FullName = "Transfer Test",
            User = new User { Id = 7, Email = "transfer216@example.test", PasswordHash = "test", Status = "active" }
        });
        db.Facilities.Add(facility);
        db.StorageUnits.AddRange(fromUnit, toUnit);
        db.RentalAgreements.Add(agreement);
        db.UnitAllocations.Add(allocation);
        db.UnitTransferRequests.Add(transfer);
        db.Invoices.Add(invoice);
        await db.SaveChangesAsync();
        return (agreement, transfer, invoice);
    }

    private static CustomerPaymentService CreatePaymentService(SelfStorageDbContext db) =>
        new(db, Mock.Of<IEmailService>(),
            Options.Create(new PaymentSettings { SePay = new SePayConfig { InvoicePrefix = "DH" } }),
            NullLogger<CustomerPaymentService>.Instance);

    [Theory]
    [InlineData(1)]   // agreement starts tomorrow (early check-in)
    [InlineData(5)]
    public async Task PaidUpgradeTransferWebhook_FutureAgreementStart_NewAllocationStartsAtAgreementStart(int daysAhead)
    {
        using var db = CreateDb();
        var today = BusinessDate.FromInstant(DateTimeOffset.UtcNow);
        var (agreement, transfer, invoice) = await SeedPaidTransferAsync(db, today.AddDays(daysAhead));

        var result = await CreatePaymentService(db).ProcessSePayWebhookWithResultAsync(new SePayWebhookPayload
        {
            Id = 216001, TransferAmount = 3000m, TransferType = "in", Content = $"DH{invoice.Id}", ReferenceCode = "FT-216"
        });

        Assert.True(result.Processed);
        Assert.Equal(TransferRequestStatusConstants.Completed, (await db.UnitTransferRequests.FindAsync(transfer.Id))!.Status);
        Assert.Equal(InvoiceStatusConstants.Paid, (await db.Invoices.FindAsync(invoice.Id))!.Status);
        var active = Assert.Single(await db.UnitAllocations
            .Where(a => a.AgreementId == agreement.Id && a.Status == AllocationStatusConstants.Active).ToListAsync());
        Assert.Equal(201, active.StorageUnitId);
        Assert.Equal(agreement.StartDate, active.AllocationStartDate);
        Assert.True(active.AllocationStartDate >= agreement.StartDate);
    }

    [Fact]
    public async Task PaidUpgradeTransferWebhook_AgreementAlreadyStarted_NewAllocationStartsToday()
    {
        using var db = CreateDb();
        var today = BusinessDate.FromInstant(DateTimeOffset.UtcNow);
        var (agreement, transfer, invoice) = await SeedPaidTransferAsync(db, today.AddDays(-10));

        var result = await CreatePaymentService(db).ProcessSePayWebhookWithResultAsync(new SePayWebhookPayload
        {
            Id = 216002, TransferAmount = 3000m, TransferType = "in", Content = $"DH{invoice.Id}", ReferenceCode = "FT-216B"
        });

        Assert.True(result.Processed);
        Assert.Equal(TransferRequestStatusConstants.Completed, (await db.UnitTransferRequests.FindAsync(transfer.Id))!.Status);
        Assert.Equal(InvoiceStatusConstants.Paid, (await db.Invoices.FindAsync(invoice.Id))!.Status);
        var active = Assert.Single(await db.UnitAllocations
            .Where(a => a.AgreementId == agreement.Id && a.Status == AllocationStatusConstants.Active).ToListAsync());
        Assert.Equal(201, active.StorageUnitId);
        Assert.Equal(today, active.AllocationStartDate);
    }

    [Fact]
    public async Task SameTierImmediateTransfer_FutureAgreementStart_NewAllocationStartsAtAgreementStart()
    {
        using var db = CreateDb();
        var today = BusinessDate.FromInstant(DateTimeOffset.UtcNow);
        var start = today.AddDays(1);

        var facility = new Facility { Id = 1, Name = "F", Code = "F1", AddressLine = "1 St", City = "HCM", Timezone = "Asia/Ho_Chi_Minh", Status = "active" };
        var unitType = new UnitType { Id = 10, Code = "SM", Name = "Small" };
        var fromUnit = new StorageUnit { Id = 101, FacilityId = 1, UnitTypeId = 10, UnitCode = "A-101", PhysicalStatus = StorageUnitStatusConstants.Occupied };
        var toUnit = new StorageUnit { Id = 102, FacilityId = 1, UnitTypeId = 10, UnitCode = "A-102", PhysicalStatus = StorageUnitStatusConstants.Available };
        var agreement = new RentalAgreement
        {
            Id = 502, AgreementNo = "AGR-216-ST", CustomerId = 7, FacilityId = 1,
            Status = RentalAgreementStatusConstants.Active,
            StartDate = start, EndDate = start.AddDays(60),
            MonthlyRateSnapshot = 1000m, DepositBalance = 1000m, Facility = facility
        };
        db.Facilities.Add(facility);
        db.UnitTypes.Add(unitType);
        db.StorageUnits.AddRange(fromUnit, toUnit);
        db.RentalAgreements.Add(agreement);
        db.UnitAllocations.Add(new UnitAllocation
        {
            Id = 1, AgreementId = 502, StorageUnitId = 101, AllocationKind = AllocationKindConstants.Rental,
            Status = AllocationStatusConstants.Active, AllocationStartDate = start, AllocationEndDate = agreement.EndDate
        });
        db.FacilityRates.Add(new FacilityRate
        {
            Id = 1, FacilityId = 1, UnitTypeId = 10, MonthlyRate = 1000m, DepositAmount = 1000m, ValidFrom = today.AddDays(-30)
        });
        await db.SaveChangesAsync();

        var service = new CustomerRentalService(db, new MemoryCache(new MemoryCacheOptions()),
            Options.Create(new JwtSettings { Secret = "SuperSecretKeyForTestingPurposesMustBeLongEnough123456!", Issuer = "i", Audience = "a", AccessTokenMinutes = 60 }),
            NullLogger<CustomerRentalService>.Instance, Options.Create(new RentalSettings()), Options.Create(new PaymentSettings()));

        var dto = await service.RequestUnitTransferAsync(7, 502,
            new CreateTransferRequest(RequestedUnitTypeId: 10, RequestedFacilityId: 1, MoveOutDate: today, MoveInDate: today, Reason: "Swap"),
            CancellationToken.None);

        Assert.Equal(TransferRequestStatusConstants.Completed, dto.Status);
        var active = Assert.Single(await db.UnitAllocations
            .Where(a => a.AgreementId == 502 && a.Status == AllocationStatusConstants.Active).ToListAsync());
        Assert.Equal(102, active.StorageUnitId);
        Assert.Equal(start, active.AllocationStartDate);
    }
}
