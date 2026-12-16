using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SelfStorageSystem.Contracts.Auth;
using SelfStorageSystem.Contracts.Common;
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

    [Fact]
    public async Task PricingConfigHttpEndpoints_RejectAnonymousAndCustomerAndStaff()
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();

        var jsonOpts = new JsonSerializerOptions { PropertyNameCaseInsensitive = true };
        using var anonClient = factory.CreateClient();

        Assert.Equal(HttpStatusCode.Unauthorized,
            (await anonClient.PutAsJsonAsync("/api/v1/pricing-config", new { pricePerSquareMeter = 120m })).StatusCode);

        async Task<HttpClient> LoginAsAsync(string email)
        {
            var loginResp = await anonClient.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest
            {
                Email = email,
                Password = "Pass@123"
            });
            loginResp.EnsureSuccessStatusCode();
            var token = (await loginResp.Content.ReadFromJsonAsync<ApiResponse<AuthResponse>>(jsonOpts))!.Data!.AccessToken;
            var c = factory.CreateClient();
            c.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);
            return c;
        }

        using var custClient = await LoginAsAsync("cust1@test.local");
        using var staffClient = await LoginAsAsync("staff1@test.local");

        foreach (var client in new[] { custClient, staffClient })
        {
            Assert.Equal(HttpStatusCode.Forbidden,
                (await client.PutAsJsonAsync("/api/v1/pricing-config", new { pricePerSquareMeter = 120m })).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden,
                (await client.PostAsJsonAsync("/api/v1/storage-categories", new { name = "Test", surchargeAmount = 10m, isActive = true })).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden,
                (await client.PutAsJsonAsync("/api/v1/storage-categories/1", new { name = "Test", surchargeAmount = 10m, isActive = true })).StatusCode);
            Assert.Equal(HttpStatusCode.Forbidden,
                (await client.DeleteAsync("/api/v1/storage-categories/1")).StatusCode);
        }

        // #248: /api/v1/admin/pricing-config requires auth, while /api/v1/pricing-config is anonymous and read-only.
        Assert.Equal(HttpStatusCode.Unauthorized,
            (await anonClient.GetAsync("/api/v1/admin/pricing-config")).StatusCode);
        Assert.Equal(HttpStatusCode.OK,
            (await anonClient.GetAsync("/api/v1/pricing-config")).StatusCode);
    }

    [Fact]
    public async Task GetPricingConfig_WhenEmpty_ReturnsDefaultsWithoutWritingDatabase()
    {
        await using var db = CreateDbContext();
        var controller = new PricingConfigController(db);

        var result = await controller.GetPricingConfig(CancellationToken.None);

        Assert.IsType<OkObjectResult>(result);
        Assert.Empty(await db.PricingConfigs.ToListAsync());
        Assert.Empty(await db.StorageCategories.ToListAsync());
    }
}
