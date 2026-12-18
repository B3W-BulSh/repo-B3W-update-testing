using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using SelfStorageSystem.Contracts.Customer.SupportTickets;
using SelfStorageSystem.Contracts.Operations;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Domain.Errors;
using SelfStorageSystem.Domain.Exceptions;
using SelfStorageSystem.Infrastructure.Persistence;
using SelfStorageSystem.Infrastructure.Services;
using Xunit;

namespace SelfStorageSystem.Tests;

public class IssueFixes289_309_310Tests
{
    private static SelfStorageDbContext CreateDb()
    {
        var options = new DbContextOptionsBuilder<SelfStorageDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .ConfigureWarnings(x => x.Ignore(InMemoryEventId.TransactionIgnoredWarning))
            .Options;
        return new SelfStorageDbContext(options);
    }

    [Fact]
    public async Task WaiveLateFee_WhenNoDelinquencyCase_ThrowsDelinquencyCaseNotFound()
    {
        await using var db = CreateDb();
        var service = new BusinessOperationsService(db);

        var ex = await Assert.ThrowsAsync<AppNotFoundException>(() =>
            service.WaiveLateFeeAsync(999L, new OperationsWaiveLateFeeRequest { Reason = "Valid waive reason" }, actorUserId: 1L));

        Assert.Equal(OperationsErrors.DelinquencyCaseNotFound.Code, ex.Error.Code);
    }

    [Fact]
    public async Task UpsertFee_RecordsActorRoleInAuditLog()
    {
        await using var db = CreateDb();
        db.Roles.Add(new Role { Id = 2, Code = RoleConstants.BusinessOperationsManager, DisplayName = "BOM" });
        db.Users.Add(new User { Id = 10, Email = "bom@example.test", PasswordHash = "hash", Status = UserStatusConstants.Active });
        db.UserRoles.Add(new UserRole { UserId = 10, RoleId = 2 });
        await db.SaveChangesAsync();

        var service = new BusinessOperationsService(db);
        await service.UpsertFeeAsync(
            new OperationsUpsertFeeRequest
            {
                FacilityId = null,
                Code = "DAMAGE-FEE",
                FeeType = "damage_fee",
                CalculationMethod = "flat",
                Amount = 50_000m,
                RatePercent = null,
                Conditions = "{}",
                ValidFrom = DateOnly.FromDateTime(DateTime.UtcNow),
                IsActive = true
            },
            actorUserId: 10);

        var audit = await db.AuditLogs.SingleAsync();
        Assert.Equal(RoleConstants.BusinessOperationsManager, audit.ActorRole);
    }

    [Theory]
    [InlineData("short")]
    [InlineData("   123456789   ")]
    public async Task CreateTicket_WhenDescriptionTooShort_ThrowsInvalidDescription(string description)
    {
        await using var db = CreateDb();
        db.Facilities.Add(new Facility
        {
            Id = 1, Code = "FAC-01", Name = "Facility 1", AddressLine = "123 Street",
            City = "HCM", Timezone = "Asia/Ho_Chi_Minh", Status = FacilityStatusConstants.Active
        });
        await db.SaveChangesAsync();

        var service = new CustomerSupportTicketService(db);
        var ex = await Assert.ThrowsAsync<AppValidationException>(() => service.CreateTicketAsync(100,
            new CreateSupportTicketRequest(1, null, null, TicketCategoryConstants.Access, TicketPriorityConstants.Normal, "Help", description)));

        Assert.Equal(TicketErrors.InvalidDescription.Code, ex.Error.Code);
    }

    [Fact]
    public async Task CreateTicket_WhenAgreementCompleted_ThrowsAgreementStatusInvalid()
    {
        await using var db = CreateDb();
        db.Facilities.Add(new Facility
        {
            Id = 1, Code = "FAC-01", Name = "Facility 1", AddressLine = "123 Street",
            City = "HCM", Timezone = "Asia/Ho_Chi_Minh", Status = FacilityStatusConstants.Active
        });
        db.RentalAgreements.Add(new RentalAgreement
        {
            Id = 20, AgreementNo = "AGR-DONE", CustomerId = 100, FacilityId = 1,
            ReservationId = 88, Status = RentalAgreementStatusConstants.Completed
        });
        await db.SaveChangesAsync();

        var service = new CustomerSupportTicketService(db);
        var ex = await Assert.ThrowsAsync<AppValidationException>(() => service.CreateTicketAsync(100,
            new CreateSupportTicketRequest(1, 20, null, TicketCategoryConstants.Access, TicketPriorityConstants.Normal, "Help", "Valid description with enough characters.")));

        Assert.Equal(TicketErrors.AgreementStatusInvalid.Code, ex.Error.Code);
    }

    [Fact]
    public async Task CreateTicket_WhenDescriptionOver1000Chars_ThrowsInvalidDescription()
    {
        await using var db = CreateDb();
        db.Facilities.Add(new Facility
        {
            Id = 1, Code = "FAC-01", Name = "Facility 1", AddressLine = "123 Street",
            City = "HCM", Timezone = "Asia/Ho_Chi_Minh", Status = FacilityStatusConstants.Active
        });
        await db.SaveChangesAsync();

        var service = new CustomerSupportTicketService(db);
        var ex = await Assert.ThrowsAsync<AppValidationException>(() => service.CreateTicketAsync(100,
            new CreateSupportTicketRequest(1, null, null, TicketCategoryConstants.Access, TicketPriorityConstants.Normal, "Help", new string('a', 1001))));

        Assert.Equal(TicketErrors.InvalidDescription.Code, ex.Error.Code);
    }

    [Fact]
    public async Task CreatePolicyVersion_RecordsActorRoleForTimelineUpdateAndCreation()
    {
        await using var db = CreateDb();
        db.Roles.Add(new Role { Id = 1, Code = RoleConstants.SystemAdministrator, DisplayName = "Admin" });
        db.Roles.Add(new Role { Id = 2, Code = RoleConstants.BusinessOperationsManager, DisplayName = "BOM" });
        db.Users.Add(new User { Id = 10, Email = "bom-admin@example.test", PasswordHash = "hash", Status = UserStatusConstants.Active });
        db.UserRoles.Add(new UserRole { UserId = 10, RoleId = 1 });
        db.UserRoles.Add(new UserRole { UserId = 10, RoleId = 2 });

        var today = PolicyVersionHelper.GetBusinessToday();
        db.PolicyVersions.Add(new PolicyVersion
        {
            Id = 1,
            PolicyType = "deposit",
            Version = "v1",
            Content = "{\"months\":1}",
            ValidFrom = today.AddDays(-5),
            ValidTo = null,
            CreatedAt = DateTimeOffset.UtcNow.AddDays(-5)
        });
        await db.SaveChangesAsync();

        var service = new BusinessOperationsService(db);
        await service.CreatePolicyVersionAsync(
            new OperationsCreatePolicyVersionRequest
            {
                PolicyType = "deposit",
                Version = "v2",
                Content = "{\"months\":2}",
                ValidFrom = today
            },
            actorUserId: 10);

        var logs = await db.AuditLogs.OrderBy(a => a.Id).ToListAsync();
        Assert.Equal(2, logs.Count);
        Assert.All(logs, log => Assert.Equal(RoleConstants.BusinessOperationsManager, log.ActorRole));
    }
}
