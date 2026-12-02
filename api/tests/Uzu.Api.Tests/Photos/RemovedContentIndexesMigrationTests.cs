using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;

namespace Uzu.Api.Tests.Photos;

/// <summary>
/// The migration <c>AddRemovedContentIndexes</c> (task 62) adds the two partial indexes read by <c>RemovedContentPurgeJob</c>, and its
/// <c>Down</c> drops them. Runs on its own database in the shared container.
/// </summary>
public sealed class RemovedContentIndexesMigrationTests(ApiFixture fixture) : ApiTestBase(fixture)
{
    private const string Before = "20261202042450_AddUsersHomeAreaIndex";
    private const string Migration = "20261202045233_AddRemovedContentIndexes";

    [Fact]
    public async Task Indexes_are_added_and_dropped()
    {
        var database = $"migration_{Guid.NewGuid():N}";
        await using (var connection = new NpgsqlConnection(Fixture.ConnectionString))
        {
            await connection.OpenAsync(Ct);
            await using var create = new NpgsqlCommand($"CREATE DATABASE {database}", connection);
            await create.ExecuteNonQueryAsync(Ct);
        }

        var connectionString = new NpgsqlConnectionStringBuilder(Fixture.ConnectionString) { Database = database, Pooling = false }.ConnectionString;
        var options = new DbContextOptionsBuilder<UzuDbContext>()
            .UseNpgsql(connectionString, npgsql => npgsql.UseNetTopologySuite())
            .UseSnakeCaseNamingConvention()
            .Options;
        await using var db = new UzuDbContext(options, TimeProvider.System);
        var migrator = db.GetService<IMigrator>();

        await migrator.MigrateAsync(Before, Ct);
        Assert.Empty(await IndexesAsync(connectionString));

        await migrator.MigrateAsync(Migration, Ct);
        Assert.Equal(
            ["ix_photos_removed_at", "ix_souvenirs_removed_at"],
            (await IndexesAsync(connectionString)).Select(i => i.Name));
        Assert.All(await IndexesAsync(connectionString), i => Assert.Contains("removed_at IS NOT NULL", i.Definition, StringComparison.Ordinal));

        await migrator.MigrateAsync(Before, Ct);
        Assert.Empty(await IndexesAsync(connectionString));
    }

    private static async Task<List<(string Name, string Definition)>> IndexesAsync(string connectionString)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync(Ct);
        await using var command = new NpgsqlCommand(
            "SELECT indexname, indexdef FROM pg_indexes WHERE indexname IN ('ix_souvenirs_removed_at', 'ix_photos_removed_at') ORDER BY indexname", connection);
        await using var reader = await command.ExecuteReaderAsync(Ct);
        var indexes = new List<(string, string)>();
        while (await reader.ReadAsync(Ct))
        {
            indexes.Add((reader.GetString(0), reader.GetString(1)));
        }

        return indexes;
    }
}
