using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SelfStorageSystem.Contracts.Auth;
using SelfStorageSystem.Contracts.Common;
using SelfStorageSystem.Contracts.Customer.Payments;
using SelfStorageSystem.Contracts.Customer.Rentals;
using SelfStorageSystem.Contracts.Customer.Reservations;
using SelfStorageSystem.Contracts.Staff;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Infrastructure.Common;
using SelfStorageSystem.Infrastructure.Persistence;

namespace SelfStorageSystem.Tests;

// LiveSql: needs a real SQL Server (Windows auth on localhost). Excluded from CI until the SQL Server job exists.
// Regression for #164: the penalty invoice must not go draft -> overdue, because
// core.trg_invoice_status_transition only allows draft -> open/voided (error 51053).
[Trait("Category", "LiveSql")]
public class MoveOutDamageOverDepositLiveSqlTests : IClassFixture<SqlServerCleanInstallFixture>
{
    private readonly SqlServerCleanInstallFixture _fixture;
    private static readonly JsonSerializerOptions JsonOpts = new() { PropertyNameCaseInsensitive = true };

    public MoveOutDamageOverDepositLiveSqlTests(SqlServerCleanInstallFixture fixture) => _fixture = fixture;

    [Fact]
    public async Task LiveSqlServer_MoveOutInspect_DamageOverDeposit_CreatesOpenPenaltyInvoice()
    {
        await using var factory = new SqlServerWebFactory(_fixture.ConnectionString);

        using (var seedScope = factory.Services.CreateScope())
        {
            var db = seedScope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            await DbSeeder.SeedAsync(db);
        }

        async Task<HttpClient> ClientForAsync(string email)
        {
            var c = factory.CreateClient();
            var resp = await c.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest { Email = email, Password = "Pass@123" });
            resp.EnsureSuccessStatusCode();
            var token = (await resp.Content.ReadFromJsonAsync<ApiResponse<AuthResponse>>(JsonOpts))!.Data!.AccessToken;
            c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
            return c;
        }

        var cust = await ClientForAsync("customer.one@example.test");
        var staff = await ClientForAsync("staff.hcm@example.test");

        var tz = TimeZoneHelper.ResolveTimeZone("Asia/Ho_Chi_Minh");
        var today = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(DateTimeOffset.UtcNow, tz).DateTime);

        // Reserve, pay by SePay webhook, check in -> active agreement
        var rsvResp = await cust.PostAsJsonAsync("/api/v1/reservations", new CreateReservationRequest
        {
            GoodsCategories = new() { "household" },
            FacilityId = 1,
            UnitTypeId = 1,
            StorageUnitId = 1,
            StartDate = today,
            DurationMonths = 1,
            IdempotencyKey = $"sql-164-{Guid.NewGuid():N}"
        });
        Assert.Equal(HttpStatusCode.Created, rsvResp.StatusCode);
        var rsv = (await rsvResp.Content.ReadFromJsonAsync<ApiResponse<CreateReservationResponse>>(JsonOpts))!.Data!;

        var chk = (await (await cust.PostAsJsonAsync("/api/v1/payments/checkout", new CreateCheckoutRequest { ReservationId = rsv.ReservationId }))
            .Content.ReadFromJsonAsync<ApiResponse<CheckoutResponse>>(JsonOpts))!.Data!;

        var hook = factory.CreateClient();
        hook.DefaultRequestHeaders.Add("X-Api-Key", factory.SePayApiKey);
        var hookRes = await hook.PostAsJsonAsync("/api/v1/webhooks/sepay", new SePayWebhookPayload
        {
            Id = Random.Shared.NextInt64(100000, 9999999),
            Gateway = "MBBank",
            TransferType = "in",
            TransferAmount = chk.Amount,
            Content = chk.VietQr!.TransferContent,
            ReferenceCode = $"FT-SQL-164-{Guid.NewGuid():N}"
        });
        hookRes.EnsureSuccessStatusCode();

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
                Notes = "CCCD verified"
            },
            Inspection = new CheckInInspectionInput
            {
                OverallCondition = "good",
                Summary = "Unit ready",
                Items = [new CheckInInspectionItemInput { ItemName = "Lock", Condition = "good" }]
            },
            CustomerSignatureRef = "sig-cust",
            StaffSignatureRef = "sig-staff",
            Notes = "Check-in OK"
        });
        ciResp.EnsureSuccessStatusCode();
        var agrId = (await ciResp.Content.ReadFromJsonAsync<ApiResponse<ConfirmCheckInResponse>>(JsonOpts))!.Data!.AgreementId;

        // Customer requests move-out
        var moResp = await cust.PostAsJsonAsync($"/api/v1/rentals/{agrId}/move-out", new RequestMoveOutRequest(today.AddDays(1), "SQL #164 move out"));
        Assert.Equal(HttpStatusCode.Created, moResp.StatusCode);
        var mo = (await moResp.Content.ReadFromJsonAsync<ApiResponse<MoveOutResponseDto>>(JsonOpts))!.Data!;

        decimal deposit;
        long refundsBefore;
        int invoicesBefore;
        string statusBefore;
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            deposit = (await db.RentalAgreements.AsNoTracking().FirstAsync(a => a.Id == agrId)).DepositBalance;
            invoicesBefore = await db.Invoices.CountAsync(i => i.AgreementId == agrId);
            statusBefore = (await db.MoveOutRequests.SingleAsync(m => m.Id == mo.Id)).Status;
            refundsBefore = await db.Refunds.CountAsync(r => r.AgreementId == agrId);
        }
        Assert.True(deposit > 0m, "Test precondition: the agreement must hold a deposit.");
        var charge = deposit + 500_000m;

        var report = new InspectMoveOutRequest(
            OverallCondition: "damaged",
            Summary: "Door broken",
            DamageItems:
            [
                new StaffInspectionDamageItemDto { ItemName = "Door", Condition = "damaged", ChargeAmount = charge }
            ]
        );

        // #226: neither route may create its own inspection or settle an unassigned move-out.
        foreach (var prefix in new[] { "/api/staff", "/api/v1/staff" })
        {
            var denied = await staff.PostAsJsonAsync($"{prefix}/move-outs/{mo.Id}/inspect", report);
            Assert.Equal(HttpStatusCode.Forbidden, denied.StatusCode);
            Assert.Contains("Staff.MoveOutNotAssigned", await denied.Content.ReadAsStringAsync());
        }
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            Assert.False(await db.Inspections.AnyAsync(i => i.AgreementId == agrId && i.InspectionType == InspectionTypeConstants.CheckOut));
            Assert.Equal(deposit, (await db.RentalAgreements.SingleAsync(a => a.Id == agrId)).DepositBalance);
            Assert.Equal(refundsBefore, await db.Refunds.CountAsync(r => r.AgreementId == agrId));
            Assert.Equal(invoicesBefore, await db.Invoices.CountAsync(i => i.AgreementId == agrId));
            Assert.Equal(statusBefore, (await db.MoveOutRequests.SingleAsync(m => m.Id == mo.Id)).Status);
        }

        using var manager = await ClientForAsync("manager.hcm@example.test");
        var assigned = await manager.PostAsJsonAsync($"/api/v1/manager/agreements/{agrId}/assign-inspection", new { employeeId = 3 });
        assigned.EnsureSuccessStatusCode();
        var inspResp = await staff.PostAsJsonAsync($"/api/v1/staff/move-outs/{mo.Id}/inspect", report);
        var body = await inspResp.Content.ReadAsStringAsync();
        Assert.True(inspResp.StatusCode == HttpStatusCode.OK, $"Expected 200 but got {(int)inspResp.StatusCode}: {body}");

        var result = (await inspResp.Content.ReadFromJsonAsync<ApiResponse<InspectMoveOutResultDto>>(JsonOpts))!.Data!;
        Assert.NotNull(result.PenaltyInvoiceId);
        Assert.Equal(charge - deposit, result.ExtraPenalty);

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();

            var inv = await db.Invoices.AsNoTracking().Include(i => i.InvoiceLines)
                .FirstAsync(i => i.Id == result.PenaltyInvoiceId!.Value);
            Assert.Equal(InvoiceStatusConstants.Open, inv.Status);
            Assert.Equal(charge - deposit, inv.TotalAmount);
            var line = Assert.Single(inv.InvoiceLines, l => l.LineType == InvoiceLineTypeConstants.Damage);
            Assert.Equal(charge - deposit, line.LineAmount);

            var agr = await db.RentalAgreements.AsNoTracking().FirstAsync(a => a.Id == agrId);
            Assert.Equal(deposit - charge, agr.DepositBalance);

            Assert.Equal(refundsBefore, await db.Refunds.CountAsync(r => r.AgreementId == agrId));
        }
    }
}
