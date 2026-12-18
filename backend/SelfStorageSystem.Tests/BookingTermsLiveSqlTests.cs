using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using SelfStorageSystem.Infrastructure.Services;
using Microsoft.Extensions.DependencyInjection;
using SelfStorageSystem.Infrastructure.Persistence;
using SelfStorageSystem.Contracts.Staff;
namespace SelfStorageSystem.Tests;

[Trait("Category", "LiveSql")]
public class BookingTermsLiveSqlTests : IClassFixture<SqlServerCleanInstallFixture>
{
    private readonly SqlServerCleanInstallFixture fixture;
    public BookingTermsLiveSqlTests(SqlServerCleanInstallFixture fixture) => this.fixture = fixture;
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task DiscountAndInsurance_AreBilledOncePerPeriodAndProofIsPrivate(bool cancelBeforeCheckIn)
    {
        await using var app = new SqlServerWebFactory(fixture.ConnectionString);
        using (var scope = app.Services.CreateScope())
            await DbSeeder.SeedAsync(scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>());
        async Task<JsonElement> Read(HttpResponseMessage response) {
            var body = await response.Content.ReadAsStringAsync();
            Assert.True(response.IsSuccessStatusCode, $"{response.StatusCode}: {body}");
            return JsonDocument.Parse(body).RootElement.GetProperty("data").Clone();
        }
        var userIds = new Dictionary<string,long>();
        async Task<HttpClient> Login(string email) {
            var c = app.CreateClient();
            var data = await Read(await c.PostAsJsonAsync("/api/v1/auth/login", new {email, password="Pass@123"}));
            c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", data.GetProperty("accessToken").GetString());
            userIds[email] = data.GetProperty("user").GetProperty("id").GetInt64();
            return c;
        }
        using var customer = await Login("customer.one@example.test");
        using var staff = await Login("staff.hcm@example.test");
        using var manager = await Login("manager.hcm@example.test");
        var date = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7)).AddDays(1);
        const string jpeg = "/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgICAgMCAgIDAwMDBAYEBAQEBAgGBgUGCQgKCgkICQkKDA8MCgsOCwkJDRENDg8QEBEQCgwSExIQEw8QEBD/2wBDAQMDAwQDBAgEBAgQCwkLEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBD/wAARCAADAAMDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAn/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AJVAA//Z";
        var pdf = Convert.ToBase64String(System.Text.Encoding.ASCII.GetBytes(
            "%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\nxref\n0 3\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \ntrailer\n<< /Size 3 /Root 1 0 R >>\nstartxref\n110\n%%EOF\n"));
        var request = new { facilityId=1, unitTypeId=1, startDate=date, durationMonths=3,
            contact = new { fullName="Test Booking", phoneNumber="0900123456", identityNumber="P1234567", email="booking@example.test", address="Test address" },
            insurancePlan="ADVANCED", declaredValue=500000, evidenceImages=new[]{jpeg,pdf},
            goodsCategories=new[]{"furniture"}, idempotencyKey=Guid.NewGuid().ToString() };
        const string url = "/api/v1/reservations";
        Assert.Equal(HttpStatusCode.UnprocessableEntity,
            (await customer.PostAsJsonAsync(url, request with { evidenceImages = Array.Empty<string>() })).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity,
            (await customer.PostAsJsonAsync(url, request with { durationMonths=2 })).StatusCode);
        foreach (var files in new[] { new[]{pdf[..120]}, Enumerable.Repeat(pdf, 6).ToArray() })
            Assert.Equal(HttpStatusCode.UnprocessableEntity,
                (await customer.PostAsJsonAsync(url, request with { evidenceImages=files })).StatusCode);
        foreach (var (code, cap) in new[] { ("BASIC", 100000), ("ADVANCED", 500000), ("PREMIUM", 1000000) })
        {
            var rejected = await customer.PostAsJsonAsync(url, request with {
                insurancePlan = code, declaredValue = cap + 1, idempotencyKey = Guid.NewGuid().ToString()
            });
            Assert.Equal(HttpStatusCode.UnprocessableEntity, rejected.StatusCode);
            Assert.Contains("Booking.CoverageLimit", await rejected.Content.ReadAsStringAsync());
        }
        var quote = await Read(await customer.PostAsJsonAsync("/api/v1/pricing/quote",request));
        Assert.Equal(6000m, quote.GetProperty("insuranceAmount").GetDecimal());
        Assert.Equal(5, quote.GetProperty("termDiscountPercent").GetInt32());
        var reservation = await Read(await customer.PostAsJsonAsync(url,request));
        var id = reservation.GetProperty("reservationId").GetInt64();
        var coverageUrl = $"{url}/{id}/coverage";
        Assert.Equal(HttpStatusCode.NotFound, (await staff.GetAsync(coverageUrl)).StatusCode);
        var coverage = await Read(await customer.GetAsync(coverageUrl));
        var savedContact = coverage.GetProperty("contact");
        Assert.Equal("Test Booking", savedContact.GetProperty("fullName").GetString());
        Assert.Equal("4567", savedContact.GetProperty("identityLastFour").GetString());
        Assert.False(savedContact.TryGetProperty("identityNumber", out _));
        Assert.Equal("booking@example.test", savedContact.GetProperty("email").GetString());
        Assert.Equal(6000m, coverage.GetProperty("premium").GetDecimal());
        Assert.Equal(500000m, coverage.GetProperty("coverageCap").GetDecimal());
        Assert.Equal(jpeg, coverage.GetProperty("images")[0].GetString());
        Assert.Equal(pdf, coverage.GetProperty("images")[1].GetString());
        Assert.Equal(quote.GetProperty("firstPaymentAmount").GetDecimal(),reservation.GetProperty("firstPaymentAmount").GetDecimal());
        using var webhook = new HttpRequestMessage(HttpMethod.Post,"/api/v1/webhooks/sepay") {
            Content=JsonContent.Create(new {id=cancelBeforeCheckIn ? 99935037 : 99935036,gateway="MBBank",transferType="in",transferAmount=reservation.GetProperty("firstPaymentAmount").GetDecimal(),content=$"DH{reservation.GetProperty("invoiceId").GetInt64()}",referenceCode=cancelBeforeCheckIn ? "TERMS-CANCEL" : "TERMS-AUDIT"})
        };
        webhook.Headers.Authorization=new AuthenticationHeaderValue("Apikey",app.SePayApiKey);
        var payment = await Read(await customer.SendAsync(webhook));
        Assert.Equal("confirmed_full",payment.GetProperty("action").GetString());
        var previewUrl = $"{url}/{id}/cancellation-preview";
        var preview = await Read(await customer.GetAsync(previewUrl));
        Assert.True(preview.GetProperty("canCancel").GetBoolean());
        Assert.Equal(6000m, preview.GetProperty("insuranceRefund").GetDecimal());
        Assert.Equal(preview.GetProperty("depositRefund").GetDecimal() + 6000m +
            preview.GetProperty("rentRefund").GetDecimal(), preview.GetProperty("refundTotal").GetDecimal());
        if (cancelBeforeCheckIn)
        {
            var total = preview.GetProperty("refundTotal").GetDecimal();
            var cancelled = await Read(await customer.PostAsJsonAsync($"{url}/{id}/cancel", new { reason = "Before check-in" }));
            Assert.Equal(total, cancelled.GetProperty("refundAmount").GetDecimal());
            var approvals = await Read(await manager.GetAsync("/api/manager/facilities/1/refund-approvals"));
            var approval = approvals.EnumerateArray().Single(x =>
                x.GetProperty("paymentId").GetInt64() == payment.GetProperty("paymentId").GetInt64());
            Assert.Equal("cancellation", approval.GetProperty("refundType").GetString());
            Assert.Equal(total, approval.GetProperty("recommendedRefundAmount").GetDecimal());
            return;
        }
        // #136: since PR #69 (#56) a Staff lookup only returns reservations the FM assigned to that staff member.
        var staffId=userIds["staff.hcm@example.test"];
        var assigned=await Read(await manager.PostAsJsonAsync($"/api/v1/manager/reservations/{id}/assign-staff",new {staffUserId=staffId,note="LiveSql: assign before lookup"}));
        Assert.Equal(staffId,assigned.GetProperty("assignedStaffId").GetInt64());
        Assert.Equal(HttpStatusCode.OK,(await staff.GetAsync(coverageUrl)).StatusCode);
        app.Desk.Set(date, 11);
        var confirmed=await Read(await staff.PostAsJsonAsync("/api/v1/staff/check-ins/confirm",new ConfirmCheckInRequest {
            ReservationId=id,
            IdentityVerification=new IdentityVerificationInput {Method="government_id",DocumentNumber=await fixture.GetIdentityNumberByEmailAsync("customer.one@example.test"),FullNameMatched=true},
            Inspection=new CheckInInspectionInput {OverallCondition="good",Items=[new CheckInInspectionItemInput { ItemName = "Door Lock", Condition = "good", PhotoUrl = "/uploads/media/checkin-door.jpg" }]}
        }));
        var agreement=confirmed.GetProperty("agreementId").GetInt64();
        var afterCheckIn = await Read(await customer.GetAsync(previewUrl));
        Assert.False(afterCheckIn.GetProperty("canCancel").GetBoolean());
        Assert.Equal(0m, afterCheckIn.GetProperty("insuranceRefund").GetDecimal());
        Assert.Equal(HttpStatusCode.Conflict, (await customer.PostAsJsonAsync($"{url}/{id}/cancel", new { reason = "test" })).StatusCode);
        using var cycle = app.Services.CreateScope();
        var db = cycle.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
        var invoiceId = reservation.GetProperty("invoiceId").GetInt64();
        var premiumLine = db.InvoiceLines.Single(l => l.InvoiceId == invoiceId && l.LineType == "service");
        using var metadata = JsonDocument.Parse(premiumLine.Metadata);
        Assert.Equal("goods_insurance", metadata.RootElement.GetProperty("serviceKind").GetString());
        var report = await RevenueReport.CalculateAsync(db, 1, CancellationToken.None);
        Assert.True(report.Lifetime.InsurancePremium >= 6000m);
        Assert.True(report.DepositHeld > 0);
        Assert.Equal(report.Lifetime.GrossReceipts - report.DepositHeld - report.Lifetime.TaxCollected,
            report.Lifetime.NetRevenue);
        var clock = new BillingClock(DateTimeOffset.UtcNow.AddMonths(1));
        var worker = new StorageLifecycleService(db,clock:clock);
        await worker.RunCycleAsync();
        await worker.RunCycleAsync();
        var monthly = db.Invoices.Single(i=>i.AgreementId==agreement && i.InvoiceNo.StartsWith("INV-MTH-"));
        Assert.Equal(quote.GetProperty("monthlyDiscount").GetDecimal(),monthly.DiscountAmount);
        Assert.Equal(quote.GetProperty("totalContractAmount").GetDecimal(),
            reservation.GetProperty("firstPaymentAmount").GetDecimal()+monthly.TotalAmount*2);
    }

    private sealed class BillingClock(DateTimeOffset time) : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => time;
    }
}
