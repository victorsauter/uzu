using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;

namespace Uzu.Api.Tests.Organizations;

/// <summary>
/// The migration <c>AddOrganizationApprovedAt</c> dates the organisations that were approved before it (V2 spec §3.1,
/// ADR 0078), and its <c>Down</c> drops the column. Runs on its own database in the shared container.
/// </summary>
public sealed class OrganizationApprovedAtMigrationTests(ApiFixture fixture) : ApiTestBase(fixture)
{
    private const string Before = "20261223104724_AddIdentityHolds";
    private const string Migration = "20261223121633_AddOrganizationApprovedAt";

    [Fact]
    public async Task Organisations_approved_before_are_dated_and_the_others_are_not()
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

        var alice = Guid.NewGuid();
        var bob = Guid.NewGuid();
        var approved = Guid.NewGuid();
        var withWalk = Guid.NewGuid();
        var withMember = Guid.NewGuid();
        var withRequest = Guid.NewGuid();
        var withDeclinedRequest = Guid.NewGuid();
        var created = new DateTimeOffset(2026, 11, 1, 10, 0, 0, TimeSpan.Zero);
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO users (id, provider, provider_subject, display_name, bio, status, created_at)
            VALUES ({alice}, 'Dev', 'alice', 'Alice', '', 'Active', {created}), ({bob}, 'Dev', 'bob', 'Bob', '', 'Active', {created});
            INSERT INTO organizations (id, name, kind, description, status, created_by_id, created_at)
            VALUES ({approved}, 'Approved', 'Club', '', 'Approved', {alice}, {created}),
                   ({withWalk}, 'Rejected with a walk', 'Club', '', 'Rejected', {alice}, {created.AddDays(1)}),
                   ({withMember}, 'Rejected with a member', 'Club', '', 'Rejected', {alice}, {created.AddDays(2)}),
                   ({withRequest}, 'Rejected with a request', 'Club', '', 'Rejected', {alice}, {created.AddDays(2)}),
                   ({withDeclinedRequest}, 'Rejected with a declined request', 'Club', '', 'Rejected', {alice}, {created.AddDays(2)}),
                   (gen_random_uuid(), 'Rejected, never approved', 'Club', '', 'Rejected', {alice}, {created}),
                   (gen_random_uuid(), 'Pending', 'Club', '', 'Pending', {alice}, {created});
            INSERT INTO memberships (id, organization_id, user_id, role, status, created_at)
            SELECT gen_random_uuid(), id, {alice}, 'Owner', 'Accepted', created_at FROM organizations;
            INSERT INTO memberships (id, organization_id, user_id, role, status, created_at)
            VALUES (gen_random_uuid(), {withMember}, {bob}, 'Member', 'Accepted', {created.AddDays(3)}),
                   (gen_random_uuid(), {withRequest}, {bob}, 'Member', 'Pending', {created.AddDays(3)}),
                   (gen_random_uuid(), {withDeclinedRequest}, {bob}, 'Member', 'Declined', {created.AddDays(3)});
            INSERT INTO walks (id, organizer_id, organization_id, title, description, starts_at, duration_minutes, location, location_label,
                               max_dogs, allowed_sizes, leash_rule, rules, access, status, created_at)
            VALUES (gen_random_uuid(), {alice}, {withWalk}, 'Cours collectif', '', {created.AddDays(9)}, 60,
                    ST_GeogFromText('SRID=4326;POINT(6.13 45.9)'), 'Pâquier', 8, ARRAY['Medium'], 'LeashRequired', '', 'Open', 'Cancelled', {created.AddDays(2)});
            """,
            Ct);

        await migrator.MigrateAsync(Migration, Ct);

        // The real date is not known: the creation date stands for it.
        var dated = await db.Database
            .SqlQuery<string>($"SELECT name AS \"Value\" FROM organizations WHERE approved_at = created_at")
            .ToListAsync(Ct);
        Assert.Equal(
            ["Approved", "Rejected with a declined request", "Rejected with a member", "Rejected with a request", "Rejected with a walk"],
            dated.Order(StringComparer.Ordinal));
        var undated = await db.Database
            .SqlQuery<string>($"SELECT name AS \"Value\" FROM organizations WHERE approved_at IS NULL")
            .ToListAsync(Ct);
        Assert.Equal(["Pending", "Rejected, never approved"], undated.Order(StringComparer.Ordinal));

        await migrator.MigrateAsync(Before, Ct);
        var columns = await db.Database
            .SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM information_schema.columns WHERE table_name = 'organizations' AND column_name = 'approved_at'")
            .SingleAsync(Ct);
        Assert.Equal(0, columns);

        await db.Database.EnsureDeletedAsync(Ct);
    }
}
