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
        Assert.All(mapA.Units, unit => Assert.Equal(unitType.Code, unit.UnitTypeCode));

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

        // Before check-in, a reservation may hold the unit for the agreement.
        agCustomerB.ReservationId = 700;
        db.Reservations.Add(new Reservation
        {
            Id = 700, CustomerId = 89, FacilityId = 1, ReservationCode = "RSV-700",
            Status = "confirmed", StartDate = agCustomerB.StartDate, EndDate = agCustomerB.EndDate
        });
        var reserved = await db.UnitAllocations.SingleAsync(a => a.Id == 601);
        reserved.AgreementId = null;
        reserved.ReservationId = 700;
        await db.SaveChangesAsync();
        var reservedMap = await service.GetUnitLocationMapAsync(customerId: 89, agreementId: 501);
        Assert.True(reservedMap.HasMapLayout);
        Assert.Equal(101, reservedMap.AssignedUnitId);
        Assert.Equal("Gobox1-A1", reservedMap.Units.Single(u => u.IsCustomerUnit).UnitCode);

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

        // Published sparse zones are intentional. Only show the assigned zone, preserving gaps.
        var builder = new WarehousePlanService(db);
        db.FacilityRates.Add(new FacilityRate { FacilityId = 2, UnitTypeId = 21,
            MonthlyRate = 100, ValidFrom = new DateOnly(2020, 1, 1) });
        await db.SaveChangesAsync();
        var plan = await builder.ReadAsync(2, true, default);
        var first = plan.Published.Single().Select(u => u?.TypeId).ToArray();
        first[11] = 21;
        var second = new long?[12];
        second[7] = 21;
        var published = await builder.SaveAsync(2, new(plan.Revision, [first, second]), 1, true, default);
        var map = await service.GetUnitLocationMapAsync(88, 501);
        Assert.True(map.HasMapLayout);
        Assert.Equal(6, map.Units.Count);
        Assert.Equal(3, map.Units.Last().ColIndex);
        Assert.Equal(2, map.Units.Last().RowIndex);
        Assert.DoesNotContain(map.Units, u => u.UnitId == published.Published[1][7]!.Id);

        var assigned = await db.StorageUnits.SingleAsync(u => u.Id == map.AssignedUnitId);
        assigned.IsListed = false;
        await db.SaveChangesAsync();
        var hidden = await service.GetUnitLocationMapAsync(88, 501);
        Assert.True(hidden.HasMapLayout);
        Assert.Equal(map.Units.Select(u => (u.UnitId, u.RowIndex, u.ColIndex)),
            hidden.Units.Select(u => (u.UnitId, u.RowIndex, u.ColIndex)));
    }
}
