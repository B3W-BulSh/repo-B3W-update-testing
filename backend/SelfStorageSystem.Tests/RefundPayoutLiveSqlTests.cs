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
        {
            var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            await DbSeeder.SeedAsync(db);
            if (!await db.Users.AnyAsync(u => u.Email == "wrong.staff.hn@example.test"))
            {
                var hcmStaff = await db.Users.AsNoTracking().FirstAsync(u => u.Email == "staff.hcm@example.test");
                var staffRole = await db.Roles.AsNoTracking().FirstAsync(r => r.Code == SelfStorageSystem.Domain.Constants.RoleConstants.FacilityStaff);
                var nowSeed = DateTimeOffset.UtcNow;
                var fac2Id = await db.Facilities.Where(f => f.Id != 1).Select(f => f.Id).FirstOrDefaultAsync();
                if (fac2Id == 0)
                {
                    var fac2 = new Facility { Code = "HN-CG-TEST", Name = "Cau Giay Test", AddressLine = "HN", City = "Hanoi", Timezone = "Asia/Ho_Chi_Minh", Status = "active", CreatedAt = nowSeed, UpdatedAt = nowSeed };
                    db.Facilities.Add(fac2);
                    await db.SaveChangesAsync();
                    fac2Id = fac2.Id;
                }
                var wrongUser = new User
                {
                    Email = "wrong.staff.hn@example.test",
                    PhoneNumber = "0999888777",
                    PasswordHash = hcmStaff.PasswordHash,
                    Status = "active",
                    CreatedAt = nowSeed,
                    UpdatedAt = nowSeed
                };
                db.Users.Add(wrongUser);
                await db.SaveChangesAsync();
                db.EmployeeProfiles.Add(new EmployeeProfile { UserId = wrongUser.Id, EmployeeCode = "EMP-HN-177", FullName = "Wrong Facility Staff", EmploymentStatus = "active", CreatedAt = nowSeed, UpdatedAt = nowSeed });
                db.UserRoles.Add(new UserRole { UserId = wrongUser.Id, RoleId = staffRole.Id, GrantedAt = nowSeed });
                db.StaffFacilityAssignments.Add(new StaffFacilityAssignment { EmployeeId = wrongUser.Id, FacilityId = fac2Id, AssignmentRole = SelfStorageSystem.Domain.Constants.StaffAssignmentRoles.FacilityStaff, StartsAt = nowSeed.AddDays(-1) });
                await db.SaveChangesAsync();
            }
        }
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
        original.Desk.Set(date, 11);
        var confirmed=await Read(await staff.PostAsJsonAsync("/api/v1/staff/check-ins/confirm",new ConfirmCheckInRequest {
            ReservationId=id,
            IdentityVerification=new IdentityVerificationInput {Method="government_id",DocumentNumber=await fixture.GetIdentityNumberByEmailAsync("customer.one@example.test"),FullNameMatched=true},
            Inspection=new CheckInInspectionInput {OverallCondition="good",Items=[new CheckInInspectionItemInput { ItemName = "Door Lock", Condition = "good", PhotoUrl = "/uploads/media/checkin-door.jpg" }]}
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

    [Fact]
    public async Task CounterCashPayout_RequiresManagerApproval_PreservesApprovalAudit_AndCommitsRealSqlConstraints()
    {
        var mail = new Mock<IEmailService>();
        mail.Setup(x => x.SendEmailAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>(), It.IsAny<CancellationToken>()))
            .Returns(Task.CompletedTask);
        await using var original = new SqlServerWebFactory(fixture.ConnectionString);
        await using var app = original.WithWebHostBuilder(b => b.ConfigureTestServices(s => {
            s.RemoveAll<IEmailService>(); s.AddSingleton(mail.Object);
        }));
        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            await DbSeeder.SeedAsync(db);
            if (!await db.Users.AnyAsync(u => u.Email == "wrong.staff.hn@example.test"))
            {
                var hcmStaff = await db.Users.AsNoTracking().FirstAsync(u => u.Email == "staff.hcm@example.test");
                var staffRole = await db.Roles.AsNoTracking().FirstAsync(r => r.Code == SelfStorageSystem.Domain.Constants.RoleConstants.FacilityStaff);
                var nowSeed = DateTimeOffset.UtcNow;
                var fac2Id = await db.Facilities.Where(f => f.Id != 1).Select(f => f.Id).FirstOrDefaultAsync();
                if (fac2Id == 0)
                {
                    var fac2 = new Facility { Code = "HN-CG-TEST", Name = "Cau Giay Test", AddressLine = "HN", City = "Hanoi", Timezone = "Asia/Ho_Chi_Minh", Status = "active", CreatedAt = nowSeed, UpdatedAt = nowSeed };
                    db.Facilities.Add(fac2);
                    await db.SaveChangesAsync();
                    fac2Id = fac2.Id;
                }
                var wrongUser = new User
                {
                    Email = "wrong.staff.hn@example.test",
                    PhoneNumber = "0999888777",
                    PasswordHash = hcmStaff.PasswordHash,
                    Status = "active",
                    CreatedAt = nowSeed,
                    UpdatedAt = nowSeed
                };
                db.Users.Add(wrongUser);
                await db.SaveChangesAsync();
                db.EmployeeProfiles.Add(new EmployeeProfile { UserId = wrongUser.Id, EmployeeCode = "EMP-HN-177", FullName = "Wrong Facility Staff", EmploymentStatus = "active", CreatedAt = nowSeed, UpdatedAt = nowSeed });
                db.UserRoles.Add(new UserRole { UserId = wrongUser.Id, RoleId = staffRole.Id, GrantedAt = nowSeed });
                db.StaffFacilityAssignments.Add(new StaffFacilityAssignment { EmployeeId = wrongUser.Id, FacilityId = fac2Id, AssignmentRole = SelfStorageSystem.Domain.Constants.StaffAssignmentRoles.FacilityStaff, StartsAt = nowSeed.AddDays(-1) });
                await db.SaveChangesAsync();
            }
        }

        async Task<JsonElement> Read(HttpResponseMessage response) {
            var body = await response.Content.ReadAsStringAsync();
            Assert.True(response.IsSuccessStatusCode, $"{response.StatusCode}: {body}");
            return JsonDocument.Parse(body).RootElement.GetProperty("data").Clone();
        }
        var userIds = new Dictionary<string, long>();
        async Task<HttpClient> Login(string email) {
            var c = app.CreateClient();
            var data = await Read(await c.PostAsJsonAsync("/api/v1/auth/login", new { email, password = "Pass@123" }));
            c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", data.GetProperty("accessToken").GetString());
            userIds[email] = data.GetProperty("user").GetProperty("id").GetInt64();
            return c;
        }

        using var customer = await Login("customer.one@example.test");
        using var staff = await Login("staff.hcm@example.test");
        using var wrongStaff = await Login("wrong.staff.hn@example.test");
        using var manager = await Login("manager.hcm@example.test");

        var date = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7)).AddDays(1);
        var reservation = await Read(await customer.PostAsJsonAsync("/api/v1/reservations", new {
            facilityId = 1, unitTypeId = 1, startDate = date, durationMonths = 1,
            goodsCategories = new[] { "furniture" }, goodsDescription = "Sofa", idempotencyKey = Guid.NewGuid().ToString()
        }));
        var resId = reservation.GetProperty("reservationId").GetInt64();
        using var webhook = new HttpRequestMessage(HttpMethod.Post, "/api/v1/webhooks/sepay") {
            Content = JsonContent.Create(new {
                id = 99935177, gateway = "MBBank", transferType = "in",
                transferAmount = reservation.GetProperty("firstPaymentAmount").GetDecimal(),
                content = $"DH{reservation.GetProperty("invoiceId").GetInt64()}", referenceCode = "CASH-177"
            })
        };
        webhook.Headers.Authorization = new AuthenticationHeaderValue("Apikey", original.SePayApiKey);
        var payment = await Read(await customer.SendAsync(webhook));

        var staffId = userIds["staff.hcm@example.test"];
        await Read(await manager.PostAsJsonAsync($"/api/v1/manager/reservations/{resId}/assign-staff", new { staffUserId = staffId }));
        original.Desk.Set(date, 11);
        var confirmed = await Read(await staff.PostAsJsonAsync("/api/v1/staff/check-ins/confirm", new ConfirmCheckInRequest {
            ReservationId = resId,
            IdentityVerification = new IdentityVerificationInput {
                Method = "government_id",
                DocumentNumber = await fixture.GetIdentityNumberByEmailAsync("customer.one@example.test"),
                FullNameMatched = true
            },
            Inspection = new CheckInInspectionInput {
                OverallCondition = "good",
                Items = [new CheckInInspectionItemInput { ItemName = "Door Lock", Condition = "good", PhotoUrl = "/uploads/media/checkin-door.jpg" }]
            }
        }));
        var agreementId = confirmed.GetProperty("agreementId").GetInt64();

        long refundId;
        using (var scope = app.Services.CreateScope()) {
            var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            var rental = await db.RentalAgreements.SingleAsync(x => x.Id == agreementId);
            rental.Status = "checkout_pending";
            db.MoveOutRequests.Add(new MoveOutRequest {
                AgreementId = agreementId, RequestedBy = userIds["customer.one@example.test"],
                RequestedMoveOutDate = date, Status = "settlement_pending", Reason = "Counter cash SQL test"
            });
            var refund = new Refund {
                AgreementId = agreementId, PaymentId = payment.GetProperty("paymentId").GetInt64(),
                Amount = 100000, Currency = "VND", Reason = "Counter cash SQL test", Provider = "cash",
                IdempotencyKey = Guid.NewGuid().ToString(), Status = "pending"
            };
            db.Refunds.Add(refund);
            await db.SaveChangesAsync();
            refundId = refund.Id;
        }

        var endpoint = $"/api/v1/staff/refunds/{refundId}/counter-cash-payout";

        // 1. Unapproved pending refund -> 409 Conflict, DB unchanged
        Assert.Equal(HttpStatusCode.Conflict, (await staff.PostAsJsonAsync(endpoint, new { receiptReference = "RCPT-177" })).StatusCode);

        // 2. Wrong facility staff -> 403 Forbidden
        Assert.Equal(HttpStatusCode.Forbidden, (await wrongStaff.PostAsJsonAsync(endpoint, new { receiptReference = "RCPT-177" })).StatusCode);

        // 3. FM approves refund -> records RefundApproval (approved, decidedBy=manager)
        var approveResp = await manager.PutAsJsonAsync($"/api/manager/refund-approvals/{refundId}/decide", new {
            decision = "approved", reason = "FM approved cash payout"
        });
        Assert.Equal(HttpStatusCode.OK, approveResp.StatusCode);

        DateTimeOffset expectedDecidedAt;
        long expectedDecidedBy;
        using (var scope = app.Services.CreateScope()) {
            var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            var approval = await db.RefundApprovals.SingleAsync(x => x.RefundId == refundId);
            Assert.Equal("approved", approval.Decision);
            expectedDecidedAt = approval.DecidedAt;
            expectedDecidedBy = approval.DecidedBy;
        }

        // 4. Too-long receiptReference (>100 chars) -> 422 UnprocessableEntity (Staff.RefundReceiptReferenceTooLong), DB unchanged
        var tooLongResp = await staff.PostAsJsonAsync(endpoint, new { receiptReference = new string('R', 101) });
        Assert.Equal(HttpStatusCode.UnprocessableEntity, tooLongResp.StatusCode);
        Assert.Contains("Staff.RefundReceiptReferenceTooLong", await tooLongResp.Content.ReadAsStringAsync());

        // 5. Invalid proofImageUrl -> 422 UnprocessableEntity, DB unchanged
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await staff.PostAsJsonAsync(endpoint, new {
            receiptReference = "RCPT-177", proofImageUrl = "local://invalid"
        })).StatusCode);

        // 6. Valid counter cash payout -> 200 OK, commits on real SQL Server without violating CHECK(decision IN ('approved','rejected'))
        var expectedProofUrl = "/uploads/media/u3/177/bill.png";
        var expectedReceiptRef = $"CASH-{refundId}";
        var done = await Read(await staff.PostAsJsonAsync(endpoint, new {
            proofImageUrl = expectedProofUrl,
            note = "Cash paid at counter"
        }));
        Assert.Equal("completed", done.GetProperty("status").GetString());
        Assert.Equal("cash", done.GetProperty("payoutMethod").GetString());
        Assert.Equal(expectedReceiptRef, done.GetProperty("receiptReference").GetString());
        Assert.Equal(expectedProofUrl, done.GetProperty("proofImageUrl").GetString());

        using (var scope = app.Services.CreateScope()) {
            var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            var refund = await db.Refunds.Include(x => x.RefundApproval).SingleAsync(x => x.Id == refundId);
            Assert.Equal("completed", refund.Status);
            Assert.Equal("cash", refund.Provider);
            Assert.Equal(expectedReceiptRef, refund.ProviderRefundId);
            Assert.NotNull(refund.RefundApproval);
            Assert.Equal("approved", refund.RefundApproval!.Decision);
            Assert.Equal("FM approved cash payout", refund.RefundApproval.Reason);
            Assert.Equal(expectedDecidedBy, refund.RefundApproval.DecidedBy);
            Assert.Equal(expectedDecidedAt, refund.RefundApproval.DecidedAt);

            var payoutAudit = await db.AuditLogs
                .OrderByDescending(a => a.Id)
                .FirstOrDefaultAsync(a => a.EntityType == "Refund"
                    && a.EntityId == refundId.ToString()
                    && a.Action == "RefundCounterCashPayout");
            Assert.NotNull(payoutAudit);
            Assert.Equal(staffId, payoutAudit!.ActorUserId);
            Assert.NotNull(payoutAudit.NewValues);
            using var auditJson = JsonDocument.Parse(payoutAudit.NewValues!);
            Assert.Equal(expectedProofUrl, auditJson.RootElement.GetProperty("proofImageUrl").GetString());
            Assert.Equal(expectedReceiptRef, auditJson.RootElement.GetProperty("receiptReference").GetString());

            var rental = await db.RentalAgreements.SingleAsync(x => x.Id == agreementId);
            Assert.Equal("completed", rental.Status);
            Assert.Equal(0m, rental.DepositBalance);
            Assert.Equal("completed", (await db.MoveOutRequests.SingleAsync(x => x.AgreementId == agreementId)).Status);
        }

        // 6b. FM refunds list returns ProofImageUrl and TransactionReference = CASH-{refundId}
        var fmRefundsPage = await Read(await manager.GetAsync("/api/manager/refunds?pageSize=50"));
        var fmRefundItem = fmRefundsPage.GetProperty("items").EnumerateArray()
            .First(x => x.GetProperty("refundId").GetInt64() == refundId);
        Assert.Equal(expectedProofUrl, fmRefundItem.GetProperty("proofImageUrl").GetString());
        Assert.Equal(expectedReceiptRef, fmRefundItem.GetProperty("transactionReference").GetString());

        // 7. Repeat payout -> 409 Conflict
        Assert.Equal(HttpStatusCode.Conflict, (await staff.PostAsJsonAsync(endpoint, new { receiptReference = "RCPT-SQL-177-DUP" })).StatusCode);
    }
}
