using System.Net;
using Uzu.Api.Features.Care;
using Uzu.Api.Tests.Infrastructure;

namespace Uzu.Api.Tests.Care;

/// <summary>V2 spec §4.11, ADR 0053 point 6: the ranking of candidates and « Proposer une balade d'abord ».</summary>
public sealed class CareCandidatesTests(ApiFixture fixture) : CareTestBase(fixture)
{
    [Fact]
    public async Task Ranking_friends_first()
    {
        var victor = await OwnerAsync("Victor");
        var camille = await PersonAsync("Camille");
        await ShareDogAsync(victor.Client, victor.Dog.Id, camille);

        // Victor's friends who do not apply, to give the candidates friends in common.
        var (x1, x2) = (await PersonAsync("Xavier"), await PersonAsync("Yann"));
        await MakeFriendsAsync(victor.Person, x1);
        await MakeFriendsAsync(victor.Person, x2);

        // The candidates, from the expected first to the expected last.
        var friend = await PersonAsync("Friend");
        await MakeFriendsAsync(friend, victor.Person);
        var twoMutual = await PersonAsync("TwoMutual");
        await MakeFriendsAsync(twoMutual, x1);
        await MakeFriendsAsync(twoMutual, x2);
        var oneMutual = await PersonAsync("OneMutual");
        await MakeFriendsAsync(oneMutual, x1);
        var walker = await PersonAsync("Walker");
        await DoneWalkAsync(victor.Person, walker);
        await DoneWalkAsync(walker, victor.Person);
        var near = await PersonAsync("Near");
        await SetAreaAsync(near, NearLatitude, NearLongitude, "Près");
        var far = await PersonAsync("Far");
        await SetAreaAsync(far, FarLatitude, FarLongitude, "Loin");
        var nowhere = await PersonAsync("Nowhere");
        var expected = new[] { friend, twoMutual, oneMutual, walker, near, far, nowhere };

        // They apply in the reverse order, so that the order of applications cannot explain the ranking.
        var request = await PublishedRequestAsync(victor);
        foreach (var candidate in expected.Reverse())
        {
            await ApplyOkAsync(candidate.Client, request.Id);
        }

        // The creator and a co-owner see the same ranking, relative to the creator; nobody else sees it.
        foreach (var client in new[] { victor.Client, camille.Client })
        {
            var candidates = await CandidatesOkAsync(client, request.Id);
            Assert.Equal(expected.Select(p => p.Name), candidates.Select(c => c.Carer.DisplayName));
            Assert.Equal(
                [(true, 0, 0), (false, 2, 0), (false, 1, 0), (false, 0, 2), (false, 0, 0), (false, 0, 0), (false, 0, 0)],
                candidates.Select(c => (c.IsFriend, c.MutualFriendCount, c.WalksTogether)));
            Assert.All(candidates, c => Assert.Null(c.Reviews));
            Assert.All(candidates, c => Assert.Equal(c.Carer, c.Application.Carer));
        }

        await AssertProblemAsync(await CandidatesAsync(friend.Client, request.Id), HttpStatusCode.Forbidden, "care.forbidden");

        // A candidate hidden for the reader is absent from their list.
        await BlockAsync(camille, near.Id);
        Assert.DoesNotContain("Near", (await CandidatesOkAsync(camille.Client, request.Id)).Select(c => c.Carer.DisplayName));
        Assert.Contains("Near", (await CandidatesOkAsync(victor.Client, request.Id)).Select(c => c.Carer.DisplayName));
    }

    [Fact]
    public async Task Walk_first_only_for_strangers()
    {
        var victor = await OwnerAsync("Victor");
        var x1 = await PersonAsync("Xavier");
        await MakeFriendsAsync(victor.Person, x1);
        var friend = await PersonAsync("Friend");
        await MakeFriendsAsync(victor.Person, friend);
        var walker = await PersonAsync("Walker");
        await DoneWalkAsync(walker, victor.Person);
        var mutualOnly = await PersonAsync("MutualOnly");
        await MakeFriendsAsync(mutualOnly, x1);
        var stranger = await PersonAsync("Stranger");

        var request = await PublishedRequestAsync(victor);
        foreach (var candidate in new[] { friend, walker, mutualOnly, stranger })
        {
            await ApplyOkAsync(candidate.Client, request.Id);
        }

        var suggestions = (await CandidatesOkAsync(victor.Client, request.Id)).ToDictionary(c => c.Carer.DisplayName, c => c.SuggestWalkFirst);
        Assert.Equal(
            new Dictionary<string, bool> { ["Friend"] = false, ["Walker"] = false, ["MutualOnly"] = true, ["Stranger"] = true },
            suggestions);
    }
}
