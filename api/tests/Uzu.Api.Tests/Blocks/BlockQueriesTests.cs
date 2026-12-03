using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Conversations;
using Uzu.Api.Features.Messages;
using Uzu.Api.Features.Users;
using Uzu.Api.Tests.Infrastructure;
using Uzu.Api.Tests.Walks;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Blocks;

/// <summary>The helper every read of member content goes through (V2 spec §4.4), tested on the database itself.</summary>
public sealed class BlockQueriesTests(ApiFixture fixture) : WalkTestBase(fixture)
{
    /// <summary>Users a, b, c, d, e; a blocked b, and c blocked a. d and e are unrelated.</summary>
    private async Task<Guid[]> PeopleAsync()
    {
        var ids = new List<Guid>();
        foreach (var name in new[] { "a", "b", "c", "d", "e" })
        {
            ids.Add((await SignInDevAsync(name, name)).User.Id);
        }

        await WithDbAsync(async db =>
        {
            db.Blocks.AddRange(new Block { BlockerId = ids[0], BlockedId = ids[1] }, new Block { BlockerId = ids[2], BlockedId = ids[0] });
            await db.SaveChangesAsync(Ct);
        });
        return [.. ids];
    }

    [Fact]
    public async Task IsBlockedEitherWay_is_symmetric_and_false_for_unrelated_people_and_for_oneself()
    {
        var p = await PeopleAsync();

        await WithDbAsync(async db =>
        {
            Assert.True(await BlockQueries.IsBlockedEitherWayAsync(db, p[0], p[1], Ct));
            Assert.True(await BlockQueries.IsBlockedEitherWayAsync(db, p[1], p[0], Ct));
            Assert.True(await BlockQueries.IsBlockedEitherWayAsync(db, p[0], p[2], Ct));
            Assert.True(await BlockQueries.IsBlockedEitherWayAsync(db, p[2], p[0], Ct));
            Assert.False(await BlockQueries.IsBlockedEitherWayAsync(db, p[1], p[2], Ct));
            Assert.False(await BlockQueries.IsBlockedEitherWayAsync(db, p[3], p[4], Ct));
            Assert.False(await BlockQueries.IsBlockedEitherWayAsync(db, p[0], p[0], Ct));
            Assert.False(await BlockQueries.IsBlockedEitherWayAsync(db, p[0], Guid.NewGuid(), Ct));
        });
    }

    [Fact]
    public async Task HiddenUserIds_lists_both_directions_and_never_the_viewer()
    {
        var p = await PeopleAsync();

        await WithDbAsync(async db =>
        {
            Assert.Equal(new[] { p[1], p[2] }.Order(), (await BlockQueries.HiddenUserIds(db, p[0]).ToListAsync(Ct)).Order());
            Assert.Equal([p[0]], await BlockQueries.HiddenUserIds(db, p[1]).ToListAsync(Ct));
            Assert.Equal([p[0]], await BlockQueries.HiddenUserIds(db, p[2]).ToListAsync(Ct));
            Assert.Empty(await BlockQueries.HiddenUserIds(db, p[3]).ToListAsync(Ct));
            Assert.Equal(new HashSet<Guid> { p[1], p[2] }, await BlockQueries.HiddenUserIdSetAsync(db, p[0], Ct));
        });
    }

    [Fact]
    public async Task A_person_blocked_both_ways_is_listed_once()
    {
        var p = await PeopleAsync();
        await WithDbAsync(async db =>
        {
            db.Blocks.Add(new Block { BlockerId = p[1], BlockedId = p[0] });
            await db.SaveChangesAsync(Ct);
            Assert.Equal(2, await BlockQueries.HiddenUserIds(db, p[0]).CountAsync(Ct));
        });
    }

    [Fact]
    public async Task WhereNotHidden_filters_in_the_database_in_both_directions()
    {
        var p = await PeopleAsync();

        await WithDbAsync(async db =>
        {
            IQueryable<User> users = db.Users;
            var seenByA = await users.WhereNotHidden(db, p[0], u => u.Id).Select(u => u.Id).ToListAsync(Ct);
            var seenByB = await users.WhereNotHidden(db, p[1], u => u.Id).Select(u => u.Id).ToListAsync(Ct);
            var seenByD = await users.WhereNotHidden(db, p[3], u => u.Id).Select(u => u.Id).ToListAsync(Ct);

            Assert.Equal(new[] { p[0], p[3], p[4] }.Order(), seenByA.Order());
            Assert.Equal(new[] { p[1], p[2], p[3], p[4] }.Order(), seenByB.Order());
            Assert.Equal(p.Order(), seenByD.Order());

            // Composes with the rest of a query, a lookup by id included: a hidden id is simply not found.
            Assert.Null(await users.WhereNotHidden(db, p[0], u => u.Id).SingleOrDefaultAsync(u => u.Id == p[1], Ct));
            Assert.NotNull(await users.WhereNotHidden(db, p[0], u => u.Id).SingleOrDefaultAsync(u => u.Id == p[3], Ct));
            Assert.Equal(1, await users.WhereNotHidden(db, p[0], u => u.Id).CountAsync(u => u.Id == p[4], Ct));
        });
    }

    [Fact]
    public async Task WhereNotHidden_on_a_nullable_author_keeps_the_rows_without_author()
    {
        var p = await PeopleAsync();
        var (organizer, _) = await SignedInAsync("walker", "Walker");
        var walkId = (await CreateWalkAsync(organizer)).Id;
        await WithDbAsync(async db =>
        {
            db.Conversations.Add(Conversation.ForWalk(walkId));
            db.Messages.AddRange(
                new Message { ConversationId = walkId, AuthorId = p[0], Text = "by a" },
                new Message { ConversationId = walkId, AuthorId = p[1], Text = "by b" },
                new Message { ConversationId = walkId, AuthorId = p[2], Text = "by c" },
                new Message { ConversationId = walkId, AuthorId = p[3], Text = "by d" },
                new Message { ConversationId = walkId, AuthorId = null, Text = "no author" });
            await db.SaveChangesAsync(Ct);
        });

        await WithDbAsync(async db =>
        {
            var seenByA = await db.Messages.WhereNotHidden(db, p[0], m => m.AuthorId).Select(m => m.Text).ToListAsync(Ct);
            Assert.Equal(["by a", "by d", "no author"], seenByA.Order());
            Assert.Equal(5, await db.Messages.WhereNotHidden(db, p[3], m => m.AuthorId).CountAsync(Ct));
        });
    }
}
