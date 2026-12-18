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
public class BookingGoodsLiveSqlTests : IClassFixture<SqlServerCleanInstallFixture>
{
    private readonly SqlServerCleanInstallFixture fixture;
    public BookingGoodsLiveSqlTests(SqlServerCleanInstallFixture fixture) => this.fixture = fixture;
    [Fact]
    public async Task Goods_CustomerPaymentStaffManagerEmail_AndProhibitedItems()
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
        foreach (var bad in new[] {
            new {categories=Array.Empty<string>(), description=""},
            new {categories=new[]{"invalid"}, description=""},
            new {categories=new[]{"other"}, description=""},
            new {categories=new[]{"other"}, description="Ma tuý"},
            new {categories=new[]{"other"}, description="ma tuy"},
            new {categories=new[]{"other"}, description="guns"},
            new {categories=new[]{"other"}, description="drugs"},
            new {categories=new[]{"other"}, description="weapons"}
        }) {
            var response = await customer.PostAsJsonAsync("/api/v1/reservations", new {facilityId=1,unitTypeId=1,startDate=date,durationMonths=1,goodsCategories=bad.categories,goodsDescription=bad.description,idempotencyKey=Guid.NewGuid().ToString()});
            Assert.Equal(HttpStatusCode.UnprocessableEntity, response.StatusCode);
        }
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
        original.Desk.Set(date, 11);
        var pass = await Read(await customer.PostAsync($"/api/customer/reservations/{id}/check-in-code", null));
        var identity = await Read(await staff.PostAsJsonAsync("/api/v1/staff/check-ins/verify-code",
            new { reservationId = id, code = pass.GetProperty("code").GetString() }));
        var confirmed=await Read(await staff.PostAsJsonAsync("/api/v1/staff/check-ins/confirm",new ConfirmCheckInRequest {
            ReservationId=id,
            IdentityVerification=new IdentityVerificationInput {Method="government_id",VerificationToken=identity.GetProperty("verificationToken").GetString(),FullNameMatched=true},
            Inspection=new CheckInInspectionInput {OverallCondition="good",Items=[new CheckInInspectionItemInput { ItemName = "Door Lock", Condition = "good", PhotoUrl = "/uploads/media/checkin-door.jpg" }]}
        }));
        var agreement=confirmed.GetProperty("agreementId").GetInt64();
        Goods(await Read(await manager.GetAsync($"/api/manager/agreements/{agreement}")));
        // #136: PR #69 translated the payment e-mail; the declared goods line is now "Loại hàng đã khai báo: {categories} ({description})".
        Assert.Contains(messages,html=>html.Contains("Loại hàng đã khai báo:") && html.Contains("furniture, other") && html.Contains("(Burgundy sofa &amp; Drugstore display shelf &lt;test&gt;;"));
        long validItem = 0;
        foreach(var name in new[]{"Thực phẩm bổ sung","quả sung","hàng cam","guns","drugs","weapons","Burgundy sofa","Drugstore display shelf","Ma túy","Ma tuý","ma tuy","MA TUY","ma tu\u0301y"}) {
            var response=await customer.PostAsJsonAsync($"/api/v1/rentals/{agreement}/items",new {items=new[]{new {itemName=name,category="furniture",quantity=1}}});
            if(new[]{"Thực phẩm bổ sung","quả sung","hàng cam","Burgundy sofa","Drugstore display shelf"}.Contains(name)) {
                var items = await Read(response);
                validItem = items.GetProperty("items").EnumerateArray().First().GetProperty("id").GetInt64();
            }
            else Assert.Equal(HttpStatusCode.UnprocessableEntity,response.StatusCode);
        }
        foreach (var field in new[]{"itemName", "description", "locationNote"}) {
            var item = new Dictionary<string,object?> { ["itemName"]="Shelf", ["category"]="furniture", ["quantity"]=1, [field]="ma tuy" };
            var response = await customer.PutAsJsonAsync($"/api/v1/rentals/{agreement}/items/{validItem}",item);
            Assert.Equal(HttpStatusCode.UnprocessableEntity,response.StatusCode);
        }
        var saved = await Read(await customer.GetAsync($"/api/v1/rentals/{agreement}/items"));
        // Five allowed descriptions above must persist; all prohibited attempts must leave no row.
        Assert.Equal(5,saved.GetProperty("items").GetArrayLength());
        using var otherCustomer = await Login("customer.two@example.test");
        Assert.Equal(HttpStatusCode.Forbidden,(await otherCustomer.GetAsync($"/api/v1/reservations/{id}")).StatusCode);
    }
}
