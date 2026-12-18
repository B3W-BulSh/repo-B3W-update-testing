using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SelfStorageSystem.Contracts.Auth;
using SelfStorageSystem.Contracts.Common;
using SelfStorageSystem.Contracts.Manager;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Infrastructure.Persistence;

namespace SelfStorageSystem.Tests;

// #307, BR-REN-04, FR-6-11: the FM can liquidate an agreement only after the lifecycle job
// moved it to `defaulted` (overdue past the liquidation threshold), and the customer is notified.
public class LiquidationThresholdTests
{
    private const long AgreementId = 3071;
    private const long UnitId = 101;
    private const long CustomerUserId = 10;

    private static readonly JsonSerializerOptions JsonOpts = new() { PropertyNameCaseInsensitive = true };

    private static async Task<HttpClient> ManagerClientAsync(Phase3Group1WebFactory factory)
    {
        var client = factory.CreateClient();
        var resp = await client.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest { Email = "mgr1@test.local", Password = "Pass@123" });
        resp.EnsureSuccessStatusCode();
        var token = (await resp.Content.ReadFromJsonAsync<ApiResponse<AuthResponse>>(JsonOpts))!.Data!.AccessToken;
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
        return client;
    }

    private static async Task SeedAgreementAsync(Phase3Group1WebFactory factory, string status, int daysOverdue)
    {
        await factory.SeedBaselineAsync();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
        var now = DateTimeOffset.UtcNow;
        var today = DateOnly.FromDateTime(now.ToOffset(TimeSpan.FromHours(7)).DateTime);

        var unit = await db.StorageUnits.FindAsync(UnitId);
        unit!.PhysicalStatus = StorageUnitStatusConstants.Occupied;

        db.RentalAgreements.Add(new RentalAgreement
        {
            Id = AgreementId, AgreementNo = "AGR-LIQ-3071", CustomerId = CustomerUserId, FacilityId = 1, ReservationId = 0, PolicyVersionId = 1,
            StartDate = today.AddDays(-30 - daysOverdue), EndDate = today.AddDays(-daysOverdue), MonthlyRateSnapshot = 1_000_000m,
            DepositSnapshot = 1_000_000m, DepositBalance = 1_000_000m, Status = status,
            CheckedInAt = now.AddDays(-30 - daysOverdue), CreatedAt = now.AddDays(-30 - daysOverdue), UpdatedAt = now
        });
        db.UnitAllocations.Add(new UnitAllocation
        {
            Id = 3071, AgreementId = AgreementId, StorageUnitId = UnitId, AllocationKind = "rental",
            AllocationStartDate = today.AddDays(-30 - daysOverdue), AllocationEndDate = today.AddDays(-daysOverdue),
            Status = AllocationStatusConstants.Active, CreatedAt = now
        });
        db.AccessCredentials.Add(new AccessCredential
        {
            Id = 3071, AgreementId = AgreementId, CredentialType = CredentialTypeConstants.Pin,
            SecretDigest = BCrypt.Net.BCrypt.HashPassword("135790"), Status = CredentialStatusConstants.Suspended,
            IssuedAt = now.AddDays(-30 - daysOverdue), CreatedAt = now.AddDays(-30 - daysOverdue)
        });
        db.Invoices.Add(new Invoice
        {
            Id = 3071, InvoiceNo = "INV-LIQ-3071", AgreementId = AgreementId, CustomerId = CustomerUserId, BillingPeriod = "2026-11",
            IssueDate = today.AddDays(-daysOverdue - 5), DueDate = today.AddDays(-daysOverdue), Currency = "VND",
            SubtotalAmount = 1_000_000m, TotalAmount = 1_000_000m, PaidAmount = 0m,
            Status = InvoiceStatusConstants.Overdue, CreatedAt = now.AddDays(-daysOverdue - 5), UpdatedAt = now
        });
        await db.SaveChangesAsync();
    }

    private static ManagerLiquidateAgreementRequest LiquidateRequest() => new()
    {
        Reason = "Quá hạn, không gia hạn",
        DeductDeposit = true
    };

    [Theory]
    [InlineData(RentalAgreementStatusConstants.Overdue, 5)]
    [InlineData(RentalAgreementStatusConstants.Active, 0)]
    [InlineData(RentalAgreementStatusConstants.ExpiringSoon, 0)]
    public async Task Liquidate_AgreementNotDefaulted_Returns409AndChangesNothing(string status, int daysOverdue)
    {
        await using var factory = new Phase3Group1WebFactory();
        await SeedAgreementAsync(factory, status, daysOverdue);
        var manager = await ManagerClientAsync(factory);

        var resp = await manager.PostAsJsonAsync($"/api/v1/manager/agreements/{AgreementId}/liquidate", LiquidateRequest());

        Assert.Equal(HttpStatusCode.Conflict, resp.StatusCode);
        Assert.Contains("Manager.CannotLiquidateAgreement", await resp.Content.ReadAsStringAsync());

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
        var agreement = await db.RentalAgreements.AsNoTracking().SingleAsync(a => a.Id == AgreementId);
        Assert.Equal(status, agreement.Status);
        Assert.Equal(1_000_000m, agreement.DepositBalance);
        Assert.Equal(CredentialStatusConstants.Suspended, (await db.AccessCredentials.AsNoTracking().SingleAsync(c => c.Id == 3071)).Status);
        Assert.Equal(StorageUnitStatusConstants.Occupied, (await db.StorageUnits.AsNoTracking().SingleAsync(u => u.Id == UnitId)).PhysicalStatus);
        Assert.False(await db.AuditLogs.AnyAsync(l => l.Action == "agreement_liquidated" && l.EntityId == AgreementId.ToString()));
        Assert.False(await db.Notifications.AnyAsync(n => n.TemplateCode == "AGREEMENT_LIQUIDATED"));
    }

    [Fact]
    public async Task Liquidate_DefaultedAgreement_TerminatesAndNotifiesCustomer()
    {
        await using var factory = new Phase3Group1WebFactory();
        await SeedAgreementAsync(factory, "defaulted", 35);
        var manager = await ManagerClientAsync(factory);

        var resp = await manager.PostAsJsonAsync($"/api/v1/manager/agreements/{AgreementId}/liquidate", LiquidateRequest());

        Assert.Equal(HttpStatusCode.OK, resp.StatusCode);
        var result = (await resp.Content.ReadFromJsonAsync<ApiResponse<ManagerLiquidateAgreementResultDto>>(JsonOpts))!.Data!;
        Assert.Equal(RentalAgreementStatusConstants.Terminated, result.AgreementStatus);
        Assert.Equal(1_000_000m, result.DeductedDepositAmount);
        Assert.Equal(1_000_000m, result.SettledDebtAmount);
        Assert.Equal(0m, result.RemainingDebtAmount);

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
        var notice = await db.Notifications.AsNoTracking().SingleAsync(n => n.TemplateCode == "AGREEMENT_LIQUIDATED");
        Assert.Equal(CustomerUserId, notice.UserId);
        Assert.Equal("in_app", notice.Channel);
        Assert.Contains("AGR-LIQ-3071", notice.Subject);

        using var payload = JsonDocument.Parse(notice.Payload);
        Assert.Equal(AgreementId, payload.RootElement.GetProperty("agreementId").GetInt64());
        Assert.Equal(1_000_000m, payload.RootElement.GetProperty("deductedDeposit").GetDecimal());
        Assert.Equal(0m, payload.RootElement.GetProperty("remainingDebt").GetDecimal());
        Assert.False(string.IsNullOrWhiteSpace(payload.RootElement.GetProperty("message").GetString()));
    }

    [Theory]
    [InlineData(RentalAgreementStatusConstants.Overdue, 5)]
    [InlineData("defaulted", 35)]
    public async Task DelinquencyCases_ExposeAgreementStatus_SoTheUiCanGateLiquidation(string status, int daysOverdue)
    {
        await using var factory = new Phase3Group1WebFactory();
        await SeedAgreementAsync(factory, status, daysOverdue);
        var manager = await ManagerClientAsync(factory);

        var resp = await manager.GetAsync("/api/v1/manager/facilities/1/delinquency-cases");

        resp.EnsureSuccessStatusCode();
        var cases = (await resp.Content.ReadFromJsonAsync<ApiResponse<List<ManagerDelinquencyCaseDto>>>(JsonOpts))!.Data!;
        Assert.Equal(status, cases.Single(c => c.AgreementId == AgreementId).AgreementStatus);
    }
}
