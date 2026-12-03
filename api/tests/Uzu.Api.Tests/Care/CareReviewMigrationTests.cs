using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;

namespace Uzu.Api.Tests.Care;

/// <summary>
/// The migration <c>AddCareReviews</c> (task 52) goes up and comes back down. Runs on its own database in the shared
/// container, so the database of the other tests is left alone.
/// </summary>
public sealed class CareReviewMigrationTests(ApiFixture fixture) : ApiTestBase(fixture)
{
    private const string BeforeReviews = "20261202030040_AddCareLifecycle";

    [Fact]
    public async Task Migration_goes_up_and_down()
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

        await migrator.MigrateAsync(BeforeReviews, Ct);
        Assert.Equal(0, await TablesAsync(db));

        await migrator.MigrateAsync(cancellationToken: Ct);
        Assert.Equal(1, await TablesAsync(db));
        Assert.Equal(0, await db.CareReviews.CountAsync(Ct));

        await migrator.MigrateAsync(BeforeReviews, Ct);
        Assert.Equal(0, await TablesAsync(db));

        await db.Database.EnsureDeletedAsync(Ct);
    }

    private static Task<int> TablesAsync(UzuDbContext db) =>
        db.Database
            .SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM information_schema.tables WHERE table_name = 'care_reviews'")
            .SingleAsync(Ct);
}
