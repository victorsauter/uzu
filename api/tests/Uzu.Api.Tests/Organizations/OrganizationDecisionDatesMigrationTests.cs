using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;

namespace Uzu.Api.Tests.Organizations;

/// <summary>
/// The migration <c>AddOrganizationDecisionDates</c> gives the existing organisations the one date that is known, their
/// approval, and never a creation date in its place (V2 spec §3.1); its <c>Down</c> drops the columns. Runs on its own
/// database in the shared container.
/// </summary>
public sealed class OrganizationDecisionDatesMigrationTests(ApiFixture fixture) : ApiTestBase(fixture)
{
    private const string Before = "20261228222933_AddOrganizationChangeRequests";
    private const string Migration = "20261228235930_AddOrganizationDecisionDates";

    [Fact]
    public async Task The_last_approval_takes_the_known_date_and_the_other_dates_stay_unknown()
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

        var created = new DateTimeOffset(2026, 11, 1, 10, 0, 0, TimeSpan.Zero);
        var approved = created.AddDays(2);
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO organizations (id, name, kind, description, status, created_at, approved_at)
            VALUES (gen_random_uuid(), 'Approved', 'Club', '', 'Approved', {created}, {approved}),
                   (gen_random_uuid(), 'Approved, date unknown', 'Club', '', 'Approved', {created}, {created}),
                   (gen_random_uuid(), 'Approved, not dated', 'Club', '', 'Approved', {created}, NULL),
                   (gen_random_uuid(), 'Withdrawn', 'Club', '', 'Rejected', {created}, {approved}),
                   (gen_random_uuid(), 'Withdrawn, date unknown', 'Club', '', 'Rejected', {created}, {created}),
                   (gen_random_uuid(), 'Refused', 'Club', '', 'Rejected', {created}, NULL),
                   (gen_random_uuid(), 'Closed', 'Club', '', 'Closed', {created}, {approved}),
                   (gen_random_uuid(), 'Pending', 'Club', '', 'Pending', {created}, NULL);
            """,
            Ct);

        await migrator.MigrateAsync(Migration, Ct);

        var dated = await db.Database
            .SqlQuery<string>($"SELECT name AS \"Value\" FROM organizations WHERE last_approved_at = {approved}")
            .ToListAsync(Ct);
        Assert.Equal(["Approved", "Closed", "Withdrawn"], dated.Order(StringComparer.Ordinal));
        var others = await db.Database
            .SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM organizations WHERE last_approved_at IS NULL")
            .SingleAsync(Ct);
        Assert.Equal(5, others);
        var known = await db.Database
            .SqlQuery<int>($"SELECT count(coalesce(rejected_at, resubmitted_at, closed_at))::int + count(rejection_reason)::int AS \"Value\" FROM organizations")
            .SingleAsync(Ct);
        Assert.Equal(0, known);

        await migrator.MigrateAsync(Before, Ct);
        var columns = await db.Database
            .SqlQuery<int>(
                $"""
                SELECT count(*)::int AS "Value" FROM information_schema.columns
                WHERE table_name = 'organizations'
                  AND column_name IN ('last_approved_at', 'rejected_at', 'resubmitted_at', 'closed_at', 'rejection_reason')
                """)
            .SingleAsync(Ct);
        Assert.Equal(0, columns);

        await db.Database.EnsureDeletedAsync(Ct);
    }
}
