using Microsoft.EntityFrameworkCore;
using SelfStorageSystem.Domain.Entities;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Moq;
using SelfStorageSystem.Application.Interfaces;
using SelfStorageSystem.Infrastructure.Persistence;
using SelfStorageSystem.Contracts.Staff;
namespace SelfStorageSystem.Tests;

[Trait("Category", "LiveSql")]
public class RefundPayoutLiveSqlTests : IClassFixture<SqlServerCleanInstallFixture>
{
    private readonly SqlServerCleanInstallFixture fixture;
    public RefundPayoutLiveSqlTests(SqlServerCleanInstallFixture fixture) => this.fixture = fixture;
    [Fact]
    public async Task Payout_RejectsInvalidEvidence_AndCommitsRealSqlConstraints()
    {
        var messages = new List<string>();
        var mail = new Mock<IEmailService>();
        mail.Setup(x => x.SendEmailAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .Callback<string,string,string,CancellationToken>((to,subject,html,ct) => messages.Add(html)).Returns(Task.CompletedTask);
        await using var original = new SqlServerWebFactory(fixture.ConnectionString);
        await using var app = original.WithWebHostBuilder(b => b.ConfigureTestServices(s => {
            s.RemoveAll<IEmailService>(); s.AddSingleton(mail.Object);
        }));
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
        const string description = "Burgundy sofa & Drugstore display shelf <test>; Thực phẩm bổ sung; quả sung; hàng cam";
        var reservation = await Read(await customer.PostAsJsonAsync("/api/v1/reservations", new {facilityId=1,unitTypeId=1,startDate=date,durationMonths=1,goodsCategories=new[]{"furniture","other"},goodsDescription=description,idempotencyKey=Guid.NewGuid().ToString()}));
        var id = reservation.GetProperty("reservationId").GetInt64();
        void Goods(JsonElement data) {
            Assert.Equal(description,data.GetProperty("goodsDescription").GetString());
            Assert.Contains("furniture",data.GetProperty("goodsCategories").EnumerateArray().Select(x=>x.GetString()));
            Assert.Contains("other",data.GetProperty("goodsCategories").EnumerateArray().Select(x=>x.GetString()));
        }
        Goods(await Read(await customer.GetAsync($"/api/v1/reservations/{id}")));
        using var webhook = new HttpRequestMessage(HttpMethod.Post,"/api/v1/webhooks/sepay") {
            Content=JsonContent.Create(new {id=99935036,gateway="MBBank",transferType="in",transferAmount=reservation.GetProperty("firstPaymentAmount").GetDecimal(),content=$"DH{reservation.GetProperty("invoiceId").GetInt64()}",referenceCode="GOODS-AUDIT"})
        };
        webhook.Headers.Authorization=new AuthenticationHeaderValue("Apikey",original.SePayApiKey);
        var payment = await Read(await customer.SendAsync(webhook));
        Assert.Equal("confirmed_full",payment.GetProperty("action").GetString());
        // #136: since PR #69 (#56) a Staff lookup only returns reservations the FM assigned to that staff member.
        var staffId=userIds["staff.hcm@example.test"];
        var assigned=await Read(await manager.PostAsJsonAsync($"/api/v1/manager/reservations/{id}/assign-staff",new {staffUserId=staffId,note="LiveSql: assign before lookup"}));
        Assert.Equal(staffId,assigned.GetProperty("assignedStaffId").GetInt64());
        var lookup=await Read(await staff.GetAsync("/api/v1/staff/reservations/lookup?facilityId=1&status=confirmed"));
        var rows=lookup.ValueKind==JsonValueKind.Array?lookup:lookup.GetProperty("items");
        Goods(rows.EnumerateArray().Single(x=>x.GetProperty("reservationId").GetInt64()==id));
        // D13/D16 (#52): no check-in QR; staff works from the lookup row above.
        var confirmed=await Read(await staff.PostAsJsonAsync("/api/v1/staff/check-ins/confirm",new ConfirmCheckInRequest {
            ReservationId=id,
            IdentityVerification=new IdentityVerificationInput {Method="government_id",DocumentNumber=await fixture.GetIdentityNumberByEmailAsync("customer.one@example.test"),FullNameMatched=true},
            Inspection=new CheckInInspectionInput {OverallCondition="good",Items=[new CheckInInspectionItemInput {ItemName="Door Lock",Condition="good"}]}
        }));
        var agreement=confirmed.GetProperty("agreementId").GetInt64();

        long refundId;
        using (var scope = app.Services.CreateScope()) {
            var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            var rental = await db.RentalAgreements.SingleAsync(x=>x.Id==agreement);
            rental.Status="checkout_pending";
            db.MoveOutRequests.Add(new MoveOutRequest { AgreementId=agreement, RequestedBy=1,
                RequestedMoveOutDate=date, Status="settlement_pending", Reason="Payout SQL test" });
            var refund = new Refund { AgreementId=agreement, PaymentId=payment.GetProperty("paymentId").GetInt64(),
                Amount=100000, Currency="VND", Reason="Payout SQL test", Provider="bank_transfer",
                IdempotencyKey=Guid.NewGuid().ToString(), Status="approved" };
            db.Refunds.Add(refund);
            await db.SaveChangesAsync();
            refundId=refund.Id;
        }
        var endpoint=$"/api/manager/refunds/{refundId}/process-payout";
        async Task Unchanged() {
            using var scope=app.Services.CreateScope();
            var db=scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            var refund=await db.Refunds.SingleAsync(x=>x.Id==refundId);
            Assert.Equal("approved",refund.Status);
            Assert.Null(refund.ProviderRefundId);
            Assert.False(await db.RefundApprovals.AnyAsync(x=>x.RefundId==refundId));
            Assert.Equal("settlement_pending",(await db.MoveOutRequests.SingleAsync(x=>x.AgreementId==agreement)).Status);
            Assert.NotEqual("completed",(await db.RentalAgreements.SingleAsync(x=>x.Id==agreement)).Status);
            Assert.False(await db.Notifications.AnyAsync(x=>x.TemplateCode=="REFUND_PAYOUT_COMPLETED"));
        }
        // Supplying a made-up account in the request cannot replace missing customer data.
        Assert.Equal(HttpStatusCode.UnprocessableEntity,(await manager.PostAsJsonAsync(endpoint,
            new {transactionReference="SQL-TX-58",bankName="Fake",accountNumber="0987654321",accountHolder="Fake"})).StatusCode);
        await Unchanged();
        using (var scope=app.Services.CreateScope()) {
            var db=scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            var move=await db.MoveOutRequests.SingleAsync(x=>x.AgreementId==agreement);
            move.BankName="Vietcombank";move.BankAccountNo="0123456789";move.BankAccountHolder="SQL TEST CUSTOMER";
            await db.SaveChangesAsync();
        }
        var listing=await Read(await manager.GetAsync("/api/manager/facilities/1/refund-approvals"));
        var listed=listing.EnumerateArray().Single(x=>x.GetProperty("refundId").GetInt64()==refundId);
        Assert.Equal("0123456789",listed.GetProperty("bankAccountNumber").GetString());
        Assert.Equal("Vietcombank",listed.GetProperty("bankName").GetString());
        foreach(var payload in new[] {
            new {transactionReference=" ",proofImageUrl="",note=""},
            new {transactionReference="SQL-TX-58",proofImageUrl="local://proof.png",note=""},
            new {transactionReference="SQL-TX-58",proofImageUrl="data:image/png;base64,abc",note=""},
            new {transactionReference="SQL-TX-58",proofImageUrl="",note=new string('x',300)}
        }) {
            Assert.Equal(HttpStatusCode.UnprocessableEntity,(await manager.PostAsJsonAsync(endpoint,payload)).StatusCode);
            await Unchanged();
        }
        Assert.Equal(HttpStatusCode.Forbidden,(await customer.PostAsJsonAsync(endpoint,new {transactionReference="SQL-TX-58"})).StatusCode);
        await Unchanged();
        var done=await Read(await manager.PostAsJsonAsync(endpoint,new {
            transactionReference=" SQL-TX-58 ",proofImageUrl="https://example.test/proof58.png",note="SQL test only"
        }));
        Assert.Equal("SQL-TX-58",done.GetProperty("transactionReference").GetString());
        using (var scope=app.Services.CreateScope()) {
            var db=scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            var refund=await db.Refunds.Include(x=>x.RefundApproval).SingleAsync(x=>x.Id==refundId);
            Assert.Equal("completed",refund.Status);Assert.Equal("SQL-TX-58",refund.ProviderRefundId);
            Assert.Equal("approved",refund.RefundApproval!.Decision);
            var proof=JsonDocument.Parse(refund.RefundApproval.Reason!).RootElement;
            Assert.Equal("https://example.test/proof58.png",proof.GetProperty("proofImageUrl").GetString());
            Assert.True(refund.RefundApproval.Reason!.Length<=255);
            var rental=await db.RentalAgreements.SingleAsync(x=>x.Id==agreement);
            Assert.Equal("completed",rental.Status);Assert.Equal(0m,rental.DepositBalance);
            Assert.Equal("completed",(await db.MoveOutRequests.SingleAsync(x=>x.AgreementId==agreement)).Status);
            Assert.Single(await db.Notifications.Where(x=>x.TemplateCode=="REFUND_PAYOUT_COMPLETED").ToListAsync());
        }
        Assert.Equal(HttpStatusCode.Conflict,(await manager.PostAsJsonAsync(endpoint,new {transactionReference="SQL-TX-58"})).StatusCode);
    }
}
