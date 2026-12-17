using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using SelfStorageSystem.Contracts.Auth;
using SelfStorageSystem.Contracts.Common;
using SelfStorageSystem.Contracts.Customer.Facilities;
using SelfStorageSystem.Contracts.Operations;
using SelfStorageSystem.Domain.Constants;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Infrastructure.Persistence;
using SelfStorageSystem.Infrastructure.Services;

namespace SelfStorageSystem.Tests;

public sealed class Flow4BomIntegrationTests
{
    [Fact]
    public async Task LegacyPricingConfigEndpoints_Return404()
    {
        await using var factory = new Phase3Group1WebFactory();
        using var client = factory.CreateClient();

        var publicRes = await client.GetAsync("/api/v1/pricing-config");
        var adminRes = await client.GetAsync("/api/v1/admin/pricing-config");

        Assert.Equal(HttpStatusCode.NotFound, publicRes.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, adminRes.StatusCode);
    }

    [Fact]
    public async Task InsurancePlans_And_PricingQuote_WithBomVoucherRules_WorkEndToEnd()
    {
        await using var factory = new Phase3Group1WebFactory();
        await factory.SeedBaselineAsync();

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            var bomRole = new Role { Id = 5, Code = RoleConstants.BusinessOperationsManager, DisplayName = "BOM" };
            db.Roles.Add(bomRole);
            var bomUser = new User
            {
                Id = 50,
                Email = "bom.flow4@example.test",
                PhoneNumber = "0900000050",
                PasswordHash = BCrypt.Net.BCrypt.HashPassword("Pass@123"),
                Status = UserStatusConstants.Active,
                CreatedAt = DateTimeOffset.UtcNow,
                UpdatedAt = DateTimeOffset.UtcNow
            };
            db.Users.Add(bomUser);
            db.UserRoles.Add(new UserRole
            {
                UserId = bomUser.Id,
                RoleId = bomRole.Id,
                GrantedBy = bomUser.Id,
                GrantedAt = DateTimeOffset.UtcNow
            });
            await db.SaveChangesAsync();
        }

        using var bomClient = factory.CreateClient();
        var loginRes = await bomClient.PostAsJsonAsync("/api/v1/auth/login", new { email = "bom.flow4@example.test", password = "Pass@123" });
        Assert.Equal(HttpStatusCode.OK, loginRes.StatusCode);
        var loginBody = await loginRes.Content.ReadFromJsonAsync<ApiResponse<AuthResponse>>();
        Assert.NotNull(loginBody?.Data?.AccessToken);
        bomClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", loginBody.Data.AccessToken);

        var today = PolicyVersionHelper.GetBusinessToday();
        var createPromoRes = await bomClient.PostAsJsonAsync("/api/v1/manager/promotions", new OperationsCreatePromotionRequest
        {
            Code = "FLOW4_E2E",
            Name = "Flow 4 E2E Voucher",
            DiscountType = PromotionDiscountTypeConstants.Percentage,
            DiscountValue = 10m,
            MaxDiscountAmount = 200_000m,
            UsageLimit = 50,
            PerCustomerLimit = 1,
            ValidFrom = DateTimeOffset.UtcNow.AddDays(-1),
            ValidTo = DateTimeOffset.UtcNow.AddDays(30),
            IsActive = true,
            Rules =
            [
                new OperationsCreatePromotionRuleRequest { RuleType = "facility", Operator = "eq", RuleValue = "1" },
                new OperationsCreatePromotionRuleRequest { RuleType = "minimum_months", Operator = "gte", RuleValue = "3" }
            ]
        });

        Assert.Equal(HttpStatusCode.OK, createPromoRes.StatusCode);

        using var anonClient = factory.CreateClient();
        var plansRes = await anonClient.GetAsync("/api/v1/insurance-plans");
        Assert.Equal(HttpStatusCode.OK, plansRes.StatusCode);

        var quoteRes = await anonClient.PostAsJsonAsync("/api/v1/pricing/quote", new PricingQuoteRequest
        {
            FacilityId = 1,
            UnitTypeId = 1,
            StartDate = today,
            DurationMonths = 3,
            PromotionCode = "FLOW4_E2E"
        });
        Assert.Equal(HttpStatusCode.OK, quoteRes.StatusCode);

        var quotePayload = await quoteRes.Content.ReadFromJsonAsync<ApiResponse<PricingQuoteDto>>();
        Assert.NotNull(quotePayload?.Data);
        Assert.Equal("FLOW4_E2E", quotePayload.Data.AppliedPromotionCode);
        Assert.True(quotePayload.Data.DiscountAmount > 0m);
    }
}
