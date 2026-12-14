using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using SelfStorageSystem.Application.Settings;
using SelfStorageSystem.Contracts.Customer.Facilities;
using SelfStorageSystem.Contracts.Customer.Reservations;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Domain.Errors;
using SelfStorageSystem.Domain.Exceptions;
using SelfStorageSystem.Infrastructure.Persistence;
using SelfStorageSystem.Infrastructure.Services;
using Xunit;

namespace SelfStorageSystem.Tests;

public class CustomerLocationMapAndInvoicePeriodTests
{
    private static SelfStorageDbContext CreateDb()
    {
        var options = new DbContextOptionsBuilder<SelfStorageDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning))
            .Options;
        return new SelfStorageDbContext(options);
    }

    private static CustomerRentalService CreateRentalService(SelfStorageDbContext db)
    {
        var jwt = Options.Create(new JwtSettings
        {
            Secret = "SuperSecretKeyForTestingPurposesMustBeLongEnough123456!",
            Issuer = "SelfStorageSystem",
            Audience = "SelfStorageSystemClient",
            AccessTokenMinutes = 60
        });
        return new CustomerRentalService(
            db,
            new MemoryCache(new MemoryCacheOptions()),
            jwt,
            NullLogger<CustomerRentalService>.Instance,
            Options.Create(new RentalSettings()));
    }

    [Fact]
    public async Task CreateReservation_MultiMonth_InvoiceRentLineDescribesFirstMonthOnlyAndMatchesQuote()
    {
        using var db = CreateDb();
        var now = DateTimeOffset.UtcNow;
        var startDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(3));

        var facility = new Facility
        {
            Id = 1,
            Code = "FAC-1",
            Name = "Gobox 1",
            AddressLine = "01 Vo Van Ngan",
            City = "Ho Chi Minh City",
            Timezone = "Asia/Ho_Chi_Minh",
            Status = FacilityStatusConstants.Active,
            CreatedAt = now,
            UpdatedAt = now
        };
        var unitType = new UnitType
        {
            Id = 10,
            Code = "STD-S",
            Name = "Small Standard",
            LengthM = 2m,
            WidthM = 2m,
            HeightM = 2.5m,
            IsActive = true,
            CreatedAt = now,
            UpdatedAt = now
        };
        var rate = new FacilityRate
        {
            Id = 100,
            FacilityId = 1,
            UnitTypeId = 10,
            MonthlyRate = 1_000_000m,
            DepositAmount = 1_000_000m,
            BookingFee = 50_000m,
            ValidFrom = startDate.AddDays(-10),
            CreatedAt = now
        };
        var vatRule = new FeeRule
        {
            Id = 200,
            FacilityId = 1,
            Code = "VAT-10",
            FeeType = FeeRuleTypeConstants.VatTax,
            CalculationMethod = "percentage",
            RatePercent = 10m,
            Conditions = "{}",
            ValidFrom = startDate.AddDays(-10),
            IsActive = true,
            CreatedAt = now
        };
        var promo = new Promotion
        {
            Id = 300,
            Code = "SAVE100",
            Name = "Save 100k",
            DiscountType = PromotionDiscountTypeConstants.Fixed,
            DiscountValue = 100_000m,
            ValidFrom = now.AddDays(-1),
            ValidTo = now.AddDays(30),
            IsActive = true,
            CreatedAt = now
        };
        var unit = new StorageUnit
        {
            Id = 50,
            FacilityId = 1,
            UnitTypeId = 10,
            UnitCode = "Gobox1-A1",
            PhysicalStatus = StorageUnitStatusConstants.Available,
            IsListed = true,
            CreatedAt = now,
            UpdatedAt = now
        };

        var user = new User
        {
            Id = 77,
            Email = "customer77@example.test",
            PasswordHash = "hash",
            Status = "active",
            CreatedAt = now,
            UpdatedAt = now
        };
        var customerProfile = new CustomerProfile
        {
            UserId = 77,
            FullName = "Nguyen Van Test",
            User = user,
            CreatedAt = now,
            UpdatedAt = now
        };

        db.Users.Add(user);
        db.CustomerProfiles.Add(customerProfile);
        db.Facilities.Add(facility);
        db.UnitTypes.Add(unitType);
        db.FacilityRates.Add(rate);
        db.FeeRules.Add(vatRule);
        db.Promotions.Add(promo);
        db.StorageUnits.Add(unit);
        await db.SaveChangesAsync();

        var pricingEngine = new PricingEngine(db);
        var reservationService = new CustomerReservationService(
            db,
            Options.Create(new ReservationSettings()),
            NullLogger<CustomerReservationService>.Instance,
            pricingEngine);

        var quote = await pricingEngine.CalculateQuoteAsync(new PricingQuoteRequest
        {
            FacilityId = 1,
            UnitTypeId = 10,
            StartDate = startDate,
            DurationMonths = 12,
            PromotionCode = "SAVE100"
        }, customerId: 77);

        // Verify first-period tax differs from full-contract tax
        // 15% off every month, plus the 100k voucher once.
        Assert.Equal(150_000m, quote.MonthlyDiscount);
        Assert.Equal(1_800_000m, quote.TermDiscountAmount);
        Assert.Equal(80_000m, quote.TaxAmount);
        Assert.Equal(1_015_000m, quote.TotalTaxAmount);
        Assert.Equal(1_880_000m, quote.FirstPaymentAmount);
        Assert.Equal(12_165_000m, quote.TotalContractAmount);

        var created = await reservationService.CreateReservationAsync(
            customerId: 77,
            new CreateReservationRequest
            {
                FacilityId = 1,
                UnitTypeId = 10,
                StartDate = startDate,
                DurationMonths = 12,
                PromotionCode = "SAVE100",
                ExpectedFirstPaymentAmount = quote.FirstPaymentAmount,
                IdempotencyKey = "idem-multi-12m",
                GoodsCategories = new List<string> { "furniture" }
            });

        var invoice = await db.Invoices
            .Include(i => i.InvoiceLines)
            .SingleAsync(i => i.Id == created.InvoiceId);

        Assert.Equal(quote.FirstPaymentAmount, invoice.TotalAmount);
        Assert.Equal(quote.TaxAmount, invoice.TaxAmount);

        var rentLine = Assert.Single(invoice.InvoiceLines, l => l.LineType == InvoiceLineTypeConstants.Rent);
        var expectedFirstEnd = startDate.AddMonths(1);
        var fullContractEnd = startDate.AddMonths(12);

        Assert.Equal(quote.BaseMonthlyRate, rentLine.LineAmount);
        Assert.Contains($"{startDate:yyyy-MM-dd} - {expectedFirstEnd:yyyy-MM-dd}", rentLine.Description);
        Assert.DoesNotContain($"{fullContractEnd:yyyy-MM-dd}", rentLine.Description);
    }

    [Fact]
    public async Task GetUnitLocationMapAsync_ReturnsStable12UnitGrid_IncludesOccupiedUnits_AndEnforcesOwnership()
    {
        using var db = CreateDb();
        var now = DateTimeOffset.UtcNow;

        var facility = new Facility
        {
            Id = 1,
            Code = "HCM-TD",
            Name = "Gobox 1",
            AddressLine = "01 Vo Van Ngan",
            City = "Ho Chi Minh City",
            Timezone = "Asia/Ho_Chi_Minh",
            Status = FacilityStatusConstants.Active,
            CreatedAt = now,
            UpdatedAt = now
        };
        var unitType = new UnitType
        {
            Id = 20,
            Code = "STD-S",
            Name = "Small",
            LengthM = 2m,
            WidthM = 2m,
            HeightM = 2.5m,
            IsActive = true,
            CreatedAt = now,
            UpdatedAt = now
        };

        var canonicalCodes = new[]
        {
            "Gobox1-COLD-C2", "Gobox1-A1", "Gobox1-B2", "Gobox1-COLD-A1",
            "Gobox1-A2", "Gobox1-C1", "Gobox1-COLD-B1", "Gobox1-B1",
            "Gobox1-COLD-A2", "Gobox1-C2", "Gobox1-COLD-C1", "Gobox1-COLD-B2"
        };
        var statuses = new[]
        {
            StorageUnitStatusConstants.Occupied,
            StorageUnitStatusConstants.Available,
            StorageUnitStatusConstants.Reserved,
            StorageUnitStatusConstants.Maintenance
        };

        for (var i = 0; i < canonicalCodes.Length; i++)
        {
            db.StorageUnits.Add(new StorageUnit
            {
                Id = 100 + i,
                FacilityId = 1,
                UnitTypeId = 20,
                UnitCode = canonicalCodes[i],
                FloorLabel = "1",
                ZoneLabel = "V2",
                PhysicalStatus = statuses[i % statuses.Length],
                IsListed = true,
                Notes = "Private operational note",
                CreatedAt = now,
                UpdatedAt = now
            });
        }

        // Archived unlisted unit must NOT affect the 12-slot illustrative grid
        db.StorageUnits.Add(new StorageUnit
        {
            Id = 999,
            FacilityId = 1,
            UnitTypeId = 20,
            UnitCode = "Gobox1-ARCHIVE999",
            PhysicalStatus = StorageUnitStatusConstants.Available,
            IsListed = false,
            CreatedAt = now,
            UpdatedAt = now
        });

        var agCustomerA = new RentalAgreement
        {
            Id = 500,
            AgreementNo = "AGR-500",
            CustomerId = 88,
            FacilityId = 1,
            StartDate = DateOnly.FromDateTime(DateTime.UtcNow),
            EndDate = DateOnly.FromDateTime(DateTime.UtcNow.AddMonths(3)),
            MonthlyRateSnapshot = 20_000_000m,
            DepositSnapshot = 20_000_000m,
            Status = RentalAgreementStatusConstants.Active,
            CreatedAt = now,
            UpdatedAt = now
        };
        var agCustomerB = new RentalAgreement
        {
            Id = 501,
            AgreementNo = "AGR-501",
            CustomerId = 89,
            FacilityId = 1,
            StartDate = DateOnly.FromDateTime(DateTime.UtcNow),
            EndDate = DateOnly.FromDateTime(DateTime.UtcNow.AddMonths(3)),
            MonthlyRateSnapshot = 1_000_000m,
            DepositSnapshot = 1_000_000m,
            Status = RentalAgreementStatusConstants.Active,
            CreatedAt = now,
            UpdatedAt = now
        };

        db.Facilities.Add(facility);
        db.UnitTypes.Add(unitType);
        db.RentalAgreements.AddRange(agCustomerA, agCustomerB);
        db.UnitAllocations.AddRange(
            new UnitAllocation
            {
                Id = 600,
                AgreementId = 500,
                StorageUnitId = 100, // Gobox1-COLD-C2
                AllocationKind = AllocationKindConstants.Rental,
                AllocationStartDate = agCustomerA.StartDate,
                AllocationEndDate = agCustomerA.EndDate,
                Status = AllocationStatusConstants.Active,
                CreatedAt = now
            },
            new UnitAllocation
            {
                Id = 601,
                AgreementId = 501,
                StorageUnitId = 101, // Gobox1-A1
                AllocationKind = AllocationKindConstants.Rental,
                AllocationStartDate = agCustomerB.StartDate,
                AllocationEndDate = agCustomerB.EndDate,
                Status = AllocationStatusConstants.Active,
                CreatedAt = now
            });
        await db.SaveChangesAsync();

        var service = CreateRentalService(db);

        var mapA = await service.GetUnitLocationMapAsync(customerId: 88, agreementId: 500);
        Assert.True(mapA.HasAssignedUnit);
        Assert.True(mapA.HasMapLayout);
        Assert.True(mapA.IsIllustrative);
        Assert.Equal(3, mapA.Rows);
        Assert.Equal(4, mapA.Columns);
        Assert.Equal(12, mapA.ExpectedUnitCount);
        Assert.Equal(12, mapA.ActualUnitCount);
        Assert.Equal("Gobox 1", mapA.FacilityName);
        Assert.Equal(100L, mapA.AssignedUnitId);
        Assert.Equal("Gobox1-COLD-C2", mapA.AssignedUnitCode);
        Assert.Equal(12, mapA.Units.Count);

        // Deterministic code-sorted 3x4 layout: Gobox1-A1 at (0,0), Gobox1-COLD-C2 at (2,3)
        Assert.Equal("Gobox1-A1", mapA.Units[0].UnitCode);
        Assert.Equal(0, mapA.Units[0].RowIndex);
        Assert.Equal(0, mapA.Units[0].ColIndex);
        Assert.False(mapA.Units[0].IsCustomerUnit);

        var mineA = Assert.Single(mapA.Units, u => u.IsCustomerUnit);
        Assert.Equal(100L, mineA.UnitId);
        Assert.Equal("Gobox1-COLD-C2", mineA.UnitCode);
        Assert.Equal(2, mineA.RowIndex);
        Assert.Equal(3, mineA.ColIndex);

        // Second customer at the same facility sees the exact same unit order/positions, with their own unit highlighted
        var mapB = await service.GetUnitLocationMapAsync(customerId: 89, agreementId: 501);
        Assert.Equal(mapA.Units.Select(u => (u.UnitId, u.UnitCode, u.RowIndex, u.ColIndex)),
                     mapB.Units.Select(u => (u.UnitId, u.UnitCode, u.RowIndex, u.ColIndex)));
        var mineB = Assert.Single(mapB.Units, u => u.IsCustomerUnit);
        Assert.Equal(101L, mineB.UnitId);
        Assert.Equal("Gobox1-A1", mineB.UnitCode);

        // Changing a unit's physical status must NOT alter slot ordering
        var someUnit = await db.StorageUnits.SingleAsync(u => u.Id == 104);
        someUnit.PhysicalStatus = StorageUnitStatusConstants.Occupied;
        await db.SaveChangesAsync();
        var mapAfterStatusChange = await service.GetUnitLocationMapAsync(customerId: 88, agreementId: 500);
        Assert.Equal(mapA.Units.Select(u => (u.UnitId, u.RowIndex, u.ColIndex)),
                     mapAfterStatusChange.Units.Select(u => (u.UnitId, u.RowIndex, u.ColIndex)));

        // Cross-account access must be forbidden (403)
        var ex = await Assert.ThrowsAsync<AppForbiddenException>(() =>
            service.GetUnitLocationMapAsync(customerId: 999, agreementId: 500));
        Assert.Equal(RentalErrors.AccessForbidden.Code, ex.Error.Code);
    }

    [Fact]
    public async Task GetUnitLocationMapAsync_ReportsNon12UnitCountAndUnassignedAgreementHonestly()
    {
        using var db = CreateDb();
        var now = DateTimeOffset.UtcNow;

        var facility = new Facility
        {
            Id = 2,
            Code = "HN-CG",
            Name = "Gobox 2",
            AddressLine = "10 Tran Thai Tong",
            City = "Ha Noi",
            Timezone = "Asia/Ho_Chi_Minh",
            Status = FacilityStatusConstants.Active,
            CreatedAt = now,
            UpdatedAt = now
        };
        var unitType = new UnitType
        {
            Id = 21,
            Code = "STD-M",
            Name = "Medium",
            LengthM = 3m,
            WidthM = 2m,
            HeightM = 2.5m,
            IsActive = true,
            CreatedAt = now,
            UpdatedAt = now
        };
        // Only 5 listed units instead of 12 -> must report mismatch without fabricating slots
        for (var i = 1; i <= 5; i++)
        {
            db.StorageUnits.Add(new StorageUnit
            {
                Id = 200 + i,
                FacilityId = 2,
                UnitTypeId = 21,
                UnitCode = $"Gobox2-A{i}",
                PhysicalStatus = StorageUnitStatusConstants.Available,
                IsListed = true,
                CreatedAt = now,
                UpdatedAt = now
            });
        }

        var agMismatch = new RentalAgreement
        {
            Id = 501,
            AgreementNo = "AGR-501",
            CustomerId = 88,
            FacilityId = 2,
            StartDate = DateOnly.FromDateTime(DateTime.UtcNow),
            EndDate = DateOnly.FromDateTime(DateTime.UtcNow.AddMonths(1)),
            MonthlyRateSnapshot = 2_000_000m,
            DepositSnapshot = 2_000_000m,
            Status = RentalAgreementStatusConstants.Active,
            CreatedAt = now,
            UpdatedAt = now
        };
        var agUnassigned = new RentalAgreement
        {
            Id = 502,
            AgreementNo = "AGR-502",
            CustomerId = 88,
            FacilityId = 2,
            StartDate = DateOnly.FromDateTime(DateTime.UtcNow),
            EndDate = DateOnly.FromDateTime(DateTime.UtcNow.AddMonths(1)),
            MonthlyRateSnapshot = 2_000_000m,
            DepositSnapshot = 2_000_000m,
            Status = RentalAgreementStatusConstants.Draft,
            CreatedAt = now,
            UpdatedAt = now
        };

        db.Facilities.Add(facility);
        db.UnitTypes.Add(unitType);
        db.RentalAgreements.AddRange(agMismatch, agUnassigned);
        db.UnitAllocations.Add(new UnitAllocation
        {
            Id = 601,
            AgreementId = 501,
            StorageUnitId = 201,
            AllocationKind = AllocationKindConstants.Rental,
            AllocationStartDate = agMismatch.StartDate,
            AllocationEndDate = agMismatch.EndDate,
            Status = AllocationStatusConstants.Active,
            CreatedAt = now
        });
        await db.SaveChangesAsync();

        var service = CreateRentalService(db);

        var mismatch = await service.GetUnitLocationMapAsync(customerId: 88, agreementId: 501);
        Assert.True(mismatch.HasAssignedUnit);
        Assert.False(mismatch.HasMapLayout);
        Assert.Equal(12, mismatch.ExpectedUnitCount);
        Assert.Equal(5, mismatch.ActualUnitCount);
        Assert.Equal("unit_count_mismatch", mismatch.LayoutIssueCode);
        Assert.Empty(mismatch.Units);

        var unassigned = await service.GetUnitLocationMapAsync(customerId: 88, agreementId: 502);
        Assert.False(unassigned.HasAssignedUnit);
        Assert.False(unassigned.HasMapLayout);
        Assert.Equal("unit_unassigned", unassigned.LayoutIssueCode);
        Assert.Null(unassigned.AssignedUnitId);
        Assert.Empty(unassigned.Units);
    }

    [Fact]
    public async Task GetUnitLocationMapAsync_UsesSavedUnitMapPositions_Without12UnitRestriction()
    {
        using var db = CreateDb();
        var now = DateTimeOffset.UtcNow;

        var facility = new Facility
        {
            Id = 3,
            Code = "HCM-TD",
            Name = "Gobox 1",
            AddressLine = "01 Vo Van Ngan",
            City = "Ho Chi Minh City",
            Timezone = "Asia/Ho_Chi_Minh",
            Status = FacilityStatusConstants.Active,
            CreatedAt = now,
            UpdatedAt = now
        };
        var zoneA = new FacilityArea
        {
            Id = 301,
            FacilityId = 3,
            Code = "F1-ZA",
            Name = "Floor 1 - Zone A",
            AreaType = "zone",
            DisplayOrder = 1,
            MapMetadata = "{}",
            IsActive = true
        };
        var zoneB = new FacilityArea
        {
            Id = 302,
            FacilityId = 3,
            Code = "F1-ZB",
            Name = "Floor 1 - Zone B",
            AreaType = "zone",
            DisplayOrder = 2,
            MapMetadata = "{}",
            IsActive = true
        };
        var unitType = new UnitType
        {
            Id = 30,
            Code = "STD-S",
            Name = "Small",
            LengthM = 2m,
            WidthM = 2m,
            HeightM = 2.5m,
            IsActive = true,
            CreatedAt = now,
            UpdatedAt = now
        };

        var units = new[]
        {
            new StorageUnit { Id = 3001, FacilityId = 3, AreaId = 301, UnitTypeId = 30, UnitCode = "Gobox1-A1", PhysicalStatus = StorageUnitStatusConstants.Occupied, IsListed = true, CreatedAt = now, UpdatedAt = now },
            new StorageUnit { Id = 3002, FacilityId = 3, AreaId = 301, UnitTypeId = 30, UnitCode = "Gobox1-A2", PhysicalStatus = StorageUnitStatusConstants.Available, IsListed = true, CreatedAt = now, UpdatedAt = now },
            new StorageUnit { Id = 3003, FacilityId = 3, AreaId = 301, UnitTypeId = 30, UnitCode = "Gobox1-COLD-A1", PhysicalStatus = StorageUnitStatusConstants.Available, IsListed = true, CreatedAt = now, UpdatedAt = now },
            new StorageUnit { Id = 3004, FacilityId = 3, AreaId = 301, UnitTypeId = 30, UnitCode = "Gobox1-COLD-A2", PhysicalStatus = StorageUnitStatusConstants.Reserved, IsListed = true, CreatedAt = now, UpdatedAt = now },
            new StorageUnit { Id = 3005, FacilityId = 3, AreaId = 301, UnitTypeId = 30, UnitCode = "Gobox1-HIDDEN", PhysicalStatus = StorageUnitStatusConstants.Available, IsListed = false, CreatedAt = now, UpdatedAt = now },
            new StorageUnit { Id = 3006, FacilityId = 3, AreaId = 302, UnitTypeId = 30, UnitCode = "Gobox1-B1", PhysicalStatus = StorageUnitStatusConstants.Available, IsListed = true, CreatedAt = now, UpdatedAt = now }
        };

        db.Facilities.Add(facility);
        db.FacilityAreas.AddRange(zoneA, zoneB);
        db.UnitTypes.Add(unitType);
        db.StorageUnits.AddRange(units);
        db.UnitMapPositions.AddRange(
            new UnitMapPosition { UnitId = 3001, AreaId = 301, X = 5m, Y = 5m, Width = 22m, Height = 16m, RotationDegrees = 0, Metadata = "{}" },
            new UnitMapPosition { UnitId = 3002, AreaId = 301, X = 32m, Y = 5m, Width = 22m, Height = 16m, RotationDegrees = 0, Metadata = "{}" },
            new UnitMapPosition { UnitId = 3003, AreaId = 301, X = 5m, Y = 26m, Width = 22m, Height = 16m, RotationDegrees = 0, Metadata = "{}" },
            new UnitMapPosition { UnitId = 3004, AreaId = 301, X = 32m, Y = 26m, Width = 22m, Height = 16m, RotationDegrees = 0, Metadata = "{}" },
            new UnitMapPosition { UnitId = 3005, AreaId = 301, X = 59m, Y = 5m, Width = 22m, Height = 16m, RotationDegrees = 0, Metadata = "{}" },
            new UnitMapPosition { UnitId = 3006, AreaId = 302, X = 5m, Y = 5m, Width = 22m, Height = 16m, RotationDegrees = 0, Metadata = "{}" });

        var agreement = new RentalAgreement
        {
            Id = 503,
            AgreementNo = "AGR-503",
            CustomerId = 88,
            FacilityId = 3,
            StartDate = DateOnly.FromDateTime(DateTime.UtcNow),
            EndDate = DateOnly.FromDateTime(DateTime.UtcNow.AddMonths(3)),
            MonthlyRateSnapshot = 2_000_000m,
            DepositSnapshot = 2_000_000m,
            Status = RentalAgreementStatusConstants.Active,
            CreatedAt = now,
            UpdatedAt = now
        };
        db.RentalAgreements.Add(agreement);
        db.UnitAllocations.Add(new UnitAllocation
        {
            Id = 603,
            AgreementId = 503,
            StorageUnitId = 3003,
            AllocationKind = AllocationKindConstants.Rental,
            AllocationStartDate = agreement.StartDate,
            AllocationEndDate = agreement.EndDate,
            Status = AllocationStatusConstants.Active,
            CreatedAt = now
        });
        await db.SaveChangesAsync();

        var service = CreateRentalService(db);
        var map = await service.GetUnitLocationMapAsync(customerId: 88, agreementId: 503);

        Assert.True(map.HasAssignedUnit);
        Assert.True(map.HasMapLayout);
        Assert.False(map.IsIllustrative);
        Assert.Null(map.LayoutIssueCode);
        Assert.Equal(4, map.ActualUnitCount);
        Assert.Equal(4, map.ExpectedUnitCount);
        Assert.Equal(4, map.Units.Count);
        Assert.DoesNotContain(map.Units, u => u.UnitCode == "Gobox1-HIDDEN");
        Assert.DoesNotContain(map.Units, u => u.UnitCode == "Gobox1-B1");

        var mine = Assert.Single(map.Units, u => u.IsCustomerUnit);
        Assert.Equal(3003L, mine.UnitId);
        Assert.Equal(5m, mine.X);
        Assert.Equal(26m, mine.Y);
        Assert.Equal(22m, mine.Width);
        Assert.Equal(16m, mine.Height);
    }
}
