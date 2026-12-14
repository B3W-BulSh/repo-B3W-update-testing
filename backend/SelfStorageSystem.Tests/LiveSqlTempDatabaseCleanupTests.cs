using Microsoft.Data.SqlClient;

namespace SelfStorageSystem.Tests;

// #194: a LiveSql run that is killed mid-way leaves its temp databases behind.
// The fixture sweeps stale ones at the start of the next run; this pins what it may and may not drop.
[Trait("Category", "LiveSql")]
public class LiveSqlTempDatabaseCleanupTests
{
    private const string Master = "Server=localhost;Database=master;Trusted_Connection=True;TrustServerCertificate=True;";

    [Fact]
    public async Task StaleSweep_DropsLeftoverTempDatabase()
    {
        var leftover = $"SelfStorageTest_{Guid.NewGuid():N}";
        await ExecAsync($"CREATE DATABASE [{leftover}];");
        try
        {
            var dropped = await SqlServerCleanInstallFixture.DropStaleTempDatabasesAsync(TimeSpan.Zero, n => n == leftover);

            Assert.Equal(1, dropped);
            Assert.False(await ExistsAsync(leftover));
        }
        finally
        {
            await ExecAsync($"IF DB_ID(N'{leftover}') IS NOT NULL DROP DATABASE [{leftover}];");
        }
    }

    [Fact]
    public async Task StaleSweep_KeepsRecentAndNonTempDatabases()
    {
        var recent = $"SelfStorageTest_{Guid.NewGuid():N}";
        var lookalike = $"SelfStorageTest_{Guid.NewGuid():N}_keep";
        await ExecAsync($"CREATE DATABASE [{recent}]; CREATE DATABASE [{lookalike}];");
        try
        {
            // Recent: younger than the threshold. Lookalike: prefix matches but the name is not <prefix><32 hex>.
            var droppedRecent = await SqlServerCleanInstallFixture.DropStaleTempDatabasesAsync(
                SqlServerCleanInstallFixture.StaleTempDbAge, n => n == recent);
            var droppedLookalike = await SqlServerCleanInstallFixture.DropStaleTempDatabasesAsync(
                TimeSpan.Zero, n => n == lookalike);

            Assert.Equal(0, droppedRecent);
            Assert.Equal(0, droppedLookalike);
            Assert.True(await ExistsAsync(recent));
            Assert.True(await ExistsAsync(lookalike));
        }
        finally
        {
            await ExecAsync($"IF DB_ID(N'{recent}') IS NOT NULL DROP DATABASE [{recent}]; IF DB_ID(N'{lookalike}') IS NOT NULL DROP DATABASE [{lookalike}];");
        }
    }

    private static async Task ExecAsync(string sql)
    {
        await using var conn = new SqlConnection(Master);
        await conn.OpenAsync();
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = sql;
        await cmd.ExecuteNonQueryAsync();
    }

    private static async Task<bool> ExistsAsync(string name)
    {
        await using var conn = new SqlConnection(Master);
        await conn.OpenAsync();
        await using var cmd = conn.CreateCommand();
        cmd.CommandText = "SELECT COUNT(*) FROM sys.databases WHERE name = @n";
        cmd.Parameters.AddWithValue("@n", name);
        return (int)(await cmd.ExecuteScalarAsync())! == 1;
    }
}
