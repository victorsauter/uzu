using System.Net;
using Uzu.Api.Features.Souvenirs;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Souvenirs;

/// <summary>V2 spec §4.7, §4.3, §4.4, §4.16: comments on souvenirs.</summary>
public sealed class CommentTests(ApiFixture fixture) : SouvenirTestBase(fixture)
{
    [Fact]
    public async Task Cannot_act_on_hidden_souvenir()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var carol = await PersonAsync("Carol");
        await MakeFriendsAsync(alice, bob);
        var souvenir = await SouvenirAsync(alice, audience: "Friends");
        var comment = await CommentOkAsync(bob, souvenir.Id);
        await PawOkAsync(bob, souvenir.Id);

        // Carol cannot read it: each call is the answer for an unknown souvenir.
        await AssertAllNotFoundAsync(carol, souvenir.Id, comment.Id);

        // Nor can someone hidden from the author, nor anyone once it is removed.
        var dave = await PersonAsync("Dave");
        await BlockAsync(alice, dave.Id);
        var open = await SouvenirAsync(alice);
        var openComment = await CommentOkAsync(alice, open.Id);
        await AssertAllNotFoundAsync(dave, open.Id, openComment.Id);

        var reportId = await ReportOkAsync(bob, "Souvenir", souvenir.Id);
        Assert.Equal(HttpStatusCode.OK, (await RemoveContentAsync(reportId)).StatusCode);
        await AssertAllNotFoundAsync(bob, souvenir.Id, comment.Id);
        await AssertAllNotFoundAsync(alice, souvenir.Id, comment.Id);

        // Nothing was written by the refused calls.
        Assert.Equal(1, await WithDbAsync(db => db.SouvenirReactions.CountAsync(Ct)));
        Assert.Equal(2, await WithDbAsync(db => db.Comments.CountAsync(Ct)));
    }

    private static async Task AssertAllNotFoundAsync(Person who, Guid souvenirId, Guid commentId)
    {
        var unknown = Guid.NewGuid();
        var calls = new (Func<Guid, Task<HttpResponseMessage>> Call, string Name)[]
        {
            (id => PawAsync(who, id), "PUT paw"),
            (id => UnpawAsync(who, id), "DELETE paw"),
            (id => PawsAsync(who, id), "GET paws"),
            (id => CommentsAsync(who, id), "GET comments"),
            (id => CommentAsync(who, id, new { text = "Salut" }), "POST comment"),
        };
        foreach (var (call, _) in calls)
        {
            var expected = await ObservableAsync(await call(unknown));
            Assert.Contains("souvenir.not_found", expected, StringComparison.Ordinal);
            Assert.Equal(expected, await ObservableAsync(await call(souvenirId)));
        }

        var unknownDelete = await ObservableAsync(await DeleteCommentAsync(who, unknown, commentId));
        Assert.Equal(unknownDelete, await ObservableAsync(await DeleteCommentAsync(who, souvenirId, commentId)));
    }

    [Fact]
    public async Task Comment_length()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var souvenir = await SouvenirAsync(alice);

        foreach (var text in new[] { "", "   ", "\n\t ", new string('a', Comment.TextMaxLength + 1) })
        {
            await AssertValidationProblemAsync(await CommentAsync(bob, souvenir.Id, new { text }), "text");
        }

        await AssertValidationProblemAsync(await CommentAsync(bob, souvenir.Id, new { }), "text");
        Assert.Equal(0, await WithDbAsync(db => db.Comments.CountAsync(Ct)));

        // 1 and 500 characters are fine; the text is trimmed; the response is the comment as its author sees it.
        var one = await CommentOkAsync(bob, souvenir.Id, "  a  ");
        Assert.Equal(("a", true, bob.Id), (one.Text, one.IsMine, one.Author!.Id));
        Assert.Equal(1, (await GetOkAsync(alice, souvenir.Id)).CommentCount);
        Assert.False(Assert.Single((await CommentPageAsync(alice, souvenir.Id)).Items, c => c.Id == one.Id).IsMine);

        // An unknown comment: 404 comment.not_found.
        await AssertProblemAsync(await DeleteCommentAsync(bob, souvenir.Id, Guid.NewGuid()), HttpStatusCode.NotFound, "comment.not_found");

        // The most recent are loaded first and returned oldest first; the cursor goes back in time.
        var long500 = await CommentOkAsync(bob, souvenir.Id, new string('b', Comment.TextMaxLength));
        var all = new List<Guid> { one.Id, long500.Id };
        for (var i = 0; i < 5; i++)
        {
            all.Add((await CommentOkAsync(alice, souvenir.Id, $"Commentaire {i}")).Id);
        }

        var first = await CommentPageAsync(bob, souvenir.Id, "?limit=3");
        Assert.Equal(all.TakeLast(3), first.Items.Select(c => c.Id));
        var second = await CommentPageAsync(bob, souvenir.Id, $"?limit=3&before={Uri.EscapeDataString(first.Next!)}");
        Assert.Equal(all.Skip(1).Take(3), second.Items.Select(c => c.Id));
        var third = await CommentPageAsync(bob, souvenir.Id, $"?limit=3&before={Uri.EscapeDataString(second.Next!)}");
        Assert.Equal([one.Id], third.Items.Select(c => c.Id));
        Assert.Null(third.Next);
        Assert.Equal(all, (await CommentPageAsync(bob, souvenir.Id)).Items.Select(c => c.Id));

        // A malformed cursor, or one from another souvenir or another list: 400 request.invalid.
        var other = await SouvenirAsync(alice);
        await CommentOkAsync(alice, other.Id);
        await AssertProblemAsync(await CommentsAsync(bob, souvenir.Id, "?before=not-a-cursor"), HttpStatusCode.BadRequest, "request.invalid");
        await AssertProblemAsync(await CommentsAsync(bob, other.Id, $"?before={Uri.EscapeDataString(first.Next!)}"), HttpStatusCode.BadRequest, "request.invalid");
        var souvenirsPage = await OkAsync<SouvenirPageResponse>(await UserSouvenirsAsync(bob, alice.Id, "?limit=1"));
        await AssertProblemAsync(
            await CommentsAsync(bob, souvenir.Id, $"?before={Uri.EscapeDataString(souvenirsPage.Next!)}"), HttpStatusCode.BadRequest, "request.invalid");
        await AssertValidationProblemAsync(await CommentsAsync(bob, souvenir.Id, "?limit=0"), "limit");
    }

    [Fact]
    public async Task Who_can_delete_comment()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var carol = await PersonAsync("Carol");
        var souvenir = await SouvenirAsync(alice);
        var other = await SouvenirAsync(carol);
        var bobs = await CommentOkAsync(bob, souvenir.Id, "De Bob");
        var carols = await CommentOkAsync(carol, souvenir.Id, "De Carol");
        var onOther = await CommentOkAsync(bob, other.Id, "Ailleurs");

        // Neither the comment's author nor the souvenir's author: 403, nothing deleted.
        await AssertProblemAsync(await DeleteCommentAsync(carol, souvenir.Id, bobs.Id), HttpStatusCode.Forbidden, "comment.forbidden");
        await AssertProblemAsync(await DeleteCommentAsync(bob, souvenir.Id, carols.Id), HttpStatusCode.Forbidden, "comment.forbidden");
        Assert.Equal([bobs.Id, carols.Id], await CommentIdsAsync(alice, souvenir.Id));

        // A comment of another souvenir is not found under this one.
        await AssertProblemAsync(await DeleteCommentAsync(alice, souvenir.Id, onOther.Id), HttpStatusCode.NotFound, "comment.not_found");

        // Its author, and the souvenir's author, erase it at once.
        Assert.Equal(HttpStatusCode.NoContent, (await DeleteCommentAsync(bob, souvenir.Id, bobs.Id)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await DeleteCommentAsync(alice, souvenir.Id, carols.Id)).StatusCode);
        Assert.Empty(await CommentIdsAsync(alice, souvenir.Id));
        Assert.Equal(1, await WithDbAsync(db => db.Comments.CountAsync(Ct)));
        await AssertProblemAsync(await DeleteCommentAsync(alice, souvenir.Id, carols.Id), HttpStatusCode.NotFound, "comment.not_found");

        // Deleting the souvenir deletes its comments.
        Assert.Equal(HttpStatusCode.NoContent, (await DeleteAsync(carol, other.Id)).StatusCode);
        Assert.Equal(0, await WithDbAsync(db => db.Comments.CountAsync(Ct)));
    }

    [Fact]
    public async Task Hidden_authors_comments_are_excluded()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var carol = await PersonAsync("Carol");
        var souvenir = await SouvenirAsync(alice);
        var bobs = await CommentOkAsync(bob, souvenir.Id, "De Bob");
        var carols = await CommentOkAsync(carol, souvenir.Id, "De Carol");
        Assert.Equal(2, (await GetOkAsync(alice, souvenir.Id)).CommentCount);

        // A block in either direction between Carol and Bob: absent from the other's list and count only.
        foreach (var (blocker, blocked, blockedComment, blockerComment) in new[] { (carol, bob, bobs, carols), (bob, carol, carols, bobs) })
        {
            await BlockAsync(blocker, blocked.Id);
            Assert.Equal([blockerComment.Id], await CommentIdsAsync(blocker, souvenir.Id));
            Assert.Equal([blockedComment.Id], await CommentIdsAsync(blocked, souvenir.Id));
            Assert.Equal(1, (await GetOkAsync(blocker, souvenir.Id)).CommentCount);
            Assert.Equal(2, (await GetOkAsync(alice, souvenir.Id)).CommentCount);
            await AssertProblemAsync(await DeleteCommentAsync(blocker, souvenir.Id, blockedComment.Id), HttpStatusCode.NotFound, "comment.not_found");
            await AssertProblemAsync(await ReportAsync(blocker, "Comment", blockedComment.Id), HttpStatusCode.NotFound, "comment.not_found");
            await UnblockAsync(blocker, blocked.Id);
            Assert.Equal(2, (await CommentIdsAsync(blocker, souvenir.Id)).Count);
        }

        // Alice blocking Bob: her souvenir and its comments are unknown to him, and his comment is hidden from her.
        await BlockAsync(alice, bob.Id);
        Assert.Equal([carols.Id], await CommentIdsAsync(alice, souvenir.Id));
        Assert.Equal(1, (await GetOkAsync(alice, souvenir.Id)).CommentCount);
        await UnblockAsync(alice, bob.Id);

        // Removed by an administrator: absent for everyone, restored when the removal is lifted.
        var reportId = await ReportOkAsync(carol, "Comment", bobs.Id);
        Assert.Equal(HttpStatusCode.OK, (await RemoveContentAsync(reportId)).StatusCode);
        foreach (var viewer in new[] { alice, bob, carol })
        {
            Assert.Equal([carols.Id], await CommentIdsAsync(viewer, souvenir.Id));
            Assert.Equal(1, (await GetOkAsync(viewer, souvenir.Id)).CommentCount);
        }

        Assert.NotNull((await AdminReportAsync(reportId)).Content);
        await AssertProblemAsync(await ReportAsync(alice, "Comment", bobs.Id), HttpStatusCode.NotFound, "comment.not_found");
        Assert.Equal(HttpStatusCode.OK, (await RestoreContentAsync(reportId)).StatusCode);
        Assert.Equal([bobs.Id, carols.Id], await CommentIdsAsync(alice, souvenir.Id));
        Assert.Equal(2, (await GetOkAsync(alice, souvenir.Id)).CommentCount);

        // A comment deleted by its author: the report keeps its copy only.
        await AssertProblemAsync(await ReportAsync(bob, "Comment", bobs.Id), HttpStatusCode.Conflict, "report.self");
        Assert.Equal(HttpStatusCode.NoContent, (await DeleteCommentAsync(bob, souvenir.Id, bobs.Id)).StatusCode);
        Assert.Equal("De Bob", (await AdminReportAsync(reportId)).ContentSnapshot);
        await AssertProblemAsync(await RemoveContentAsync(reportId), HttpStatusCode.Conflict, "report.no_content");
    }

    [Fact]
    public async Task Account_deletion_keeps_comments_anonymous()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var carol = await PersonAsync("Carol");
        var carols = await SouvenirAsync(carol);
        var bobsOwn = await SouvenirAsync(bob);
        await PawOkAsync(bob, carols.Id);
        await PawOkAsync(alice, carols.Id);
        var comment = await CommentOkAsync(bob, carols.Id, "Avant de partir");
        await CommentOkAsync(alice, bobsOwn.Id, "Sur le souvenir de Bob");
        await PawOkAsync(alice, bobsOwn.Id);

        Assert.Equal(HttpStatusCode.NoContent, (await bob.Client.DeleteAsync("/api/v1/me", Ct)).StatusCode);

        // His paws are gone; his comment stays, without author, and counts.
        Assert.Equal((1, 1), PawAndCommentCounts(await GetOkAsync(carol, carols.Id)));
        Assert.Equal([alice.Id], await PawerIdsAsync(carol, carols.Id));
        var kept = Assert.Single((await CommentPageAsync(carol, carols.Id)).Items);
        Assert.Equal((comment.Id, "Avant de partir", false), (kept.Id, kept.Text, kept.IsMine));
        Assert.Null(kept.Author);
        Assert.Equal(1, await WithDbAsync(db => db.Comments.CountAsync(c => c.Id == comment.Id && c.AuthorId == null, Ct)));

        // The souvenir author may delete it; the comment of a deleted account is no one else's to delete.
        await AssertProblemAsync(await DeleteCommentAsync(alice, carols.Id, comment.Id), HttpStatusCode.Forbidden, "comment.forbidden");
        Assert.Equal(HttpStatusCode.NoContent, (await DeleteCommentAsync(carol, carols.Id, comment.Id)).StatusCode);

        // His souvenir went with its paws and comments.
        Assert.Equal(0, await WithDbAsync(db => db.Comments.CountAsync(c => c.SouvenirId == bobsOwn.Id, Ct)));
        Assert.Equal(0, await WithDbAsync(db => db.SouvenirReactions.CountAsync(r => r.SouvenirId == bobsOwn.Id, Ct)));
    }

    private static (int Paws, int Comments) PawAndCommentCounts(SouvenirResponse souvenir) => (souvenir.PawCount, souvenir.CommentCount);

    [Fact]
    public async Task Migration_adds_and_removes_reactions_and_comments()
    {
        const string Before = "20261202005844_AddSouvenirs";
        var database = $"migration_{Guid.NewGuid():N}";
        await using (var connection = new Npgsql.NpgsqlConnection(Fixture.ConnectionString))
        {
            await connection.OpenAsync(Ct);
            await using var create = new Npgsql.NpgsqlCommand($"CREATE DATABASE {database}", connection);
            await create.ExecuteNonQueryAsync(Ct);
        }

        var connectionString = new Npgsql.NpgsqlConnectionStringBuilder(Fixture.ConnectionString) { Database = database, Pooling = false }.ConnectionString;
        var options = new DbContextOptionsBuilder<Uzu.Api.Infrastructure.Persistence.UzuDbContext>()
            .UseNpgsql(connectionString, npgsql => npgsql.UseNetTopologySuite())
            .UseSnakeCaseNamingConvention()
            .Options;
        await using var db = new Uzu.Api.Infrastructure.Persistence.UzuDbContext(options, TimeProvider.System);
        var migrator = Microsoft.EntityFrameworkCore.Infrastructure.AccessorExtensions
            .GetService<Microsoft.EntityFrameworkCore.Migrations.IMigrator>(db);

        await migrator.MigrateAsync(cancellationToken: Ct);
        Assert.Equal(2, await db.Database
            .SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM information_schema.tables WHERE table_name IN ('comments', 'souvenir_reactions')")
            .SingleAsync(Ct));

        await migrator.MigrateAsync(Before, Ct);
        Assert.Equal(0, await db.Database
            .SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM information_schema.tables WHERE table_name IN ('comments', 'souvenir_reactions')")
            .SingleAsync(Ct));
        Assert.Equal(1, await db.Database
            .SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM information_schema.tables WHERE table_name = 'souvenirs'")
            .SingleAsync(Ct));

        await db.Database.EnsureDeletedAsync(Ct);
    }
}
