using System.Net;
using System.Net.Http.Json;
using Microsoft.Extensions.DependencyInjection;
using SelfStorageSystem.Contracts.Common;
using SelfStorageSystem.Contracts.Customer.Facilities;
using SelfStorageSystem.Domain.Entities;
using SelfStorageSystem.Infrastructure.Persistence;
using SelfStorageSystem.Infrastructure.Services;

namespace SelfStorageSystem.Tests;

public sealed class InsurancePlansEndpointTests
{
    [Fact]
    public async Task GetInsurancePlans_Anonymous_Returns200AndThreeDefaultPlans()
    {
        await using var factory = new Phase3Group1WebFactory();
        using var client = factory.CreateClient();

        var response = await client.GetAsync("/api/v1/insurance-plans");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var payload = await response.Content.ReadFromJsonAsync<ApiResponse<IReadOnlyList<InsurancePlanDto>>>();
        Assert.NotNull(payload);
        Assert.True(payload.Success);
        Assert.NotNull(payload.Data);
        Assert.Equal(3, payload.Data.Count);
        Assert.Equal(["BASIC", "ADVANCED", "PREMIUM"], payload.Data.Select(p => p.Code).ToArray());
        Assert.Equal([0m, 20_000m, 50_000m], payload.Data.Select(p => p.MonthlyFee).ToArray());
    }

    [Fact]
    public async Task GetInsurancePlans_AfterNewInsurancePolicyVersion_ReturnsUpdatedFees()
    {
        await using var factory = new Phase3Group1WebFactory();
        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>();
            var today = PolicyVersionHelper.GetBusinessToday();
            db.PolicyVersions.Add(new PolicyVersion
            {
                PolicyType = "insurance",
                Version = "v2.0",
                Content = """
                {
                  "plans": [
                    { "code": "BASIC", "label": "Cơ bản", "monthlyFee": 0, "coverCap": 100000 },
                    { "code": "ADVANCED", "label": "Nâng cao", "monthlyFee": 3500, "coverCap": 600000 },
                    { "code": "PREMIUM", "label": "Cao cấp", "monthlyFee": 8000, "coverCap": 1500000 }
                  ]
                }
                """,
                ValidFrom = today.AddDays(-1),
                ValidTo = null,
                CreatedAt = DateTimeOffset.UtcNow
            });
            await db.SaveChangesAsync();
        }

        using var client = factory.CreateClient();
        var response = await client.GetAsync("/api/v1/insurance-plans");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var payload = await response.Content.ReadFromJsonAsync<ApiResponse<IReadOnlyList<InsurancePlanDto>>>();
        Assert.NotNull(payload);
        Assert.True(payload.Success);
        Assert.NotNull(payload.Data);
        Assert.Equal(3, payload.Data.Count);
        Assert.Equal([0m, 3_500m, 8_000m], payload.Data.Select(p => p.MonthlyFee).ToArray());
    }
}
