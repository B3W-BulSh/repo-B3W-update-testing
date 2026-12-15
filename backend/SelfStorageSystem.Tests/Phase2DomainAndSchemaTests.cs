using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Metadata;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Domain.Enums;
using SelfStorageSystem.Infrastructure.Persistence;

namespace SelfStorageSystem.Tests;

public class Phase2DomainAndSchemaTests
{
    private static SelfStorageDbContext CreateSqlServerModelOnlyContext()
    {
        var options = new DbContextOptionsBuilder<SelfStorageDbContext>()
            .UseSqlServer("Server=localhost;Database=Phase2ModelInspectionOnly;Trusted_Connection=True;TrustServerCertificate=True;")
            .Options;
        return new SelfStorageDbContext(options);
    }

    private static SelfStorageDbContext CreateInMemoryContext(string dbName)
    {
        var options = new DbContextOptionsBuilder<SelfStorageDbContext>()
            .UseInMemoryDatabase(dbName)
            .Options;
        return new SelfStorageDbContext(options);
    }

    [Fact]
    public void EnumDbMapper_RoundTripsAllCanonicalCoreStatusEnums()
    {
        foreach (var value in Enum.GetValues<UnitStatus>())
        {
            var db = value.ToDbValue();
            Assert.Equal(value, EnumDbMapper.ParseUnitStatus(db));
        }

        foreach (var value in Enum.GetValues<ReservationStatus>())
        {
            var db = value.ToDbValue();
            Assert.Equal(value, EnumDbMapper.ParseReservationStatus(db));
        }

        foreach (var value in Enum.GetValues<ContractStatus>())
        {
            var db = value.ToDbValue();
            Assert.Equal(value, EnumDbMapper.ParseContractStatus(db));
        }

        foreach (var value in Enum.GetValues<PaymentStatus>())
        {
            var db = value.ToDbValue();
            Assert.Equal(value, EnumDbMapper.ParsePaymentStatus(db));
        }

        foreach (var value in Enum.GetValues<TicketStatus>())
        {
            var db = value.ToDbValue();
            Assert.Equal(value, EnumDbMapper.ParseTicketStatus(db));
        }

        foreach (var value in Enum.GetValues<InvoiceStatus>())
        {
            var db = value.ToDbValue();
            Assert.Equal(value, EnumDbMapper.ParseInvoiceStatus(db));
        }

        foreach (var value in Enum.GetValues<RefundStatus>())
        {
            var db = value.ToDbValue();
            Assert.Equal(value, EnumDbMapper.ParseRefundStatus(db));
        }
    }

    [Theory]
    [InlineData("under_maintenance", UnitStatus.Maintenance)]
    [InlineData("in_use", UnitStatus.Occupied)]
    [InlineData("  DAMAGED  ", UnitStatus.Damaged)]
    public void EnumDbMapper_UnitStatus_AcceptsNormalizedAndLegacyAliases(string raw, UnitStatus expected)
    {
        Assert.True(EnumDbMapper.TryParseUnitStatus(raw, out var actual));
        Assert.Equal(expected, actual);
    }

    [Theory]
    [InlineData("storage_customer", UserRoleCode.Customer)]
    [InlineData("Customer", UserRoleCode.Customer)]
    [InlineData("facility_staff", UserRoleCode.Staff)]
    [InlineData("staff", UserRoleCode.Staff)]
    [InlineData("facility_manager", UserRoleCode.Manager)]
    [InlineData("business_operations_manager", UserRoleCode.BusinessOperationsManager)]
    [InlineData("system_administrator", UserRoleCode.Admin)]
    [InlineData("admin", UserRoleCode.Admin)]
    public void EnumDbMapper_RoleCode_MapsLegacyAndCanonicalRoles(string raw, UserRoleCode expected)
    {
        Assert.True(EnumDbMapper.TryParseRoleCode(raw, out var actual));
        Assert.Equal(expected, actual);
    }

    [Fact]
    public void EnumDbMapper_RejectsInvalidAndEmptyValues()
    {
        Assert.False(EnumDbMapper.TryParseUnitStatus("", out _));
        Assert.False(EnumDbMapper.TryParseUnitStatus(null, out _));
        Assert.False(EnumDbMapper.TryParseReservationStatus("unknown_state", out _));
        Assert.False(EnumDbMapper.TryParseContractStatus("invalid", out _));
        Assert.False(EnumDbMapper.TryParsePaymentStatus("void", out _));
        Assert.False(EnumDbMapper.TryParseTicketStatus("archived", out _));
        Assert.False(EnumDbMapper.TryParseRoleCode("super_root", out _));

        Assert.Throws<ArgumentException>(() => EnumDbMapper.ParseUnitStatus("bogus"));
        Assert.Throws<ArgumentException>(() => EnumDbMapper.ParseReservationStatus(null));
        Assert.Throws<ArgumentException>(() => EnumDbMapper.ParseContractStatus(" "));
        Assert.Throws<ArgumentException>(() => EnumDbMapper.ParsePaymentStatus("bogus"));
        Assert.Throws<ArgumentException>(() => EnumDbMapper.ParseTicketStatus("bogus"));
    }

    [Fact]
    public void DomainStateMachine_AndEntities_EnforceLegalAndIllegalTransitions()
    {
        var unit = new StorageUnit { PhysicalStatus = UnitStatus.Available.ToDbValue() };
        unit.TransitionStatus(UnitStatus.Reserved);
        Assert.Equal(UnitStatus.Reserved, unit.UnitStatus);
        unit.TransitionStatus(UnitStatus.Occupied);
        unit.TransitionStatus(UnitStatus.PendingInspection);
        unit.TransitionStatus(UnitStatus.Damaged);
        Assert.False(unit.CanTransitionTo(UnitStatus.Occupied));
        Assert.Throws<InvalidOperationException>(() => unit.TransitionStatus(UnitStatus.Occupied));
        unit.TransitionStatus(UnitStatus.PendingInspection);
        unit.TransitionStatus(UnitStatus.Damaged);
        unit.TransitionStatus(UnitStatus.Maintenance);
        unit.TransitionStatus(UnitStatus.OutOfService);
        Assert.True(unit.CanTransitionTo(UnitStatus.Damaged));
        Assert.False(unit.CanTransitionTo(UnitStatus.Occupied));
        Assert.Throws<InvalidOperationException>(() => unit.TransitionStatus(UnitStatus.Occupied));
        unit.TransitionStatus(UnitStatus.Available);
        unit.TransitionStatus(UnitStatus.Reserved);
        Assert.False(unit.CanTransitionTo(UnitStatus.PendingInspection));
        Assert.Throws<InvalidOperationException>(() => unit.TransitionStatus(UnitStatus.PendingInspection));

        var reservation = new Reservation { Status = ReservationStatus.Pending.ToDbValue() };
        reservation.TransitionStatus(ReservationStatus.AwaitingDeposit);
        reservation.TransitionStatus(ReservationStatus.Confirmed);
        Assert.NotNull(reservation.ConfirmedAt);
        reservation.TransitionStatus(ReservationStatus.CheckedIn);
        reservation.TransitionStatus(ReservationStatus.Converted);
        reservation.TransitionStatus(ReservationStatus.Completed);
        Assert.Throws<InvalidOperationException>(() => reservation.TransitionStatus(ReservationStatus.Confirmed));

        var cancelledReservation = new Reservation { Status = ReservationStatus.Pending.ToDbValue() };
        cancelledReservation.TransitionStatus(ReservationStatus.Cancelled);
        Assert.NotNull(cancelledReservation.CancelledAt);

        var directCheckInContract = new RentalAgreement { Status = ContractStatus.Draft.ToDbValue() };
        directCheckInContract.TransitionStatus(ContractStatus.Active);
        directCheckInContract.TransitionStatus(ContractStatus.CheckoutPending);
        directCheckInContract.TransitionStatus(ContractStatus.Completed);
        directCheckInContract.TransitionStatus(ContractStatus.Closed);

        var contract = new RentalAgreement { Status = ContractStatus.Draft.ToDbValue() };
        contract.TransitionStatus(ContractStatus.Scheduled);
        contract.TransitionStatus(ContractStatus.Active);
        contract.TransitionStatus(ContractStatus.ExpiringSoon);
        contract.TransitionStatus(ContractStatus.Overdue);
        contract.TransitionStatus(ContractStatus.Defaulted);
        contract.TransitionStatus(ContractStatus.Terminated);
        contract.TransitionStatus(ContractStatus.Closed);
        Assert.Throws<InvalidOperationException>(() => contract.TransitionStatus(ContractStatus.Active));

        var payment = new Payment { Status = PaymentStatus.Initiated.ToDbValue() };
        payment.TransitionStatus(PaymentStatus.Pending);
        payment.TransitionStatus(PaymentStatus.Succeeded);
        Assert.NotNull(payment.PaidAt);
        payment.TransitionStatus(PaymentStatus.PartiallyRefunded);
        payment.TransitionStatus(PaymentStatus.Refunded);
        Assert.Throws<InvalidOperationException>(() => payment.TransitionStatus(PaymentStatus.Pending));

        var invoice = new Invoice { Status = InvoiceStatus.Draft.ToDbValue() };
        invoice.TransitionStatus(InvoiceStatus.Open);
        Assert.NotNull(invoice.OpenedAt);
        invoice.TransitionStatus(InvoiceStatus.Voided);
        Assert.NotNull(invoice.VoidedAt);
        Assert.Throws<InvalidOperationException>(() => invoice.TransitionStatus(InvoiceStatus.Paid));

        var refund = new Refund { Status = RefundStatus.Requested.ToDbValue() };
        refund.TransitionStatus(RefundStatus.Approved);
        refund.TransitionStatus(RefundStatus.Succeeded);
        Assert.NotNull(refund.RefundedAt);
        Assert.Throws<InvalidOperationException>(() => refund.TransitionStatus(RefundStatus.Pending));

        var ticket = new SupportTicket { Status = TicketStatus.Open.ToDbValue() };
        ticket.TransitionStatus(TicketStatus.Assigned);
        ticket.TransitionStatus(TicketStatus.InProgress);
        ticket.TransitionStatus(TicketStatus.WaitingForCustomer);
        ticket.TransitionStatus(TicketStatus.Resolved);
        Assert.NotNull(ticket.ResolvedAt);
        ticket.TransitionStatus(TicketStatus.Closed);
        Assert.Throws<InvalidOperationException>(() => ticket.TransitionStatus(TicketStatus.Open));
    }

    [Fact]
    public void RentalAgreement_IsExpiringSoon_RespectsThresholdAndStatusBoundaries()
    {
        var today = new DateOnly(2026, 6, 10);
        var activeContract = new RentalAgreement
        {
            Status = ContractStatus.Active.ToDbValue(),
            EndDate = today.AddDays(7)
        };

        Assert.True(activeContract.IsExpiringSoon(today, thresholdDays: 7));
        Assert.True(activeContract.IsExpiringSoon(today.AddDays(7), thresholdDays: 7)); // exact end date (0 days remaining)
        Assert.False(activeContract.IsExpiringSoon(today.AddDays(-1), thresholdDays: 7)); // 8 days remaining
        Assert.False(activeContract.IsExpiringSoon(today.AddDays(8), thresholdDays: 7)); // past end date

        activeContract.Status = ContractStatus.Overdue.ToDbValue();
        Assert.False(activeContract.IsExpiringSoon(today, thresholdDays: 7));
    }

    [Fact]
    public void SelfStorageDbContext_ModelMatchesCleanSchemaAndConstraints()
    {
        using var db = CreateSqlServerModelOnlyContext();
        var model = db.Model;
        var designModel = db.GetService<IDesignTimeModel>().Model;

        Assert.Equal("core", model.GetDefaultSchema());

        var entityTypes = model.GetEntityTypes().ToList();
        // 58 original tables + booking_terms + booking_contacts + 2 dynamic-pricing tables from Migration_Add_StorageUnitCustomFields_And_PricingConfig.sql
        Assert.Equal(63, entityTypes.Count); // + per-reservation check-in code
        Assert.Contains(entityTypes, et => et.GetTableName() == "check_in_codes" && et.GetSchema() == "core");
        var contact = Assert.Single(entityTypes, et => et.GetTableName() == "booking_contacts");
        Assert.Equal("core", contact.GetSchema());
        Assert.Equal("ReservationId", Assert.Single(contact.FindPrimaryKey()!.Properties).Name);
        Assert.Contains(entityTypes, et => et.GetTableName() == "booking_terms");
        Assert.Contains(entityTypes, et => et.GetTableName() == "pricing_configs" && et.GetSchema() == "core");
        Assert.Contains(entityTypes, et => et.GetTableName() == "storage_categories" && et.GetSchema() == "core");
        Assert.DoesNotContain(entityTypes, et =>
            string.Equals(et.GetTableName(), "UnitTypeHaTDT", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(et.GetTableName(), "StorageUnitHaTDT", StringComparison.OrdinalIgnoreCase));

        var sequences = model.GetSequences().Select(s => $"{s.Schema}.{s.Name}").OrderBy(x => x).ToArray();
        Assert.Equal(
            [
                "core.agreement_no_seq",
                "core.invoice_no_seq",
                "core.reservation_code_seq",
                "core.ticket_no_seq",
                "core.work_order_no_seq"
            ],
            sequences);

        var storageUnitEntity = designModel.FindEntityType(typeof(StorageUnit))!;
        Assert.Contains(storageUnitEntity.GetCheckConstraints(), cc =>
            cc.Name == "CK_storage_units_physical_status" &&
            cc.Sql == EnumDbMapper.ToSqlCheckInClause<UnitStatus>("physical_status"));
        Assert.Contains(storageUnitEntity.GetDeclaredTriggers(), t => t.GetDatabaseName() == "trg_storage_unit_status_transition");

        var rentalAgreementEntity = designModel.FindEntityType(typeof(RentalAgreement))!;
        Assert.Contains(rentalAgreementEntity.GetCheckConstraints(), cc =>
            cc.Name == "CK_rental_agreements_status" &&
            cc.Sql == EnumDbMapper.ToSqlCheckInClause<ContractStatus>("status"));
        Assert.Contains(rentalAgreementEntity.GetDeclaredTriggers(), t => t.GetDatabaseName() == "trg_agreement_status_transition");

        var reservationEntity = designModel.FindEntityType(typeof(Reservation))!;
        Assert.Contains(reservationEntity.GetCheckConstraints(), cc =>
            cc.Name == "CK_reservations_status" &&
            cc.Sql == EnumDbMapper.ToSqlCheckInClause<ReservationStatus>("status"));

        var paymentEntity = designModel.FindEntityType(typeof(Payment))!;
        Assert.Contains(paymentEntity.GetCheckConstraints(), cc =>
            cc.Name == "CK_payments_status" &&
            cc.Sql == EnumDbMapper.ToSqlCheckInClause<PaymentStatus>("status"));
        Assert.Contains(paymentEntity.GetCheckConstraints(), cc =>
            cc.Name == "CK_payments_method" &&
            cc.Sql == EnumDbMapper.ToSqlCheckInClause<PaymentMethod>("method"));

        var ticketEntity = designModel.FindEntityType(typeof(SupportTicket))!;
        Assert.Contains(ticketEntity.GetCheckConstraints(), cc =>
            cc.Name == "CK_support_tickets_status" &&
            cc.Sql == EnumDbMapper.ToSqlCheckInClause<TicketStatus>("status"));

        var transferEntity = designModel.FindEntityType(typeof(UnitTransferRequest))!;
        Assert.NotNull(transferEntity.FindProperty(nameof(UnitTransferRequest.CleaningFee)));
        Assert.Contains(transferEntity.GetForeignKeys(), fk => fk.GetConstraintName() == "FK_unit_transfer_requests_requested_facility");

        var allocationEntity = designModel.FindEntityType(typeof(UnitAllocation))!;
        var availabilityIdx = allocationEntity.GetIndexes().Single(ix => ix.GetDatabaseName() == "unit_allocations_availability_idx");
        Assert.Equal("([status]='active')", availabilityIdx.GetFilter());
        Assert.Contains(allocationEntity.GetDeclaredTriggers(), t => t.GetDatabaseName() == "trg_unit_allocations_validate_scope");

        var feeRuleEntity = designModel.FindEntityType(typeof(FeeRule))!;
        var feeRuleUidx = feeRuleEntity.GetIndexes().Single(ix => ix.GetDatabaseName() == "fee_rules_scope_code_start_uidx");
        Assert.True(feeRuleUidx.IsUnique);
        Assert.Null(feeRuleUidx.GetFilter());

        var storedItemEntity = designModel.FindEntityType(typeof(StoredItem))!;
        Assert.True(storedItemEntity.FindProperty(nameof(StoredItem.Category))!.IsNullable);
    }

    [Fact]
    public async Task SelfStorageDbContext_SaveChanges_EnforcesAllocationAndMoveOutTimestamps()
    {
        using var db = CreateInMemoryContext(nameof(SelfStorageDbContext_SaveChanges_EnforcesAllocationAndMoveOutTimestamps));
        var now = DateTimeOffset.UtcNow;
        var today = DateOnly.FromDateTime(now.UtcDateTime);

        var allocation = new UnitAllocation
        {
            StorageUnitId = 1,
            ReservationId = 1,
            AllocationKind = AllocationKind.ReservationHold.ToDbValue(),
            AllocationStartDate = today,
            AllocationEndDate = today.AddMonths(1),
            Status = AllocationStatus.Active.ToDbValue(),
            EndedAt = now, // should be cleared while active
            CreatedAt = now
        };
        var moveOut = new MoveOutRequest
        {
            AgreementId = 1,
            RequestedBy = 1,
            RequestedMoveOutDate = today.AddDays(5),
            Status = MoveOutStatus.Requested.ToDbValue(),
            FinalizedAt = now, // should be cleared while non-terminal
            CreatedAt = now,
            UpdatedAt = now
        };

        db.UnitAllocations.Add(allocation);
        db.MoveOutRequests.Add(moveOut);
        await db.SaveChangesAsync();

        Assert.Null(allocation.EndedAt);
        Assert.Null(moveOut.FinalizedAt);

        allocation.Status = AllocationStatus.Released.ToDbValue();
        moveOut.Status = MoveOutStatus.Completed.ToDbValue();
        await db.SaveChangesAsync();

        Assert.NotNull(allocation.EndedAt);
        Assert.NotNull(moveOut.FinalizedAt);
    }

    [Fact]
    public async Task DbSeeder_SeedsRolesUsersFacilitiesAndPricingIdempotently()
    {
        await Assert.ThrowsAsync<ArgumentNullException>(() => DbSeeder.SeedAsync(null!));

        using var db = CreateInMemoryContext(nameof(DbSeeder_SeedsRolesUsersFacilitiesAndPricingIdempotently));

        await DbSeeder.SeedAsync(db);

        // Section 1-2: 5 canonical roles and 7 users (2 customers, 2 staff, 2 managers, 1 admin)
        var roles = await db.Roles.Select(r => r.Code).OrderBy(x => x).ToListAsync();
        Assert.Equal(["business_operations_manager", "facility_manager", "facility_staff", "storage_customer", "system_administrator"], roles);

        Assert.Equal(7, await db.Users.CountAsync());
        Assert.Equal(7, await db.UserRoles.CountAsync());
        Assert.Equal(2, await db.CustomerProfiles.CountAsync());
        Assert.Equal(5, await db.EmployeeProfiles.CountAsync());

        // Section 3: facilities, assignments, areas, unit types, units
        Assert.Equal(2, await db.Facilities.CountAsync());
        Assert.Equal(4, await db.StaffFacilityAssignments.CountAsync());
        Assert.Equal(5, await db.FacilityAreas.CountAsync()); // 2 buildings, 2 floors, 1 zone
        Assert.Equal(3, await db.UnitTypes.CountAsync());
        Assert.Equal(12, await db.StorageUnits.CountAsync());
        Assert.Equal(12, await db.UnitMapPositions.CountAsync());
        Assert.Equal(2, await db.UnitStatusHistories.CountAsync());
        Assert.Equal(3, await db.AccessPoints.CountAsync());
        Assert.Equal(1, await db.StaffShifts.CountAsync());
        Assert.Equal(1, await db.ShiftAssignments.CountAsync());
        Assert.Equal(1, await db.StorageUnits.CountAsync(u => u.PhysicalStatus == UnitStatus.Maintenance.ToDbValue()));
        Assert.Equal(1, await db.StorageUnits.CountAsync(u => u.PhysicalStatus == UnitStatus.Damaged.ToDbValue()));
        Assert.Equal(2, await db.StorageUnits.CountAsync(u => u.PhysicalStatus == UnitStatus.Reserved.ToDbValue()));
        Assert.Equal(3, await db.StorageUnits.CountAsync(u => u.PhysicalStatus == UnitStatus.Occupied.ToDbValue()));
        Assert.Equal(10, await db.StorageUnits.CountAsync(u => u.UnitCode.StartsWith("A-")));
        Assert.Equal(2, await db.StorageUnits.CountAsync(u => u.UnitCode.StartsWith("HN-")));

        // Section 4: pricing, policies, fee rules, promotions
        Assert.Equal(3, await db.PriceRanges.CountAsync());
        Assert.Equal(5, await db.FacilityRates.CountAsync());
        Assert.Equal(6, await db.PolicyVersions.CountAsync());
        Assert.Equal(6, await db.PolicyVersions.Select(p => p.PolicyType).Distinct().CountAsync());
        Assert.Equal(5, await db.FeeRules.CountAsync());
        Assert.Equal(2, await db.Promotions.CountAsync());
        Assert.Equal(2, await db.PromotionRules.CountAsync());
        Assert.True(await db.Promotions.AnyAsync(p => p.Code == "SEED-WELCOME10" && p.DiscountValue == 10m));
        Assert.True(await db.Promotions.AnyAsync(p => p.Code == "SEED-LONGTERM20" && p.DiscountValue == 20m));

        // Business flows (reservations, agreements, invoices, ...) are intentionally NOT seeded
        Assert.Equal(0, await db.Reservations.CountAsync());
        Assert.Equal(0, await db.RentalAgreements.CountAsync());
        Assert.Equal(0, await db.Invoices.CountAsync());
        Assert.Equal(0, await db.Payments.CountAsync());
        Assert.Equal(0, await db.SupportTickets.CountAsync());

        var before = await SnapshotCountsAsync(db);

        // Idempotent second run must not create duplicate records
        await DbSeeder.SeedAsync(db);

        Assert.Equal(before, await SnapshotCountsAsync(db));
    }

    private static async Task<int[]> SnapshotCountsAsync(SelfStorageDbContext db) =>
    [
        await db.Roles.CountAsync(),
        await db.Users.CountAsync(),
        await db.UserRoles.CountAsync(),
        await db.Facilities.CountAsync(),
        await db.FacilityAreas.CountAsync(),
        await db.UnitTypes.CountAsync(),
        await db.StorageUnits.CountAsync(),
        await db.PriceRanges.CountAsync(),
        await db.FacilityRates.CountAsync(),
        await db.PolicyVersions.CountAsync(),
        await db.FeeRules.CountAsync(),
        await db.Promotions.CountAsync(),
        await db.PromotionRules.CountAsync()
    ];
}
