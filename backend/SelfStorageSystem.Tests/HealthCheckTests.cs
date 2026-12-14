using System.Net;
using Microsoft.Extensions.DependencyInjection;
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
}
