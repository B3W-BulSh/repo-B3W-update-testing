using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SelfStorageSystem.Application.Interfaces;
using SelfStorageSystem.Contracts.Auth;
using SelfStorageSystem.Contracts.Common;
using SelfStorageSystem.Contracts.Customer.Payments;
using SelfStorageSystem.Contracts.Customer.Rentals;
using SelfStorageSystem.Contracts.Customer.Reservations;
using SelfStorageSystem.Contracts.Manager;
using SelfStorageSystem.Contracts.Staff;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Domain.Enums;
using SelfStorageSystem.Domain.Errors;
using SelfStorageSystem.Infrastructure.Persistence;
using SelfStorageSystem.Infrastructure.Services;
using Xunit;

namespace SelfStorageSystem.Tests;

public class LiquidationThresholdTests
{
    private static readonly JsonSerializerOptions JsonOpts = new() { PropertyNameCaseInsensitive = true };

    private static DateOnly GetFacilityToday()
        => DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));

    private static async Task<HttpClient> CreateClientForAsync(Phase3Group1WebFactory factory, string email, string password)
    {
        var client = factory.CreateClient();
        var loginResp = await client.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest { Email = email, Password = password });
        loginResp.EnsureSuccessStatusCode();
        var loginBody = await loginResp.Content.ReadFromJsonAsync<ApiResponse<AuthResponse>>(JsonOpts);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", loginBody!.Data!.AccessToken);
        return client;
    }

    private static async Task<(long AgreementId, long InvoiceId, long UnitId, long CredentialId)> SeedAgreementAsync(
        Phase3Group1WebFactory factory,
        int daysPastEndDate,
        bool paidInitialInvoice = false,
        int? overduePolicyDays = 4,
        string initialStatus = RentalAgreementStatusConstants.Active,
        bool seedOtherActiveOwner = false,
        bool releaseAllocation = false,
        string? moveOutStatus = null,
        int moveOutDateOffsetFromEndDate = 0)
    {
        var today = GetFacilityToday();
        var now = DateTimeOffset.UtcNow;

        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();

        if (overduePolicyDays.HasValue)
        {
            var existing = await db.PolicyVersions.Where(p => p.PolicyType == "overdue").ToListAsync();
            if (existing.Count > 0) db.PolicyVersions.RemoveRange(existing);

            db.PolicyVersions.Add(new PolicyVersion
            {
                PolicyType = "overdue",
                Version = "2026.4D",
                Content = JsonSerializer.Serialize(new { grace_days = 0, default_after_days = overduePolicyDays.Value }),
                ValidFrom = today.AddDays(-90),
                CreatedBy = 30,
                CreatedAt = now
            });
        }

        const long unitId = 101L;
        var unit = await db.StorageUnits.FindAsync(unitId);
        unit!.PhysicalStatus = StorageUnitStatusConstants.Occupied;

        var agrId = 8000L + Random.Shared.Next(100, 800);
        var endDate = today.AddDays(-daysPastEndDate);

        var agr = new RentalAgreement
        {
            Id = agrId,
            AgreementNo = $"AGR-4D-{agrId}",
            CustomerId = 10,
            FacilityId = 1,
            ReservationId = 0,
            PolicyVersionId = 1,
            StartDate = endDate.AddDays(-30),
            EndDate = endDate,
            MonthlyRateSnapshot = 1_000_000m,
            DepositSnapshot = 1_000_000m,
            DepositBalance = 1_000_000m,
            Status = initialStatus,
            CheckedInAt = now.AddDays(-30 - daysPastEndDate),
            CreatedAt = now.AddDays(-30 - daysPastEndDate),
            UpdatedAt = now
        };
        db.RentalAgreements.Add(agr);

        db.UnitAllocations.Add(new UnitAllocation
        {
            AgreementId = agrId,
            StorageUnitId = unitId,
            AllocationKind = "rental",
            AllocationStartDate = agr.StartDate,
            AllocationEndDate = agr.EndDate,
            Status = releaseAllocation ? AllocationStatusConstants.Released : AllocationStatusConstants.Active,
            EndedAt = releaseAllocation ? now.AddDays(-1) : null,
            CreatedAt = now.AddDays(-30 - daysPastEndDate)
        });

        if (seedOtherActiveOwner)
        {
            var otherAgrId = agrId + 1;
            db.RentalAgreements.Add(new RentalAgreement
            {
                Id = otherAgrId,
                AgreementNo = $"AGR-OTH-{otherAgrId}",
                CustomerId = 11,
                FacilityId = 1,
                ReservationId = 0,
                PolicyVersionId = 1,
                StartDate = today.AddDays(-1),
                EndDate = today.AddDays(29),
                MonthlyRateSnapshot = 1_000_000m,
                DepositSnapshot = 1_000_000m,
                DepositBalance = 1_000_000m,
                Status = RentalAgreementStatusConstants.Active,
                CheckedInAt = now.AddDays(-1),
                CreatedAt = now.AddDays(-1),
                UpdatedAt = now
            });
            db.UnitAllocations.Add(new UnitAllocation
            {
                AgreementId = otherAgrId,
                StorageUnitId = unitId,
                AllocationKind = "rental",
                AllocationStartDate = today.AddDays(-1),
                AllocationEndDate = today.AddDays(29),
                Status = AllocationStatusConstants.Active,
                CreatedAt = now.AddDays(-1)
            });
        }

        var cred = new AccessCredential
        {
            AgreementId = agrId,
            CredentialType = CredentialTypeConstants.Pin,
            SecretDigest = BCrypt.Net.BCrypt.HashPassword("135790"),
            DisplayHint = PinProtectionHelper.Encrypt("135790"),
            Status = CredentialStatusConstants.Active,
            IssuedAt = now.AddDays(-30 - daysPastEndDate),
            CreatedAt = now.AddDays(-30 - daysPastEndDate)
        };
        db.AccessCredentials.Add(cred);

        var inv = new Invoice
        {
            InvoiceNo = $"INV-4D-{agrId}",
            AgreementId = agrId,
            CustomerId = 10,
            BillingPeriod = paidInitialInvoice ? "2026-10" : $"AUTO-OVD-{endDate:yyyyMMdd}",
            IssueDate = paidInitialInvoice ? endDate.AddDays(-30) : endDate,
            DueDate = paidInitialInvoice ? endDate.AddDays(-30) : endDate,
            Currency = "VND",
            SubtotalAmount = 1_000_000m,
            TotalAmount = 1_000_000m,
            PaidAmount = paidInitialInvoice ? 1_000_000m : 0m,
            Status = paidInitialInvoice ? InvoiceStatusConstants.Paid : InvoiceStatusConstants.Open,
            CreatedAt = now.AddDays(-Math.Max(1, daysPastEndDate)),
            UpdatedAt = now
        };
        db.Invoices.Add(inv);

        if (initialStatus == "defaulted")
        {
            db.DelinquencyCases.Add(new DelinquencyCase
            {
                AgreementId = agrId,
                Invoice = inv,
                Status = DelinquencyCaseStatusConstants.TerminationStarted,
                OpenedAt = now.AddDays(-Math.Max(1, daysPastEndDate)),
                GraceEndsAt = now.AddDays(-Math.Max(1, daysPastEndDate)),
                OutstandingSnapshot = 1_000_000m
            });
        }

        if (moveOutStatus != null)
        {
            db.MoveOutRequests.Add(new MoveOutRequest
            {
                AgreementId = agrId,
                RequestedBy = 10,
                RequestedMoveOutDate = endDate.AddDays(moveOutDateOffsetFromEndDate),
                Status = moveOutStatus,
                Reason = "seeded move-out",
                CreatedAt = now.AddDays(-daysPastEndDate - 1),
                UpdatedAt = now.AddDays(-daysPastEndDate - 1)
            });
        }

        await db.SaveChangesAsync();
        return (agrId, inv.Id, unitId, cred.Id);
    }

    private static async Task RunLifecycleAsync(Phase3Group1WebFactory factory)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<IStorageLifecycleService>().RunCycleAsync();
    }

    private static async Task AssertUnchangedAfterRejectedLiquidationAsync(
        Phase3Group1WebFactory factory,
        long agreementId,
        long unitId,
        long credId,
        string expectedAgreementStatus,
        string expectedCredStatus)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
        var agr = await db.RentalAgreements.AsNoTracking().SingleAsync(a => a.Id == agreementId);
        var unit = await db.StorageUnits.AsNoTracking().SingleAsync(u => u.Id == unitId);
        var cred = await db.AccessCredentials.AsNoTracking().SingleAsync(c => c.Id == credId);

        Assert.Equal(expectedAgreementStatus, agr.Status);
        Assert.Equal(1_000_000m, agr.DepositBalance);
        Assert.Equal(StorageUnitStatusConstants.Occupied, unit.PhysicalStatus);
        Assert.Equal(expectedCredStatus, cred.Status);
        Assert.False(await db.Notifications.AnyAsync(n => n.DeduplicationKey == $"liquidated-cust-{agreementId}"));
    }

    [Fact]
    public async Task OnEndDate_CreatesDailyCallTicket_Idempotent_NotOverdue_CannotLiquidate()
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();
        var (agrId, _, _, _) = await SeedAgreementAsync(factory, daysPastEndDate: 0, paidInitialInvoice: true);

        await RunLifecycleAsync(factory);
        await RunLifecycleAsync(factory);

        var today = GetFacilityToday();
        var expectedTicketNo = $"TCK-CALL-{agrId}-{today:yyyyMMdd}";

        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
        var tickets = await db.SupportTickets.AsNoTracking().Where(t => t.AgreementId == agrId).ToListAsync();
        var ticket = Assert.Single(tickets);
        Assert.Equal(expectedTicketNo, ticket.TicketNo);
        Assert.Equal(TicketStatusConstants.Open, ticket.Status);
        Assert.Equal(TicketCategoryConstants.Payment, ticket.Category);
        Assert.Contains("1/5", ticket.Subject);

        var agr = await db.RentalAgreements.AsNoTracking().SingleAsync(a => a.Id == agrId);
        Assert.NotEqual("defaulted", agr.Status);
    }

    [Fact]
    public async Task PaidInitialInvoice_PastEndDateWithoutMoveOut_EntersOverdueSuspendsPinAndCreatesCallTicket()
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();
        var (agrId, _, _, credId) = await SeedAgreementAsync(factory, daysPastEndDate: 2, paidInitialInvoice: true);

        await RunLifecycleAsync(factory);

        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
        var agr = await db.RentalAgreements.AsNoTracking().SingleAsync(a => a.Id == agrId);
        var cred = await db.AccessCredentials.AsNoTracking().SingleAsync(c => c.Id == credId);
        var ticket = await db.SupportTickets.AsNoTracking().SingleAsync(t => t.AgreementId == agrId);

        Assert.Equal(RentalAgreementStatusConstants.Overdue, agr.Status);
        Assert.Equal(CredentialStatusConstants.Suspended, cred.Status);
        Assert.Contains("3/5", ticket.Subject);
        Assert.True(await db.Invoices.AnyAsync(i => i.AgreementId == agrId && i.BillingPeriod!.StartsWith("AUTO-OVD-")));
    }

    [Fact]
    public async Task Day4PastEndDate_StaysOverdue_CanLiquidateFalse_AndLiquidateReturns409()
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();
        var (agrId, _, unitId, credId) = await SeedAgreementAsync(factory, daysPastEndDate: 4, paidInitialInvoice: false);

        await RunLifecycleAsync(factory);

        var mgr = await CreateClientForAsync(factory, "mgr1@test.local", "Pass@123");
        var listResp = await mgr.GetAsync("/api/v1/manager/facilities/1/delinquency-cases");
        listResp.EnsureSuccessStatusCode();
        var cases = (await listResp.Content.ReadFromJsonAsync<ApiResponse<List<ManagerDelinquencyCaseDto>>>(JsonOpts))!.Data!;
        Assert.False(cases.Single(c => c.AgreementId == agrId).CanLiquidate);

        var liqResp = await mgr.PostAsJsonAsync($"/api/v1/manager/agreements/{agrId}/liquidate", new ManagerLiquidateAgreementRequest
        {
            Reason = "Day 4 blocked",
            DeductDeposit = true
        });
        Assert.Equal(HttpStatusCode.Conflict, liqResp.StatusCode);

        await AssertUnchangedAfterRejectedLiquidationAsync(
            factory, agrId, unitId, credId, RentalAgreementStatusConstants.Overdue, CredentialStatusConstants.Suspended);
    }

    [Fact]
    public async Task Day5PastEndDate_BecomesDefaulted_BlocksRenewal_ForfeitsDepositEvenWhenDeductDepositFalse_AndNotifiesCustomer()
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();
        var (agrId, _, unitId, _) = await SeedAgreementAsync(factory, daysPastEndDate: 5, paidInitialInvoice: false);

        await RunLifecycleAsync(factory);

        var cust = await CreateClientForAsync(factory, "cust1@test.local", "Pass@123");
        var renewResp = await cust.PostAsJsonAsync($"/api/v1/rentals/{agrId}/renew", new { durationMonths = 1 });
        Assert.Equal(HttpStatusCode.Conflict, renewResp.StatusCode);

        var mgr = await CreateClientForAsync(factory, "mgr1@test.local", "Pass@123");
        var listResp = await mgr.GetAsync("/api/v1/manager/facilities/1/delinquency-cases");
        listResp.EnsureSuccessStatusCode();
        var cases = (await listResp.Content.ReadFromJsonAsync<ApiResponse<List<ManagerDelinquencyCaseDto>>>(JsonOpts))!.Data!;
        Assert.True(cases.Single(c => c.AgreementId == agrId).CanLiquidate);

        var liqResp = await mgr.PostAsJsonAsync($"/api/v1/manager/agreements/{agrId}/liquidate", new ManagerLiquidateAgreementRequest
        {
            Reason = "Day 5 defaulted liquidation",
            DeductDeposit = false
        });
        Assert.Equal(HttpStatusCode.OK, liqResp.StatusCode);
        var liq = (await liqResp.Content.ReadFromJsonAsync<ApiResponse<ManagerLiquidateAgreementResultDto>>(JsonOpts))!.Data!;
        Assert.Equal(1_000_000m, liq.DeductedDepositAmount);
        Assert.Equal(RentalAgreementStatusConstants.Terminated, liq.AgreementStatus);
        Assert.Equal(StorageUnitStatusConstants.PendingInspection, liq.UnitStatus);

        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
        var agr = await db.RentalAgreements.AsNoTracking().SingleAsync(a => a.Id == agrId);
        var unit = await db.StorageUnits.AsNoTracking().SingleAsync(u => u.Id == unitId);
        Assert.Equal(0m, agr.DepositBalance);
        Assert.Equal(StorageUnitStatusConstants.PendingInspection, unit.PhysicalStatus);
        Assert.True(await db.Notifications.AnyAsync(n => n.DeduplicationKey == $"liquidated-cust-{agrId}" && n.TemplateCode == "AGREEMENT_LIQUIDATED"));
    }

    private static async Task<bool> ListCanLiquidateAsync(HttpClient mgr, long agrId)
    {
        var listResp = await mgr.GetAsync("/api/v1/manager/facilities/1/delinquency-cases");
        listResp.EnsureSuccessStatusCode();
        var cases = (await listResp.Content.ReadFromJsonAsync<ApiResponse<List<ManagerDelinquencyCaseDto>>>(JsonOpts))!.Data!;
        return cases.Single(c => c.AgreementId == agrId).CanLiquidate;
    }

    [Fact]
    public async Task OnTimeMoveOutPending_PaidUp_Day5_StaysActive_NoAutoOvdNoCallTicket_Liquidate409()
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();
        var (agrId, _, unitId, credId) = await SeedAgreementAsync(
            factory, daysPastEndDate: 5, paidInitialInvoice: true,
            moveOutStatus: MoveOutStatusConstants.Requested, moveOutDateOffsetFromEndDate: 0);

        await RunLifecycleAsync(factory);

        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            Assert.False(await db.Invoices.AnyAsync(i => i.AgreementId == agrId && i.BillingPeriod!.StartsWith("AUTO-OVD-")));
            Assert.False(await db.SupportTickets.AnyAsync(t => t.AgreementId == agrId));
        }

        var mgr = await CreateClientForAsync(factory, "mgr1@test.local", "Pass@123");
        var liqResp = await mgr.PostAsJsonAsync($"/api/v1/manager/agreements/{agrId}/liquidate", new ManagerLiquidateAgreementRequest
        {
            Reason = "On-time move-out pending",
            DeductDeposit = false
        });
        Assert.Equal(HttpStatusCode.Conflict, liqResp.StatusCode);

        await AssertUnchangedAfterRejectedLiquidationAsync(
            factory, agrId, unitId, credId, RentalAgreementStatusConstants.Active, CredentialStatusConstants.Active);
    }

    [Fact]
    public async Task OnTimeMoveOutPending_UnpaidDebt_Day5_OverdueNotDefaulted_CanLiquidateFalse_Liquidate409()
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();
        var (agrId, _, unitId, credId) = await SeedAgreementAsync(
            factory, daysPastEndDate: 5, paidInitialInvoice: false,
            moveOutStatus: MoveOutStatusConstants.Scheduled, moveOutDateOffsetFromEndDate: -1);

        await RunLifecycleAsync(factory);

        var mgr = await CreateClientForAsync(factory, "mgr1@test.local", "Pass@123");
        Assert.False(await ListCanLiquidateAsync(mgr, agrId));

        var liqResp = await mgr.PostAsJsonAsync($"/api/v1/manager/agreements/{agrId}/liquidate", new ManagerLiquidateAgreementRequest
        {
            Reason = "On-time move-out with debt",
            DeductDeposit = false
        });
        Assert.Equal(HttpStatusCode.Conflict, liqResp.StatusCode);

        await AssertUnchangedAfterRejectedLiquidationAsync(
            factory, agrId, unitId, credId, RentalAgreementStatusConstants.Overdue, CredentialStatusConstants.Suspended);
    }

    [Fact]
    public async Task OnTimeMoveOutPending_AlreadyDefaulted_CanLiquidateFalse_Liquidate409()
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();
        var (agrId, _, unitId, credId) = await SeedAgreementAsync(
            factory, daysPastEndDate: 6, paidInitialInvoice: false, initialStatus: "defaulted",
            moveOutStatus: MoveOutStatusConstants.InspectionPending, moveOutDateOffsetFromEndDate: 0);

        await RunLifecycleAsync(factory);

        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            Assert.True(await db.Notifications.AnyAsync(n =>
                n.TemplateCode == "AGREEMENT_OVERDUE"
                && n.Status == "sent"
                && n.DeduplicationKey!.StartsWith($"overdue-cust-{agrId}-")));
        }

        var mgr = await CreateClientForAsync(factory, "mgr1@test.local", "Pass@123");
        Assert.False(await ListCanLiquidateAsync(mgr, agrId));

        var liqResp = await mgr.PostAsJsonAsync($"/api/v1/manager/agreements/{agrId}/liquidate", new ManagerLiquidateAgreementRequest
        {
            Reason = "On-time move-out already defaulted",
            DeductDeposit = false
        });
        Assert.Equal(HttpStatusCode.Conflict, liqResp.StatusCode);

        await AssertUnchangedAfterRejectedLiquidationAsync(
            factory, agrId, unitId, credId, "defaulted", CredentialStatusConstants.Suspended);
    }

    [Theory]
    [InlineData(MoveOutStatusConstants.Requested, 1)]
    [InlineData(MoveOutStatusConstants.Cancelled, 0)]
    public async Task NotOnTimeMoveOut_Day5_StillDefaultsAndCanLiquidate(string moveOutStatus, int moveOutDateOffsetFromEndDate)
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();
        var (agrId, _, _, _) = await SeedAgreementAsync(
            factory, daysPastEndDate: 5, paidInitialInvoice: false,
            moveOutStatus: moveOutStatus, moveOutDateOffsetFromEndDate: moveOutDateOffsetFromEndDate);

        await RunLifecycleAsync(factory);

        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            var agr = await db.RentalAgreements.AsNoTracking().SingleAsync(a => a.Id == agrId);
            Assert.Equal("defaulted", agr.Status);
        }

        var mgr = await CreateClientForAsync(factory, "mgr1@test.local", "Pass@123");
        Assert.True(await ListCanLiquidateAsync(mgr, agrId));

        var liqResp = await mgr.PostAsJsonAsync($"/api/v1/manager/agreements/{agrId}/liquidate", new ManagerLiquidateAgreementRequest
        {
            Reason = "Not on-time move-out",
            DeductDeposit = false
        });
        Assert.Equal(HttpStatusCode.OK, liqResp.StatusCode);
        var liq = (await liqResp.Content.ReadFromJsonAsync<ApiResponse<ManagerLiquidateAgreementResultDto>>(JsonOpts))!.Data!;
        Assert.Equal(1_000_000m, liq.DeductedDepositAmount);
    }

    [Fact]
    public async Task SettledAfterEndDate_MovesToExpiredWithoutPinRestore_BlocksRenewal_AllowsMoveOut()
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();
        var (agrId, invId, _, credId) = await SeedAgreementAsync(factory, daysPastEndDate: 2, paidInitialInvoice: false);

        await RunLifecycleAsync(factory);

        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            var inv = await db.Invoices.SingleAsync(i => i.Id == invId);
            inv.PaidAmount = inv.TotalAmount;
            inv.Status = InvoiceStatusConstants.Paid;
            await db.SaveChangesAsync();
        }

        await RunLifecycleAsync(factory);

        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            var agr = await db.RentalAgreements.AsNoTracking().SingleAsync(a => a.Id == agrId);
            var cred = await db.AccessCredentials.AsNoTracking().SingleAsync(c => c.Id == credId);
            var dCase = await db.DelinquencyCases.AsNoTracking().SingleAsync(c => c.AgreementId == agrId);

            Assert.Equal("expired", agr.Status);
            Assert.Equal(CredentialStatusConstants.Suspended, cred.Status);
            Assert.Equal(DelinquencyCaseStatusConstants.Cured, dCase.Status);
        }

        var cust = await CreateClientForAsync(factory, "cust1@test.local", "Pass@123");
        var renewResp = await cust.PostAsJsonAsync($"/api/v1/rentals/{agrId}/renew", new { durationMonths = 1 });
        Assert.Equal(HttpStatusCode.Conflict, renewResp.StatusCode);

        var moveOutResp = await cust.PostAsJsonAsync($"/api/v1/rentals/{agrId}/move-out", new
        {
            requestedMoveOutDate = GetFacilityToday(),
            reason = "Collect goods after settling overdue debt"
        });
        Assert.Equal(HttpStatusCode.Created, moveOutResp.StatusCode);
    }

    [Theory]
    [InlineData("deleted")]
    [InlineData("failed")]
    [InlineData("stale")]
    public async Task Liquidate_WithMissingFailedOrStaleOverdueNotice_Returns409AndCanLiquidateFalse(string noticeMutation)
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();
        var (agrId, _, unitId, credId) = await SeedAgreementAsync(factory, daysPastEndDate: 5, paidInitialInvoice: false);
        await RunLifecycleAsync(factory);

        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            var notices = await db.Notifications
                .Where(n => n.UserId == 10 && n.TemplateCode == "AGREEMENT_OVERDUE" && n.DeduplicationKey != null && n.DeduplicationKey.StartsWith($"overdue-cust-{agrId}-"))
                .ToListAsync();
            Assert.NotEmpty(notices);

            if (noticeMutation == "deleted")
            {
                db.Notifications.RemoveRange(notices);
            }
            else if (noticeMutation == "failed")
            {
                foreach (var n in notices)
                {
                    n.Status = "failed";
                    n.SentAt = null;
                }
            }
            else if (noticeMutation == "stale")
            {
                var oldDate = GetFacilityToday().AddDays(-30);
                foreach (var n in notices)
                {
                    n.SentAt = DateTimeOffset.UtcNow.AddDays(-30);
                    n.DeduplicationKey = $"overdue-cust-{agrId}-{oldDate:yyyyMMdd}";
                }
            }
            await db.SaveChangesAsync();
        }

        var mgr = await CreateClientForAsync(factory, "mgr1@test.local", "Pass@123");
        var cases = (await (await mgr.GetAsync("/api/v1/manager/facilities/1/delinquency-cases"))
            .Content.ReadFromJsonAsync<ApiResponse<List<ManagerDelinquencyCaseDto>>>(JsonOpts))!.Data!;
        Assert.False(cases.Single(c => c.AgreementId == agrId).CanLiquidate);

        var liqResp = await mgr.PostAsJsonAsync($"/api/v1/manager/agreements/{agrId}/liquidate", new ManagerLiquidateAgreementRequest
        {
            Reason = "Invalid notice",
            DeductDeposit = true
        });
        Assert.Equal(HttpStatusCode.Conflict, liqResp.StatusCode);

        await AssertUnchangedAfterRejectedLiquidationAsync(
            factory, agrId, unitId, credId, "defaulted", CredentialStatusConstants.Suspended);
    }

    [Theory]
    [InlineData(true, false)]
    [InlineData(false, true)]
    public async Task Liquidate_Day5WithMissingAllocationOrOtherActiveOwner_CanLiquidateFalseAndReturns409(bool releaseAllocation, bool otherActiveOwner)
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();
        var (agrId, _, _, _) = await SeedAgreementAsync(
            factory,
            daysPastEndDate: 5,
            paidInitialInvoice: false,
            initialStatus: "defaulted",
            releaseAllocation: releaseAllocation,
            seedOtherActiveOwner: otherActiveOwner);

        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            var today = GetFacilityToday();
            db.Notifications.Add(new Notification
            {
                UserId = 10,
                Channel = "in_app",
                TemplateCode = "AGREEMENT_OVERDUE",
                Subject = "Overdue",
                Payload = "{}",
                Status = "sent",
                ScheduledAt = DateTimeOffset.UtcNow,
                SentAt = DateTimeOffset.UtcNow,
                Attempts = 1,
                DeduplicationKey = $"overdue-cust-{agrId}-{today:yyyyMMdd}",
                CreatedAt = DateTimeOffset.UtcNow
            });
            await db.SaveChangesAsync();
        }

        var mgr = await CreateClientForAsync(factory, "mgr1@test.local", "Pass@123");
        var cases = (await (await mgr.GetAsync("/api/v1/manager/facilities/1/delinquency-cases"))
            .Content.ReadFromJsonAsync<ApiResponse<List<ManagerDelinquencyCaseDto>>>(JsonOpts))!.Data!;
        Assert.False(cases.Single(c => c.AgreementId == agrId).CanLiquidate);

        var liqResp = await mgr.PostAsJsonAsync($"/api/v1/manager/agreements/{agrId}/liquidate", new ManagerLiquidateAgreementRequest
        {
            Reason = "Allocation guard parity",
            DeductDeposit = true
        });
        Assert.Equal(HttpStatusCode.Conflict, liqResp.StatusCode);
    }

    [Fact]
    public async Task Liquidate_ManuallyForcedDefaultedOnDay2WithoutNotice_Returns409()
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();
        var (agrId, _, unitId, credId) = await SeedAgreementAsync(factory, daysPastEndDate: 2, initialStatus: "defaulted");

        var mgr = await CreateClientForAsync(factory, "mgr1@test.local", "Pass@123");
        var liqResp = await mgr.PostAsJsonAsync($"/api/v1/manager/agreements/{agrId}/liquidate", new ManagerLiquidateAgreementRequest
        {
            Reason = "Manual defaulted day 2",
            DeductDeposit = true
        });
        Assert.Equal(HttpStatusCode.Conflict, liqResp.StatusCode);

        await AssertUnchangedAfterRejectedLiquidationAsync(
            factory, agrId, unitId, credId, "defaulted", CredentialStatusConstants.Active);
    }
}

[Trait("Category", "LiveSql")]
public class LiquidationThresholdLiveSqlTests : IClassFixture<SqlServerCleanInstallFixture>
{
    private readonly SqlServerCleanInstallFixture _fixture;
    private static readonly JsonSerializerOptions JsonOpts = new() { PropertyNameCaseInsensitive = true };

    public LiquidationThresholdLiveSqlTests(SqlServerCleanInstallFixture fixture) => _fixture = fixture;

    [Fact]
    public async Task LiveSqlServer_ConcurrentLiquidationAndTriggers_Enforce4DayRules()
    {
        await using var factory = new SqlServerWebFactory(_fixture.ConnectionString);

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

        var cust = factory.CreateClient();
        cust.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", await LoginAsync("customer.one@example.test"));
        var staff = factory.CreateClient();
        staff.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", await LoginAsync("staff.hcm@example.test"));
        var mgrToken = await LoginAsync("manager.hcm@example.test");

        var today = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));
        var rsvResp = await cust.PostAsJsonAsync("/api/v1/reservations", new CreateReservationRequest
        {
            GoodsCategories = new() { "household" },
            FacilityId = 1,
            UnitTypeId = 1,
            StorageUnitId = 2,
            StartDate = today,
            DurationMonths = 1,
            IdempotencyKey = $"sql-4d-{Guid.NewGuid():N}"
        });
        Assert.Equal(HttpStatusCode.Created, rsvResp.StatusCode);
        var rsv = (await rsvResp.Content.ReadFromJsonAsync<ApiResponse<CreateReservationResponse>>(JsonOpts))!.Data!;

        var chk = (await (await cust.PostAsJsonAsync("/api/v1/payments/checkout", new CreateCheckoutRequest { ReservationId = rsv.ReservationId }))
            .Content.ReadFromJsonAsync<ApiResponse<CheckoutResponse>>(JsonOpts))!.Data!;

        var hook = factory.CreateClient();
        hook.DefaultRequestHeaders.Add("X-Api-Key", factory.SePayApiKey);
        await hook.PostAsJsonAsync("/api/v1/webhooks/sepay", new SePayWebhookPayload
        {
            Id = Random.Shared.NextInt64(100000, 9999999),
            Gateway = "MBBank",
            TransferType = "in",
            TransferAmount = chk.Amount,
            Content = chk.VietQr!.TransferContent,
            ReferenceCode = $"FT-SQL-4D-{Guid.NewGuid():N}"
        });

        await CheckInAssignmentTestHelper.AssignStaffAsync(factory.Services, rsv.ReservationId, "staff.hcm@example.test");
        factory.Desk.Set(today, 11);
        var ciResp = await staff.PostAsJsonAsync("/api/v1/staff/check-ins/confirm", new ConfirmCheckInRequest
        {
            ReservationId = rsv.ReservationId,
            IdentityVerification = new IdentityVerificationInput
            {
                Method = "government_id",
                DocumentNumber = await _fixture.GetIdentityNumberByEmailAsync("customer.one@example.test"),
                FullNameMatched = true,
                Notes = "CCCD OK"
            },
            Inspection = new CheckInInspectionInput
            {
                OverallCondition = "good",
                Summary = "Clean",
                Items = [new CheckInInspectionItemInput { ItemName = "Door", Condition = "good" }]
            },
            CustomerSignatureRef = "sig-c",
            StaffSignatureRef = "sig-s",
            Notes = "OK"
        });
        ciResp.EnsureSuccessStatusCode();
        var checkedIn = (await ciResp.Content.ReadFromJsonAsync<ApiResponse<ConfirmCheckInResponse>>(JsonOpts))!.Data!;
        var agrId = checkedIn.AgreementId;

        await using (var ageScope = factory.Services.CreateAsyncScope())
        {
            var db = ageScope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            var agr = await db.RentalAgreements.FirstAsync(a => a.Id == agrId);
            agr.StartDate = today.AddDays(-35);
            agr.EndDate = today.AddDays(-5);
            await db.SaveChangesAsync();

            await ageScope.ServiceProvider.GetRequiredService<IStorageLifecycleService>().RunCycleAsync();
        }

        // Verify concurrent liquidation: one 200, one 409, single MoveOutRequest & single notification
        var mgr1 = factory.CreateClient();
        var mgr2 = factory.CreateClient();
        mgr1.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", mgrToken);
        mgr2.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", mgrToken);

        var reqBody = new ManagerLiquidateAgreementRequest { Reason = "Concurrent SQL check", DeductDeposit = false };
        var responses = await Task.WhenAll(
            mgr1.PostAsJsonAsync($"/api/v1/manager/agreements/{agrId}/liquidate", reqBody),
            mgr2.PostAsJsonAsync($"/api/v1/manager/agreements/{agrId}/liquidate", reqBody));

        Assert.Single(responses, r => r.StatusCode == HttpStatusCode.OK);
        Assert.Single(responses, r => r.StatusCode == HttpStatusCode.Conflict);

        await using (var verifyScope = factory.Services.CreateAsyncScope())
        {
            var db = verifyScope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            Assert.Equal(1, await db.MoveOutRequests.CountAsync(m => m.AgreementId == agrId));
            Assert.Equal(1, await db.Notifications.CountAsync(n => n.DeduplicationKey == $"liquidated-cust-{agrId}"));

            // Verify trigger blocks terminated -> active and defaulted -> active
            var ex = await Assert.ThrowsAsync<Microsoft.Data.SqlClient.SqlException>(() =>
                db.Database.ExecuteSqlInterpolatedAsync($"UPDATE [core].[rental_agreements] SET status = 'active' WHERE id = {agrId}"));
            Assert.Equal(51052, ex.Number);
        }
    }

    [Fact]
    public async Task LiveSqlServer_TriggerAndStoredProc_EnforceOverdueExpiredAnd4DayDefault()
    {
        await using var factory = new SqlServerWebFactory(_fixture.ConnectionString);
        var today = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));
        var now = DateTimeOffset.UtcNow;

        long agrDay4Id;
        long agrDay5Id;
        long agrExpireId;

        await using (var scope = factory.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            await DbSeeder.SeedAsync(db);

            var cust = await db.Users.AsNoTracking().FirstAsync(u => u.Email == "customer.one@example.test");
            var startDate = today.AddDays(-35);
            var rate = await db.FacilityRates.AsNoTracking()
                .Where(r => r.FacilityId == 1 && r.ValidFrom <= startDate && (r.ValidTo == null || r.ValidTo > startDate))
                .OrderByDescending(r => r.ValidFrom)
                .FirstAsync();
            var pvId = await db.PolicyVersions.AsNoTracking().Select(p => p.Id).FirstAsync();

            async Task<long> AddOverdueAgreementAsync(string suffix, int daysPastEnd)
            {
                var res = new Reservation
                {
                    ReservationCode = $"RES-SP-{suffix}-{Random.Shared.Next(1000, 9999)}",
                    CustomerId = cust.Id,
                    FacilityId = 1,
                    UnitTypeId = rate.UnitTypeId,
                    FacilityRateId = rate.Id,
                    StartDate = startDate,
                    EndDate = startDate.AddMonths(1),
                    MonthlyRateSnapshot = rate.MonthlyRate,
                    DepositSnapshot = rate.DepositAmount,
                    BookingFeeSnapshot = rate.BookingFee,
                    QuotedTotal = rate.MonthlyRate + rate.DepositAmount + rate.BookingFee,
                    HoldUntil = now.AddDays(-35).AddMinutes(15),
                    Status = ReservationStatusConstants.CheckedIn,
                    CreatedAt = now.AddDays(-35),
                    UpdatedAt = now
                };
                db.Reservations.Add(res);
                await db.SaveChangesAsync();

                var a = new RentalAgreement
                {
                    AgreementNo = $"AGR-SP-{suffix}-{Random.Shared.Next(1000, 9999)}",
                    CustomerId = cust.Id,
                    FacilityId = 1,
                    ReservationId = res.Id,
                    PolicyVersionId = pvId,
                    StartDate = today.AddDays(-35),
                    EndDate = today.AddDays(-daysPastEnd),
                    MonthlyRateSnapshot = rate.MonthlyRate,
                    DepositSnapshot = rate.DepositAmount,
                    DepositBalance = rate.DepositAmount,
                    Status = RentalAgreementStatusConstants.Active,
                    CheckedInAt = now.AddDays(-35),
                    CreatedAt = now.AddDays(-35),
                    UpdatedAt = now
                };
                db.RentalAgreements.Add(a);
                await db.SaveChangesAsync();

                await db.Database.ExecuteSqlInterpolatedAsync(
                    $"UPDATE [core].[rental_agreements] SET status = 'overdue' WHERE id = {a.Id}");

                var inv = new Invoice
                {
                    InvoiceNo = $"INV-SP-{a.Id}",
                    AgreementId = a.Id,
                    CustomerId = cust.Id,
                    BillingPeriod = $"SP-{a.Id}",
                    IssueDate = today.AddDays(-daysPastEnd),
                    DueDate = today.AddDays(-daysPastEnd),
                    Currency = "VND",
                    SubtotalAmount = 1_000_000m,
                    TotalAmount = 1_000_000m,
                    PaidAmount = 0m,
                    Status = InvoiceStatusConstants.Draft,
                    CreatedAt = now.AddDays(-daysPastEnd),
                    UpdatedAt = now
                };
                db.Invoices.Add(inv);
                await db.SaveChangesAsync();
                await db.Database.ExecuteSqlInterpolatedAsync(
                    $"UPDATE [core].[invoices] SET status = 'open' WHERE id = {inv.Id}");
                await db.Database.ExecuteSqlInterpolatedAsync(
                    $"UPDATE [core].[invoices] SET status = 'overdue' WHERE id = {inv.Id}");

                return a.Id;
            }

            agrDay4Id = await AddOverdueAgreementAsync("D4", 4);
            agrDay5Id = await AddOverdueAgreementAsync("D5", 5);
            agrExpireId = await AddOverdueAgreementAsync("EXP", 2);

            await db.Database.ExecuteSqlRawAsync("EXEC [core].[sp_process_overdue_accounts]");

            var a4 = await db.RentalAgreements.AsNoTracking().SingleAsync(a => a.Id == agrDay4Id);
            var a5 = await db.RentalAgreements.AsNoTracking().SingleAsync(a => a.Id == agrDay5Id);
            Assert.Equal("overdue", a4.Status);
            Assert.Equal("defaulted", a5.Status);

            // Trigger: overdue -> expired -> move_out_scheduled succeeds; defaulted -> active throws 51052
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"UPDATE [core].[rental_agreements] SET status = 'expired' WHERE id = {agrExpireId}");
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"UPDATE [core].[rental_agreements] SET status = 'move_out_scheduled' WHERE id = {agrExpireId}");

            var ex = await Assert.ThrowsAsync<Microsoft.Data.SqlClient.SqlException>(() =>
                db.Database.ExecuteSqlInterpolatedAsync($"UPDATE [core].[rental_agreements] SET status = 'active' WHERE id = {agrDay5Id}"));
            Assert.Equal(51052, ex.Number);
        }
    }
}
