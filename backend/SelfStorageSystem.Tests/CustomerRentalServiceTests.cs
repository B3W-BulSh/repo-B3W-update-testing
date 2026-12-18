using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using SelfStorageSystem.Application.Settings;
using SelfStorageSystem.Contracts.Customer;
using SelfStorageSystem.Contracts.Customer.Rentals;
using SelfStorageSystem.Contracts.Manager;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Domain.Errors;
using SelfStorageSystem.Domain.Exceptions;
using SelfStorageSystem.Infrastructure.Common;
using SelfStorageSystem.Infrastructure.Persistence;
using SelfStorageSystem.Infrastructure.Services;
using Xunit;

namespace SelfStorageSystem.Tests;

public class CustomerRentalServiceTests
{
    private SelfStorageDbContext CreateInMemoryDbContext()
    {
        var options = new DbContextOptionsBuilder<SelfStorageDbContext>()
            .UseInMemoryDatabase(databaseName: Guid.NewGuid().ToString())
            .ConfigureWarnings(x => x.Ignore(InMemoryEventId.TransactionIgnoredWarning))
            .Options;
        return new SelfStorageDbContext(options);
    }

    private IOptions<JwtSettings> CreateJwtSettings()
    {
        return Options.Create(new JwtSettings
        {
            Secret = "SuperSecretKeyForTestingPurposesMustBeLongEnough123456!",
            Issuer = "SelfStorageSystem",
            Audience = "SelfStorageSystemClient",
            AccessTokenMinutes = 60
        });
    }

    private CustomerRentalService CreateService(
        SelfStorageDbContext dbContext,
        IMemoryCache? cache = null,
        RentalSettings? rentalSettings = null,
        PaymentSettings? paymentSettings = null)
    {
        var memoryCache = cache ?? new MemoryCache(new MemoryCacheOptions());
        var settingsOptions = Options.Create(rentalSettings ?? new RentalSettings());
        var paymentOptions = Options.Create(paymentSettings ?? new PaymentSettings
        {
            VietQr = new VietQrConfig
            {
                BankCode = "MBBank",
                AccountNo = "0000000000",
                AccountName = "SELF STORAGE TEST"
            }
        });
        return new CustomerRentalService(
            dbContext,
            memoryCache,
            CreateJwtSettings(),
            NullLogger<CustomerRentalService>.Instance,
            settingsOptions,
            paymentOptions);
    }

    [Fact]
    public async Task GetMyRentalsAsync_ShouldReturnActiveAndExpiringRentalsOnly()
    {
        using var dbContext = CreateInMemoryDbContext();
        long customerId = 1001;
        long otherCustomerId = 1002;

        var facility = new Facility
        {
            Id = 1,
            Code = "FAC-01",
            Name = "Central Facility",
            AddressLine = "123 Storage Road",
            City = "Ho Chi Minh City",
            Timezone = "Asia/Ho_Chi_Minh",
            Status = "active"
        };
        var unitType = new UnitType
        {
            Id = 1,
            Code = "MEDIUM",
            Name = "Medium Unit",
            WidthM = 2.0m,
            LengthM = 2.5m,
            HeightM = 2.4m,
            AreaM2 = 5.0m,
            VolumeM3 = 12.0m,
            IsActive = true
        };
        var unit1 = new StorageUnit
        {
            Id = 1,
            FacilityId = 1,
            UnitTypeId = 1,
            UnitCode = "U-101",
            FloorLabel = "1",
            ZoneLabel = "A",
            PhysicalStatus = StorageUnitStatusConstants.Occupied,
            UnitType = unitType,
            Facility = facility
        };
        var unit2 = new StorageUnit
        {
            Id = 2,
            FacilityId = 1,
            UnitTypeId = 1,
            UnitCode = "U-102",
            FloorLabel = "1",
            ZoneLabel = "A",
            PhysicalStatus = StorageUnitStatusConstants.Occupied,
            UnitType = unitType,
            Facility = facility
        };
        var unit3 = new StorageUnit
        {
            Id = 3,
            FacilityId = 1,
            UnitTypeId = 1,
            UnitCode = "U-103",
            FloorLabel = "2",
            ZoneLabel = "B",
            PhysicalStatus = StorageUnitStatusConstants.Occupied,
            UnitType = unitType,
            Facility = facility
        };

        // Active agreement
        var activeAgreement = new RentalAgreement
        {
            Id = 101,
            AgreementNo = "AGR-001",
            CustomerId = customerId,
            FacilityId = 1,
            StartDate = DateOnly.FromDateTime(DateTime.UtcNow.AddMonths(-1)),
            EndDate = DateOnly.FromDateTime(DateTime.UtcNow.AddMonths(2)),
            Status = RentalAgreementStatusConstants.Active,
            MonthlyRateSnapshot = 1500000m,
            DepositBalance = 1500000m,
            Facility = facility
        };
        var alloc1 = new UnitAllocation
        {
            Id = 1,
            AgreementId = activeAgreement.Id,
            StorageUnitId = unit1.Id,
            AllocationKind = "rental",
            Status = AllocationStatusConstants.Active,
            StorageUnit = unit1
        };

        // Expiring soon agreement
        var expiringAgreement = new RentalAgreement
        {
            Id = 102,
            AgreementNo = "AGR-002",
            CustomerId = customerId,
            FacilityId = 1,
            StartDate = DateOnly.FromDateTime(DateTime.UtcNow.AddMonths(-2)),
            EndDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(5)),
            Status = RentalAgreementStatusConstants.ExpiringSoon,
            MonthlyRateSnapshot = 1500000m,
            DepositBalance = 1500000m,
            Facility = facility
        };
        var alloc2 = new UnitAllocation
        {
            Id = 2,
            AgreementId = expiringAgreement.Id,
            StorageUnitId = unit2.Id,
            AllocationKind = "rental",
            Status = AllocationStatusConstants.Active,
            StorageUnit = unit2
        };

        // Terminated agreement (should be excluded)
        var terminatedAgreement = new RentalAgreement
        {
            Id = 103,
            AgreementNo = "AGR-003",
            CustomerId = customerId,
            FacilityId = 1,
            StartDate = DateOnly.FromDateTime(DateTime.UtcNow.AddMonths(-5)),
            EndDate = DateOnly.FromDateTime(DateTime.UtcNow.AddMonths(-1)),
            Status = RentalAgreementStatusConstants.Terminated,
            MonthlyRateSnapshot = 1500000m,
            DepositBalance = 0m,
            Facility = facility
        };

        // Other customer agreement
        var otherAgreement = new RentalAgreement
        {
            Id = 104,
            AgreementNo = "AGR-004",
            CustomerId = otherCustomerId,
            FacilityId = 1,
            StartDate = DateOnly.FromDateTime(DateTime.UtcNow),
            EndDate = DateOnly.FromDateTime(DateTime.UtcNow.AddMonths(1)),
            Status = RentalAgreementStatusConstants.Active,
            MonthlyRateSnapshot = 1500000m,
            DepositBalance = 1500000m,
            Facility = facility
        };

        await dbContext.Facilities.AddAsync(facility);
        await dbContext.UnitTypes.AddAsync(unitType);
        await dbContext.StorageUnits.AddRangeAsync(unit1, unit2, unit3);
        await dbContext.RentalAgreements.AddRangeAsync(activeAgreement, expiringAgreement, terminatedAgreement, otherAgreement);
        await dbContext.UnitAllocations.AddRangeAsync(alloc1, alloc2);
        dbContext.Invoices.Add(new Invoice
        {
            AgreementId = activeAgreement.Id, CustomerId = customerId, InvoiceNo = "INV-PEN-legacy",
            Currency = "VND", Status = InvoiceStatusConstants.Open, TotalAmount = 500000m,
            InvoiceLines = { new InvoiceLine { LineType = InvoiceLineTypeConstants.Damage,
                Description = "Door", Metadata = "legacy text" } }
        });
        await dbContext.SaveChangesAsync();

        var service = CreateService(dbContext);

        var result = await service.GetMyRentalsAsync(customerId, CancellationToken.None);

        Assert.Equal(2, result.Count);
        Assert.Contains(result, r => r.AgreementNo == "AGR-001" && r.Status == RentalAgreementStatusConstants.Active);
        Assert.Contains(result, r => r.AgreementNo == "AGR-002" && r.Status == RentalAgreementStatusConstants.ExpiringSoon);
        Assert.DoesNotContain(result, r => r.AgreementNo == "AGR-003");
        Assert.DoesNotContain(result, r => r.AgreementNo == "AGR-004");
        var legacy = Assert.Single(result, r => r.AgreementId == activeAgreement.Id);
        Assert.Null(legacy.SettlementReport);
        Assert.Equal(500000m, legacy.PenaltyAmount);
    }

    [Theory]
    [InlineData(null)]
    [InlineData(999L)]
    public async Task ContractSnapshot_RejectsMissingOrUnknownUnit(long? unitId)
    {
        using var db = CreateInMemoryDbContext();
        db.BookingTerms.Add(new BookingTerms { ReservationId = 123, AcceptedTermsJson = "{}" });
        await db.SaveChangesAsync();
        var agreement = new RentalAgreement { ReservationId = 123, FacilityId = 1 };
        var ex = await Assert.ThrowsAsync<AppConflictException>(() =>
            RentalContractSnapshot.CaptureAsync(db, agreement, DateTimeOffset.UtcNow, unitId, default));
        Assert.Equal("Reservation.MissingUnit", ex.Error.Code);
        Assert.Null(agreement.ContractSnapshotJson);
    }

    [Fact]
    public async Task GetAccessCredentialsAsync_ShouldThrowException_WhenNotCheckedIn()
    {
        using var dbContext = CreateInMemoryDbContext();
        long customerId = 1001;

        var facility = new Facility
        {
            Id = 1,
            Code = "FAC-01",
            Name = "Central Facility",
            AddressLine = "123 Road",
            City = "HCM",
            Timezone = "Asia/Ho_Chi_Minh",
            Status = "active"
        };

        var agreement = new RentalAgreement
        {
            Id = 201,
            AgreementNo = "AGR-001",
            CustomerId = customerId,
            FacilityId = 1,
            Facility = facility,
            Status = RentalAgreementStatusConstants.Active,
            CheckedInAt = null // BR-RSV-04: Not checked in
        };

        await dbContext.Facilities.AddAsync(facility);
        await dbContext.RentalAgreements.AddAsync(agreement);
        await dbContext.SaveChangesAsync();

        var service = CreateService(dbContext);

        var ex = await Assert.ThrowsAsync<AppValidationException>(
            () => service.GetAccessCredentialsAsync(customerId, agreement.Id, CancellationToken.None));

        Assert.Equal(RentalErrors.AgreementNotCheckedIn.Code, ex.Error.Code);
    }

    [Fact]
    public async Task GetAccessCredentialsAsync_ShouldReturnSuspended_OnTheDayAfterDueDate()
    {
        using var dbContext = CreateInMemoryDbContext();
        long customerId = 1001;
        var today = DateOnly.FromDateTime(DateTime.UtcNow);

        var facility = new Facility
        {
            Id = 1,
            Code = "FAC-01",
            Name = "Central Facility",
            AddressLine = "123 Storage Road",
            City = "Ho Chi Minh City",
            Timezone = "Asia/Ho_Chi_Minh",
            Status = "active"
        };
        var unit = new StorageUnit
        {
            Id = 1,
            FacilityId = 1,
            UnitCode = "U-101",
            PhysicalStatus = StorageUnitStatusConstants.Occupied
        };
        var agreement = new RentalAgreement
        {
            Id = 202,
            AgreementNo = "AGR-002",
            CustomerId = customerId,
            FacilityId = 1,
            Status = RentalAgreementStatusConstants.Active,
            CheckedInAt = DateTimeOffset.UtcNow.AddDays(-10),
            Facility = facility
        };
        var alloc = new UnitAllocation
        {
            Id = 1,
            AgreementId = agreement.Id,
            StorageUnitId = unit.Id,
            AllocationKind = "rental",
            Status = AllocationStatusConstants.Active,
            StorageUnit = unit
        };

        // Access is suspended from 00:00 on the day after the due date.
        var overdueInvoice = new Invoice
        {
            Id = 1,
            AgreementId = agreement.Id,
            InvoiceNo = "INV-001",
            CustomerId = customerId,
            IssueDate = today.AddDays(-10),
            DueDate = today.AddDays(-1),
            Currency = "VND",
            Status = InvoiceStatusConstants.Open,
            TotalAmount = 1500000m,
            PaidAmount = 0m
        };

        await dbContext.Facilities.AddAsync(facility);
        await dbContext.StorageUnits.AddAsync(unit);
        await dbContext.RentalAgreements.AddAsync(agreement);
        await dbContext.UnitAllocations.AddAsync(alloc);
        await dbContext.Invoices.AddAsync(overdueInvoice);
        await dbContext.SaveChangesAsync();

        var service = CreateService(dbContext);

        var credentials = await service.GetAccessCredentialsAsync(customerId, agreement.Id, CancellationToken.None);

        // BR-REN-03: Suspended
        Assert.Equal(CredentialStatusConstants.Suspended, credentials.Status);
        Assert.Null(credentials.GateQrToken);
        Assert.NotNull(credentials.SuspendedReason);
        Assert.Equal(RentalSuspensionReasons.OverdueDebtExceeded, credentials.SuspendedReason);
    }

    [Fact]
    public async Task GetAccessCredentialsAsync_ShouldNotSuspend_WhenInvoicesAreVoidedOrTransferRelated()
    {
        using var dbContext = CreateInMemoryDbContext();
        long customerId = 1001;
        var today = DateOnly.FromDateTime(DateTime.UtcNow);

        var facility = new Facility
        {
            Id = 1,
            Code = "FAC-01",
            Name = "Central Facility",
            AddressLine = "123 Road",
            City = "HCM",
            Timezone = "Asia/Ho_Chi_Minh",
            Status = "active"
        };
        var unit = new StorageUnit
        {
            Id = 1,
            FacilityId = 1,
            UnitCode = "A-111",
            PhysicalStatus = StorageUnitStatusConstants.Occupied,
            Facility = facility
        };
        var agreement = new RentalAgreement
        {
            Id = 1008,
            AgreementNo = "AGR-1008",
            CustomerId = customerId,
            FacilityId = 1,
            Status = RentalAgreementStatusConstants.Active,
            StartDate = today.AddDays(-10),
            EndDate = today.AddDays(20),
            CheckedInAt = DateTimeOffset.UtcNow.AddDays(-10),
            MonthlyRateSnapshot = 2000000,
            Facility = facility
        };
        var alloc = new UnitAllocation
        {
            Id = 1,
            AgreementId = agreement.Id,
            StorageUnitId = unit.Id,
            AllocationKind = "rental",
            Status = AllocationStatusConstants.Active,
            StorageUnit = unit
        };

        // Paid rental invoice
        var paidInvoice = new Invoice
        {
            Id = 1016,
            AgreementId = agreement.Id,
            InvoiceNo = "INV-PAID-01",
            CustomerId = customerId,
            IssueDate = today.AddDays(-10),
            DueDate = today.AddDays(-5),
            Currency = "VND",
            Status = InvoiceStatusConstants.Paid,
            TotalAmount = 2000000m,
            PaidAmount = 2000000m
        };

        // Voided transfer invoice with past due date
        var voidedTransferInvoice = new Invoice
        {
            Id = 9309,
            AgreementId = agreement.Id,
            InvoiceNo = "INV-TRF-20261106-000006",
            CustomerId = customerId,
            IssueDate = today.AddDays(-3),
            DueDate = today.AddDays(-1),
            Currency = "VND",
            Status = InvoiceStatusConstants.Voided,
            BillingPeriod = "TRANSFER:6",
            TotalAmount = 11200000m,
            PaidAmount = 0m
        };

        await dbContext.Facilities.AddAsync(facility);
        await dbContext.StorageUnits.AddAsync(unit);
        await dbContext.RentalAgreements.AddAsync(agreement);
        await dbContext.UnitAllocations.AddAsync(alloc);
        await dbContext.Invoices.AddRangeAsync(paidInvoice, voidedTransferInvoice);
        await dbContext.SaveChangesAsync();

        var service = CreateService(dbContext);

        var credentials = await service.GetAccessCredentialsAsync(customerId, agreement.Id, CancellationToken.None);

        // Access must remain Active, must not be suspended by voided or transfer invoice
        Assert.Equal(CredentialStatusConstants.Active, credentials.Status);
        Assert.Null(credentials.GateQrToken); // D16 (#52): no gate QR, access by PIN only
        Assert.Null(credentials.SuspendedReason);
        Assert.NotNull(credentials.KeypadPin);
    }

    [Fact]
    public async Task GetAccessCredentialsAsync_ShouldReturnActiveCredentialsAnd120sToken_WhenValid()
    {
        using var dbContext = CreateInMemoryDbContext();
        long customerId = 1001;
        var facility = new Facility
        {
            Id = 1,
            Code = "FAC-01",
            Name = "Main Branch",
            AddressLine = "123 Storage Road",
            City = "Ho Chi Minh City",
            Timezone = "Asia/Ho_Chi_Minh",
            Status = "active"
        };
        var unit = new StorageUnit
        {
            Id = 1,
            FacilityId = 1,
            UnitCode = "A-12",
            PhysicalStatus = StorageUnitStatusConstants.Occupied,
            Facility = facility
        };
        var agreement = new RentalAgreement
        {
            Id = 203,
            AgreementNo = "AGR-003",
            CustomerId = customerId,
            FacilityId = 1,
            Status = RentalAgreementStatusConstants.Active,
            CheckedInAt = DateTimeOffset.UtcNow.AddDays(-5),
            Facility = facility
        };
        var alloc = new UnitAllocation
        {
            Id = 1,
            AgreementId = agreement.Id,
            StorageUnitId = unit.Id,
            AllocationKind = "rental",
            Status = AllocationStatusConstants.Active,
            StorageUnit = unit
        };

        var hashedPin = BCrypt.Net.BCrypt.HashPassword("847291");
        var credential = new AccessCredential
        {
            Id = 1,
            AgreementId = agreement.Id,
            CredentialType = CredentialTypeConstants.Pin,
            SecretDigest = hashedPin,
            DisplayHint = "847291",
            IssuedAt = DateTimeOffset.UtcNow.AddDays(-5),
            Status = CredentialStatusConstants.Active
        };

        await dbContext.Facilities.AddAsync(facility);
        await dbContext.StorageUnits.AddAsync(unit);
        await dbContext.RentalAgreements.AddAsync(agreement);
        await dbContext.UnitAllocations.AddAsync(alloc);
        await dbContext.AccessCredentials.AddAsync(credential);
        await dbContext.SaveChangesAsync();

        var service = CreateService(dbContext);

        var result = await service.GetAccessCredentialsAsync(customerId, agreement.Id, CancellationToken.None);

        Assert.Equal(CredentialStatusConstants.Active, result.Status);
        Assert.Equal("847291", result.KeypadPin);
        Assert.Null(result.GateQrToken); // D16 (#52): no gate QR, access by PIN only
        Assert.Equal(120, result.QrExpiresInSeconds); // 120s TTL for clock skew resilience
    }

    [Fact]
    public async Task GetAccessCredentialsAsync_ShouldThrowOutsideBusinessHours_WhenOutsideOperatingHours()
    {
        using var dbContext = CreateInMemoryDbContext();
        long customerId = 1001;

        // #114: the facility opens 2 hours after the current facility time and closes 1 hour later,
        // so the test runs outside business hours at any time of day. TimeOnly.Add wraps past midnight,
        // and the service handles a window that crosses midnight (opening > closing).
        var facilityNow = TimeOnly.FromDateTime(TimeZoneInfo.ConvertTime(
            DateTimeOffset.UtcNow, TimeZoneHelper.ResolveTimeZone("Asia/Ho_Chi_Minh")).DateTime);
        var facility = new Facility
        {
            Id = 1,
            Code = "FAC-01",
            Name = "Strict Hours Branch",
            AddressLine = "123 Storage Road",
            City = "Ho Chi Minh City",
            Timezone = "Asia/Ho_Chi_Minh",
            OpeningTime = facilityNow.Add(TimeSpan.FromHours(2)),
            ClosingTime = facilityNow.Add(TimeSpan.FromHours(3)),
            Status = "active"
        };
        var agreement = new RentalAgreement
        {
            Id = 209,
            AgreementNo = "AGR-009",
            CustomerId = customerId,
            FacilityId = 1,
            Status = RentalAgreementStatusConstants.Active,
            CheckedInAt = DateTimeOffset.UtcNow.AddDays(-5),
            Facility = facility
        };

        await dbContext.Facilities.AddAsync(facility);
        await dbContext.RentalAgreements.AddAsync(agreement);
        await dbContext.SaveChangesAsync();

        var service = CreateService(dbContext, rentalSettings: new RentalSettings { EnforceOperatingHours = true });

        var ex = await Assert.ThrowsAsync<AppConflictException>(
            () => service.GetAccessCredentialsAsync(customerId, agreement.Id, CancellationToken.None));

        Assert.Equal(RentalErrors.OutsideBusinessHours.Code, ex.Error.Code);
    }

    [Fact]
    public async Task GetAccessCredentialsAsync_ShouldAllowAccess_WhenOutsideOperatingHours_AndEnforceOperatingHoursIsFalse()
    {
        using var dbContext = CreateInMemoryDbContext();
        long customerId = 1001;

        var facility = new Facility
        {
            Id = 1,
            Code = "FAC-01",
            Name = "Strict Hours Branch",
            AddressLine = "123 Storage Road",
            City = "Ho Chi Minh City",
            Timezone = "Asia/Ho_Chi_Minh",
            OpeningTime = new TimeOnly(3, 0),
            ClosingTime = new TimeOnly(3, 1),
            Status = "active"
        };
        var agreement = new RentalAgreement
        {
            Id = 209,
            AgreementNo = "AGR-009",
            CustomerId = customerId,
            FacilityId = 1,
            Status = RentalAgreementStatusConstants.Active,
            CheckedInAt = DateTimeOffset.UtcNow.AddDays(-5),
            Facility = facility
        };

        var initialPin = "847291";
        var credential = new AccessCredential
        {
            Id = 1,
            AgreementId = agreement.Id,
            CredentialType = CredentialTypeConstants.Pin,
            SecretDigest = BCrypt.Net.BCrypt.HashPassword(initialPin),
            DisplayHint = initialPin,
            IssuedAt = DateTimeOffset.UtcNow,
            Status = CredentialStatusConstants.Active
        };

        await dbContext.Facilities.AddAsync(facility);
        await dbContext.RentalAgreements.AddAsync(agreement);
        await dbContext.AccessCredentials.AddAsync(credential);
        await dbContext.SaveChangesAsync();

        // EnforceOperatingHours is false by default in RentalSettings
        var service = CreateService(dbContext, rentalSettings: new RentalSettings { EnforceOperatingHours = false });

        var result = await service.GetAccessCredentialsAsync(customerId, agreement.Id, CancellationToken.None);

        Assert.NotNull(result);
        Assert.Equal(CredentialStatusConstants.Active, result.Status);
        Assert.Equal(initialPin, result.KeypadPin);
    }

    [Fact]
    public async Task UnlockUnitAsync_ShouldThrowAgreementNotActive_WhenAgreementCompleted()
    {
        await using var dbContext = CreateInMemoryDbContext();
        const long customerId = 91;
        var facility = new Facility
        {
            Id = 91,
            Code = "HN-CG",
            Name = "Cau Giay",
            AddressLine = "10 Tran Thai Tong",
            City = "Ha Noi",
            Status = FacilityStatusConstants.Active,
            Timezone = "Asia/Ho_Chi_Minh"
        };
        var agreement = new RentalAgreement
        {
            Id = 910,
            AgreementNo = "AGR-910",
            FacilityId = facility.Id,
            CustomerId = customerId,
            Status = RentalAgreementStatusConstants.Completed,
            CheckedInAt = DateTimeOffset.UtcNow.AddDays(-5),
            Facility = facility
        };
        var credential = new AccessCredential
        {
            Id = 911,
            AgreementId = agreement.Id,
            CredentialType = CredentialTypeConstants.Pin,
            SecretDigest = BCrypt.Net.BCrypt.HashPassword("847291"),
            DisplayHint = "847291",
            IssuedAt = DateTimeOffset.UtcNow.AddDays(-5),
            Status = CredentialStatusConstants.Active
        };

        dbContext.Facilities.Add(facility);
        dbContext.RentalAgreements.Add(agreement);
        dbContext.AccessCredentials.Add(credential);
        await dbContext.SaveChangesAsync();

        var service = CreateService(dbContext, rentalSettings: new RentalSettings { EnforceOperatingHours = false });
        var ex = await Assert.ThrowsAnyAsync<Exception>(() =>
            service.UnlockUnitAsync(customerId, agreement.Id, new UnlockStorageUnitRequest { Pin = "847291" }, CancellationToken.None));
        var appErr = Assert.IsAssignableFrom<IHasAppError>(ex);
        Assert.Equal(RentalErrors.AgreementNotActive.Code, appErr.Error.Code);
    }

    [Fact]
    public async Task UnlockUnitAsync_ShouldAllowUnlock_WhenAgreementMoveOutScheduled()
    {
        await using var dbContext = CreateInMemoryDbContext();
        const long customerId = 92;
        var facility = new Facility
        {
            Id = 92,
            Code = "HN-CG",
            Name = "Cau Giay",
            AddressLine = "10 Tran Thai Tong",
            City = "Ha Noi",
            Status = FacilityStatusConstants.Active,
            Timezone = "Asia/Ho_Chi_Minh"
        };
        var unit = new StorageUnit
        {
            Id = 920,
            FacilityId = facility.Id,
            UnitTypeId = 1,
            UnitCode = "U-920",
            PhysicalStatus = StorageUnitStatusConstants.Occupied
        };
        var agreement = new RentalAgreement
        {
            Id = 920,
            AgreementNo = "AGR-920",
            FacilityId = facility.Id,
            CustomerId = customerId,
            Status = RentalAgreementStatusConstants.MoveOutScheduled,
            CheckedInAt = DateTimeOffset.UtcNow.AddDays(-5),
            Facility = facility
        };
        var alloc = new UnitAllocation
        {
            Id = 920,
            AgreementId = agreement.Id,
            StorageUnitId = unit.Id,
            StorageUnit = unit,
            AllocationKind = "rental",
            Status = AllocationStatusConstants.Active
        };
        var credential = new AccessCredential
        {
            Id = 920,
            AgreementId = agreement.Id,
            CredentialType = CredentialTypeConstants.Pin,
            SecretDigest = BCrypt.Net.BCrypt.HashPassword("847291"),
            DisplayHint = "847291",
            IssuedAt = DateTimeOffset.UtcNow.AddDays(-5),
            Status = CredentialStatusConstants.Active
        };

        dbContext.Facilities.Add(facility);
        dbContext.StorageUnits.Add(unit);
        dbContext.RentalAgreements.Add(agreement);
        dbContext.UnitAllocations.Add(alloc);
        dbContext.AccessCredentials.Add(credential);
        await dbContext.SaveChangesAsync();

        var service = CreateService(dbContext, rentalSettings: new RentalSettings { EnforceOperatingHours = false });
        var result = await service.UnlockUnitAsync(customerId, agreement.Id, new UnlockStorageUnitRequest { Pin = "847291" }, CancellationToken.None);
        Assert.True(result.Unlocked);
    }

    [Fact]
    public async Task AccessCredentialRevoker_ShouldRevokeAllActiveCredentials()
    {
        await using var dbContext = CreateInMemoryDbContext();
        var agreement = new RentalAgreement
        {
            Id = 920,
            AgreementNo = "AGR-920",
            FacilityId = 1,
            CustomerId = 1,
            Status = RentalAgreementStatusConstants.Completed
        };
        dbContext.RentalAgreements.Add(agreement);
        dbContext.AccessCredentials.AddRange(
            new AccessCredential
            {
                Id = 921,
                AgreementId = 920,
                CredentialType = CredentialTypeConstants.Pin,
                SecretDigest = "hash",
                IssuedAt = DateTimeOffset.UtcNow.AddDays(-1),
                Status = CredentialStatusConstants.Active
            },
            new AccessCredential
            {
                Id = 922,
                AgreementId = 920,
                CredentialType = CredentialTypeConstants.Pin,
                SecretDigest = "hash2",
                IssuedAt = DateTimeOffset.UtcNow.AddDays(-2),
                Status = CredentialStatusConstants.Revoked
            });
        await dbContext.SaveChangesAsync();

        var now = DateTimeOffset.UtcNow;
        var count = await AccessCredentialRevoker.RevokeActiveAsync(dbContext, agreement, now);
        await dbContext.SaveChangesAsync();

        Assert.Equal(1, count);
        var c1 = await dbContext.AccessCredentials.FindAsync(921L);
        Assert.Equal(CredentialStatusConstants.Revoked, c1!.Status);
        Assert.Equal(now, c1.RevokedAt);
    }

    [Theory]
    [InlineData("12345")] // Less than 6 digits
    [InlineData("1234567")] // More than 6 digits
    [InlineData("abcdef")] // Non digits
    [InlineData("123456")] // Sequential
    [InlineData("654321")] // Reverse sequential
    [InlineData("111111")] // Repeated digits
    [InlineData("000000")] // Repeated digits
    public async Task ChangePinAsync_ShouldThrowException_WhenPinIsInvalidOrWeak(string newPin)
    {
        using var dbContext = CreateInMemoryDbContext();
        long customerId = 1001;

        var agreement = new RentalAgreement
        {
            Id = 204,
            AgreementNo = "AGR-004",
            CustomerId = customerId,
            FacilityId = 1,
            Status = RentalAgreementStatusConstants.Active,
            CheckedInAt = DateTimeOffset.UtcNow
        };

        await dbContext.RentalAgreements.AddAsync(agreement);
        await dbContext.SaveChangesAsync();

        var service = CreateService(dbContext);

        var request = new ChangePinRequest
        {
            CurrentPin = "847291",
            NewPin = newPin
        };

        await Assert.ThrowsAsync<AppValidationException>(
            () => service.ChangePinAsync(customerId, agreement.Id, request, CancellationToken.None));
    }

    [Fact]
    public async Task ChangePinAsync_ShouldReject_AndKeepPinPending_BeforeHandover()
    {
        // Issue #57 / BR-RSV-04 (D14): the PIN e-mailed at payment stays pending until Staff completes the handover.
        using var dbContext = CreateInMemoryDbContext();
        long customerId = 1001;

        var agreement = new RentalAgreement
        {
            Id = 209,
            AgreementNo = "AGR-009",
            CustomerId = customerId,
            FacilityId = 1,
            Status = RentalAgreementStatusConstants.Draft,
            CheckedInAt = null
        };
        var pendingPin = new AccessCredential
        {
            Id = 909,
            AgreementId = agreement.Id,
            CredentialType = CredentialTypeConstants.Pin,
            SecretDigest = BCrypt.Net.BCrypt.HashPassword("847291"),
            Status = CredentialStatusConstants.Pending,
            IssuedAt = DateTimeOffset.UtcNow,
            CreatedAt = DateTimeOffset.UtcNow
        };

        await dbContext.RentalAgreements.AddAsync(agreement);
        await dbContext.AccessCredentials.AddAsync(pendingPin);
        await dbContext.SaveChangesAsync();

        var service = CreateService(dbContext);

        var ex = await Assert.ThrowsAsync<AppValidationException>(
            () => service.ChangePinAsync(customerId, agreement.Id, new ChangePinRequest { CurrentPin = "847291", NewPin = "482915" }, CancellationToken.None));

        Assert.Equal(RentalErrors.AgreementNotCheckedIn.Code, ex.Error.Code);
        var stored = await dbContext.AccessCredentials.AsNoTracking().SingleAsync(c => c.Id == 909);
        Assert.Equal(CredentialStatusConstants.Pending, stored.Status);
    }

    [Fact]
    public async Task ChangePinAsync_ShouldLockOut_WhenFailedAttemptsExceedLimit()
    {
        using var dbContext = CreateInMemoryDbContext();
        long customerId = 1001;
        long agreementId = 208;

        var agreement = new RentalAgreement
        {
            Id = agreementId,
            AgreementNo = "AGR-008",
            CustomerId = customerId,
            FacilityId = 1,
            Status = RentalAgreementStatusConstants.Active,
            CheckedInAt = DateTimeOffset.UtcNow
        };

        var initialPin = "847291";
        var currentHash = BCrypt.Net.BCrypt.HashPassword(initialPin);
        var credential = new AccessCredential
        {
            Id = 1,
            AgreementId = agreement.Id,
            CredentialType = CredentialTypeConstants.Pin,
            SecretDigest = currentHash,
            DisplayHint = initialPin,
            IssuedAt = DateTimeOffset.UtcNow,
            Status = CredentialStatusConstants.Active
        };

        await dbContext.RentalAgreements.AddAsync(agreement);
        await dbContext.AccessCredentials.AddAsync(credential);
        await dbContext.SaveChangesAsync();

        var cache = new MemoryCache(new MemoryCacheOptions());
        var service = CreateService(dbContext, cache);

        // Fail 5 times
        for (int i = 0; i < 5; i++)
        {
            var wrongRequest = new ChangePinRequest
            {
                CurrentPin = "999999",
                NewPin = "846201"
            };
            await Assert.ThrowsAsync<AppValidationException>(
                () => service.ChangePinAsync(customerId, agreementId, wrongRequest, CancellationToken.None));
        }

        // 6th attempt: should be blocked by anti-brute force lockout
        var lockedRequest = new ChangePinRequest
        {
            CurrentPin = initialPin, // Even with correct PIN, must be locked out
            NewPin = "846201"
        };

        var ex = await Assert.ThrowsAsync<AppConflictException>(
            () => service.ChangePinAsync(customerId, agreementId, lockedRequest, CancellationToken.None));

        Assert.Equal(RentalErrors.TooManyFailedPinAttempts.Code, ex.Error.Code);
    }

    // Quarantine: ERROR_STATUS 4.8 group C — expected sync status "pending", actual "synced". Remove trait when fixed.
    [Fact]
    [Trait("Category", "Quarantine")]
    public async Task ChangePinAsync_ShouldSucceedAndReturnPendingSyncStatus_WhenValid()
    {
        using var dbContext = CreateInMemoryDbContext();
        long customerId = 1001;

        var agreement = new RentalAgreement
        {
            Id = 205,
            AgreementNo = "AGR-005",
            CustomerId = customerId,
            FacilityId = 1,
            Status = RentalAgreementStatusConstants.Active,
            CheckedInAt = DateTimeOffset.UtcNow
        };

        var initialPin = "847291";
        var currentHash = BCrypt.Net.BCrypt.HashPassword(initialPin);
        var credential = new AccessCredential
        {
            Id = 1,
            AgreementId = agreement.Id,
            CredentialType = CredentialTypeConstants.Pin,
            SecretDigest = currentHash,
            DisplayHint = initialPin,
            IssuedAt = DateTimeOffset.UtcNow,
            Status = CredentialStatusConstants.Active
        };

        await dbContext.RentalAgreements.AddAsync(agreement);
        await dbContext.AccessCredentials.AddAsync(credential);
        await dbContext.SaveChangesAsync();

        var service = CreateService(dbContext);

        var newPin = "938172";
        var request = new ChangePinRequest
        {
            CurrentPin = initialPin,
            NewPin = newPin
        };

        var result = await service.ChangePinAsync(customerId, agreement.Id, request, CancellationToken.None);

        Assert.NotNull(result);
        Assert.True(result.Success);
        Assert.Equal(PinSyncStatusConstants.Pending, result.SyncStatus);
        Assert.Equal(60, result.EstimatedSyncSeconds);

        var updatedCred = await dbContext.AccessCredentials.FirstOrDefaultAsync(c => c.AgreementId == agreement.Id);
        Assert.NotNull(updatedCred);
        Assert.True(BCrypt.Net.BCrypt.Verify(newPin, updatedCred.SecretDigest));
        Assert.Equal(newPin, PinProtectionHelper.Decrypt(updatedCred.DisplayHint));
        Assert.NotEqual(newPin, updatedCred.DisplayHint);
        Assert.Equal(CredentialStatusConstants.Pending, updatedCred.Status);
    }

    [Fact]
    public async Task GetHandoverRecordAsync_ShouldReturnRecordWithInspectionAndChecklist()
    {
        using var dbContext = CreateInMemoryDbContext();
        long customerId = 1001;
        long agreementId = 301;

        var facility = new Facility
        {
            Id = 1,
            Code = "FAC-01",
            Name = "Central Facility",
            AddressLine = "123 Road",
            City = "HCM",
            Timezone = "Asia/Ho_Chi_Minh",
            Status = "active"
        };

        var staff = new EmployeeProfile
        {
            UserId = 501,
            EmployeeCode = "EMP-01",
            FullName = "Nguyen Van Staff",
            EmploymentStatus = "active"
        };

        var customer = new CustomerProfile
        {
            UserId = customerId, FullName = "Nguyen Van Customer",
            User = new User { Id = customerId, Email = "handover@example.com", PhoneNumber = "0900000001", PasswordHash = "test", Status = "active" }
        };
        dbContext.CustomerProfiles.Add(customer);
        var unitType = new UnitType
        {
            Id = 1, Code = "S-DRY", Name = "Small Dry Storage", IsActive = true,
            WidthM = 1.5m, LengthM = 2m, HeightM = 2.5m, AreaM2 = 3m, VolumeM3 = 7.5m
        };
        var unit = new StorageUnit
        {
            Id = 1,
            FacilityId = 1,
            UnitCode = "U-101",
            UnitType = unitType,
            FloorLabel = "1",
            ZoneLabel = "A",
            PhysicalStatus = StorageUnitStatusConstants.Occupied,
            Facility = facility
        };

        var agreement = new RentalAgreement
        {
            Id = agreementId,
            AgreementNo = "AGR-001",
            CustomerId = customerId,
            FacilityId = 1,
            Facility = facility,
            Status = RentalAgreementStatusConstants.Active,
            CheckedInAt = DateTimeOffset.UtcNow
        };

        var unitAllocation = new UnitAllocation
        {
            Id = 1,
            AgreementId = agreementId,
            StorageUnitId = 1,
            AllocationKind = "rental",
            Status = AllocationStatusConstants.Active,
            StorageUnit = unit,
            Agreement = agreement
        };

        var inspection = new Inspection
        {
            Id = 1,
            FacilityId = 1,
            AgreementId = agreementId,
            InspectedBy = staff.UserId,
            InspectionType = "check_in",
            Status = "passed",
            OverallCondition = "clean",
            Summary = "Unit is in excellent condition.",
            InspectedAt = DateTimeOffset.UtcNow,
            InspectionItems =
            [
                new InspectionItem
                {
                    Id = 1,
                    InspectionId = 1,
                    ItemName = "Door Lock Mechanism",
                    Condition = "good",
                    Notes = "Working properly",
                    PhotoUrl = "https://storage.example.com/photos/lock.jpg",
                    ChargeAmount = 0m
                }
            ]
        };

        var handover = new HandoverRecord
        {
            Id = 1,
            AgreementId = agreementId,
            UnitAllocationId = unitAllocation.Id,
            InspectionId = inspection.Id,
            HandledBy = staff.UserId,
            HandoverType = HandoverTypeConstants.CheckIn,
            CustomerSignatureRef = "https://storage.example.com/signatures/cust1.png",
            StaffSignatureRef = "https://storage.example.com/signatures/staff1.png",
            CustomerSignedAt = DateTimeOffset.UtcNow,
            StaffSignedAt = DateTimeOffset.UtcNow,
            Notes = "Everything handed over smoothly.",
            Agreement = agreement,
            HandledByNavigation = staff,
            Inspection = inspection,
            UnitAllocation = unitAllocation
        };

        await dbContext.Facilities.AddAsync(facility);
        await dbContext.StorageUnits.AddAsync(unit);
        await dbContext.EmployeeProfiles.AddAsync(staff);
        await dbContext.RentalAgreements.AddAsync(agreement);
        await dbContext.UnitAllocations.AddAsync(unitAllocation);
        await dbContext.Inspections.AddAsync(inspection);
        await dbContext.HandoverRecords.AddAsync(handover);
        await dbContext.SaveChangesAsync();

        var service = CreateService(dbContext);

        var result = await service.GetHandoverRecordAsync(customerId, agreementId, CancellationToken.None);

        Assert.NotNull(result);
        Assert.Equal(HandoverTypeConstants.CheckIn, result.HandoverType);
        Assert.Equal("U-101", result.UnitCode);
        Assert.Equal("Small Dry Storage", result.UnitTypeName);
        Assert.Equal("Central Facility", result.FacilityName);
        Assert.Equal("123 Road", result.FacilityAddress);
        Assert.Equal("Nguyen Van Customer", result.CustomerName);
        Assert.Equal("handover@example.com", result.CustomerEmail);
        Assert.Equal("0900000001", result.CustomerPhone);
        Assert.Equal("EMP-01", result.StaffEmployeeCode);
        Assert.Equal(3m, result.AreaM2);
        Assert.Equal(7.5m, result.VolumeM3);
        Assert.Equal("Nguyen Van Staff", result.HandledByName);
        Assert.NotNull(result.Inspection);
        Assert.Single(result.Inspection.Items);
        Assert.Equal("Door Lock Mechanism", result.Inspection.Items[0].ItemName);
        Assert.Equal("https://storage.example.com/photos/lock.jpg", result.Inspection.Items[0].PhotoUrl);

        await Assert.ThrowsAsync<AppNotFoundException>(() => service.GetHandoverRecordAsync(customerId + 1, agreementId));

        // The report must follow its recorded allocation, even if another unit
        // becomes active later in the rental lifecycle.
        var otherUnit = new StorageUnit { Id = 2, FacilityId = 1, UnitType = unitType, UnitCode = "U-102", PhysicalStatus = "occupied" };
        dbContext.StorageUnits.Add(otherUnit);
        dbContext.UnitAllocations.Add(new UnitAllocation
        {
            Id = 2, AgreementId = agreementId, StorageUnit = otherUnit,
            AllocationKind = "rental", Status = AllocationStatusConstants.Active
        });
        await dbContext.SaveChangesAsync();
        Assert.Equal("U-101", (await service.GetHandoverRecordAsync(customerId, agreementId)).UnitCode);
    }

    [Theory]
    [InlineData("pending_payment", "open", 0, true)]
    [InlineData("pending_payment", "partially_paid", 1000, true)]
    [InlineData("paid", "paid", 8067, false)]
    [InlineData("cancelled", "voided", 0, false)]
    public async Task GetLatestTransferRequestAsync_ReportsServerPaymentStateAndQrContent(string status, string invoiceStatus, int paid, bool hasQr)
    {
        using var db = CreateInMemoryDbContext();
        var type = new UnitType { Id = 1, Code = "S", Name = "Small", IsActive = true };
        var unit = new StorageUnit { Id = 1, UnitType = type, UnitCode = "A-101", PhysicalStatus = "occupied" };
        var agreement = new RentalAgreement { Id = 1, CustomerId = 7, AgreementNo = "AGR-1", Status = "active" };
        db.RentalAgreements.Add(agreement);
        db.UnitTransferRequests.Add(new UnitTransferRequest
        {
            Id = 9, Agreement = agreement, FromUnit = unit, RequestedUnitType = type,
            RequestedBy = 7, RequestedFacilityId = 1, Reason = "Transfer", Status = status,
            TotalPaidAmount = 8067, CreatedAt = DateTimeOffset.UtcNow.AddMinutes(-1)
        });
        db.Invoices.Add(new Invoice
        {
            Id = 49333, InvoiceNo = "INV-TRF-9", CustomerId = 7, AgreementId = 1,
            BillingPeriod = "TRANSFER:9", Currency = "VND", Status = invoiceStatus, TotalAmount = 8067, PaidAmount = paid
        });
        await db.SaveChangesAsync();
        var result = await CreateService(db).GetLatestTransferRequestAsync(7, 1);
        Assert.NotNull(result);
        Assert.Equal(status, result.Status);
        Assert.Equal(paid, result.PaidAmount);
        Assert.Equal("DH49333", result.PaymentContent);
        Assert.Equal(hasQr, result.PaymentQrUrl != null);
        if (hasQr)
        {
            Assert.Contains("des=DH49333", result.PaymentQrUrl);
            Assert.Contains($"amount={8067 - paid}", result.PaymentQrUrl);
            Assert.DoesNotContain("memo=", result.PaymentQrUrl);
        }
        await Assert.ThrowsAsync<AppNotFoundException>(() => CreateService(db).GetLatestTransferRequestAsync(8, 1));
    }

    [Fact]
    public async Task GetHandoverRecordAsync_MissingRecord_DoesNotInventInspectionOrSignatures()
    {
        using var db = CreateInMemoryDbContext();
        var facility = new Facility { Id = 1, Code = "F1", Name = "Facility", AddressLine = "123 Road", City = "HCM", Timezone = "Asia/Ho_Chi_Minh", Status = "active" };
        var staff = new EmployeeProfile { UserId = 501, EmployeeCode = "EMP-01", FullName = "Staff", EmploymentStatus = "active" };
        var agreement = new RentalAgreement { Id = 301, CustomerId = 1001, AgreementNo = "AGR-301", Facility = facility, Status = "active", CheckedInAt = DateTimeOffset.UtcNow };
        var unit = new StorageUnit { Id = 1, Facility = facility, UnitCode = "A-101", PhysicalStatus = "occupied" };
        db.RentalAgreements.Add(agreement);
        db.UnitAllocations.Add(new UnitAllocation { Agreement = agreement, StorageUnit = unit, AllocationKind = "rental", Status = "active" });
        db.StaffFacilityAssignments.Add(new StaffFacilityAssignment
        {
            Employee = staff, Facility = facility, AssignmentRole = "staff", StartsAt = DateTimeOffset.UtcNow.AddDays(-1)
        });
        await db.SaveChangesAsync();

        await Assert.ThrowsAsync<AppNotFoundException>(() => CreateService(db).GetHandoverRecordAsync(1001, 301));
        Assert.Empty(await db.HandoverRecords.ToListAsync());
        Assert.Empty(await db.Inspections.ToListAsync());
        Assert.Empty(await db.InspectionItems.ToListAsync());
    }

    [Fact]
    public async Task UnlockUnitAsync_ShouldSucceed_WhenPinIsValidAndUnitCheckedIn()
    {
        using var dbContext = CreateInMemoryDbContext();
        long customerId = 1001;
        long agreementId = 301;
        string correctPin = "938210";

        var facility = new Facility
        {
            Id = 1,
            Name = "Cau Giay Storage Facility",
            Code = "FAC-CG",
            AddressLine = "123 Cau Giay",
            Timezone = "Asia/Ho_Chi_Minh",
            City = "Hanoi",
            Status = "active",
            OpeningTime = new TimeOnly(0, 0),
            ClosingTime = new TimeOnly(23, 59)
        };

        var unit = new StorageUnit
        {
            Id = 1,
            FacilityId = 1,
            UnitCode = "CG-A101",
            PhysicalStatus = StorageUnitStatusConstants.Occupied
        };

        var agreement = new RentalAgreement
        {
            Id = agreementId,
            AgreementNo = "AGR-301",
            CustomerId = customerId,
            FacilityId = 1,
            Status = RentalAgreementStatusConstants.Active,
            CheckedInAt = DateTimeOffset.UtcNow.AddDays(-2),
            Facility = facility
        };

        var unitAllocation = new UnitAllocation
        {
            Id = 1,
            AgreementId = agreementId,
            StorageUnitId = 1,
            AllocationKind = "rental",
            Status = AllocationStatusConstants.Active,
            StorageUnit = unit
        };

        var credential = new AccessCredential
        {
            Id = 1,
            AgreementId = agreementId,
            CredentialType = CredentialTypeConstants.Pin,
            SecretDigest = BCrypt.Net.BCrypt.HashPassword(correctPin),
            DisplayHint = correctPin,
            Status = CredentialStatusConstants.Active,
            IssuedAt = DateTimeOffset.UtcNow,
            CreatedAt = DateTimeOffset.UtcNow
        };

        await dbContext.Facilities.AddAsync(facility);
        await dbContext.StorageUnits.AddAsync(unit);
        await dbContext.RentalAgreements.AddAsync(agreement);
        await dbContext.UnitAllocations.AddAsync(unitAllocation);
        await dbContext.AccessCredentials.AddAsync(credential);
        await dbContext.SaveChangesAsync();

        var service = CreateService(dbContext);

        var request = new UnlockStorageUnitRequest { Pin = correctPin };
        var result = await service.UnlockUnitAsync(customerId, agreementId, request, CancellationToken.None);

        Assert.NotNull(result);
        Assert.True(result.Success);
        Assert.Equal("CG-A101", result.UnitCode);
        Assert.Equal("Cau Giay Storage Facility", result.FacilityName);
        Assert.Equal(30, result.RelockAfterSeconds);
    }

    [Fact]
    public async Task UnlockUnitAsync_ShouldThrowValidationException_WhenPinIsIncorrect()
    {
        using var dbContext = CreateInMemoryDbContext();
        long customerId = 1001;
        long agreementId = 302;
        string correctPin = "938210";

        var facility = new Facility
        {
            Id = 1,
            Name = "Cau Giay Storage Facility",
            Code = "FAC-CG",
            AddressLine = "123 Cau Giay",
            Timezone = "Asia/Ho_Chi_Minh",
            City = "Hanoi",
            Status = "active",
            OpeningTime = new TimeOnly(0, 0),
            ClosingTime = new TimeOnly(23, 59)
        };

        var unit = new StorageUnit
        {
            Id = 1,
            FacilityId = 1,
            UnitCode = "CG-A102",
            PhysicalStatus = StorageUnitStatusConstants.Occupied
        };

        var agreement = new RentalAgreement
        {
            Id = agreementId,
            AgreementNo = "AGR-302",
            CustomerId = customerId,
            FacilityId = 1,
            Status = RentalAgreementStatusConstants.Active,
            CheckedInAt = DateTimeOffset.UtcNow.AddDays(-2),
            Facility = facility
        };

        var unitAllocation = new UnitAllocation
        {
            Id = 1,
            AgreementId = agreementId,
            StorageUnitId = 1,
            AllocationKind = "rental",
            Status = AllocationStatusConstants.Active,
            StorageUnit = unit
        };

        var credential = new AccessCredential
        {
            Id = 1,
            AgreementId = agreementId,
            CredentialType = CredentialTypeConstants.Pin,
            SecretDigest = BCrypt.Net.BCrypt.HashPassword(correctPin),
            DisplayHint = correctPin,
            Status = CredentialStatusConstants.Active,
            IssuedAt = DateTimeOffset.UtcNow,
            CreatedAt = DateTimeOffset.UtcNow
        };

        await dbContext.Facilities.AddAsync(facility);
        await dbContext.StorageUnits.AddAsync(unit);
        await dbContext.RentalAgreements.AddAsync(agreement);
        await dbContext.UnitAllocations.AddAsync(unitAllocation);
        await dbContext.AccessCredentials.AddAsync(credential);
        await dbContext.SaveChangesAsync();

        var service = CreateService(dbContext);

        var request = new UnlockStorageUnitRequest { Pin = "111222" };
        var ex = await Assert.ThrowsAsync<AppValidationException>(
            () => service.UnlockUnitAsync(customerId, agreementId, request, CancellationToken.None));

        Assert.Equal(RentalErrors.IncorrectPin.Code, ex.Error.Code);
    }

    [Fact]
    public async Task GetTransferPreviewAsync_CrossFacilityAndLargerUnit_CalculatesPriceDiffAndCleaningFee()
    {
        using var dbContext = CreateInMemoryDbContext();
        long customerId = 1001;
        long agreementId = 501;

        var facility1 = new Facility { Id = 1, Name = "Facility A", Status = "active", Code = "FA", AddressLine = "123 St", City = "HCM", Timezone = "Asia/Ho_Chi_Minh" };
        var facility2 = new Facility { Id = 2, Name = "Facility B", Status = "active", Code = "FB", AddressLine = "456 St", City = "HN", Timezone = "Asia/Ho_Chi_Minh" };

        var unitTypeSmall = new UnitType { Id = 10, Code = "SM", Name = "Small Locker 1m2" };
        var unitTypeLarge = new UnitType { Id = 20, Code = "LG", Name = "Large Unit 10m2" };

        var currentUnit = new StorageUnit { Id = 101, FacilityId = 1, UnitTypeId = 10, UnitCode = "A-101", PhysicalStatus = "occupied" };
        var targetUnit = new StorageUnit { Id = 201, FacilityId = 2, UnitTypeId = 20, UnitCode = "B-201", PhysicalStatus = "available" };

        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var agreement = new RentalAgreement
        {
            Id = agreementId,
            AgreementNo = "AGR-TRF-01",
            CustomerId = customerId,
            FacilityId = 1,
            Status = RentalAgreementStatusConstants.Active,
            StartDate = today.AddDays(-10),
            EndDate = today.AddDays(20),
            MonthlyRateSnapshot = 1000m,
            DepositBalance = 1000m,
            Facility = facility1
        };

        var unitAllocation = new UnitAllocation
        {
            Id = 1,
            AgreementId = agreementId,
            StorageUnitId = 101,
            AllocationKind = "rental",
            Status = AllocationStatusConstants.Active,
            StorageUnit = currentUnit
        };

        var targetRate = new FacilityRate
        {
            Id = 1,
            FacilityId = 2,
            UnitTypeId = 20,
            MonthlyRate = 4000m,
            DepositAmount = 4000m,
            ValidFrom = today.AddDays(-30)
        };

        await dbContext.Facilities.AddRangeAsync(facility1, facility2);
        await dbContext.UnitTypes.AddRangeAsync(unitTypeSmall, unitTypeLarge);
        await dbContext.StorageUnits.AddRangeAsync(currentUnit, targetUnit);
        await dbContext.RentalAgreements.AddAsync(agreement);
        await dbContext.UnitAllocations.AddAsync(unitAllocation);
        await dbContext.FacilityRates.AddAsync(targetRate);
        await dbContext.SaveChangesAsync();

        var service = CreateService(dbContext, rentalSettings: new RentalSettings { CrossFacilityCleaningFee = 50000m, MaxTransfersPerAgreement = 2 });

        var preview = await service.GetTransferPreviewAsync(
            customerId, agreementId, requestedFacilityId: 2, requestedUnitTypeId: 20, moveOutDate: today, CancellationToken.None);

        Assert.NotNull(preview);
        Assert.True(preview.CanTransfer);
        Assert.True(preview.IsCrossFacility);
        Assert.Equal(50000m, preview.CleaningFee);
        Assert.Equal(3000m, preview.DiffDepositAmount);
        Assert.True(preview.DiffRentAmount > 0);
        Assert.Equal(0, preview.TransferCount);
        Assert.Equal(2, preview.MaxTransfers);
    }

    [Fact]
    public async Task RequestUnitTransferAsync_ExceedsMaxTransferLimit_ThrowsConflictException()
    {
        using var dbContext = CreateInMemoryDbContext();
        long customerId = 1001;
        long agreementId = 502;

        var facility = new Facility { Id = 1, Name = "Facility A", Status = "active", Code = "FA", AddressLine = "123 St", City = "HCM", Timezone = "Asia/Ho_Chi_Minh" };
        var unitType = new UnitType { Id = 10, Code = "SM", Name = "Small Locker" };
        var unit = new StorageUnit { Id = 101, FacilityId = 1, UnitTypeId = 10, UnitCode = "A-101", PhysicalStatus = "occupied" };

        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var agreement = new RentalAgreement
        {
            Id = agreementId,
            AgreementNo = "AGR-TRF-02",
            CustomerId = customerId,
            FacilityId = 1,
            Status = RentalAgreementStatusConstants.Active,
            StartDate = today.AddDays(-10),
            EndDate = today.AddDays(20),
            MonthlyRateSnapshot = 1000m,
            DepositBalance = 1000m,
            Facility = facility
        };

        var unitAllocation = new UnitAllocation
        {
            Id = 1,
            AgreementId = agreementId,
            StorageUnitId = 101,
            AllocationKind = "rental",
            Status = AllocationStatusConstants.Active,
            StorageUnit = unit
        };

        var tr1 = new UnitTransferRequest
        {
            Id = 1,
            AgreementId = agreementId,
            FromUnitId = 101,
            RequestedUnitTypeId = 10,
            RequestedFacilityId = 1,
            Status = TransferRequestStatusConstants.Completed,
            CompletedAt = DateTimeOffset.UtcNow.AddDays(-5),
            RequestedBy = customerId,
            Reason = "First move"
        };
        var tr2 = new UnitTransferRequest
        {
            Id = 2,
            AgreementId = agreementId,
            FromUnitId = 101,
            RequestedUnitTypeId = 10,
            RequestedFacilityId = 1,
            Status = TransferRequestStatusConstants.Completed,
            CompletedAt = DateTimeOffset.UtcNow.AddDays(-2),
            RequestedBy = customerId,
            Reason = "Second move"
        };

        await dbContext.Facilities.AddAsync(facility);
        await dbContext.UnitTypes.AddAsync(unitType);
        await dbContext.StorageUnits.AddAsync(unit);
        await dbContext.RentalAgreements.AddAsync(agreement);
        await dbContext.UnitAllocations.AddAsync(unitAllocation);
        await dbContext.UnitTransferRequests.AddRangeAsync(tr1, tr2);
        await dbContext.SaveChangesAsync();

        var service = CreateService(dbContext, rentalSettings: new RentalSettings { MaxTransfersPerAgreement = 2 });

        var request = new CreateTransferRequest(
            RequestedUnitTypeId: 10,
            RequestedFacilityId: 1,
            MoveOutDate: today,
            MoveInDate: today,
            Reason: "Third attempt"
        );

        var ex = await Assert.ThrowsAsync<AppConflictException>(
            () => service.RequestUnitTransferAsync(customerId, agreementId, request, CancellationToken.None));

        Assert.Equal(RentalErrors.TransferLimitReached.Code, ex.Error.Code);
    }

    [Fact]
    public async Task UnlockUnitAsync_ShouldSucceed_WhenSecretDigestIsNull_AndDisplayHintIsEncrypted()
    {
        using var dbContext = CreateInMemoryDbContext();
        long customerId = 1001;
        long agreementId = 302;
        string correctPin = "654321";

        var facility = new Facility
        {
            Id = 2,
            Name = "Cau Giay Storage Facility 2",
            Code = "FAC-CG2",
            AddressLine = "123 Cau Giay",
            Timezone = "Asia/Ho_Chi_Minh",
            City = "Hanoi",
            Status = "active",
            OpeningTime = new TimeOnly(0, 0),
            ClosingTime = new TimeOnly(23, 59)
        };

        var unit = new StorageUnit
        {
            Id = 2,
            FacilityId = 2,
            UnitCode = "CG-B202",
            PhysicalStatus = StorageUnitStatusConstants.Occupied
        };

        var agreement = new RentalAgreement
        {
            Id = agreementId,
            AgreementNo = "AGR-302",
            CustomerId = customerId,
            FacilityId = 2,
            Status = RentalAgreementStatusConstants.Active,
            CheckedInAt = DateTimeOffset.UtcNow.AddDays(-2),
            Facility = facility
        };

        var unitAllocation = new UnitAllocation
        {
            Id = 2,
            AgreementId = agreementId,
            StorageUnitId = 2,
            AllocationKind = "rental",
            Status = AllocationStatusConstants.Active,
            StorageUnit = unit
        };

        var credential = new AccessCredential
        {
            Id = 2,
            AgreementId = agreementId,
            CredentialType = CredentialTypeConstants.Pin,
            SecretDigest = null,
            DisplayHint = PinProtectionHelper.Encrypt(correctPin),
            Status = CredentialStatusConstants.Active,
            IssuedAt = DateTimeOffset.UtcNow,
            CreatedAt = DateTimeOffset.UtcNow
        };

        await dbContext.Facilities.AddAsync(facility);
        await dbContext.StorageUnits.AddAsync(unit);
        await dbContext.RentalAgreements.AddAsync(agreement);
        await dbContext.UnitAllocations.AddAsync(unitAllocation);
        await dbContext.AccessCredentials.AddAsync(credential);
        await dbContext.SaveChangesAsync();

        var service = CreateService(dbContext);

        var request = new UnlockStorageUnitRequest { Pin = correctPin };
        var result = await service.UnlockUnitAsync(customerId, agreementId, request, CancellationToken.None);

        Assert.NotNull(result);
        Assert.True(result.Success);
        Assert.Equal("CG-B202", result.UnitCode);
    }

    [Theory]
    [InlineData(1, false)]
    [InlineData(2, true)]
    [InlineData(7, true)]
    [InlineData(8, false)]
    public async Task MoveOutDateMustFallWithinAgreement(int offset, bool allowed)
    {
        using var db = CreateInMemoryDbContext();
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var agreement = new RentalAgreement
        {
            Id = 303, AgreementNo = "AGR-303", CustomerId = 1001, FacilityId = 1,
            Status = RentalAgreementStatusConstants.Active,
            StartDate = today.AddDays(2), EndDate = today.AddDays(7)
        };
        db.RentalAgreements.Add(agreement);
        await db.SaveChangesAsync();
        var request = new RequestMoveOutRequest(today.AddDays(offset), null, "VCB", "123456789", "TEST");
        var service = CreateService(db);
        if (allowed)
        {
            await service.RequestMoveOutAsync(1001, 303, request, CancellationToken.None);
            Assert.Single(db.MoveOutRequests);
        }
        else
        {
            var ex = await Assert.ThrowsAsync<AppValidationException>(() =>
                service.RequestMoveOutAsync(1001, 303, request, CancellationToken.None));
            Assert.Equal(RentalErrors.MoveOutOutsideContract.Code, ex.Error.Code);
            Assert.Empty(db.MoveOutRequests);
        }
    }

    [Fact]
    public async Task RequestMoveOutAsync_ShouldCapReasonTo250Chars_WhenBankDetailsAndReasonAreLong()
    {
        using var dbContext = CreateInMemoryDbContext();
        long customerId = 1001;
        long agreementId = 303;

        var agreement = new RentalAgreement
        {
            Id = agreementId,
            AgreementNo = "AGR-303",
            CustomerId = customerId,
            FacilityId = 1,
            Status = RentalAgreementStatusConstants.Active,
            StartDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(-10)),
            EndDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(20)),
            MonthlyRateSnapshot = 1000000,
            DepositSnapshot = 1000000,
            DepositBalance = 1000000,
            CreatedAt = DateTimeOffset.UtcNow,
            UpdatedAt = DateTimeOffset.UtcNow
        };

        await dbContext.RentalAgreements.AddAsync(agreement);
        await dbContext.SaveChangesAsync();

        var service = CreateService(dbContext);

        var longReason = new string('A', 200);
        var longBank = "Ngan Hang Thuong Mai Co Phan Ngoai Thuong Viet Nam Vietcombank";
        var request = new RequestMoveOutRequest(
            RequestedMoveOutDate: DateOnly.FromDateTime(DateTime.UtcNow.AddDays(5)),
            Reason: longReason,
            BankName: longBank,
            BankAccountNumber: "9999888877776666",
            BankAccountHolder: "NGUYEN VAN LONG NAME HOLDER FOR TESTING PURPOSE"
        );

        var result = await service.RequestMoveOutAsync(customerId, agreementId, request, CancellationToken.None);

        Assert.NotNull(result);
        var savedMoveOut = await dbContext.MoveOutRequests.FirstOrDefaultAsync(m => m.AgreementId == agreementId);
        Assert.NotNull(savedMoveOut);
        Assert.NotNull(savedMoveOut.Reason);
        Assert.True(savedMoveOut.Reason.Length <= 250, $"Reason length was {savedMoveOut.Reason.Length}, expected <= 250");
    }

    [Fact]
    public async Task CancelInvoiceAsync_WhenInvoiceIsForReservation_ShouldCancelReservationAndReleaseStorageUnit()
    {
        using var dbContext = CreateInMemoryDbContext();
        long customerId = 2001;
        long facilityId = 1;

        var facility = new Facility
        {
            Id = facilityId,
            Name = "Cau Giay Storage Facility",
            Code = "FAC-CG",
            AddressLine = "123 Cau Giay",
            Timezone = "Asia/Ho_Chi_Minh",
            City = "Hanoi",
            Status = "active",
            OpeningTime = new TimeOnly(0, 0),
            ClosingTime = new TimeOnly(23, 59)
        };

        var unit = new StorageUnit
        {
            Id = 88,
            FacilityId = facilityId,
            UnitCode = "CG-A88",
            PhysicalStatus = StorageUnitStatusConstants.Reserved
        };

        var reservation = new Reservation
        {
            Id = 501,
            CustomerId = customerId,
            FacilityId = facilityId,
            UnitTypeId = 1,
            ReservationCode = "RSV-TEST-501",
            Status = ReservationStatusConstants.Pending,
            StartDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(1)),
            EndDate = DateOnly.FromDateTime(DateTime.UtcNow.AddMonths(1)),
            MonthlyRateSnapshot = 1000000,
            DepositSnapshot = 1000000,
            CreatedAt = DateTimeOffset.UtcNow,
            UpdatedAt = DateTimeOffset.UtcNow
        };

        var allocation = new UnitAllocation
        {
            Id = 501,
            ReservationId = reservation.Id,
            StorageUnitId = unit.Id,
            AllocationKind = AllocationKindConstants.Reservation,
            Status = AllocationStatusConstants.Active,
            CreatedAt = DateTimeOffset.UtcNow,
            StorageUnit = unit
        };

        var invoice = new Invoice
        {
            Id = 901,
            InvoiceNo = "INV-TEST-901",
            CustomerId = customerId,
            ReservationId = reservation.Id,
            TotalAmount = 2000000,
            PaidAmount = 0,
            Status = InvoiceStatusConstants.Open,
            IssueDate = DateOnly.FromDateTime(DateTime.UtcNow),
            DueDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(1)),
            Currency = "VND",
            CreatedAt = DateTimeOffset.UtcNow,
            UpdatedAt = DateTimeOffset.UtcNow,
            Reservation = reservation
        };

        await dbContext.Facilities.AddAsync(facility);
        await dbContext.StorageUnits.AddAsync(unit);
        await dbContext.Reservations.AddAsync(reservation);
        await dbContext.UnitAllocations.AddAsync(allocation);
        await dbContext.Invoices.AddAsync(invoice);
        await dbContext.SaveChangesAsync();

        var service = CreateService(dbContext);

        // Act: Customer cancels the reservation invoice
        var result = await service.CancelInvoiceAsync(customerId, invoice.Id);

        // Assert
        Assert.True(result);
        Assert.Equal(InvoiceStatusConstants.Voided, invoice.Status);
        Assert.Equal(ReservationStatusConstants.Cancelled, reservation.Status);
        Assert.Equal(AllocationStatusConstants.Cancelled, allocation.Status);
        Assert.Equal(StorageUnitStatusConstants.Available, unit.PhysicalStatus);
    }

    [Fact]
    public async Task RequestMoveOutAsync_ShouldPreserveVietnameseUtf8Characters_WithoutUnicodeEscaping()
    {
        using var dbContext = CreateInMemoryDbContext();
        long customerId = 1002;
        long agreementId = 304;

        var agreement = new RentalAgreement
        {
            Id = agreementId,
            AgreementNo = "AGR-304",
            CustomerId = customerId,
            FacilityId = 1,
            Status = RentalAgreementStatusConstants.Active,
            StartDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(-10)),
            EndDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(20)),
            MonthlyRateSnapshot = 1000000,
            DepositSnapshot = 1000000,
            DepositBalance = 1000000,
            CreatedAt = DateTimeOffset.UtcNow,
            UpdatedAt = DateTimeOffset.UtcNow
        };

        await dbContext.RentalAgreements.AddAsync(agreement);
        await dbContext.SaveChangesAsync();

        var service = CreateService(dbContext);

        var vietnameseBank = "Ngân hàng Thương mại Cổ phần Ngoại thương Việt Nam";
        var vietnameseHolder = "NGUYỄN VĂN ĐỨC";
        var vietnameseReason = "Hết hạn hợp đồng và chuyển văn phòng về cơ sở mới";

        var request = new RequestMoveOutRequest(
            RequestedMoveOutDate: DateOnly.FromDateTime(DateTime.UtcNow.AddDays(5)),
            Reason: vietnameseReason,
            BankName: vietnameseBank,
            BankAccountNumber: "01234567890123",
            BankAccountHolder: vietnameseHolder
        );

        var result = await service.RequestMoveOutAsync(customerId, agreementId, request, CancellationToken.None);

        Assert.NotNull(result);
        var savedMoveOut = await dbContext.MoveOutRequests.FirstOrDefaultAsync(m => m.AgreementId == agreementId);
        Assert.NotNull(savedMoveOut);
        Assert.NotNull(savedMoveOut.Reason);
        Assert.True(savedMoveOut.Reason.Length <= 250, $"Reason length was {savedMoveOut.Reason.Length}, expected <= 250");
        Assert.DoesNotContain("\\u", savedMoveOut.Reason);
        Assert.Contains(vietnameseHolder, savedMoveOut.Reason);
        Assert.Contains(vietnameseBank, savedMoveOut.Reason);
    }

    // #72: a 1-month agreement (100,000/month, deposit 100,000) moved out on its start date showed
    // an estimate of 203,333 (deposit + 31/30 of the monthly rent). BR-FIN-02: refund = deposit - unpaid - charges.
    [Theory]
    [InlineData(0, 100_000)]       // nothing unpaid -> full deposit
    [InlineData(30_000, 70_000)]   // open invoice is deducted
    [InlineData(250_000, 0)]       // debt larger than deposit -> never negative
    public async Task GetRefundPreviewAsync_EarlyMoveOut_NeverRefundsMoreThanDepositMinusDebt(decimal unpaid, decimal expectedNet)
    {
        using var dbContext = CreateInMemoryDbContext();
        const long customerId = 2001;
        var start = new DateOnly(2026, 12, 8);
        dbContext.Facilities.Add(new Facility
        {
            Id = 1, Code = "HCM-TD", Name = "Thu Duc", AddressLine = "01 Vo Van Ngan", City = "HCM",
            Timezone = "Asia/Ho_Chi_Minh", Status = "active"
        });
        dbContext.RentalAgreements.Add(new RentalAgreement
        {
            Id = 1, AgreementNo = "AGR-72", CustomerId = customerId, FacilityId = 1,
            StartDate = start, EndDate = start.AddMonths(1),
            Status = RentalAgreementStatusConstants.Active,
            MonthlyRateSnapshot = 100_000m, DepositSnapshot = 100_000m, DepositBalance = 100_000m
        });
        if (unpaid > 0)
        {
            dbContext.Invoices.Add(new Invoice
            {
                Id = 1, InvoiceNo = "INV-72", CustomerId = customerId, AgreementId = 1, BillingPeriod = "2026-12",
                IssueDate = start, DueDate = start, Currency = "VND",
                SubtotalAmount = unpaid, TotalAmount = unpaid, PaidAmount = 0m, Status = InvoiceStatusConstants.Open
            });
        }
        await dbContext.SaveChangesAsync();

        var preview = await CreateService(dbContext).GetRefundPreviewAsync(customerId, 1, start);

        Assert.Equal(0m, preview.EstimatedUnusedRentRefund);
        Assert.Equal(0m, preview.EarlyTerminationFee);
        Assert.Equal(unpaid, preview.UnpaidDebt);
        Assert.Equal(expectedNet, preview.EstimatedNetRefund);
    }

    // #24 + #134: the refund created when a partly paid hold expires has no agreement. The customer must see it
    // and send bank details, and the manager of the reservation's facility must see it and pay it out.
    [Fact]
    public async Task ExpiredHoldRefund_IsListedForManagerAndCustomer_AndCanBePaidOut()
    {
        using var db = CreateInMemoryDbContext();
        var now = DateTimeOffset.UtcNow;
        var today = DateOnly.FromDateTime(now.UtcDateTime);
        db.Users.Add(new User { Id = 801, Email = "expired.hold@example.test", PasswordHash = "h", Status = "active" });
        db.CustomerProfiles.Add(new CustomerProfile { UserId = 801, FullName = "Expired Hold Customer" });
        db.Facilities.AddRange(
            new Facility { Id = 801, Code = "HCM-TD", Name = "Thu Duc", AddressLine = "1", City = "HCM", Timezone = "Asia/Ho_Chi_Minh", Status = "active" },
            new Facility { Id = 802, Code = "HN-CG", Name = "Cau Giay", AddressLine = "2", City = "HN", Timezone = "Asia/Ho_Chi_Minh", Status = "active" });
        db.UnitTypes.Add(new UnitType { Id = 801, Name = "S", Code = "S", IsActive = true });
        db.Reservations.Add(new Reservation { Id = 801, CustomerId = 801, FacilityId = 801, UnitTypeId = 801, FacilityRateId = 1, ReservationCode = "RSV-EXP-801", StartDate = today, EndDate = today.AddMonths(1), Status = ReservationStatusConstants.AwaitingDeposit, HoldUntil = now.AddMinutes(-30) });
        db.Invoices.Add(new Invoice { Id = 801, CustomerId = 801, ReservationId = 801, InvoiceNo = "INV-EXP-801", IssueDate = today, DueDate = today, Currency = "VND", TotalAmount = 5000m, PaidAmount = 2000m, Status = InvoiceStatusConstants.PartiallyPaid });
        db.Payments.Add(new Payment { Id = 801, TargetInvoiceId = 801, CustomerId = 801, Provider = PaymentConstants.ProviderSePay, Method = "bank_transfer", IdempotencyKey = "PAY-EXP-801", Amount = 2000m, Currency = "VND", Status = PaymentConstants.StatusSucceeded, Metadata = "{}", PaidAt = now.AddMinutes(-40) });
        await db.SaveChangesAsync();

        await new ReservationHoldExpiryService(db).ReleaseExpiredHoldsAsync(respectGracePeriod: false);
        var refund = Assert.Single(await db.Refunds.ToListAsync());
        Assert.Null(refund.AgreementId);
        Assert.Equal(801L, refund.RequestedBy);

        var manager = new FacilityManagerService(db, NullLogger<FacilityManagerService>.Instance);
        var listed = Assert.Single((await manager.GetFacilityRefundsAsync(801, null, 1, 50, 1, true)).Items);
        Assert.Equal(refund.Id, listed.RefundId);
        Assert.Equal("Expired Hold Customer", listed.CustomerName);
        Assert.Equal("Thu Duc", listed.FacilityName);
        Assert.Single(await manager.GetRefundApprovalsAsync(801, 1, true));
        Assert.Empty((await manager.GetFacilityRefundsAsync(802, null, 1, 50, 1, true)).Items);

        var rentals = CreateService(db);
        var pending = Assert.Single(await rentals.GetPendingBankInfoRefundsAsync(801, default, true));
        Assert.Equal(refund.Id, pending.RefundId);
        await rentals.SubmitRefundBankInfoAsync(801, refund.Id, new CustomerSubmitRefundBankInfoRequest
        {
            BankName = "Test Bank",
            BankAccountNumber = "0000111122",
            BankAccountHolder = "EXPIRED HOLD CUSTOMER"
        });

        var result = await manager.ProcessRefundPayoutAsync(refund.Id, new ManagerProcessRefundPayoutRequest { TransactionReference = "FT-TEST-801" }, 1, true);
        Assert.NotNull(result);
        var paid = await db.Refunds.FindAsync(refund.Id);
        Assert.Equal(RefundStatusConstants.Completed, paid!.Status);
        Assert.Contains(db.Notifications, n => n.UserId == 801 && n.TemplateCode == "REFUND_PAYOUT_COMPLETED");
    }

    [Fact]
    public async Task RequestUnitTransferAsync_SameTierZeroFeeWithFutureAgreementStart_ClampsAllocationStartDate()
    {
        using var db = CreateInMemoryDbContext();
        var today = BusinessDate.Today();
        var futureStart = today.AddDays(1);
        var futureEnd = futureStart.AddMonths(3);

        var facility = new Facility
        {
            Id = 1, Code = "F1", Name = "Facility 1", AddressLine = "123 Road", City = "HCM",
            Timezone = "Asia/Ho_Chi_Minh", Status = "active"
        };
        var unitType = new UnitType { Id = 1, Code = "S", Name = "Small", IsActive = true };
        var fromUnit = new StorageUnit
        {
            Id = 10, Facility = facility, FacilityId = 1, UnitType = unitType, UnitTypeId = 1,
            UnitCode = "A-101", PhysicalStatus = StorageUnitStatusConstants.Occupied, IsListed = true
        };
        var toUnit = new StorageUnit
        {
            Id = 11, Facility = facility, FacilityId = 1, UnitType = unitType, UnitTypeId = 1,
            UnitCode = "A-102", PhysicalStatus = StorageUnitStatusConstants.Available, IsListed = true
        };
        var rate = new FacilityRate
        {
            Id = 1, FacilityId = 1, UnitTypeId = 1, MonthlyRate = 100000,
            ValidFrom = today.AddDays(-10), ValidTo = null
        };
        var agreement = new RentalAgreement
        {
            Id = 2, AgreementNo = "AGR-2", CustomerId = 7, Facility = facility, FacilityId = 1,
            StartDate = futureStart, EndDate = futureEnd,
            Status = RentalAgreementStatusConstants.Active, MonthlyRateSnapshot = 100000, DepositSnapshot = 100000
        };
        var oldAlloc = new UnitAllocation
        {
            Id = 1, Agreement = agreement, AgreementId = 2, StorageUnit = fromUnit, StorageUnitId = 10,
            AllocationKind = AllocationKindConstants.Rental,
            AllocationStartDate = futureStart, AllocationEndDate = futureEnd,
            Status = AllocationStatusConstants.Active, CreatedAt = DateTimeOffset.UtcNow
        };
        db.AddRange(facility, unitType, fromUnit, toUnit, rate, agreement, oldAlloc);
        await db.SaveChangesAsync();

        var result = await CreateService(db).RequestUnitTransferAsync(
            7, 2, new CreateTransferRequest(1, 1, today, today, "Same tier switch"));

        Assert.Equal(TransferRequestStatusConstants.Completed, result.Status);
        var newAlloc = Assert.Single(await db.UnitAllocations
            .Where(a => a.AgreementId == 2 && a.Status == AllocationStatusConstants.Active)
            .ToListAsync());
        Assert.Equal(11, newAlloc.StorageUnitId);
        Assert.Equal(futureStart, newAlloc.AllocationStartDate);
        Assert.Equal(futureEnd, newAlloc.AllocationEndDate);
    }
}
