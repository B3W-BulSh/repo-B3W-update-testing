using System.Net;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using SelfStorageSystem.Infrastructure.Persistence;
using Xunit;

namespace SelfStorageSystem.Tests;

public class HealthCheckTests : IClassFixture<Phase3Group1WebFactory>
{
    private readonly Phase3Group1WebFactory _factory;

    public HealthCheckTests(Phase3Group1WebFactory factory)
    {
        _factory = factory;
    }

    [Fact]
    public async Task HealthEndpoint_ReturnsOk_WhenDatabaseIsReachable()
    {
        using var client = _factory.CreateClient();
        using var response = await client.GetAsync("/health");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.Content.ReadAsStringAsync();
        Assert.Equal("Healthy", body);
    }

    [Fact]
    public async Task HealthEndpoint_Returns503Unhealthy_WithoutLeakingDetails_WhenDatabaseFails()
    {
        await using var failingFactory = _factory.WithWebHostBuilder(builder =>
        {
            builder.ConfigureTestServices(services =>
            {
                services.RemoveAll<DbContextOptions<SelfStorageDbContext>>();
                services.RemoveAll<SelfStorageDbContext>();
                services.AddDbContext<SelfStorageDbContext>(o =>
                    o.UseSqlServer("Server=127.0.0.1,1;Database=Missing;User Id=sa;Password=SecretPassword123!;Connect Timeout=1;Encrypt=False;"));
            });
        });

        using var client = failingFactory.CreateClient();
        using var response = await client.GetAsync("/health");

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        var body = await response.Content.ReadAsStringAsync();
        Assert.Equal("Unhealthy", body);
        Assert.DoesNotContain("SecretPassword123", body, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("Exception", body, StringComparison.OrdinalIgnoreCase);
    }
}
