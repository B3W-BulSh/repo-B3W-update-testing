using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.Extensions.DependencyInjection;
using SelfStorageSystem.Infrastructure.Persistence;
namespace SelfStorageSystem.Tests;

[Trait("Category", "LiveSql")]
public class ManagerUnitMaintenanceReasonLiveSqlTests : IClassFixture<SqlServerCleanInstallFixture>
{
    private readonly SqlServerCleanInstallFixture fixture;
    public ManagerUnitMaintenanceReasonLiveSqlTests(SqlServerCleanInstallFixture fixture) => this.fixture = fixture;

    // #209: trg_storage_unit_status_transition inserts its own history row (reason 'status_transition', changed_by NULL)
    // a few ms after the app row. The manager unit list must still return the reason the manager entered.
    [Fact]
    public async Task MaintenanceReason_SurvivesRealStatusTransitionTrigger()
    {
        await using var app = new SqlServerWebFactory(fixture.ConnectionString);
        using (var scope = app.Services.CreateScope())
            await DbSeeder.SeedAsync(scope.ServiceProvider.GetRequiredService<SelfStorageDbContext>());

        async Task<JsonElement> Read(HttpResponseMessage response)
        {
            var body = await response.Content.ReadAsStringAsync();
            Assert.True(response.IsSuccessStatusCode, $"{response.StatusCode}: {body}");
            return JsonDocument.Parse(body).RootElement.GetProperty("data").Clone();
        }

        using var manager = app.CreateClient();
        var login = await Read(await manager.PostAsJsonAsync("/api/v1/auth/login", new { email = "manager.hcm@example.test", password = "Pass@123" }));
        manager.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", login.GetProperty("accessToken").GetString());

        async Task<JsonElement> FindUnit()
        {
            var data = await Read(await manager.GetAsync("/api/manager/facilities/1/units?search=A-103-SQL&page=1&pageSize=20"));
            var rows = data.ValueKind == JsonValueKind.Array ? data : data.GetProperty("items");
            return rows.EnumerateArray().Single(x => x.GetProperty("unitCode").GetString() == "A-103-SQL");
        }

        var unitId = (await FindUnit()).GetProperty("id").GetInt64();
        const string reason = "Thay o khoa bi ket";
        await Read(await manager.PutAsJsonAsync($"/api/manager/units/{unitId}", new { physicalStatus = "maintenance", maintenanceReason = reason }));

        var unit = await FindUnit();
        Assert.Equal("maintenance", unit.GetProperty("physicalStatus").GetString());
        Assert.Equal(reason, unit.GetProperty("maintenanceReason").GetString());
    }
}
