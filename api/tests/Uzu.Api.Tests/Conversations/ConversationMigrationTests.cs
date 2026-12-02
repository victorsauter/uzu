using Uzu.Api.Features.Care;
using Uzu.Api.Features.Conversations;
using Uzu.Api.Features.Users;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;

namespace Uzu.Api.Tests.Conversations;

/// <summary>
/// The migration <c>AddConversations</c> (task 56) takes over a database that already holds walks and their threads, and
/// comes back down. Runs on its own database in the shared container, so the database of the other tests is left alone.
/// </summary>
public sealed class ConversationMigrationTests(ApiFixture fixture) : ApiTestBase(fixture)
{
    private const string BeforeConversations = "20261202031803_AddCareReviews";

    [Fact]
    public async Task Messages_are_moved()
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
        await migrator.MigrateAsync(BeforeConversations, Ct);

        // Walks and a care application are untouched tables: written through the model. Accounts are written in SQL, with the columns
        // the schema had at this point (the model has gained columns since, e.g. the calendar feed). Messages still have walk_id.
        var alice = new User { Provider = IdentityProvider.Dev, ProviderSubject = "alice", DisplayName = "Alice" };
        var bob = new User { Provider = IdentityProvider.Dev, ProviderSubject = "bob", DisplayName = "Bob" };
        var talked = NewWalk(alice.Id, "Avec messages");
        var other = NewWalk(bob.Id, "Autre fil");
        var quiet = NewWalk(alice.Id, "Sans message");
        var request = new CareRequest
        {
            CreatedById = alice.Id,
            Kind = CareKind.OneOffWalk,
            Place = CarePlace.OwnerHome,
            StartsAt = DateTimeOffset.UtcNow.AddDays(3),
            EndsAt = DateTimeOffset.UtcNow.AddDays(3).AddHours(1),
            IsPublished = false,
            TargetUserId = bob.Id,
        };
        var application = new CareApplication { CareRequestId = request.Id, CarerId = bob.Id, Origin = CareApplicationOrigin.Invited };
        foreach (var account in new[] { alice, bob })
        {
            await db.Database.ExecuteSqlAsync(
                $"""
                INSERT INTO users (id, provider, provider_subject, display_name, bio, interest_tags, show_last_active, status, created_at)
                VALUES ({account.Id}, 'Dev', {account.ProviderSubject}, {account.DisplayName}, '', ARRAY[]::text[], true, 'Active', now())
                """, Ct);
        }

        db.AddRange(talked, other, quiet, request, application);
        await db.SaveChangesAsync(Ct);
        db.ChangeTracker.Clear();

        var start = new DateTimeOffset(2026, 11, 20, 10, 0, 0, TimeSpan.Zero);
        var thread = new List<(Guid Id, Guid WalkId, Guid AuthorId, string Text, DateTimeOffset At)>
        {
            (Guid.NewGuid(), talked.Id, bob.Id, "Premier", start),
            (Guid.NewGuid(), talked.Id, alice.Id, "Deuxième", start.AddMinutes(5)),
            (Guid.NewGuid(), other.Id, alice.Id, "Ailleurs", start.AddMinutes(7)),
            (Guid.NewGuid(), talked.Id, bob.Id, "Troisième", start.AddMinutes(9)),
        };
        foreach (var (id, walkId, authorId, text, at) in thread)
        {
            await db.Database.ExecuteSqlAsync(
                $"INSERT INTO messages (id, walk_id, author_id, text, created_at) VALUES ({id}, {walkId}, {authorId}, {text}, {at})", Ct);
        }

        await migrator.MigrateAsync(cancellationToken: Ct);

        // One walk conversation per walk with messages, with the walk's id, dated by its first and last messages.
        var conversations = await db.Conversations.AsNoTracking().Where(c => c.Kind == ConversationKind.Walk).OrderBy(c => c.CreatedAt).ToListAsync(Ct);
        Assert.Equal(
            [(talked.Id, (Guid?)talked.Id, start, (DateTimeOffset?)start.AddMinutes(9)), (other.Id, other.Id, start.AddMinutes(7), start.AddMinutes(7))],
            conversations.Select(c => (c.Id, c.WalkId, c.CreatedAt, c.LastMessageAt)));
        Assert.False(await db.Conversations.AnyAsync(c => c.WalkId == quiet.Id, Ct));

        // Every message is attached to its walk's conversation, ids, authors and order kept.
        var moved = await db.Messages.AsNoTracking().OrderBy(m => m.CreatedAt).ThenBy(m => m.Id).ToListAsync(Ct);
        Assert.Equal(
            thread.Select(m => (m.Id, m.WalkId, (Guid?)m.AuthorId, m.Text, m.At)),
            moved.Select(m => (m.Id, m.ConversationId, m.AuthorId, m.Text, m.CreatedAt)));

        // The existing application has its care conversation, with the creator and the candidate.
        var care = await db.Conversations.AsNoTracking().Include(c => c.Members).SingleAsync(c => c.Kind == ConversationKind.Care, Ct);
        Assert.Equal(application.Id, care.CareApplicationId);
        Assert.Equal(new[] { alice.Id, bob.Id }.Order(), care.Members.Select(m => m.UserId).Order());

        // And back: walk_id comes back from the walk conversations; a direct conversation's message cannot and is dropped.
        var direct = Guid.NewGuid();
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO conversations (id, kind, direct_key, created_at) VALUES ({direct}, 'Direct', 'a_b', {start});
            INSERT INTO messages (id, conversation_id, author_id, text, created_at) VALUES ({Guid.NewGuid()}, {direct}, {alice.Id}, 'Privé', {start});
            """,
            Ct);
        await migrator.MigrateAsync(BeforeConversations, Ct);
        var restored = await db.Database
            .SqlQuery<RestoredMessage>($"SELECT id, walk_id, text FROM messages ORDER BY created_at, id")
            .ToListAsync(Ct);
        Assert.Equal(thread.Select(m => (m.Id, m.WalkId, m.Text)), restored.Select(m => (m.Id, m.WalkId, m.Text)));
        var tables = await db.Database
            .SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM information_schema.tables WHERE table_name IN ('conversations', 'conversation_members')")
            .SingleAsync(Ct);
        Assert.Equal(0, tables);

        // Up again works on the rolled-back database.
        await migrator.MigrateAsync(cancellationToken: Ct);
        Assert.Equal(4, await db.Messages.CountAsync(Ct));

        await db.Database.EnsureDeletedAsync(Ct);
    }

    private sealed record RestoredMessage(Guid Id, Guid WalkId, string Text);

    private static Walk NewWalk(Guid organizerId, string title) => new()
    {
        OrganizerId = organizerId,
        Title = title,
        StartsAt = DateTimeOffset.UtcNow.AddDays(2),
        Location = Walk.CreatePoint(47.5339, 7.1844),
        LocationLabel = "Seppois-le-Haut",
        MaxDogs = 5,
        AllowedSizes = [Uzu.Api.Features.Dogs.DogSize.Medium],
    };
}
