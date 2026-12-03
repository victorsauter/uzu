using System.Net;
using System.Text.Json.Nodes;
using Uzu.Api.Features.Care;
using Uzu.Api.Features.Walks;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Care;

/// <summary>
/// A block ends the care relationship between the two people (review, V2 spec §4.4, §4.11): their pending applications are
/// closed silently, their upcoming cares cancelled, a request targeted at the other loses its target; afterwards the care
/// endpoints answer a care or an application whose counterpart is hidden exactly like an unknown one.
/// </summary>
public sealed class CareBlockTests(ApiFixture fixture) : CareTestBase(fixture)
{
    /// <summary>What a client can observe of an answer, without the trace id that differs on every request.</summary>
    private static async Task<string> ObservableAsync(HttpResponseMessage response)
    {
        var body = JsonNode.Parse(await response.Content.ReadAsStringAsync(Ct))!.AsObject();
        body.Remove("traceId");
        return $"{(int)response.StatusCode}|{response.Content.Headers.ContentType}|{body.ToJsonString()}";
    }

    private static async Task AssertSameAsync(HttpResponseMessage unknown, HttpResponseMessage response)
    {
        var expected = await ObservableAsync(unknown);
        Assert.Contains("care.not_found", expected, StringComparison.Ordinal);
        Assert.Equal(expected, await ObservableAsync(response));
    }

    [Fact]
    public async Task Block_closes_pending_applications_silently_and_hides_them()
    {
        var alice = await OwnerAsync("Alice");
        var bob = await PersonAsync("Bob");
        var carol = await PersonAsync("Carol");
        await RegisterDeviceAsync(bob.Client, "bob");
        await RegisterDeviceAsync(carol.Client, "carol");
        var request = await PublishedRequestAsync(alice, targetUserId: carol.Id);
        var bobs = await ApplyOkAsync(bob.Client, request.Id);
        var invitation = (await GetRequestOkAsync(carol.Client, request.Id)).MyApplication!;
        await SentPushesAsync();
        Factory.PushSender.Clear();

        // Alice blocks Bob: his application is declined; Carol blocks Alice: her invitation is withdrawn. Nobody is told.
        await BlockAsync(alice.Person, bob.Id);
        await BlockAsync(carol, alice.Id);
        var statuses = await WithDbAsync(db => db.CareApplications.Where(a => a.CareRequestId == request.Id).ToDictionaryAsync(a => a.Id, a => a.Status, Ct));
        Assert.Equal(CareApplicationStatus.Declined, statuses[bobs.Id]);
        Assert.Equal(CareApplicationStatus.Withdrawn, statuses[invitation.Id]);
        Assert.Empty(await SentPushesAsync());

        // Accepting or declining Bob's application answers exactly as for an unknown application; no care is created.
        await AssertSameAsync(await AcceptApplicationAsync(alice.Client, request.Id, Guid.NewGuid()), await AcceptApplicationAsync(alice.Client, request.Id, bobs.Id));
        await AssertSameAsync(await DeclineApplicationAsync(alice.Client, request.Id, Guid.NewGuid()), await DeclineApplicationAsync(alice.Client, request.Id, bobs.Id));
        Assert.Empty(await CaresOfAsync(request.Id));

        // The request lost its target (Carol) but stays open, still published.
        var after = await GetRequestOkAsync(alice.Client, request.Id);
        Assert.Equal((CareRequestStatus.Open, (Uzu.Api.Features.Users.UserSummaryResponse?)null), (after.Status, after.Target));
        Assert.Null(await WithDbAsync(db => db.CareRequests.Where(r => r.Id == request.Id).Select(r => r.TargetUserId).SingleAsync(Ct)));

        // Unblocking restores nothing.
        Assert.Equal(HttpStatusCode.NoContent, (await alice.Client.DeleteAsync($"/api/v1/blocks/{bob.Id}", Ct)).StatusCode);
        Assert.Equal(CareApplicationStatus.Declined, await WithDbAsync(db => db.CareApplications.Where(a => a.Id == bobs.Id).Select(a => a.Status).SingleAsync(Ct)));
    }

    [Fact]
    public async Task Block_accepting_a_hidden_candidate_answers_like_an_unknown_application()
    {
        // A block written straight to the database, as one racing the application would leave it: the application is still pending.
        var alice = await OwnerAsync("Alice");
        var bob = await PersonAsync("Bob");
        var request = await PublishedRequestAsync(alice);
        var bobs = await ApplyOkAsync(bob.Client, request.Id);
        await WithDbAsync(db => db.Database.ExecuteSqlAsync(
            $"INSERT INTO blocks (id, blocker_id, blocked_id, created_at) VALUES ({Guid.NewGuid()}, {alice.Id}, {bob.Id}, now())", Ct));

        await AssertSameAsync(await AcceptApplicationAsync(alice.Client, request.Id, Guid.NewGuid()), await AcceptApplicationAsync(alice.Client, request.Id, bobs.Id));
        await AssertSameAsync(await DeclineApplicationAsync(alice.Client, request.Id, Guid.NewGuid()), await DeclineApplicationAsync(alice.Client, request.Id, bobs.Id));
        Assert.Empty(await CaresOfAsync(request.Id));
        Assert.Equal(CareApplicationStatus.Pending, await WithDbAsync(db => db.CareApplications.Where(a => a.Id == bobs.Id).Select(a => a.Status).SingleAsync(Ct)));
    }

    [Fact]
    public async Task Block_cancels_the_cares_between_them_and_hides_them()
    {
        var alice = await OwnerAsync("Alice");
        var bob = await PersonAsync("Bob");
        var organizer = await PersonAsync("Olga");
        await RegisterDeviceAsync(alice.Client, "alice");
        await RegisterDeviceAsync(bob.Client, "bob");
        var (request, _) = await ConfirmedRequestAsync(alice, bob);
        var care = await CareOfAsync(request.Id);
        var walk = await WalkStartingAtAsync(organizer, WalkStart.AddMinutes(30));
        await RegisterOkAsync(bob.Client, walk, alice.Dog.Id);
        await SentPushesAsync();
        Factory.PushSender.Clear();

        // Alice blocks Bob: the care is cancelled by her, Bob's one-off registration with it, the request settled; Bob receives
        // the ordinary care_cancelled.
        await BlockAsync(alice.Person, bob.Id);
        var cancelled = await CareOfAsync(request.Id);
        Assert.Equal((CareStatus.Cancelled, (Guid?)alice.Id), (cancelled.Status, cancelled.CancelledById));
        Assert.Equal(RegistrationStatus.Cancelled, Assert.Single(await RegistrationsOfAsync(walk)).Status);
        Assert.Equal(CareRequestStatus.Cancelled, await RequestStatusAsync(request.Id));
        var told = Assert.Single(await PushesOfAsync("care_cancelled"));
        Assert.Equal(bob.Id, told.UserId);

        // Both answer the care exactly as an unknown one, and it is absent from their lists.
        foreach (var person in new[] { bob, alice.Person })
        {
            await AssertSameAsync(await GetCareAsync(person.Client, Guid.NewGuid()), await GetCareAsync(person.Client, care.Id));
            await AssertSameAsync(await CancelCareAsync(person.Client, Guid.NewGuid()), await CancelCareAsync(person.Client, care.Id));
            await AssertSameAsync(
                await person.Client.GetAsync($"/api/v1/cares/{Guid.NewGuid()}/journal", Ct),
                await person.Client.GetAsync($"/api/v1/cares/{care.Id}/journal", Ct));
        }

        Assert.Empty(await MyCaresAsync(bob.Client, "Carer"));
        Assert.Empty(await MyCaresAsync(alice.Client, "Owner"));

        // Unblocking shows it again, still cancelled.
        Assert.Equal(HttpStatusCode.NoContent, (await alice.Client.DeleteAsync($"/api/v1/blocks/{bob.Id}", Ct)).StatusCode);
        Assert.Equal(CareStatus.Cancelled, (await GetCareOkAsync(bob.Client, care.Id)).Status);
    }

    [Fact]
    public async Task Carer_blocking_tells_the_owner_side_and_an_unpublished_targeted_request_is_cancelled()
    {
        var alice = await OwnerAsync("Alice");
        var bob = await PersonAsync("Bob");
        var dave = await PersonAsync("Dave");
        await RegisterDeviceAsync(alice.Client, "alice");
        var (request, _) = await ConfirmedRequestAsync(alice, bob);
        var targeted = await PublishedRequestAsync(alice, targetUserId: dave.Id, published: false);
        await SentPushesAsync();
        Factory.PushSender.Clear();

        // Bob, the carer, blocks Alice: the care is cancelled by him and Alice told.
        await BlockAsync(bob, alice.Id);
        var care = await CareOfAsync(request.Id);
        Assert.Equal((CareStatus.Cancelled, (Guid?)bob.Id), (care.Status, care.CancelledById));
        Assert.Equal(alice.Id, Assert.Single(await PushesOfAsync("care_cancelled")).UserId);

        // Dave blocks Alice: her request for him alone, unpublished, is cancelled; his invitation is withdrawn.
        await BlockAsync(dave, alice.Id);
        Assert.Equal(CareRequestStatus.Cancelled, await RequestStatusAsync(targeted.Id));
        Assert.Equal(CareApplicationStatus.Withdrawn, await WithDbAsync(db => db.CareApplications.Where(a => a.CareRequestId == targeted.Id).Select(a => a.Status).SingleAsync(Ct)));
    }
}
