using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SelfStorageSystem.Contracts.Staff;
using SelfStorageSystem.Infrastructure.Persistence;
namespace SelfStorageSystem.Tests;

[Trait("Category", "LiveSql")]
public class TransferAllocationStartLiveSqlTests : IClassFixture<SqlServerCleanInstallFixture>
{
    private readonly SqlServerCleanInstallFixture fixture;
    public TransferAllocationStartLiveSqlTests(SqlServerCleanInstallFixture fixture) => this.fixture = fixture;

    // #216: trigger core.trg_unit_allocations_validate_scope throws 51027 when an active allocation starts before
    // its agreement. A paid transfer on an agreement that starts tomorrow (early check-in) used to roll back the
    // whole SePay webhook transaction (HTTP 500, payment never recorded).
    [Fact]
    public async Task PaidUpgradeTransfer_OnAgreementStartingTomorrow_CommitsAndStartsAllocationAtAgreementStart()
    {
        await using var app = new SqlServerWebFactory(fixture.ConnectionString);
        using (var scope = app.Services.CreateScope())
            await DbSeeder.SeedAsync(scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>());

        async Task<JsonElement> Read(HttpResponseMessage response)
        {
            var body = await response.Content.ReadAsStringAsync();
            Assert.True(response.IsSuccessStatusCode, $"{response.StatusCode}: {body}");
            return JsonDocument.Parse(body).RootElement.GetProperty("data").Clone();
        }
        async Task<HttpClient> Login(string email)
        {
            var c = app.CreateClient();
            var data = await Read(await c.PostAsJsonAsync("/api/v1/auth/login", new { email, password = "Pass@123" }));
            c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", data.GetProperty("accessToken").GetString());
            return c;
        }
        async Task<JsonElement> Webhook(long gatewayId, decimal amount, string content, string reference)
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, "/api/v1/webhooks/sepay")
            {
                Content = JsonContent.Create(new { id = gatewayId, gateway = "MBBank", transferType = "in", transferAmount = amount, content, referenceCode = reference })
            };
            request.Headers.Authorization = new AuthenticationHeaderValue("Apikey", app.SePayApiKey);
            using var client = app.CreateClient();
            return await Read(await client.SendAsync(request));
        }

        using var customer = await Login("customer.one@example.test");
        using var staff = await Login("staff.hcm@example.test");
        using var manager = await Login("manager.hcm@example.test");

        var today = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));
        var agreementStart = today.AddDays(1);

        var reservation = await Read(await customer.PostAsJsonAsync("/api/v1/reservations", new
        {
            facilityId = 1, unitTypeId = 1, startDate = agreementStart, durationMonths = 1,
            goodsCategories = new[] { "furniture" }, goodsDescription = "Sofa", idempotencyKey = Guid.NewGuid().ToString()
        }));
        var resId = reservation.GetProperty("reservationId").GetInt64();
        var firstPayment = await Webhook(99921601, reservation.GetProperty("firstPaymentAmount").GetDecimal(),
            $"DH{reservation.GetProperty("invoiceId").GetInt64()}", "TRF-216-RSV");
        Assert.Equal("confirmed_full", firstPayment.GetProperty("action").GetString());

        long staffId;
        using (var scope = app.Services.CreateScope())
            staffId = await scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>().Users
                .Where(u => u.Email == "staff.hcm@example.test").Select(u => u.Id).SingleAsync();
        await Read(await manager.PostAsJsonAsync($"/api/v1/manager/reservations/{resId}/assign-staff", new { staffUserId = staffId }));
        // #225 (FR-2-04): handover only on the start date during desk hours. Check in on that day,
        // then return to the real clock so the transfer below still happens before the agreement starts (#216).
        app.Desk.Set(agreementStart, 11);
        var confirmed = await Read(await staff.PostAsJsonAsync("/api/v1/staff/check-ins/confirm", new ConfirmCheckInRequest
        {
            ReservationId = resId,
            IdentityVerification = new IdentityVerificationInput
            {
                Method = "government_id",
                DocumentNumber = await fixture.GetIdentityNumberByEmailAsync("customer.one@example.test"),
                FullNameMatched = true
            },
            Inspection = new CheckInInspectionInput
            {
                OverallCondition = "good",
                Items = [new CheckInInspectionItemInput { ItemName = "Door Lock", Condition = "good", PhotoUrl = "/uploads/media/checkin-door.jpg" }]
            }
        }));
        var agreementId = confirmed.GetProperty("agreementId").GetInt64();
        app.Desk.Now = DateTimeOffset.UtcNow;

        // Upgrade to unit type 2 (higher rate => pending_payment invoice).
        var transfer = await Read(await customer.PostAsJsonAsync($"/api/customer/rentals/{agreementId}/transfer-request", new
        {
            requestedUnitTypeId = 2, requestedFacilityId = 1, moveOutDate = today, moveInDate = today, reason = "LiveSql #216"
        }));
        Assert.Equal("pending_payment", transfer.GetProperty("status").GetString());
        var transferId = transfer.GetProperty("id").GetInt64();

        // Must not throw 51027 / return 500.
        var paid = await Webhook(99921602, transfer.GetProperty("totalPaidAmount").GetDecimal(),
            transfer.GetProperty("paymentContent").GetString()!, "TRF-216-PAY");
        Assert.True(paid.GetProperty("processed").GetBoolean());

        using var verify = app.Services.CreateScope();
        var db = verify.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
        Assert.Equal("completed", (await db.UnitTransferRequests.AsNoTracking().SingleAsync(t => t.Id == transferId)).Status);
        Assert.Equal("paid", (await db.Invoices.AsNoTracking().SingleAsync(i => i.Id == transfer.GetProperty("invoiceId").GetInt64())).Status);
        var rental = await db.RentalAgreements.AsNoTracking().SingleAsync(a => a.Id == agreementId);
        Assert.Equal(agreementStart, rental.StartDate);
        var active = await db.UnitAllocations.AsNoTracking()
            .SingleAsync(a => a.AgreementId == agreementId && a.Status == "active");
        Assert.Equal(agreementStart, active.AllocationStartDate);
    }
}
