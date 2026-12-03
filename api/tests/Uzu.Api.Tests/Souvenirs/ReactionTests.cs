using System.Net;
using Uzu.Api.Features.Souvenirs;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Souvenirs;

/// <summary>V2 spec §4.7, §4.4, §4.16: paws on souvenirs, their list and count.</summary>
public sealed class ReactionTests(ApiFixture fixture) : SouvenirTestBase(fixture)
{
    [Fact]
    public async Task Paw_is_idempotent()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var carol = await PersonAsync("Carol");
        var souvenir = await SouvenirAsync(alice);
        Assert.Equal((0, false, 0), Counts(await GetOkAsync(bob, souvenir.Id)));

        // Twice: one paw.
        await PawOkAsync(bob, souvenir.Id);
        await PawOkAsync(bob, souvenir.Id);
        Assert.Equal(1, await WithDbAsync(db => db.SouvenirReactions.CountAsync(Ct)));
        Assert.Equal((1, true, 0), Counts(await GetOkAsync(bob, souvenir.Id)));
        Assert.Equal((1, false, 0), Counts(await GetOkAsync(carol, souvenir.Id)));

        // Several people; the list is newest first, and the counts show in lists too.
        await PawOkAsync(carol, souvenir.Id);
        await PawOkAsync(alice, souvenir.Id);
        Assert.Equal([alice.Id, carol.Id, bob.Id], await PawerIdsAsync(carol, souvenir.Id));
        var listed = (await OkAsync<SouvenirPageResponse>(await UserSouvenirsAsync(bob, alice.Id))).Items.Single();
        Assert.Equal((3, true, 0), Counts(listed));

        // Taking it back, twice: nothing left of it, no error.
        Assert.Equal(HttpStatusCode.NoContent, (await UnpawAsync(bob, souvenir.Id)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await UnpawAsync(bob, souvenir.Id)).StatusCode);
        Assert.Equal((2, false, 0), Counts(await GetOkAsync(bob, souvenir.Id)));
        Assert.Equal([alice.Id, carol.Id], await PawerIdsAsync(bob, souvenir.Id));

        // Deleting the souvenir deletes its paws.
        Assert.Equal(HttpStatusCode.NoContent, (await DeleteAsync(alice, souvenir.Id)).StatusCode);
        Assert.Equal(0, await WithDbAsync(db => db.SouvenirReactions.CountAsync(Ct)));
    }

    [Fact]
    public async Task Paw_list_honours_limit()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var carol = await PersonAsync("Carol");
        var souvenir = await SouvenirAsync(alice);
        await PawOkAsync(bob, souvenir.Id);
        await PawOkAsync(carol, souvenir.Id);
        await PawOkAsync(alice, souvenir.Id);

        // The newest first, cut at the limit; 1 to 100, otherwise 400 validation.failed.
        var limited = await OkAsync<List<Uzu.Api.Features.Users.UserSummaryResponse>>(
            await bob.Client.GetAsync($"/api/v1/souvenirs/{souvenir.Id}/paws?limit=2", Ct));
        Assert.Equal([alice.Id, carol.Id], limited.Select(u => u.Id));
        await AssertValidationProblemAsync(await bob.Client.GetAsync($"/api/v1/souvenirs/{souvenir.Id}/paws?limit=0", Ct), "limit");
        await AssertValidationProblemAsync(await bob.Client.GetAsync($"/api/v1/souvenirs/{souvenir.Id}/paws?limit=101", Ct), "limit");
    }

    [Fact]
    public async Task Suspension_excludes_paws_and_comments()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var carol = await PersonAsync("Carol");
        var souvenir = await SouvenirAsync(alice);
        await PawOkAsync(bob, souvenir.Id);
        await PawOkAsync(carol, souvenir.Id);
        var bobs = await CommentOkAsync(bob, souvenir.Id, "Je suis Bob");
        var carols = await CommentOkAsync(carol, souvenir.Id, "Je suis Carol");
        Assert.Equal((2, false, 2), Counts(await GetOkAsync(alice, souvenir.Id)));

        await SuspendAsync(bob.Id);

        // Kept, but out of the list and the counts; his comment is hidden.
        Assert.Equal((1, false, 1), Counts(await GetOkAsync(alice, souvenir.Id)));
        Assert.Equal([carol.Id], await PawerIdsAsync(alice, souvenir.Id));
        Assert.Equal([carols.Id], await CommentIdsAsync(alice, souvenir.Id));
        Assert.Equal(1, await WithDbAsync(db => db.SouvenirReactions.CountAsync(r => r.UserId == bob.Id, Ct)));
        Assert.Equal(1, await WithDbAsync(db => db.Comments.CountAsync(c => c.AuthorId == bob.Id, Ct)));
        await AssertProblemAsync(await ReportAsync(alice, "Comment", bobs.Id), HttpStatusCode.NotFound, "comment.not_found");

        // Everything comes back on reinstatement.
        await SuspendAsync(bob.Id, suspended: false);
        Assert.Equal((2, false, 2), Counts(await GetOkAsync(alice, souvenir.Id)));
        Assert.Equal([carol.Id, bob.Id], await PawerIdsAsync(alice, souvenir.Id));
        Assert.Equal([bobs.Id, carols.Id], await CommentIdsAsync(alice, souvenir.Id));
    }

    [Fact]
    public async Task Blocks_hide_paws_in_each_direction()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var carol = await PersonAsync("Carol");
        var souvenir = await SouvenirAsync(alice);
        await PawOkAsync(bob, souvenir.Id);
        await PawOkAsync(carol, souvenir.Id);
        Assert.Equal((2, false, 0), Counts(await GetOkAsync(alice, souvenir.Id)));

        // Carol and Bob block each other, in either direction: each is absent from the other's list and count, and
        // nothing changes for a third person.
        foreach (var (blocker, blocked) in new[] { (carol, bob), (bob, carol) })
        {
            await BlockAsync(blocker, blocked.Id);
            Assert.Equal([blocker.Id], await PawerIdsAsync(blocker, souvenir.Id));
            Assert.Equal([blocked.Id], await PawerIdsAsync(blocked, souvenir.Id));
            Assert.Equal((1, true, 0), Counts(await GetOkAsync(blocker, souvenir.Id)));
            Assert.Equal((1, true, 0), Counts(await GetOkAsync(blocked, souvenir.Id)));
            Assert.Equal((2, false, 0), Counts(await GetOkAsync(alice, souvenir.Id)));
            await UnblockAsync(blocker, blocked.Id);
            Assert.Equal((2, true, 0), Counts(await GetOkAsync(blocker, souvenir.Id)));
        }

        // Alice blocks Bob: her souvenir is unknown to him, paws included.
        await BlockAsync(alice, bob.Id);
        await AssertProblemAsync(await PawsAsync(bob, souvenir.Id), HttpStatusCode.NotFound, "souvenir.not_found");
        Assert.Equal([carol.Id], await PawerIdsAsync(alice, souvenir.Id));
        Assert.Equal((1, false, 0), Counts(await GetOkAsync(alice, souvenir.Id)));
    }

    private static (int Paws, bool PawedByMe, int Comments) Counts(SouvenirResponse souvenir) =>
        (souvenir.PawCount, souvenir.PawedByMe, souvenir.CommentCount);
}
