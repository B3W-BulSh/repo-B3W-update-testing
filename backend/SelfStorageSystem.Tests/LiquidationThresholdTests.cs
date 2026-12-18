using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SelfStorageSystem.Application.Interfaces;
using SelfStorageSystem.Contracts.Auth;
using SelfStorageSystem.Contracts.Common;
using SelfStorageSystem.Contracts.Manager;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Infrastructure.Common;
using SelfStorageSystem.Infrastructure.Persistence;
using SelfStorageSystem.Infrastructure.Services;

namespace SelfStorageSystem.Tests;

public class LiquidationThresholdTests
{
    private static readonly JsonSerializerOptions JsonOpts = new() { PropertyNameCaseInsensitive = true };

    private static async Task<HttpClient> CreateManagerClientAsync(Phase3Group1WebFactory factory)
    {
        var authClient = factory.CreateClient();
        var resp = await authClient.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest
        {
            Email = "mgr1@test.local",
            Password = "Pass@123"
        });
        resp.EnsureSuccessStatusCode();
        var body = await resp.Content.ReadFromJsonAsync<ApiResponse<AuthResponse>>(JsonOpts);

        var mgrClient = factory.CreateClient();
        mgrClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", body!.Data!.AccessToken);
        return mgrClient;
    }

    private static async Task<(long AgreementId, long InvoiceId, long UnitId, long CredId)> SeedOverdueAgreementAsync(
        Phase3Group1WebFactory factory,
        int invoiceDaysPastDue,
        int agreementEndDaysAgo,
        string initialStatus = RentalAgreementStatusConstants.Active)
    {
        var today = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));
        var now = DateTimeOffset.UtcNow;
        var suffix = Random.Shared.Next(10000, 99999);

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();

        var unit = new StorageUnit
        {
            FacilityId = 1,
            UnitTypeId = 1,
            UnitCode = $"LIQ-{suffix}",
            PhysicalStatus = StorageUnitStatusConstants.Occupied,
            CreatedAt = now.AddDays(-90),
            UpdatedAt = now.AddDays(-90)
        };
        db.StorageUnits.Add(unit);
        await db.SaveChangesAsync();

        var endDate = today.AddDays(-agreementEndDaysAgo);
        var startDate = endDate.AddMonths(-1);
        var agr = new RentalAgreement
        {
            AgreementNo = $"AGR-LIQ-{suffix}",
            CustomerId = 10,
            FacilityId = 1,
            StartDate = startDate,
            EndDate = endDate,
            MonthlyRateSnapshot = 1_000_000m,
            DepositBalance = 1_000_000m,
            Status = initialStatus,
            CreatedAt = now.AddDays(-90),
            UpdatedAt = now.AddDays(-90)
        };
        db.RentalAgreements.Add(agr);
        await db.SaveChangesAsync();

        db.UnitAllocations.Add(new UnitAllocation
        {
            AgreementId = agr.Id,
            StorageUnitId = unit.Id,
            AllocationKind = AllocationKindConstants.Rental,
            AllocationStartDate = agr.StartDate,
            AllocationEndDate = agr.EndDate,
            Status = AllocationStatusConstants.Active,
            CreatedAt = now.AddDays(-90)
        });

        var cred = new AccessCredential
        {
            AgreementId = agr.Id,
            CredentialType = CredentialTypeConstants.Pin,
            SecretDigest = BCrypt.Net.BCrypt.HashPassword("123456"),
            DisplayHint = PinProtectionHelper.Encrypt("123456"),
            Status = CredentialStatusConstants.Active,
            IssuedAt = now.AddDays(-90),
            CreatedAt = now.AddDays(-90)
        };
        db.AccessCredentials.Add(cred);

        var inv = new Invoice
        {
            InvoiceNo = $"INV-LIQ-{suffix}",
            AgreementId = agr.Id,
            CustomerId = 10,
            BillingPeriod = "2026-08",
            IssueDate = today.AddDays(-(invoiceDaysPastDue + 5)),
            DueDate = today.AddDays(-invoiceDaysPastDue),
            Currency = "VND",
            SubtotalAmount = 1_000_000m,
            TotalAmount = 1_000_000m,
            PaidAmount = 0m,
            Status = InvoiceStatusConstants.Open,
            CreatedAt = now.AddDays(-(invoiceDaysPastDue + 5)),
            UpdatedAt = now.AddDays(-(invoiceDaysPastDue + 5))
        };
        db.Invoices.Add(inv);
        await db.SaveChangesAsync();

        return (agr.Id, inv.Id, unit.Id, cred.Id);
    }

    private static async Task RunLifecycleAsync(Phase3Group1WebFactory factory)
    {
        using var scope = factory.Services.CreateScope();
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
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();

        var agr = await db.RentalAgreements.FindAsync(agreementId);
        Assert.NotNull(agr);
        Assert.Equal(expectedAgreementStatus, agr!.Status);
        Assert.Equal(1_000_000m, agr.DepositBalance);

        var unit = await db.StorageUnits.FindAsync(unitId);
        Assert.Equal(StorageUnitStatusConstants.Occupied, unit!.PhysicalStatus);

        var cred = await db.AccessCredentials.FindAsync(credId);
        Assert.Equal(expectedCredStatus, cred!.Status);

        Assert.False(await db.AuditLogs.AnyAsync(a => a.Action == "agreement_liquidated" && a.EntityId == agreementId.ToString()));
        Assert.False(await db.Notifications.AnyAsync(n => n.TemplateCode == "AGREEMENT_LIQUIDATED" && n.DeduplicationKey == $"liquidated-cust-{agreementId}"));
    }

    [Theory]
    [InlineData(5)]
    [InlineData(30)]
    public async Task Liquidate_AtOrBelow30DaysOverdue_Returns409_AndPreservesState(int daysPastDue)
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();
        var (agrId, _, unitId, credId) = await SeedOverdueAgreementAsync(factory, daysPastDue, daysPastDue);
        await RunLifecycleAsync(factory);

        var mgr = await CreateManagerClientAsync(factory);

        var listResp = await mgr.GetAsync("/api/v1/manager/facilities/1/delinquency-cases");
        listResp.EnsureSuccessStatusCode();
        var cases = (await listResp.Content.ReadFromJsonAsync<ApiResponse<List<ManagerDelinquencyCaseDto>>>(JsonOpts))!.Data!;
        var dc = cases.Single(c => c.AgreementId == agrId);
        Assert.False(dc.CanLiquidate);

        var liqResp = await mgr.PostAsJsonAsync($"/api/v1/manager/agreements/{agrId}/liquidate", new ManagerLiquidateAgreementRequest
        {
            Reason = "Too early",
            DeductDeposit = true
        });
        Assert.Equal(HttpStatusCode.Conflict, liqResp.StatusCode);

        await AssertUnchangedAfterRejectedLiquidationAsync(
            factory, agrId, unitId, credId, RentalAgreementStatusConstants.Overdue, CredentialStatusConstants.Suspended);
    }

    [Fact]
    public async Task Liquidate_Day31WithDebtAndValidOverdueNotice_Returns200_AndNotifiesCustomer()
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();
        var (agrId, _, _, _) = await SeedOverdueAgreementAsync(factory, 31, 31);
        await RunLifecycleAsync(factory);

        var mgr = await CreateManagerClientAsync(factory);

        var listResp = await mgr.GetAsync("/api/v1/manager/facilities/1/delinquency-cases");
        listResp.EnsureSuccessStatusCode();
        var cases = (await listResp.Content.ReadFromJsonAsync<ApiResponse<List<ManagerDelinquencyCaseDto>>>(JsonOpts))!.Data!;
        var dc = cases.Single(c => c.AgreementId == agrId);
        Assert.True(dc.CanLiquidate);

        var liqResp = await mgr.PostAsJsonAsync($"/api/v1/manager/agreements/{agrId}/liquidate", new ManagerLiquidateAgreementRequest
        {
            Reason = "Defaulted past 30 days",
            DeductDeposit = true
        });
        Assert.Equal(HttpStatusCode.OK, liqResp.StatusCode);
        var data = (await liqResp.Content.ReadFromJsonAsync<ApiResponse<ManagerLiquidateAgreementResultDto>>(JsonOpts))!.Data!;
        Assert.Equal(RentalAgreementStatusConstants.Terminated, data.AgreementStatus);
        Assert.Equal(1_000_000m, data.DeductedDepositAmount);

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
        var customerNotice = await db.Notifications.FirstOrDefaultAsync(n =>
            n.UserId == 10 &&
            n.TemplateCode == "AGREEMENT_LIQUIDATED" &&
            n.DeduplicationKey == $"liquidated-cust-{agrId}");
        Assert.NotNull(customerNotice);
        Assert.Equal("sent", customerNotice!.Status);
        Assert.NotNull(customerNotice.SentAt);
    }

    [Fact]
    public async Task Liquidate_Day31AfterInvoicePaidInFull_Returns409_AndLifecycleRecoversAgreement()
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();
        var (agrId, invId, unitId, credId) = await SeedOverdueAgreementAsync(factory, 31, 31);
        await RunLifecycleAsync(factory);

        // Simulate full payment of the overdue invoice
        using (var payScope = factory.Services.CreateScope())
        {
            var db = payScope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            var inv = await db.Invoices.FindAsync(invId);
            inv!.PaidAmount = inv.TotalAmount;
            inv.Status = InvoiceStatusConstants.Paid;
            await db.SaveChangesAsync();
        }

        var mgr = await CreateManagerClientAsync(factory);

        // Even BEFORE the next lifecycle cycle runs, liquidation MUST be blocked (409)
        var liqBeforeJob = await mgr.PostAsJsonAsync($"/api/v1/manager/agreements/{agrId}/liquidate", new ManagerLiquidateAgreementRequest
        {
            Reason = "Already paid",
            DeductDeposit = true
        });
        Assert.Equal(HttpStatusCode.Conflict, liqBeforeJob.StatusCode);
        await AssertUnchangedAfterRejectedLiquidationAsync(
            factory, agrId, unitId, credId, "defaulted", CredentialStatusConstants.Suspended);

        // Running lifecycle job recovers defaulted -> active, cures delinquency case, restores PIN
        await RunLifecycleAsync(factory);

        var liqAfterJob = await mgr.PostAsJsonAsync($"/api/v1/manager/agreements/{agrId}/liquidate", new ManagerLiquidateAgreementRequest
        {
            Reason = "Already paid after job",
            DeductDeposit = true
        });
        Assert.Equal(HttpStatusCode.Conflict, liqAfterJob.StatusCode);

        await AssertUnchangedAfterRejectedLiquidationAsync(
            factory, agrId, unitId, credId, RentalAgreementStatusConstants.Active, CredentialStatusConstants.Active);
    }

    [Theory]
    [InlineData("deleted")]
    [InlineData("failed")]
    [InlineData("stale")]
    public async Task Liquidate_Day31WithoutValidCurrentCycleNotice_Returns409(string noticeMutation)
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();
        var (agrId, _, unitId, credId) = await SeedOverdueAgreementAsync(factory, 31, 31);
        await RunLifecycleAsync(factory);

        using (var scope = factory.Services.CreateScope())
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
                var oldDate = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7).AddDays(-95));
                foreach (var n in notices)
                {
                    n.SentAt = DateTimeOffset.UtcNow.AddDays(-95);
                    n.DeduplicationKey = $"overdue-cust-{agrId}-{oldDate:yyyyMMdd}";
                }
            }

            await db.SaveChangesAsync();
        }

        var mgr = await CreateManagerClientAsync(factory);

        var listResp = await mgr.GetAsync("/api/v1/manager/facilities/1/delinquency-cases");
        listResp.EnsureSuccessStatusCode();
        var cases = (await listResp.Content.ReadFromJsonAsync<ApiResponse<List<ManagerDelinquencyCaseDto>>>(JsonOpts))!.Data!;
        Assert.False(cases.Single(c => c.AgreementId == agrId).CanLiquidate);

        var liqResp = await mgr.PostAsJsonAsync($"/api/v1/manager/agreements/{agrId}/liquidate", new ManagerLiquidateAgreementRequest
        {
            Reason = "Invalid notice case",
            DeductDeposit = true
        });
        Assert.Equal(HttpStatusCode.Conflict, liqResp.StatusCode);

        await AssertUnchangedAfterRejectedLiquidationAsync(
            factory, agrId, unitId, credId, "defaulted", CredentialStatusConstants.Suspended);
    }

    [Fact]
    public async Task Liquidate_ManuallyForcedDefaultedOnDay5WithoutNotice_Returns409()
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();
        var (agrId, _, unitId, credId) = await SeedOverdueAgreementAsync(factory, 5, 5, initialStatus: "defaulted");

        var mgr = await CreateManagerClientAsync(factory);
        var liqResp = await mgr.PostAsJsonAsync($"/api/v1/manager/agreements/{agrId}/liquidate", new ManagerLiquidateAgreementRequest
        {
            Reason = "Manual defaulted on day 5",
            DeductDeposit = true
        });
        Assert.Equal(HttpStatusCode.Conflict, liqResp.StatusCode);

        await AssertUnchangedAfterRejectedLiquidationAsync(
            factory, agrId, unitId, credId, "defaulted", CredentialStatusConstants.Active);
    }

    [Fact]
    public async Task Liquidate_AgreementEnded31DaysAgo_ButInvoiceOnly5DaysOverdue_StaysOverdueAndReturns409()
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();
        var (agrId, _, unitId, credId) = await SeedOverdueAgreementAsync(factory, invoiceDaysPastDue: 5, agreementEndDaysAgo: 31);
        await RunLifecycleAsync(factory);

        var mgr = await CreateManagerClientAsync(factory);

        var listResp = await mgr.GetAsync("/api/v1/manager/facilities/1/delinquency-cases");
        listResp.EnsureSuccessStatusCode();
        var cases = (await listResp.Content.ReadFromJsonAsync<ApiResponse<List<ManagerDelinquencyCaseDto>>>(JsonOpts))!.Data!;
        Assert.False(cases.Single(c => c.AgreementId == agrId).CanLiquidate);

        var liqResp = await mgr.PostAsJsonAsync($"/api/v1/manager/agreements/{agrId}/liquidate", new ManagerLiquidateAgreementRequest
        {
            Reason = "Invoice only 5 days past due",
            DeductDeposit = true
        });
        Assert.Equal(HttpStatusCode.Conflict, liqResp.StatusCode);

        await AssertUnchangedAfterRejectedLiquidationAsync(
            factory, agrId, unitId, credId, RentalAgreementStatusConstants.Overdue, CredentialStatusConstants.Suspended);
    }
}
