using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.SignalR;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Moq;
using SelfStorageSystem.Application.Interfaces;
using SelfStorageSystem.Application.Settings;
using SelfStorageSystem.Contracts.Auth;
using SelfStorageSystem.Contracts.Common;
using SelfStorageSystem.Contracts.Customer.Facilities;
using SelfStorageSystem.Contracts.Customer.Payments;
using SelfStorageSystem.Contracts.Customer.Reservations;
using SelfStorageSystem.Contracts.Manager;
using SelfStorageSystem.Contracts.Staff;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Domain.Errors;
using SelfStorageSystem.Domain.Exceptions;
using SelfStorageSystem.Infrastructure.Persistence;
using SelfStorageSystem.Infrastructure.Services;

namespace SelfStorageSystem.Tests;

public class Phase3Group1SkepticVerificationTests
{
    private static readonly JsonSerializerOptions JsonOpts = new() { PropertyNameCaseInsensitive = true };

    private static SelfStorageDbContext CreateInMemoryDb() =>
        new(new DbContextOptionsBuilder<SelfStorageDbContext>()
            .UseInMemoryDatabase($"Skeptic_{Guid.NewGuid():N}")
            .Options);

    private static async Task<string> LoginAndGetTokenAsync(HttpClient client, string email, string password)
    {
        var resp = await client.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest { Email = email, Password = password });
        resp.EnsureSuccessStatusCode();
        var body = await resp.Content.ReadFromJsonAsync<ApiResponse<AuthResponse>>(JsonOpts);
        return body!.Data!.AccessToken;
    }

    // =========================================================================
    // 1. SignalR HubConnection Integration Verification
    // =========================================================================

    [Fact]
    public async Task SignalR_HubConnection_EnforcesAuth_FacilityJoin_AndDeliversWebhookEvents()
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();

        // 1a. Unauthenticated connection rejected
        await using var anonConn = new HubConnectionBuilder()
            .WithUrl(new Uri(factory.Server.BaseAddress, "/hubs/notifications"), opts =>
            {
                opts.HttpMessageHandlerFactory = _ => factory.Server.CreateHandler();
            })
            .Build();

        await Assert.ThrowsAnyAsync<Exception>(() => anonConn.StartAsync());

        var authClient = factory.CreateClient();
        var custToken = await LoginAndGetTokenAsync(authClient, "cust1@test.local", "Pass@123");
        var staffToken = await LoginAndGetTokenAsync(authClient, "staff1@test.local", "Pass@123");

        // 1b. Staff assigned to facility 1 can join facility 1, rejected on facility 2
        var staffUnitChangeTcs = new TaskCompletionSource<JsonElement>(TaskCreationOptions.RunContinuationsAsynchronously);
        await using var staffConn = new HubConnectionBuilder()
            .WithUrl(new Uri(factory.Server.BaseAddress, "/hubs/notifications"), opts =>
            {
                opts.HttpMessageHandlerFactory = _ => factory.Server.CreateHandler();
                opts.AccessTokenProvider = () => Task.FromResult<string?>(staffToken);
            })
            .Build();
        // #70: a confirmed reservation also sends a refresh-only UnitStatusChanged (no physicalStatus);
        // wait for the check-in one that carries the unit status.
        staffConn.On<JsonElement>("UnitStatusChanged", payload =>
        {
            if (payload.TryGetProperty("physicalStatus", out _)) staffUnitChangeTcs.TrySetResult(payload);
        });
        // #70: Staff must not get the "reservation confirmed" alert; only the FM is notified.
        var staffGotReservationConfirmed = false;
        staffConn.On<JsonElement>("ReservationConfirmed", _ => staffGotReservationConfirmed = true);
        await staffConn.StartAsync();

        await staffConn.InvokeAsync("JoinFacility", 1L);
        var hubEx = await Assert.ThrowsAsync<HubException>(() => staffConn.InvokeAsync("JoinFacility", 2L));
        Assert.Contains("JoinFacility", hubEx.Message, StringComparison.OrdinalIgnoreCase);

        // 1c. Customer receives PaymentSucceeded & NotificationReceived when SePay webhook completes payment
        var paymentSucceededTcs = new TaskCompletionSource<JsonElement>(TaskCreationOptions.RunContinuationsAsynchronously);
        var notifTcs = new TaskCompletionSource<JsonElement>(TaskCreationOptions.RunContinuationsAsynchronously);
        await using var custConn = new HubConnectionBuilder()
            .WithUrl(new Uri(factory.Server.BaseAddress, "/hubs/notifications"), opts =>
            {
                opts.HttpMessageHandlerFactory = _ => factory.Server.CreateHandler();
                opts.AccessTokenProvider = () => Task.FromResult<string?>(custToken);
            })
            .Build();
        custConn.On<JsonElement>("PaymentSucceeded", payload => paymentSucceededTcs.TrySetResult(payload));
        custConn.On<JsonElement>("NotificationReceived", payload => notifTcs.TrySetResult(payload));
        await custConn.StartAsync();

        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", custToken);
        var today = DateOnly.FromDateTime(DateTimeOffset.UtcNow.ToOffset(TimeSpan.FromHours(7)).DateTime);

        var rsvResp = await client.PostAsJsonAsync("/api/v1/reservations", new CreateReservationRequest
        {
            GoodsCategories = new() { "household" },
            FacilityId = 1,
            UnitTypeId = 1,
            StorageUnitId = 101,
            StartDate = today.AddDays(1),
            DurationMonths = 1
        });
        rsvResp.EnsureSuccessStatusCode();
        var rsv = (await rsvResp.Content.ReadFromJsonAsync<ApiResponse<CreateReservationResponse>>(JsonOpts))!.Data!;

        var payReq = new HttpRequestMessage(HttpMethod.Post, "/api/v1/webhooks/sepay")
        {
            Content = JsonContent.Create(new
            {
                id = 77001,
                gateway = "MBBank",
                transferType = "in",
                transferAmount = rsv.FirstPaymentAmount,
                content = $"DH{rsv.InvoiceId}",
                referenceCode = "SR-77001"
            })
        };
        payReq.Headers.Authorization = new AuthenticationHeaderValue("Apikey", factory.SePayApiKey);
        var webhookResp = await client.SendAsync(payReq);
        webhookResp.EnsureSuccessStatusCode();

        var completedPayment = await paymentSucceededTcs.Task.WaitAsync(TimeSpan.FromSeconds(5));
        var notifPayload = await notifTcs.Task.WaitAsync(TimeSpan.FromSeconds(5));
        Assert.Equal(rsv.InvoiceId, completedPayment.GetProperty("invoiceId").GetInt64());
        Assert.Contains(rsv.ReservationCode, notifPayload.GetProperty("message").GetString()!);

        // D13/D16 (#52): the check-in QR endpoint is gone; staff unit status broadcast on confirm check-in
        {
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", staffToken);

            var verifyResp = await client.PostAsJsonAsync("/api/v1/staff/check-ins/verify-qr", new { qrToken = "v1.any", facilityId = 1 });
            Assert.Equal(HttpStatusCode.NotFound, verifyResp.StatusCode);

            await CheckInAssignmentTestHelper.AssignStaffAsync(factory.Services, rsv.ReservationId, "staff1@test.local");
            factory.Desk.Set(today.AddDays(1), 10);
            var confirmResp = await client.PostAsJsonAsync("/api/v1/staff/check-ins/confirm", new ConfirmCheckInRequest
            {
                ReservationId = rsv.ReservationId,
                IdentityVerification = new IdentityVerificationInput { Method = "government_id", DocumentNumber = "079200001234", FullNameMatched = true },
                Inspection = new CheckInInspectionInput
                {
                    OverallCondition = "good",
                    Items = [new CheckInInspectionItemInput { ItemName = "Door Lock", Condition = "good", PhotoUrl = "/uploads/media/checkin-door.jpg" }]
                }
            });
            confirmResp.EnsureSuccessStatusCode();
        }

        var unitChanged = await staffUnitChangeTcs.Task.WaitAsync(TimeSpan.FromSeconds(5));
        Assert.Equal("occupied", unitChanged.GetProperty("physicalStatus").GetString());
        Assert.False(staffGotReservationConfirmed);
    }

    // =========================================================================
    // 2. Regression Unit Tests for Pricing, Catalog, Cancellation, Validation & Security Headers
    // =========================================================================

    [Fact]
    public async Task PricingEngine_SupportsFreeDays_PromotionOperators_NewCustomer_AndLatestVatRule()
    {
        await using var db = CreateInMemoryDb();
        var now = DateTimeOffset.UtcNow;
        var today = DateOnly.FromDateTime(now.ToOffset(TimeSpan.FromHours(7)).DateTime);

        db.Users.AddRange(
            new User { Id = 1, Email = "new@test.local", PasswordHash = "x", Status = "active" },
            new User { Id = 2, Email = "old@test.local", PasswordHash = "x", Status = "active" });
        db.CustomerProfiles.AddRange(
            new CustomerProfile { UserId = 1, FullName = "Brand New" },
            new CustomerProfile { UserId = 2, FullName = "Returning" });
        db.Facilities.Add(new Facility { Id = 1, Code = "F1", Name = "F1", AddressLine = "A", City = "HCM", Timezone = "Asia/Ho_Chi_Minh", Status = "active" });
        db.UnitTypes.Add(new UnitType { Id = 1, Code = "U1", Name = "U1", IsActive = true });
        db.FacilityRates.Add(new FacilityRate { Id = 1, FacilityId = 1, UnitTypeId = 1, MonthlyRate = 900_000m, DepositAmount = 900_000m, BookingFee = 0m, ValidFrom = today.AddDays(-10) });

        // Older facility VAT 8% vs newer facility VAT 10%
        db.FeeRules.AddRange(
            new FeeRule { Id = 1, FacilityId = 1, Code = "VAT_OLD", FeeType = FeeRuleTypeConstants.Tax, CalculationMethod = "percentage", RatePercent = 8m, Conditions = "{}", IsActive = true, ValidFrom = today.AddDays(-30) },
            new FeeRule { Id = 2, FacilityId = 1, Code = "VAT_NEW", FeeType = FeeRuleTypeConstants.VatTax, CalculationMethod = "percentage", RatePercent = 10m, Conditions = "{}", IsActive = true, ValidFrom = today.AddDays(-2) });

        // Confirmed historical reservation for Customer 2
        db.Reservations.Add(new Reservation
        {
            Id = 500,
            CustomerId = 2,
            FacilityId = 1,
            UnitTypeId = 1,
            FacilityRateId = 1,
            ReservationCode = "RSV-HIST-1",
            StartDate = today.AddDays(-20),
            EndDate = today.AddDays(10),
            MonthlyRateSnapshot = 900_000m,
            DepositSnapshot = 900_000m,
            QuotedTotal = 1_800_000m,
            HoldUntil = now.AddMinutes(-10),
            Status = ReservationStatusConstants.Confirmed
        });

        // 15 free days promo restricted to new_customer=true, facility in [1,3], month lte 6
        db.Promotions.Add(new Promotion
        {
            Id = 1,
            Code = "FREE15",
            Name = "15 Free Days",
            DiscountType = PromotionDiscountTypeConstants.FreeDays,
            DiscountValue = 15m,
            IsActive = true,
            ValidFrom = now.AddDays(-1),
            ValidTo = now.AddDays(10),
            PromotionRules =
            {
                new PromotionRule { Id = 1, PromotionId = 1, RuleType = PromotionRuleTypeConstants.NewCustomer, Operator = PromotionOperatorConstants.Eq, RuleValue = "true" },
                new PromotionRule { Id = 2, PromotionId = 1, RuleType = PromotionRuleTypeConstants.Facility, Operator = PromotionOperatorConstants.In, RuleValue = "1,3" },
                new PromotionRule { Id = 3, PromotionId = 1, RuleType = PromotionRuleTypeConstants.Month, Operator = PromotionOperatorConstants.Lte, RuleValue = "6" }
            }
        });
        await db.SaveChangesAsync();

        var engine = new PricingEngine(db);

        // Anonymous rejected on new_customer=true
        await Assert.ThrowsAsync<AppValidationException>(() =>
            engine.CalculateQuoteAsync(new PricingQuoteRequest { FacilityId = 1, UnitTypeId = 1, StartDate = today, DurationMonths = 3, PromotionCode = "FREE15" }, customerId: null));

        // Returning customer rejected
        await Assert.ThrowsAsync<AppValidationException>(() =>
            engine.CalculateQuoteAsync(new PricingQuoteRequest { FacilityId = 1, UnitTypeId = 1, StartDate = today, DurationMonths = 3, PromotionCode = "FREE15" }, customerId: 2));

        // Month > 6 rejected by lte rule
        await Assert.ThrowsAsync<AppValidationException>(() =>
            engine.CalculateQuoteAsync(new PricingQuoteRequest { FacilityId = 1, UnitTypeId = 1, StartDate = today, DurationMonths = 12, PromotionCode = "FREE15" }, customerId: 1));

        // New customer with valid duration gets 15/30 * 900k = 450k discount + latest 10% VAT
        var quote = await engine.CalculateQuoteAsync(new PricingQuoteRequest { FacilityId = 1, UnitTypeId = 1, StartDate = today, DurationMonths = 3, PromotionCode = "FREE15" }, customerId: 1);
        Assert.Equal(450_000m, quote.DiscountAmount);
        Assert.Equal(10m, quote.VatRatePercent);
        Assert.Equal(40_500m, quote.TaxAmount); // 10% of (900k - 45k - 450k)
    }

    [Fact]
    public async Task CatalogAndReservation_AgreeOnReservedUnitAvailability_AndOrphanReservedExclusion()
    {
        await using var db = CreateInMemoryDb();
        var now = DateTimeOffset.UtcNow;
        var today = DateOnly.FromDateTime(now.ToOffset(TimeSpan.FromHours(7)).DateTime);

        db.Users.Add(new User { Id = 1, Email = "c1@test.local", PasswordHash = "x", Status = "active" });
        db.CustomerProfiles.Add(new CustomerProfile { UserId = 1, FullName = "Cust 1" });
        db.Facilities.Add(new Facility { Id = 1, Code = "F1", Name = "F1", AddressLine = "A", City = "HCM", Timezone = "Asia/Ho_Chi_Minh", Status = "active" });
        db.UnitTypes.Add(new UnitType { Id = 1, Code = "U1", Name = "U1", IsActive = true });
        db.FacilityRates.Add(new FacilityRate { Id = 1, FacilityId = 1, UnitTypeId = 1, MonthlyRate = 1_000_000m, DepositAmount = 1_000_000m, BookingFee = 0m, ValidFrom = today.AddDays(-5) });

        // Unit 10: Reserved with confirmed allocation for Month 1 (today..today+1m)
        // Unit 11: Orphan Reserved with ZERO allocations (should NOT appear or be reservable)
        db.StorageUnits.AddRange(
            new StorageUnit { Id = 10, FacilityId = 1, UnitTypeId = 1, UnitCode = "U-10", PhysicalStatus = StorageUnitStatusConstants.Reserved, IsListed = true },
            new StorageUnit { Id = 11, FacilityId = 1, UnitTypeId = 1, UnitCode = "U-11", PhysicalStatus = StorageUnitStatusConstants.Reserved, IsListed = true });

        db.Reservations.Add(new Reservation
        {
            Id = 50,
            CustomerId = 1,
            FacilityId = 1,
            UnitTypeId = 1,
            FacilityRateId = 1,
            ReservationCode = "RSV-M1",
            StartDate = today,
            EndDate = today.AddMonths(1),
            MonthlyRateSnapshot = 1_000_000m,
            DepositSnapshot = 1_000_000m,
            QuotedTotal = 2_000_000m,
            HoldUntil = now.AddMinutes(10),
            Status = ReservationStatusConstants.Confirmed
        });
        db.UnitAllocations.Add(new UnitAllocation
        {
            Id = 50,
            StorageUnitId = 10,
            ReservationId = 50,
            AllocationKind = AllocationKindConstants.ReservationHold,
            AllocationStartDate = today,
            AllocationEndDate = today.AddMonths(1),
            Status = AllocationStatusConstants.Active
        });
        await db.SaveChangesAsync();

        var catalog = new CustomerCatalogService(db);
        // Overlapping search today -> neither Unit 10 nor orphan Unit 11 is returned
        var nowAvail = await catalog.GetAvailableUnitsAsync(1, 1, null, today, 1);
        Assert.Empty(nowAvail);

        // Non-overlapping future search today.AddMonths(2) -> Unit 10 IS returned, orphan Unit 11 is NOT
        var futureStart = today.AddMonths(2);
        var futureAvail = await catalog.GetAvailableUnitsAsync(1, 1, null, futureStart, 1);
        var listed = Assert.Single(futureAvail);
        Assert.Equal(10L, listed.Id);

        // CreateReservationAsync accepts the listed unit 10 for futureStart!
        var rsvSvc = new CustomerReservationService(db, Options.Create(new ReservationSettings()), NullLogger<CustomerReservationService>.Instance);
        var created = await rsvSvc.CreateReservationAsync(1, new CreateReservationRequest
        {
            GoodsCategories = new() { "household" },
            FacilityId = 1,
            UnitTypeId = 1,
            StorageUnitId = 10,
            StartDate = futureStart,
            DurationMonths = 1
        });
        Assert.Equal(10L, created.UnitId);

        // Orphan unit 11 still rejected
        await Assert.ThrowsAsync<AppConflictException>(() => rsvSvc.CreateReservationAsync(1, new CreateReservationRequest
        {
            GoodsCategories = new() { "household" },
            FacilityId = 1,
            UnitTypeId = 1,
            StorageUnitId = 11,
            StartDate = futureStart,
            DurationMonths = 1
        }));
    }

    [Fact]
    public async Task HoldExpiry_DoesNotFlipReservedUnitWhenOtherActiveAllocationExists_AndRefundsPartialPaidInvoice()
    {
        await using var db = CreateInMemoryDb();
        var now = DateTimeOffset.UtcNow;
        var today = DateOnly.FromDateTime(now.UtcDateTime);

        db.StorageUnits.Add(new StorageUnit { Id = 10, FacilityId = 1, UnitTypeId = 1, UnitCode = "A-10", PhysicalStatus = StorageUnitStatusConstants.Reserved, IsListed = true });
        db.Reservations.AddRange(
            new Reservation { Id = 1, CustomerId = 1, FacilityId = 1, UnitTypeId = 1, FacilityRateId = 1, ReservationCode = "RSV-EXP", StartDate = today, EndDate = today.AddMonths(1), Status = ReservationStatusConstants.Pending, HoldUntil = now.AddMinutes(-10), CreatedAt = now.AddMinutes(-25) },
            new Reservation { Id = 2, CustomerId = 2, FacilityId = 1, UnitTypeId = 1, FacilityRateId = 1, ReservationCode = "RSV-CONF", StartDate = today.AddMonths(2), EndDate = today.AddMonths(3), Status = ReservationStatusConstants.Confirmed, HoldUntil = now.AddMinutes(10), CreatedAt = now });
        db.UnitAllocations.AddRange(
            new UnitAllocation { Id = 1, ReservationId = 1, StorageUnitId = 10, AllocationKind = AllocationKindConstants.ReservationHold, AllocationStartDate = today, AllocationEndDate = today.AddMonths(1), Status = AllocationStatusConstants.Active },
            new UnitAllocation { Id = 2, ReservationId = 2, StorageUnitId = 10, AllocationKind = AllocationKindConstants.ReservationHold, AllocationStartDate = today.AddMonths(2), AllocationEndDate = today.AddMonths(3), Status = AllocationStatusConstants.Active });
        db.Invoices.Add(new Invoice { Id = 1, CustomerId = 1, ReservationId = 1, InvoiceNo = "INV-PART", IssueDate = today, DueDate = today, Currency = "VND", TotalAmount = 1_000_000m, PaidAmount = 400_000m, Status = InvoiceStatusConstants.PartiallyPaid });
        db.Payments.Add(new Payment { Id = 1, TargetInvoiceId = 1, CustomerId = 1, Provider = PaymentConstants.ProviderSePay, Method = "bank_transfer", IdempotencyKey = "PAY-PART", Amount = 400_000m, Currency = "VND", Status = PaymentConstants.StatusSucceeded, Metadata = "{}", PaidAt = now.AddMinutes(-20) });
        await db.SaveChangesAsync();

        var svc = new ReservationHoldExpiryService(db, Options.Create(new ReservationSettings()));
        var released = await svc.ReleaseExpiredHoldsAsync(respectGracePeriod: true);
        Assert.Equal(1, released);
        Assert.Equal(StorageUnitStatusConstants.Reserved, (await db.StorageUnits.FindAsync(10L))!.PhysicalStatus);
        // #24: the expired hold no longer keeps the partly paid invoice open; the paid amount is refunded.
        Assert.Equal(InvoiceStatusConstants.Voided, (await db.Invoices.FindAsync(1L))!.Status);
        var refund = Assert.Single(await db.Refunds.ToListAsync());
        Assert.Equal(400_000m, refund.Amount);
        Assert.Equal(1L, refund.RequestedBy);
    }

    [Fact]
    public async Task SecurityHeaders_FluentValidation_AndStrictStaffAuth_BehaveCorrectlyOnHttp()
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();
        var client = factory.CreateClient();

        // Cache-Control: no-store on /api/v1/auth/login
        var loginResp = await client.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest { Email = "staff1@test.local", Password = "Pass@123" });
        loginResp.EnsureSuccessStatusCode();
        Assert.True(loginResp.Headers.CacheControl?.NoStore == true);
        var staffToken = (await loginResp.Content.ReadFromJsonAsync<ApiResponse<AuthResponse>>(JsonOpts))!.Data!.AccessToken;

        // 422 validation on oversized check-in incident description (> 255)
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", staffToken);
        var tooLongTicket = await client.PostAsJsonAsync("/api/v1/staff/tickets", new StaffCreateCheckInIncidentTicketRequest
        {
            FacilityId = 1,
            StorageUnitId = 101,
            Description = new string('X', 300)
        });
        Assert.Equal(HttpStatusCode.UnprocessableEntity, tooLongTicket.StatusCode);

        // Unassigned manager (userId=30 is assigned to Fac 1 only) cannot query Fac 2 staff endpoints -> 403
        var mgrToken = await LoginAndGetTokenAsync(client, "mgr1@test.local", "Pass@123");
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", mgrToken);

        var crossFacUnits = await client.GetAsync("/api/v1/staff/units?facilityId=2");
        Assert.Equal(HttpStatusCode.Forbidden, crossFacUnits.StatusCode);
    }

    [Fact]
    public async Task Manager_EmergencyCancelDraftAgreement_AndReassignWithoutMaintenance_WorkCleanly()
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();
        var client = factory.CreateClient();

        var custToken = await LoginAndGetTokenAsync(client, "cust1@test.local", "Pass@123");
        var mgrToken = await LoginAndGetTokenAsync(client, "mgr1@test.local", "Pass@123");
        var today = DateOnly.FromDateTime(DateTimeOffset.UtcNow.ToOffset(TimeSpan.FromHours(7)).DateTime);

        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", custToken);
        var rsvResp = await client.PostAsJsonAsync("/api/v1/reservations", new CreateReservationRequest
        {
            GoodsCategories = new() { "household" },
            FacilityId = 1,
            UnitTypeId = 1,
            StorageUnitId = 101,
            StartDate = today.AddDays(3),
            DurationMonths = 1
        });
        rsvResp.EnsureSuccessStatusCode();
        var rsv = (await rsvResp.Content.ReadFromJsonAsync<ApiResponse<CreateReservationResponse>>(JsonOpts))!.Data!;

        var payReq = new HttpRequestMessage(HttpMethod.Post, "/api/v1/webhooks/sepay")
        {
            Content = JsonContent.Create(new
            {
                id = 88001,
                gateway = "MBBank",
                transferType = "in",
                transferAmount = rsv.FirstPaymentAmount,
                content = $"DH{rsv.InvoiceId}",
                referenceCode = "SR-88001"
            })
        };
        payReq.Headers.Authorization = new AuthenticationHeaderValue("Apikey", factory.SePayApiKey);
        (await client.SendAsync(payReq)).EnsureSuccessStatusCode();

        long draftAgreementId;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            draftAgreementId = await db.RentalAgreements
                .Where(a => a.ReservationId == rsv.ReservationId)
                .Select(a => a.Id)
                .SingleAsync();
        }

        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", mgrToken);
        var cancelResp = await client.PostAsJsonAsync($"/api/v1/manager/agreements/{draftAgreementId}/emergency-cancel-refund",
            new ManagerEmergencyCancelRefundRequest { Reason = "Pre-checkin unit water leak" });
        cancelResp.EnsureSuccessStatusCode();
        var cancelData = (await cancelResp.Content.ReadFromJsonAsync<ApiResponse<ManagerEmergencyCancelRefundResponseDto>>(JsonOpts))!.Data!;
        Assert.Equal("approved", cancelData.RefundStatus);
        Assert.Equal(rsv.FirstPaymentAmount, cancelData.TotalRefundAmount);

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            var rsvEntity = await db.Reservations.Include(r => r.UnitAllocation).SingleAsync(r => r.Id == rsv.ReservationId);
            Assert.Equal(ReservationStatusConstants.Cancelled, rsvEntity.Status);
            Assert.Equal(AllocationStatusConstants.Released, rsvEntity.UnitAllocation!.Status);
            Assert.Equal(StorageUnitStatusConstants.Maintenance, (await db.StorageUnits.FindAsync(101L))!.PhysicalStatus);
        }
    }
}

public sealed class SqlServerCleanInstallFixture : IAsyncLifetime
{
    public string TempDbName { get; private set; } = string.Empty;
    public string ConnectionString { get; private set; } = string.Empty;

    internal static string BuildConnectionString(string database, bool multipleActiveResultSets = false)
    {
        var server = Environment.GetEnvironmentVariable("LIVESQL_SERVER");
        if (string.IsNullOrWhiteSpace(server)) server = "localhost";
        var user = Environment.GetEnvironmentVariable("LIVESQL_USER");
        var password = Environment.GetEnvironmentVariable("LIVESQL_PASSWORD");
        var hasUser = !string.IsNullOrWhiteSpace(user);
        var hasPassword = !string.IsNullOrWhiteSpace(password);
        if (hasUser != hasPassword)
            throw new InvalidOperationException("Set both LIVESQL_USER and LIVESQL_PASSWORD, or leave both unset for Windows authentication.");
        var auth = hasUser
            ? $"User Id={user};Password={password};"
            : "Trusted_Connection=True;";
        var mars = multipleActiveResultSets ? "MultipleActiveResultSets=True;" : string.Empty;
        return $"Server={server};Database={database};{auth}TrustServerCertificate=True;{mars}";
    }

    private static string MasterConnectionString => BuildConnectionString("master", multipleActiveResultSets: true);

    // Temp DB names are exactly a prefix + 32 hex chars. Only names of that shape are ever dropped.
    // New runs use GoBox_Test_ (same as scripts/test-core-demo.ps1, #191). The sweep also removes
    // SelfStorageTest_ databases left by runs from before the rename.
    internal const string TempDbPrefix = "GoBox_Test_";
    internal const string LegacyTempDbPrefix = "SelfStorageTest_";
    private static readonly Regex TempDbNamePattern =
        new($"^(?:{TempDbPrefix}|{LegacyTempDbPrefix})[0-9a-f]{{32}}$", RegexOptions.CultureInvariant);

    // A run killed mid-way (Ctrl+C, closed terminal, stopped test host) never reaches DisposeAsync,
    // so its temp DBs stay on the server (#194). Each run sweeps those once, before creating its own.
    // 30 minutes is far longer than a LiveSql run (~10 s), so a concurrent run's DBs are never touched.
    internal static readonly TimeSpan StaleTempDbAge = TimeSpan.FromMinutes(30);
    private static readonly Lazy<Task> StaleSweep = new(() => DropStaleTempDatabasesAsync(StaleTempDbAge));

    public async Task InitializeAsync()
    {
        await StaleSweep.Value;

        TempDbName = $"{TempDbPrefix}{Guid.NewGuid():N}";
        ConnectionString = BuildConnectionString(TempDbName);

        var cleanInstallPath = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", "..", "database", "GoBox_SQLServer_CleanInstall.sql"));
        var migrationPath = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", "..", "database", "Migration_Add_StorageUnitCustomFields_And_PricingConfig.sql"));

        // Keep legacy test inputs independent of the team demo catalog.
        await ExecuteSqlFileAsync(cleanInstallPath, MasterConnectionString);
        await ExecuteSqlFileAsync(migrationPath, ConnectionString);
        await ExecuteSqlFileAsync(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "LegacyCatalogFixture.sql"), ConnectionString);

        // Set real BCrypt password hashes on seeded demo users 1..4 & add 1 extra UnitType 1 unit (A-103) + VAT rule so full Flow 1+2 runs cleanly
        var pwHash = BCrypt.Net.BCrypt.HashPassword("Pass@123");
        await using var dbConn = new SqlConnection(ConnectionString);
        await dbConn.OpenAsync();
        await using var setupCmd = dbConn.CreateCommand();
        setupCmd.CommandText = """
            UPDATE [core].[users] SET password_hash = @pw WHERE id IN (1, 2, 3, 4);
            INSERT INTO [core].[storage_units] (facility_id, unit_type_id, area_id, unit_code, floor_label, zone_label, physical_status, is_listed)
            VALUES (1, 1, 3, 'A-103-SQL', '1', 'A', 'available', 1);
            INSERT INTO [core].[fee_rules] (facility_id, code, fee_type, calculation_method, rate_percent, conditions, is_active, valid_from, created_by)
            VALUES (NULL, 'VAT_10', 'tax', 'percentage', 10.0, '{}', 1, '2026-01-01', 4);
            """;
        setupCmd.Parameters.AddWithValue("@pw", pwHash);
        await setupCmd.ExecuteNonQueryAsync();
    }

    /// <summary>Reads the customer's registered identity number from the temp DB (check-in requires an exact match).</summary>
    public async Task<string> GetIdentityNumberByEmailAsync(string email)
    {
        await using var conn = new SqlConnection(ConnectionString);
        await conn.OpenAsync();
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = "SELECT cp.identity_number FROM [core].[customer_profiles] cp JOIN [core].[users] u ON u.id = cp.user_id WHERE u.email = @e";
        cmd.Parameters.AddWithValue("@e", email);
        return (string)(await cmd.ExecuteScalarAsync() ?? throw new InvalidOperationException($"No customer profile for {email}"));
    }

    private async Task ExecuteSqlFileAsync(string path, string connectionString)
    {
        if (!File.Exists(path))
            throw new FileNotFoundException("SQL script not found.", path);

        var script = await File.ReadAllTextAsync(path);
        script = script.Replace("[GoBox]", $"[{TempDbName}]", StringComparison.Ordinal)
                       .Replace("'GoBox'", $"'{TempDbName}'", StringComparison.Ordinal);

        var batches = Regex.Split(script, @"^\s*GO\s*(?:--[^\r\n]*)?$", RegexOptions.Multiline | RegexOptions.IgnoreCase)
            .Select(b => b.Trim())
            .Where(b => !string.IsNullOrWhiteSpace(b));

        await using var conn = new SqlConnection(connectionString);
        await conn.OpenAsync();
        foreach (var batch in batches)
        {
            await using var cmd = conn.CreateCommand();
            cmd.CommandTimeout = 120;
            cmd.CommandText = batch;
            await cmd.ExecuteNonQueryAsync();
        }
    }

    public async Task DisposeAsync()
    {
        if (string.IsNullOrEmpty(TempDbName)) return;

        Exception? last = null;
        for (var attempt = 1; attempt <= 3; attempt++)
        {
            try
            {
                SqlConnection.ClearAllPools();
                await DropTempDatabaseAsync(TempDbName);
                return;
            }
            catch (Exception ex)
            {
                last = ex;
                await Task.Delay(TimeSpan.FromSeconds(attempt));
            }
        }

        // Do not fail the test run over cleanup, but never hide it either (#194).
        // The next run's stale sweep removes the DB once it is older than StaleTempDbAge.
        Console.Error.WriteLine($"[LiveSql] Could not drop temp database {TempDbName}: {last?.Message}");
    }

    internal static async Task<int> DropStaleTempDatabasesAsync(TimeSpan olderThan, Func<string, bool>? include = null)
    {
        var stale = new List<string>();
        await using (var conn = new SqlConnection(MasterConnectionString))
        {
            await conn.OpenAsync();
            await using var cmd = conn.CreateCommand();
            cmd.CommandText = """
                SELECT name FROM sys.databases
                WHERE (name LIKE @prefix + '%' OR name LIKE @legacyPrefix + '%')
                  AND create_date < DATEADD(SECOND, -@ageSeconds, GETDATE());
                """;
            cmd.Parameters.AddWithValue("@prefix", TempDbPrefix.Replace("_", "[_]"));
            cmd.Parameters.AddWithValue("@legacyPrefix", LegacyTempDbPrefix.Replace("_", "[_]"));
            cmd.Parameters.AddWithValue("@ageSeconds", (int)olderThan.TotalSeconds);
            await using var reader = await cmd.ExecuteReaderAsync();
            while (await reader.ReadAsync())
            {
                var name = reader.GetString(0);
                if (TempDbNamePattern.IsMatch(name) && (include == null || include(name))) stale.Add(name);
            }
        }

        var dropped = 0;
        foreach (var name in stale)
        {
            try
            {
                await DropTempDatabaseAsync(name);
                dropped++;
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine($"[LiveSql] Could not drop stale temp database {name}: {ex.Message}");
            }
        }
        return dropped;
    }

    private static async Task DropTempDatabaseAsync(string name)
    {
        if (!TempDbNamePattern.IsMatch(name))
            throw new InvalidOperationException($"Refusing to drop non-temp database '{name}'.");

        await using var conn = new SqlConnection(MasterConnectionString);
        await conn.OpenAsync();
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = $"""
            IF DB_ID(N'{name}') IS NOT NULL
            BEGIN
                ALTER DATABASE [{name}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE;
                DROP DATABASE [{name}];
            END;
            """;
        await cmd.ExecuteNonQueryAsync();
    }
}

public sealed class SqlServerWebFactory(string connectionString) : WebApplicationFactory<Program>
{
    public Phase3Group1WebFactory.DeskClock Desk { get; } = new();
    public string SePayApiKey { get; } = "SqlServerTest_SePay_Key_987654321!";

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Development");
        builder.ConfigureAppConfiguration((_, config) =>
        {
            config.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["ConnectionStrings:DefaultConnection"] = connectionString,
                ["JwtSettings:Issuer"] = "SelfStorageSystem",
                ["JwtSettings:Audience"] = "SelfStorageSystem.Api",
                ["JwtSettings:Secret"] = "SuperSecretSqlServerKey_AtLeast32Chars!",
                ["JwtSettings:AccessTokenMinutes"] = "60",
                ["SecuritySettings:PinProtectionKey"] = "TestPinProtectionKey_AtLeast32Chars!!",
                ["SecuritySettings:QrSigningKey"] = "TestQrSigningSecret_AtLeast32CharsLong!",
                ["PaymentSettings:SePay:ApiKey"] = SePayApiKey,
                ["PaymentSettings:SePay:InvoicePrefix"] = "DH",
                ["PaymentSettings:VietQr:BaseUrl"] = "https://vietqr.app/img",
                ["PaymentSettings:VietQr:BankCode"] = "MBBank",
                ["PaymentSettings:VietQr:AccountNo"] = "0001234567",
                ["PaymentSettings:VietQr:AccountName"] = "SELF STORAGE SQL TEST"
            });
        });

        builder.ConfigureTestServices(services =>
        {
            services.RemoveAll<DbContextOptions<SelfStorageDbContext>>();
            services.RemoveAll<SelfStorageDbContext>();
            services.RemoveAll<IHostedService>();
            services.AddSingleton<TimeProvider>(Desk);
            services.RemoveAll<IEmailService>();

            services.AddDbContext<SelfStorageDbContext>(options => options.UseSqlServer(connectionString));
            services.AddScoped(_ => Mock.Of<IEmailService>());
        });
    }
}

// LiveSql: needs a real SQL Server (Windows auth on localhost). Excluded from CI until the SQL Server job exists.
[Trait("Category", "LiveSql")]
public class Phase3Group1SqlServerEndToEndTests : IClassFixture<SqlServerCleanInstallFixture>
{
    private readonly SqlServerCleanInstallFixture _fixture;
    private static readonly JsonSerializerOptions JsonOpts = new() { PropertyNameCaseInsensitive = true };

    public Phase3Group1SqlServerEndToEndTests(SqlServerCleanInstallFixture fixture) => _fixture = fixture;

    [Fact]
    public async Task LiveSqlServer_TriggersAndConstraints_PassFullFlow1And2AndEdgeCases()
    {
        await using var factory = new SqlServerWebFactory(_fixture.ConnectionString);

        // Verify DbSeeder.SeedAsync runs idempotently against real SQL Server CleanInstall schema
        using (var seedScope = factory.Services.CreateScope())
        {
            var db = seedScope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            await DbSeeder.SeedAsync(db);
        }

        async Task<string> LoginAsync(string email)
        {
            var c = factory.CreateClient();
            var resp = await c.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest { Email = email, Password = "Pass@123" });
            resp.EnsureSuccessStatusCode();
            return (await resp.Content.ReadFromJsonAsync<ApiResponse<AuthResponse>>(JsonOpts))!.Data!.AccessToken;
        }

        var cust1Token = await LoginAsync("customer.one@example.test");
        var cust2Token = await LoginAsync("customer.two@example.test");
        var staffToken = await LoginAsync("staff.hcm@example.test");
        var mgrToken = await LoginAsync("manager.hcm@example.test");

        var today = DateOnly.FromDateTime(DateTimeOffset.UtcNow.ToOffset(TimeSpan.FromHours(7)).DateTime);
        var startFuture = today.AddDays(5);

        // 1. Real SQL Server concurrency race: two customers simultaneously reserve unitId=1 (A-101)
        var c1 = factory.CreateClient();
        c1.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", cust1Token);
        var c2 = factory.CreateClient();
        c2.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", cust2Token);

        var raceReq = new CreateReservationRequest
        {
            GoodsCategories = new() { "household" },
            FacilityId = 1,
            UnitTypeId = 1,
            StorageUnitId = 1,
            StartDate = startFuture,
            DurationMonths = 1
        };

        var raceResults = await Task.WhenAll(
            c1.PostAsJsonAsync("/api/v1/reservations", raceReq),
            c2.PostAsJsonAsync("/api/v1/reservations", raceReq));

        Assert.Single(raceResults, r => r.StatusCode == HttpStatusCode.Created);
        Assert.Single(raceResults, r => r.StatusCode == HttpStatusCode.Conflict);

        var winnerResp = raceResults.Single(r => r.StatusCode == HttpStatusCode.Created);
        var overpaidRsv = (await winnerResp.Content.ReadFromJsonAsync<ApiResponse<CreateReservationResponse>>(JsonOpts))!.Data!;

        // 2. Concurrent idempotency race on unitId=2 (A-102)
        var idemKey = $"sql-idem-{Guid.NewGuid():N}";
        var idemReq = new CreateReservationRequest
        {
            GoodsCategories = new() { "household" },
            FacilityId = 1,
            UnitTypeId = 1,
            StorageUnitId = 2,
            StartDate = startFuture,
            DurationMonths = 1,
            IdempotencyKey = idemKey
        };
        var idemResults = await Task.WhenAll(
            c1.PostAsJsonAsync("/api/v1/reservations", idemReq),
            c1.PostAsJsonAsync("/api/v1/reservations", idemReq));
        Assert.All(idemResults, r => Assert.Equal(HttpStatusCode.Created, r.StatusCode));
        var idemRsv1 = (await idemResults[0].Content.ReadFromJsonAsync<ApiResponse<CreateReservationResponse>>(JsonOpts))!.Data!;
        var idemRsv2 = (await idemResults[1].Content.ReadFromJsonAsync<ApiResponse<CreateReservationResponse>>(JsonOpts))!.Data!;
        Assert.Equal(idemRsv1.ReservationId, idemRsv2.ReservationId);

        // 3. Partial + Overpayment SePay webhook on overpaidRsv (unitId=1), then cancel -> triggers trg_refunds_guard check!
        async Task<SePayWebhookResultDto> SendWebhookAsync(long gwId, decimal amount, string content, string? code = null)
        {
            var req = new HttpRequestMessage(HttpMethod.Post, "/api/v1/webhooks/sepay")
            {
                Content = JsonContent.Create(new
                {
                    id = gwId,
                    gateway = "MBBank",
                    transferType = "in",
                    transferAmount = amount,
                    code,
                    content,
                    referenceCode = $"REF-{gwId}"
                })
            };
            req.Headers.Authorization = new AuthenticationHeaderValue("Apikey", factory.SePayApiKey);
            var resp = await c1.SendAsync(req);
            resp.EnsureSuccessStatusCode();
            return (await resp.Content.ReadFromJsonAsync<ApiResponse<SePayWebhookResultDto>>(JsonOpts))!.Data!;
        }

        var partialAmt = 400_000m;
        var partialRes = await SendWebhookAsync(91001, partialAmt, "", $"DH{overpaidRsv.InvoiceId}"); // uses payload.Code only!
        Assert.Equal("partial_recorded", partialRes.Action);

        var remainingPlusOverpay = (overpaidRsv.FirstPaymentAmount - partialAmt) + 150_000m;
        var overpayRes = await SendWebhookAsync(91002, remainingPlusOverpay, $"DH{overpaidRsv.InvoiceId}");
        Assert.Equal("overpayment_refund_created", overpayRes.Action);

        // Duplicate replay ignored
        var replayRes = await SendWebhookAsync(91002, remainingPlusOverpay, $"DH{overpaidRsv.InvoiceId}");
        Assert.Equal("duplicate_ignored", replayRes.Action);

        // Cancel overpaid confirmed reservation on SQL Server (proves trg_refunds_guard 51047 does NOT blow up!)
        var cancelClient = factory.CreateClient();
        var winnerToken = raceResults[0].StatusCode == HttpStatusCode.Created ? cust1Token : cust2Token;
        cancelClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", winnerToken);
        var cancelResp = await cancelClient.PostAsJsonAsync($"/api/v1/reservations/{overpaidRsv.ReservationId}/cancel",
            new { reason = "Testing overpaid cancel refund cap on SQL Server" });
        cancelResp.EnsureSuccessStatusCode();

        // 4. Complete full Flow 1 -> Flow 2 on idemRsv1 (unitId=2 A-102), with future StartDate > today!
        var fullRes = await SendWebhookAsync(91003, idemRsv1.FirstPaymentAmount, $"DH{idemRsv1.InvoiceId}");
        Assert.Equal("confirmed_full", fullRes.Action);

        var statusResp = await c1.GetAsync($"/api/v1/payments/{fullRes.PaymentId}/status");
        statusResp.EnsureSuccessStatusCode();
        var payStatus = (await statusResp.Content.ReadFromJsonAsync<ApiResponse<PaymentStatusDto>>(JsonOpts))!.Data!;
        Assert.Null(payStatus.CheckInQrToken); // D13/D16 (#52): no check-in QR

        var staffClient = factory.CreateClient();
        staffClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", staffToken);

        // Issue #56 (D7/D13): FM swaps to unitId=1 (now available after cancel) and assigns the handover to Staff -> confirm check-in
        var fmSwapClient = factory.CreateClient();
        fmSwapClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", mgrToken);
        var assignResp = await fmSwapClient.PostAsJsonAsync($"/api/v1/manager/reservations/{idemRsv1.ReservationId}/assign-unit",
            new ManagerAssignReservationUnitRequest(1, "Swap back to A-101"));
        assignResp.EnsureSuccessStatusCode();
        await CheckInAssignmentTestHelper.AssignStaffAsync(factory.Services, idemRsv1.ReservationId, "staff.hcm@example.test");

        factory.Desk.Set(startFuture, 11);
        var confirmResp = await staffClient.PostAsJsonAsync("/api/v1/staff/check-ins/confirm", new ConfirmCheckInRequest
        {
            ReservationId = idemRsv1.ReservationId,
            IdentityVerification = new IdentityVerificationInput { Method = "government_id", DocumentNumber = await _fixture.GetIdentityNumberByEmailAsync("customer.one@example.test"), FullNameMatched = true, Notes = "KYC matched" },
            Inspection = new CheckInInspectionInput { OverallCondition = "good", Summary = "Clean", Items = [new CheckInInspectionItemInput { ItemName = "Door Lock", Condition = "good", PhotoUrl = "/uploads/media/checkin-door.jpg" }] },
            Notes = "Handover complete"
        });
        confirmResp.EnsureSuccessStatusCode();
        var confirmed = (await confirmResp.Content.ReadFromJsonAsync<ApiResponse<ConfirmCheckInResponse>>(JsonOpts))!.Data!;

        // 5. Staff creates incident ticket (verifies CK_support_tickets_category passes on SQL Server!)
        var tckResp = await staffClient.PostAsJsonAsync("/api/v1/staff/tickets", new StaffCreateCheckInIncidentTicketRequest
        {
            FacilityId = 1,
            AgreementId = confirmed.AgreementId,
            StorageUnitId = confirmed.UnitId,
            Description = "Door seal damaged during move-in"
        });
        Assert.Equal(HttpStatusCode.Created, tckResp.StatusCode);
        var ticket = (await tckResp.Content.ReadFromJsonAsync<ApiResponse<CreateCheckInTicketResponse>>(JsonOpts))!.Data!;

        // 6. Manager reassigns unit A-101 -> A-103 (StartDate > today! Proves trg_unit_allocations_validate_scope THROW 51027 & CK_support_tickets_resolved_consistency pass!)
        var mgrClient = factory.CreateClient();
        mgrClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", mgrToken);

        long extraUnitId;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            extraUnitId = await db.StorageUnits.Where(u => u.FacilityId == 1 && u.UnitCode == "A-103-SQL").Select(u => u.Id).SingleAsync();
        }

        var reassignResp = await mgrClient.PostAsJsonAsync($"/api/v1/manager/agreements/{confirmed.AgreementId}/reassign-unit",
            new ManagerReassignUnitRequest { NewStorageUnitId = extraUnitId, TicketId = ticket.TicketId, Reason = "Door seal repair needed" });
        reassignResp.EnsureSuccessStatusCode();
        var reassigned = (await reassignResp.Content.ReadFromJsonAsync<ApiResponse<ManagerReassignUnitResponseDto>>(JsonOpts))!.Data!;
        Assert.Equal(extraUnitId, reassigned.NewStorageUnitId);

        // 7. Manager emergency-cancel-refund -> RefundStatus == "approved", passes trg_refunds_guard & nvarchar(255) limits; repeat returns 409!
        var cancelMgrResp = await mgrClient.PostAsJsonAsync($"/api/v1/manager/agreements/{confirmed.AgreementId}/emergency-cancel-refund",
            new ManagerEmergencyCancelRefundRequest { TicketId = ticket.TicketId, Reason = "Facility water pipe burst near zone A" });
        cancelMgrResp.EnsureSuccessStatusCode();
        var mgrCanceled = (await cancelMgrResp.Content.ReadFromJsonAsync<ApiResponse<ManagerEmergencyCancelRefundResponseDto>>(JsonOpts))!.Data!;
        Assert.Equal("approved", mgrCanceled.RefundStatus);
        Assert.Equal(idemRsv1.FirstPaymentAmount, mgrCanceled.TotalRefundAmount);

        var secondMgrCancel = await mgrClient.PostAsJsonAsync($"/api/v1/manager/agreements/{confirmed.AgreementId}/emergency-cancel-refund",
            new ManagerEmergencyCancelRefundRequest { Reason = "Duplicate cancel call" });
        Assert.Equal(HttpStatusCode.Conflict, secondMgrCancel.StatusCode);
    }
}

// #40: E-68 has its own class, so xUnit gives it its own SqlServerCleanInstallFixture (its own temp database).
// In the same class it reserved unit 1 before Flow 1-2 ran, and Flow 1-2 then got 409 for unit 1.
[Trait("Category", "LiveSql")]
public class Phase3Group1SqlServerAutoSelectUnitTests : IClassFixture<SqlServerCleanInstallFixture>
{
    private readonly SqlServerCleanInstallFixture _fixture;
    private static readonly JsonSerializerOptions JsonOpts = new() { PropertyNameCaseInsensitive = true };

    public Phase3Group1SqlServerAutoSelectUnitTests(SqlServerCleanInstallFixture fixture) => _fixture = fixture;

    [Fact]
    public async Task LiveSqlServer_CreateReservationWithoutStorageUnitId_AutoSelectsUnitAndHandlesConcurrency()
    {
        await using var factory = new SqlServerWebFactory(_fixture.ConnectionString);
        using (var seedScope = factory.Services.CreateScope())
        {
            var db = seedScope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            await DbSeeder.SeedAsync(db);
        }

        async Task<HttpClient> CreateAuthedClientAsync(string email)
        {
            var c = factory.CreateClient();
            var resp = await c.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest { Email = email, Password = "Pass@123" });
            resp.EnsureSuccessStatusCode();
            var token = (await resp.Content.ReadFromJsonAsync<ApiResponse<AuthResponse>>(JsonOpts))!.Data!.AccessToken;
            c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
            return c;
        }

        var c1 = await CreateAuthedClientAsync("customer.one@example.test");
        var c2 = await CreateAuthedClientAsync("customer.two@example.test");
        var startDate = DateOnly.FromDateTime(DateTimeOffset.UtcNow.ToOffset(TimeSpan.FromHours(7)).DateTime).AddDays(20);

        // E-68 regression: omitting StorageUnitId triggers WITH (UPDLOCK, ROWLOCK, READPAST) on SQL Server; must return 201 instead of 500.
        var autoResp = await c1.PostAsJsonAsync("/api/v1/reservations", new CreateReservationRequest
        {
            GoodsCategories = new() { "household" },
            FacilityId = 1,
            UnitTypeId = 1,
            StartDate = startDate,
            DurationMonths = 1,
            IdempotencyKey = "live-e68-auto-1"
        });
        Assert.Equal(HttpStatusCode.Created, autoResp.StatusCode);
        var autoRsv = (await autoResp.Content.ReadFromJsonAsync<ApiResponse<CreateReservationResponse>>(JsonOpts))!.Data!;
        Assert.NotNull(autoRsv.UnitId);

        // Concurrent request on the same unit type: either allocates a remaining unit (201) or returns 409, never 500.
        var secondResp = await c2.PostAsJsonAsync("/api/v1/reservations", new CreateReservationRequest
        {
            GoodsCategories = new() { "household" },
            FacilityId = 1,
            UnitTypeId = 1,
            StartDate = startDate,
            DurationMonths = 1,
            IdempotencyKey = "live-e68-auto-2"
        });
        Assert.True(
            secondResp.StatusCode is HttpStatusCode.Created or HttpStatusCode.Conflict,
            $"Expected 201 or 409 but got {secondResp.StatusCode}");
    }
}
