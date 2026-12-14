using System.Security.Claims;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SelfStorageSystem.Controllers;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Infrastructure.Persistence;
using Xunit;

namespace SelfStorageSystem.Tests;

public class PricingConfigControllerTests
{
    private static SelfStorageDbContext CreateDbContext()
    {
        var options = new DbContextOptionsBuilder<SelfStorageDbContext>()
            .UseInMemoryDatabase($"PricingConfigAudit_{Guid.NewGuid():N}")
            .Options;
        return new SelfStorageDbContext(options);
    }

    private static PricingConfigController CreateController(SelfStorageDbContext db, long actorUserId)
    {
        var controller = new PricingConfigController(db);
        controller.ControllerContext = new ControllerContext
        {
            HttpContext = new DefaultHttpContext
            {
                User = new ClaimsPrincipal(new ClaimsIdentity(
                    [
                        new Claim(ClaimTypes.NameIdentifier, actorUserId.ToString()),
                        new Claim(ClaimTypes.Role, RoleConstants.BusinessOperationsManager)
                    ],
                    "TestAuth"))
            }
        };
        return controller;
    }

    [Fact]
    public async Task UpdatePricingConfig_WritesAuditLog_OnCreateAndUpdate()
    {
        await using var db = CreateDbContext();
        var controller = CreateController(db, 42);

        var createResult = await controller.UpdatePricingConfig(new(150m), CancellationToken.None);
        Assert.IsType<OkObjectResult>(createResult);

        var createAudit = await db.AuditLogs.SingleAsync();
        Assert.Equal(42L, createAudit.ActorUserId);
        Assert.Equal(nameof(Domain.Entities.PricingConfig), createAudit.EntityType);
        Assert.Equal(AuditActionConstants.Create, createAudit.Action);
        Assert.Null(createAudit.OldValues);
        Assert.Contains("150", createAudit.NewValues);

        var updateResult = await controller.UpdatePricingConfig(new(200m), CancellationToken.None);
        Assert.IsType<OkObjectResult>(updateResult);

        var audits = await db.AuditLogs.OrderBy(a => a.Id).ToListAsync();
        Assert.Equal(2, audits.Count);
        Assert.Equal(AuditActionConstants.Update, audits[1].Action);
        Assert.Contains("150", audits[1].OldValues);
        Assert.Contains("200", audits[1].NewValues);
    }

    [Fact]
    public async Task StorageCategoryCrud_WritesAuditLogs()
    {
        await using var db = CreateDbContext();
        var controller = CreateController(db, 77);

        var createRes = await controller.CreateCategory(new("Kho đặc biệt", 500m, true), CancellationToken.None);
        Assert.IsType<OkObjectResult>(createRes);

        var category = await db.StorageCategories.SingleAsync();

        var updateRes = await controller.UpdateCategory(category.Id, new("Kho đặc biệt v2", 650m, false), CancellationToken.None);
        Assert.IsType<OkObjectResult>(updateRes);

        var deleteRes = await controller.DeleteCategory(category.Id, CancellationToken.None);
        Assert.IsType<OkObjectResult>(deleteRes);

        var audits = await db.AuditLogs.OrderBy(a => a.Id).ToListAsync();
        Assert.Equal(3, audits.Count);
        Assert.All(audits, a =>
        {
            Assert.Equal(77L, a.ActorUserId);
            Assert.Equal(nameof(Domain.Entities.StorageCategory), a.EntityType);
            Assert.Equal(category.Id.ToString(), a.EntityId);
        });
        Assert.Equal(AuditActionConstants.Create, audits[0].Action);
        Assert.Null(audits[0].OldValues);
        Assert.Equal(AuditActionConstants.Update, audits[1].Action);
        Assert.Contains("500", audits[1].OldValues);
        Assert.Contains("650", audits[1].NewValues);
        Assert.Equal(AuditActionConstants.Delete, audits[2].Action);
        Assert.Contains("650", audits[2].OldValues);
        Assert.Null(audits[2].NewValues);
    }
}
