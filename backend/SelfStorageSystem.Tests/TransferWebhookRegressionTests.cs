using System.Reflection;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Moq;
using SelfStorageSystem.Application.Interfaces;
using SelfStorageSystem.Application.Settings;
using SelfStorageSystem.Contracts.Customer.Payments;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Infrastructure.BackgroundJobs;
using SelfStorageSystem.Infrastructure.Persistence;
using SelfStorageSystem.Infrastructure.Services;

namespace SelfStorageSystem.Tests;

public class TransferWebhookRegressionTests
{
    [Theory]
    [InlineData(6067, false)]
    [InlineData(1000, false)]
    [InlineData(6067, true)]
    public async Task VoidedTransferWebhook_RecordsMoneyForReconciliation_WithoutReopeningTransfer(decimal amount, bool pendingExists)
    {
        using var db = new SelfStorageDbContext(new DbContextOptionsBuilder<SelfStorageDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        db.CustomerProfiles.Add(new CustomerProfile
        {
            UserId = 7, FullName = "Webhook Test",
            User = new User { Id = 7, Email = "webhook@example.com", PasswordHash = "test", Status = "active" }
        });
        var invoice = new Invoice
        {
            Id = 49332, InvoiceNo = "INV-TRF-TEST", CustomerId = 7,
            Status = "voided", Currency = "VND", TotalAmount = 6067, BillingPeriod = "TRANSFER:8"
        };
        db.Invoices.Add(invoice);
        db.UnitTransferRequests.Add(new UnitTransferRequest { Id = 8, AgreementId = 1, Reason = "Transfer", Status = "cancelled" });
        if (pendingExists)
        {
            db.Payments.Add(new Payment
            {
                CustomerId = 7, TargetInvoiceId = invoice.Id, Amount = amount,
                Currency = "VND", Method = "bank_transfer", Provider = "SePay",
                Status = "pending", IdempotencyKey = "existing", Metadata = "{}",
                ProviderTransactionId = "FT-REGRESSION"
            });
        }
        await db.SaveChangesAsync();
        var service = new CustomerPaymentService(db, Mock.Of<IEmailService>(),
            Options.Create(new PaymentSettings { SePay = new SePayConfig { InvoicePrefix = "DH" } }),
            NullLogger<CustomerPaymentService>.Instance);
        var payload = new SePayWebhookPayload
        {
            Id = 97619134, TransferAmount = amount, TransferType = "in",
            Content = "DH49332", ReferenceCode = "FT-REGRESSION"
        };

        Assert.True(await service.ProcessSePayWebhookAsync(payload));
        Assert.True(await service.ProcessSePayWebhookAsync(payload));
        var payment = Assert.Single(await db.Payments.ToListAsync());
        Assert.Equal("succeeded", payment.Status);
        Assert.Equal(amount, payment.Amount);
        Assert.NotNull(payment.PaidAt);
        Assert.True(JsonDocument.Parse(payment.Metadata).RootElement.GetProperty("requiresReconciliation").GetBoolean());
        Assert.Empty(await db.PaymentAllocations.ToListAsync());
        Assert.Equal("voided", invoice.Status);
        Assert.Equal(0, invoice.PaidAmount);
        Assert.Equal("cancelled", (await db.UnitTransferRequests.FindAsync(8L))!.Status);
        Assert.True(Assert.Single(await service.GetMyPaymentHistoryAsync(7)).RequiresReconciliation);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Lifecycle_DoesNotExpireFreshTransferHold_BasedOnPreviousUtcDate(bool hasBillingMarker)
    {
        var services = new ServiceCollection();
        var name = Guid.NewGuid().ToString();
        services.AddDbContext<SelfStorageDbContext>(options => options.UseInMemoryDatabase(name));
        using var provider = services.BuildServiceProvider();
        using (var scope = provider.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            db.Invoices.Add(new Invoice
            {
                Id = 1, InvoiceNo = "INV-TRF-TEST", CustomerId = 7, Status = "open", Currency = "VND",
                TotalAmount = 6067, DueDate = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(-1),
                BillingPeriod = hasBillingMarker ? "TRANSFER:8" : null, CreatedAt = DateTimeOffset.UtcNow
            });
            db.Invoices.Add(new Invoice
            {
                Id = 2, InvoiceNo = "INV-NORMAL", CustomerId = 7, Status = "open", Currency = "VND",
                TotalAmount = 1000, DueDate = DateOnly.FromDateTime(DateTime.UtcNow).AddDays(-1)
            });
            db.UnitTransferRequests.Add(new UnitTransferRequest
            {
                Id = 8, AgreementId = 1, Reason = "Transfer", Status = "pending_payment", CreatedAt = DateTimeOffset.UtcNow
            });
            await db.SaveChangesAsync();
        }
        var factory = provider.GetRequiredService<IServiceScopeFactory>();
        var worker = new StorageLifecycleBackgroundService(factory, new ConfigurationBuilder().Build(),
            NullLogger<StorageLifecycleBackgroundService>.Instance);
        await (Task)typeof(StorageLifecycleBackgroundService).GetMethod("ProcessLifecycleAsync", BindingFlags.Instance | BindingFlags.NonPublic)!
            .Invoke(worker, new object[] { CancellationToken.None })!;

        var expiry = new TransferExpiryWorker(factory, Options.Create(new RentalSettings()), NullLogger<TransferExpiryWorker>.Instance);
        await (Task)typeof(TransferExpiryWorker).GetMethod("SweepAsync", BindingFlags.Instance | BindingFlags.NonPublic)!
            .Invoke(expiry, new object[] { CancellationToken.None })!;
        using var verification = provider.CreateScope();
        var result = verification.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
        Assert.Equal("open", (await result.Invoices.FindAsync(1L))!.Status);
        Assert.Equal("overdue", (await result.Invoices.FindAsync(2L))!.Status);
        Assert.Equal("pending_payment", (await result.UnitTransferRequests.FindAsync(8L))!.Status);
    }

    [Fact]
    public async Task Sweep_ShouldNotCancel_WhenTransferBecamePaidAfterLoad()
    {
        var dbName = Guid.NewGuid().ToString();
        var options = new DbContextOptionsBuilder<SelfStorageDbContext>()
            .UseInMemoryDatabase(dbName)
            .Options;

        await using var db = new SelfStorageDbContext(options);
        var toUnit = new StorageUnit
        {
            Id = 50,
            FacilityId = 1,
            UnitTypeId = 1,
            UnitCode = "U-50",
            PhysicalStatus = StorageUnitStatusConstants.Reserved
        };
        var transfer = new UnitTransferRequest
        {
            Id = 50,
            AgreementId = 1,
            ToUnitId = 50,
            ToUnit = toUnit,
            Reason = "Upgrade",
            Status = TransferRequestStatusConstants.Paid,
            CreatedAt = DateTimeOffset.UtcNow.AddHours(-2)
        };
        db.StorageUnits.Add(toUnit);
        db.UnitTransferRequests.Add(transfer);
        await db.SaveChangesAsync();

        var cancelled = await TransferExpiryWorker.TryCancelUnpaidAsync(db, 50, DateTimeOffset.UtcNow);
        await db.SaveChangesAsync();

        Assert.False(cancelled);
        Assert.Equal(TransferRequestStatusConstants.Paid, transfer.Status);
        Assert.Equal(StorageUnitStatusConstants.Reserved, toUnit.PhysicalStatus);
    }

    [Fact]
    public async Task PaidTransferWebhook_WhenAgreementStartDateIsInFuture_ClampsAllocationStartDateToAgreementStartDate()
    {
        var today = SelfStorageSystem.Infrastructure.Common.BusinessDate.Today();
        var futureStart = today.AddDays(1);
        var futureEnd = futureStart.AddMonths(3);

        using var db = new SelfStorageDbContext(new DbContextOptionsBuilder<SelfStorageDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);

        db.CustomerProfiles.Add(new CustomerProfile
        {
            UserId = 7,
            FullName = "Webhook Future Start",
            User = new User { Id = 7, Email = "future@example.com", PasswordHash = "test", Status = "active" }
        });
        var facility = new Facility
        {
            Id = 1, Code = "F1", Name = "Facility 1", AddressLine = "123 Road", City = "HCM",
            Timezone = "Asia/Ho_Chi_Minh", Status = "active"
        };
        var fromType = new UnitType { Id = 1, Code = "S", Name = "Small", IsActive = true };
        var toType = new UnitType { Id = 2, Code = "M", Name = "Medium", IsActive = true };
        var fromUnit = new StorageUnit
        {
            Id = 10, Facility = facility, FacilityId = 1, UnitType = fromType, UnitTypeId = 1,
            UnitCode = "A-101", PhysicalStatus = StorageUnitStatusConstants.Occupied
        };
        var toUnit = new StorageUnit
        {
            Id = 20, Facility = facility, FacilityId = 1, UnitType = toType, UnitTypeId = 2,
            UnitCode = "B-201", PhysicalStatus = StorageUnitStatusConstants.Reserved
        };
        var agreement = new RentalAgreement
        {
            Id = 2, AgreementNo = "AGR-2", CustomerId = 7, Facility = facility, FacilityId = 1,
            StartDate = futureStart, EndDate = futureEnd,
            Status = RentalAgreementStatusConstants.Active, MonthlyRateSnapshot = 100000
        };
        var oldAlloc = new UnitAllocation
        {
            Id = 1, Agreement = agreement, AgreementId = 2, StorageUnit = fromUnit, StorageUnitId = 10,
            AllocationKind = AllocationKindConstants.Rental,
            AllocationStartDate = futureStart, AllocationEndDate = futureEnd,
            Status = AllocationStatusConstants.Active, CreatedAt = DateTimeOffset.UtcNow
        };
        var transfer = new UnitTransferRequest
        {
            Id = 1, Agreement = agreement, AgreementId = 2,
            FromUnit = fromUnit, FromUnitId = 10,
            ToUnit = toUnit, ToUnitId = 20,
            RequestedFacilityId = 1, RequestedUnitTypeId = 2,
            Reason = "Upgrade", Status = TransferRequestStatusConstants.PendingPayment,
            TotalPaidAmount = 2017, RequestedBy = 7, CreatedAt = DateTimeOffset.UtcNow
        };
        var invoice = new Invoice
        {
            Id = 3, InvoiceNo = "INV-TRF-20261215-000001", CustomerId = 7, AgreementId = 2,
            BillingPeriod = "TRANSFER:1", Currency = "VND", Status = InvoiceStatusConstants.Open,
            SubtotalAmount = 2017, TotalAmount = 2017, IssueDate = today, DueDate = today
        };
        db.AddRange(facility, fromType, toType, fromUnit, toUnit, agreement, oldAlloc, transfer, invoice);
        await db.SaveChangesAsync();

        var service = new CustomerPaymentService(db, Mock.Of<IEmailService>(),
            Options.Create(new PaymentSettings { SePay = new SePayConfig { InvoicePrefix = "DH" } }),
            NullLogger<CustomerPaymentService>.Instance);

        var ok = await service.ProcessSePayWebhookAsync(new SePayWebhookPayload
        {
            Id = 99001216, TransferAmount = 2017, TransferType = "in",
            Content = "DH3", ReferenceCode = "FT-216"
        });

        Assert.True(ok);
        Assert.Equal(InvoiceStatusConstants.Paid, invoice.Status);
        Assert.Equal(TransferRequestStatusConstants.Completed, transfer.Status);
        Assert.Equal(AllocationStatusConstants.Released, oldAlloc.Status);
        var newAlloc = Assert.Single(await db.UnitAllocations
            .Where(a => a.AgreementId == 2 && a.Status == AllocationStatusConstants.Active)
            .ToListAsync());
        Assert.Equal(20, newAlloc.StorageUnitId);
        Assert.Equal(futureStart, newAlloc.AllocationStartDate);
        Assert.Equal(futureEnd, newAlloc.AllocationEndDate);
    }
}
