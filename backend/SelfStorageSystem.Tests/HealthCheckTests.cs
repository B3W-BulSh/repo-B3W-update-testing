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

    // #291: inspect the configured catalog without connecting to a real database.
    [Theory]
    [InlineData("Development", "GoBox", HttpStatusCode.NotFound)]
    [InlineData("Development", "GoBox_Demo", HttpStatusCode.NotFound)]
    [InlineData("Development", "GoBox_QA_shared", HttpStatusCode.NotFound)]
    [InlineData("Development", "GoBox_QA_0123456789abcdef0123456789abcdef", HttpStatusCode.OK)]
    [InlineData("Production", "GoBox_QA_0123456789abcdef0123456789abcdef", HttpStatusCode.NotFound)]
    public async Task E2eTarget_OnlyIdentifiesDisposableDevelopmentDatabases(
        string environment, string database, HttpStatusCode expected)
    {
        await using var factory = new Phase3Group1WebFactory { EnvironmentName = environment };
        await using var configured = factory.WithWebHostBuilder(builder =>
            builder.ConfigureTestServices(services =>
            {
                services.RemoveAll<DbContextOptions<SelfStorageDbContext>>();
                services.RemoveAll<SelfStorageDbContext>();
                services.AddDbContext<SelfStorageDbContext>(options =>
                    options.UseSqlServer($"Server=127.0.0.1,1;Database={database};Connect Timeout=1"));
            }));
        using var client = configured.CreateClient();
        using var response = await client.GetAsync("/api/qa/e2e-target");
        Assert.Equal(expected, response.StatusCode);
        var body = await response.Content.ReadAsStringAsync();
        Assert.DoesNotContain(database, body);
        if (expected == HttpStatusCode.OK)
        {
            using var json = System.Text.Json.JsonDocument.Parse(body);
            Assert.True(Guid.TryParseExact(json.RootElement.GetProperty("instance").GetString(), "N", out _));
            Assert.Equal(body, await client.GetStringAsync("/api/qa/e2e-target"));
        }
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
