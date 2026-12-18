using SelfStorageSystem.Infrastructure.Services;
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

    private static async Task<HttpClient> LoginClientAsync(Phase3Group1WebFactory factory, string email = "mgr1@test.local")
    {
        var client = factory.CreateClient();
        var resp = await client.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest { Email = email, Password = "Pass@123" });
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
        var manager = await LoginClientAsync(factory);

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
        await SeedAgreementAsync(factory, "overdue", 35);
        await RunJobAsync(factory);
        var manager = await LoginClientAsync(factory);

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
        Assert.Equal("sent", notice.Status);
        // Customer was offline at liquidation and signs in later, without a hub connection.
        using var customer = await LoginClientAsync(factory, "cust1@test.local");
        var history = await customer.GetFromJsonAsync<JsonElement>("/api/v1/rentals/my?status=all");
        var item = history.GetProperty("data").EnumerateArray()
            .Single(x => x.GetProperty("agreementId").GetInt64() == AgreementId);
        Assert.Contains("AGR-LIQ-3071", item.GetProperty("rentalNotice").GetString());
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
        var manager = await LoginClientAsync(factory);

        var resp = await manager.GetAsync("/api/v1/manager/facilities/1/delinquency-cases");

        resp.EnsureSuccessStatusCode();
        var cases = (await resp.Content.ReadFromJsonAsync<ApiResponse<List<ManagerDelinquencyCaseDto>>>(JsonOpts))!.Data!;
        Assert.Equal(status, cases.Single(c => c.AgreementId == AgreementId).AgreementStatus);
    }

    private static async Task RunJobAsync(Phase3Group1WebFactory factory)
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
        await new StorageLifecycleService(db, clock: factory.Desk).RunCycleAsync();
    }

    private static async Task<HttpResponseMessage> LiquidateAsync(HttpClient client) =>
        await client.PostAsJsonAsync($"/api/v1/manager/agreements/{AgreementId}/liquidate", LiquidateRequest());

    [Theory]
    [InlineData(30, 30, false)]
    [InlineData(31, 30, true)]
    [InlineData(15, 15, false)]
    [InlineData(16, 15, true)]
    [InlineData(31, 45, false)]
    [InlineData(46, 45, true)]
    public async Task ThresholdUsesCurrentPolicyAndOldestUnpaidRent(int days, int limit, bool allowed)
    {
        await using var factory = new Phase3Group1WebFactory();
        await SeedAgreementAsync(factory, "overdue", days);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
        db.PolicyVersions.Add(new PolicyVersion
        {
            Id = 9876, PolicyType = "overdue", Version = "test",
            Content = JsonSerializer.Serialize(new { default_after_days = limit }),
            ValidFrom = DateOnly.FromDateTime(DateTime.UtcNow), CreatedAt = DateTimeOffset.UtcNow
        });
        await db.SaveChangesAsync();
        await RunJobAsync(factory);
        var manager = await LoginClientAsync(factory);
        var cases = await manager.GetFromJsonAsync<ApiResponse<List<ManagerDelinquencyCaseDto>>>(
            "/api/v1/manager/facilities/1/delinquency-cases", JsonOpts);
        var row = cases!.Data!.Single(c => c.AgreementId == AgreementId);
        Assert.Equal(allowed, row.CanLiquidate);
        Assert.Equal(allowed, row.LiquidationBlockReason == null);
        var resp = await LiquidateAsync(manager);
        Assert.Equal(allowed ? HttpStatusCode.OK : HttpStatusCode.Conflict, resp.StatusCode);
        if (allowed)
        {
            Assert.Equal(HttpStatusCode.Conflict, (await LiquidateAsync(manager)).StatusCode);
            Assert.Single(await db.Notifications.Where(n => n.TemplateCode == "AGREEMENT_LIQUIDATED").ToListAsync());
        }
    }

    [Theory]
    [InlineData("paid")]
    [InlineData("missing")]
    [InlineData("failed")]
    [InlineData("old")]
    [InlineData("otherCustomer")]
    [InlineData("otherCycle")]
    [InlineData("youngDebt")]
    [InlineData("resolved")]
    [InlineData("history")]
    [InlineData("noAllocation")]
    [InlineData("reassigned")]
    [InlineData("staleStatus")]
    [InlineData("raisedThreshold")]
    public async Task IneligibleLiquidation_ConflictsWithoutChangingMoneyAccessOrUnit(string scenario)
    {
        await using var factory = new Phase3Group1WebFactory();
        await SeedAgreementAsync(factory, "overdue", 31);
        await RunJobAsync(factory);
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
        var agreement = await db.RentalAgreements.SingleAsync(a => a.Id == AgreementId);
        Assert.Equal("defaulted", agreement.Status);
        var invoice = await db.Invoices.SingleAsync(i => i.Id == AgreementId);
        var notice = await db.Notifications.SingleAsync(n => n.TemplateCode == "AGREEMENT_OVERDUE" && n.UserId == CustomerUserId);
        var allocation = await db.UnitAllocations.SingleAsync(a => a.AgreementId == AgreementId);
        var now = DateTimeOffset.UtcNow;
        var today = DateOnly.FromDateTime(now.ToOffset(TimeSpan.FromHours(7)).DateTime);
        switch (scenario)
        {
            case "paid":
                invoice.PaidAmount = invoice.TotalAmount;
                invoice.Status = InvoiceStatusConstants.Paid;
                break;
            case "missing": db.Notifications.Remove(notice); break;
            case "failed": notice.Status = "failed"; notice.SentAt = null; break;
            case "old": notice.SentAt = notice.CreatedAt = now.AddDays(-95); break;
            case "otherCustomer": notice.UserId = 20; break;
            case "otherCycle": notice.DeduplicationKey = "overdue-cust-3071-old-cycle"; break;
            case "youngDebt": invoice.DueDate = today.AddDays(-5); break;
            case "staleStatus": invoice.DueDate = agreement.EndDate = today.AddDays(-5); break;
            case "resolved":
                (await db.DelinquencyCases.SingleAsync(c => c.AgreementId == AgreementId)).ResolvedAt = now;
                break;
            case "raisedThreshold":
                db.PolicyVersions.Add(new PolicyVersion
                {
                    Id = 9876, PolicyType = "overdue", Version = "test", ValidFrom = today,
                    Content = JsonSerializer.Serialize(new { default_after_days = 45 }), CreatedAt = now
                });
                break;
            case "noAllocation": db.UnitAllocations.Remove(allocation); break;
            case "history":
            case "reassigned":
                allocation.Status = AllocationStatusConstants.Released;
                allocation.EndedAt = now.AddDays(-7);
                if (scenario == "reassigned")
                {
                    db.RentalAgreements.Add(new RentalAgreement
                    {
                        Id = 3072, AgreementNo = "AGR-OTHER", CustomerId = 11, FacilityId = 1,
                        PolicyVersionId = 1, StartDate = today.AddDays(-1), EndDate = today.AddDays(30),
                        Status = RentalAgreementStatusConstants.Active, CreatedAt = now, UpdatedAt = now
                    });
                    db.UnitAllocations.Add(new UnitAllocation
                    {
                        AgreementId = 3072, StorageUnitId = UnitId, AllocationKind = "rental",
                        AllocationStartDate = today.AddDays(-1), AllocationEndDate = today.AddDays(30),
                        Status = AllocationStatusConstants.Active, CreatedAt = now
                    });
                }
                break;
        }
        await db.SaveChangesAsync();
        if (scenario == "paid") await RunJobAsync(factory);
        var manager = await LoginClientAsync(factory);
        var cases = await manager.GetFromJsonAsync<ApiResponse<List<ManagerDelinquencyCaseDto>>>(
            "/api/v1/manager/facilities/1/delinquency-cases", JsonOpts);
        var row = cases!.Data!.Single(c => c.AgreementId == AgreementId);
        Assert.False(row.CanLiquidate);
        Assert.NotNull(row.LiquidationBlockReason);
        if (scenario == "paid") Assert.Equal(0m, row.CurrentDebt);
        var resp = await LiquidateAsync(manager);
        Assert.Equal(HttpStatusCode.Conflict, resp.StatusCode);
        db.ChangeTracker.Clear();
        var after = await db.RentalAgreements.SingleAsync(a => a.Id == AgreementId);
        Assert.Equal("defaulted", after.Status);
        Assert.Equal(1_000_000m, after.DepositBalance);
        Assert.Equal(invoice.PaidAmount, (await db.Invoices.SingleAsync(i => i.Id == invoice.Id)).PaidAmount);
        Assert.Equal(CredentialStatusConstants.Suspended, (await db.AccessCredentials.SingleAsync(c => c.AgreementId == AgreementId)).Status);
        Assert.Equal(StorageUnitStatusConstants.Occupied, (await db.StorageUnits.SingleAsync(u => u.Id == UnitId)).PhysicalStatus);
        Assert.False(await db.Notifications.AnyAsync(n => n.TemplateCode == "AGREEMENT_LIQUIDATED"));
        Assert.False(await db.AuditLogs.AnyAsync(l => l.Action == "agreement_liquidated"));
        Assert.False(await db.MoveOutRequests.AnyAsync(m => m.AgreementId == AgreementId));
    }
}

[Trait("Category", "LiveSql")]
public class LiquidationConcurrencyTests(SqlServerCleanInstallFixture fixture) : IClassFixture<SqlServerCleanInstallFixture>
{
    [Fact]
    public async Task PaymentCommitAndCompetingLiquidations_RecheckUnderLock()
    {
        await using var app = new SqlServerWebFactory(fixture.ConnectionString);
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
        await DbSeeder.SeedAsync(db);
        using var client = app.CreateClient();
        var login = await client.PostAsJsonAsync("/api/v1/auth/login",
            new LoginRequest { Email = "manager.hcm@example.test", Password = "Pass@123" });
        login.EnsureSuccessStatusCode();
        var auth = await login.Content.ReadFromJsonAsync<ApiResponse<AuthResponse>>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", auth!.Data!.AccessToken);

        // Real constraints, SQL Server locks and triggers. No payment provider or real transfer.
        foreach (var paid in new[] { true, false })
        {
            var key = Guid.NewGuid().ToString("N");
            await db.Database.ExecuteSqlInterpolatedAsync($"""
                DECLARE @code nvarchar(64)={key}, @now datetimeoffset=SYSDATETIMEOFFSET(),
                        @customer bigint=(SELECT id FROM core.users WHERE email='customer.one@example.test');
                DECLARE @today date=CAST(SWITCHOFFSET(@now,'+07:00') AS date);
                DECLARE @start date=DATEADD(day,-75,@today), @due date=DATEADD(day,-35,@today);
                INSERT core.reservations (reservation_code,customer_id,facility_id,unit_type_id,facility_rate_id,
                    start_date,end_date,monthly_rate_snapshot,deposit_snapshot,booking_fee_snapshot,quoted_total,hold_until,status)
                SELECT @code,@customer,1,1,id,@start,@due,monthly_rate,deposit_amount,booking_fee,
                    monthly_rate+deposit_amount+booking_fee,DATEADD(minute,10,@now),'converted'
                FROM core.facility_rates WHERE id=1;
                DECLARE @res bigint=SCOPE_IDENTITY();
                INSERT core.rental_agreements(agreement_no,reservation_id,customer_id,facility_id,policy_version_id,
                    start_date,end_date,monthly_rate_snapshot,deposit_snapshot,deposit_balance,status)
                SELECT @code,id,@customer,1,(SELECT MIN(id) FROM core.policy_versions),@start,@due,
                    monthly_rate_snapshot,deposit_snapshot,deposit_snapshot,'overdue'
                FROM core.reservations WHERE id=@res;
                DECLARE @agreement bigint=SCOPE_IDENTITY();
                DECLARE @unit bigint=(SELECT TOP 1 id FROM core.storage_units
                    WHERE facility_id=1 AND unit_type_id=1 AND physical_status='available' ORDER BY id);
                UPDATE core.storage_units SET physical_status='occupied' WHERE id=@unit;
                INSERT core.unit_allocations(storage_unit_id,agreement_id,allocation_kind,allocation_start_date,allocation_end_date,status)
                VALUES(@unit,@agreement,'rental',@start,@due,'active');
                INSERT core.invoices(invoice_no,customer_id,agreement_id,issue_date,due_date,subtotal_amount,total_amount,status)
                VALUES(@code,@customer,@agreement,@start,@due,900000,900000,'overdue');
                """);
            db.ChangeTracker.Clear();
            await new StorageLifecycleService(db, clock: app.Desk).RunCycleAsync();
            db.ChangeTracker.Clear();
            var agreement = await db.RentalAgreements.AsNoTracking().SingleAsync(x => x.AgreementNo == key);
            Assert.Equal("defaulted", agreement.Status);
            var url = $"/api/v1/manager/agreements/{agreement.Id}/liquidate";
            Task<HttpResponseMessage> Send() => client.PostAsJsonAsync(url,
                new ManagerLiquidateAgreementRequest { Reason = "Overdue rental test", DeductDeposit = true });

            if (paid)
            {
                await using var payment = await db.Database.BeginTransactionAsync();
                await db.Database.ExecuteSqlInterpolatedAsync(
                    $"UPDATE core.invoices SET paid_amount=total_amount, status='paid' WHERE invoice_no={key}");
                var request = Send();
                await payment.CommitAsync();
                Assert.Equal(HttpStatusCode.Conflict, (await request).StatusCode);
                var current = await db.RentalAgreements.AsNoTracking().SingleAsync(a => a.Id == agreement.Id);
                Assert.Equal(agreement.DepositBalance, current.DepositBalance);
                Assert.Equal("defaulted", current.Status);
            }
            else
            {
                var responses = await Task.WhenAll(Send(), Send());
                Assert.Equal(new[] { 200, 409 }, responses.Select(r => (int)r.StatusCode).OrderBy(x => x).ToArray());
                Assert.Equal(1, await db.Notifications.CountAsync(n => n.DeduplicationKey == $"agreement-liquidated-{agreement.Id}"));
                Assert.Equal(1, await db.AuditLogs.CountAsync(n => n.EntityId == agreement.Id.ToString() && n.Action == "agreement_liquidated"));
            }
        }
    }
}
