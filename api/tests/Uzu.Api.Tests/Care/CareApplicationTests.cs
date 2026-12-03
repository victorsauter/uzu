using System.Net;
using System.Text.Json;
using Uzu.Api.Features.Care;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Care;

/// <summary>V2 spec §4.11, ADR 0053: invitations and applications, who decides them, accepting and declining.</summary>
public sealed class CareApplicationTests(ApiFixture fixture) : CareTestBase(fixture)
{
    [Fact]
    public async Task Blocked_target_is_indistinguishable()
    {
        // Three creators target one person each: nobody blocked, the target blocked the creator, the creator blocked the target.
        var results = new List<(Owner Creator, Person Target, HttpResponseMessage Response)>();
        foreach (var (name, block) in new[] { ("Plain", 0), ("Blocked", 1), ("Blocking", 2) })
        {
            var creator = await OwnerAsync($"{name}Creator");
            var target = await PersonAsync($"{name}Target");
            await RegisterDeviceAsync(target.Client, name);
            if (block == 1)
            {
                await BlockAsync(target, creator.Id);
            }
            else if (block == 2)
            {
                await BlockAsync(creator.Person, target.Id);
            }

            results.Add((creator, target, await CreateRequestAsync(creator.Client, RequestBody([creator.Dog.Id], ("targetUserId", target.Id), ("isPublished", false)))));
        }

        // The same answer, field for field, apart from what differs anyway (ids, names, dates).
        var shapes = new List<string>();
        var ids = new List<Guid>();
        foreach (var (creator, target, response) in results)
        {
            Assert.Equal(HttpStatusCode.Created, response.StatusCode);
            var body = await ReadJsonAsync(response);
            Assert.Equal(target.Id, body.GetProperty("target").GetProperty("id").GetGuid());
            ids.Add(body.GetProperty("id").GetGuid());
            shapes.Add(Normalize(body));
        }

        Assert.Single(shapes.Distinct());

        // Only the plain request created an invitation, notified its target and shows to them.
        var invited = await WithDbAsync(db => db.CareApplications.AsNoTracking().Select(a => a.CarerId).ToListAsync(Ct));
        Assert.Equal([results[0].Target.Id], invited);
        Assert.Equal([results[0].Target.Id], (await PushesOfAsync("care_invited")).Select(p => p.UserId));
        var push = (await PushesOfAsync("care_invited")).Single();
        Assert.Equal(("Demande de garde", true), (push.Title, push.Body.StartsWith("PlainCreator te demande : promenade, le ", StringComparison.Ordinal)));
        for (var i = 1; i < results.Count; i++)
        {
            await AssertProblemAsync(await GetRequestAsync(results[i].Target.Client, ids[i]), HttpStatusCode.NotFound, "care.not_found");
        }
    }

    [Fact]
    public async Task One_application_per_carer()
    {
        var victor = await OwnerAsync("Victor");
        var camille = await PersonAsync("Camille");
        await ShareDogAsync(victor.Client, victor.Dog.Id, camille);
        var thomas = await PersonAsync("Thomas");
        await ShareDogAsync(victor.Client, victor.Dog.Id, thomas, "Carer");
        var (lea, bob) = (await PersonAsync("Lea"), await PersonAsync("Bob"));
        await RegisterDeviceAsync(victor.Client, "victor");
        var request = await PublishedRequestAsync(victor, bob.Id);

        var application = await ApplyOkAsync(lea.Client, request.Id, "  Je connais bien les border collies.  ");
        Assert.Equal(
            (lea.Id, CareApplicationOrigin.Applied, "Je connais bien les border collies.", CareApplicationStatus.Pending, true),
            (application.Carer.Id, application.Origin, application.Message, application.Status, application.ConversationId is not null));
        var push = Assert.Single(await PushesOfAsync("care_application"));
        Assert.Equal((victor.Id, "Nouvelle candidature", $"uzu://care-requests/{request.Id}"), (push.UserId, push.Title, push.Data["url"]));

        // A second application, or the target applying on top of their invitation: 409 care.already_applied.
        await AssertProblemAsync(await ApplyAsync(lea.Client, request.Id), HttpStatusCode.Conflict, "care.already_applied");
        await AssertProblemAsync(await ApplyAsync(bob.Client, request.Id), HttpStatusCode.Conflict, "care.already_applied");

        // An owner of the dogs, its creator included, cannot apply; a regular carer of the dog may.
        await AssertProblemAsync(await ApplyAsync(victor.Client, request.Id), HttpStatusCode.Forbidden, "care.forbidden");
        await AssertProblemAsync(await ApplyAsync(camille.Client, request.Id), HttpStatusCode.Forbidden, "care.forbidden");
        await ApplyOkAsync(thomas.Client, request.Id);

        // A message longer than 500 characters is refused.
        var other = await PersonAsync("Other");
        await AssertValidationProblemAsync(await ApplyAsync(other.Client, request.Id, new string('a', 501)), "message");
    }

    [Fact]
    public async Task Who_accepts()
    {
        var victor = await OwnerAsync("Victor");
        var camille = await PersonAsync("Camille");
        await ShareDogAsync(victor.Client, victor.Dog.Id, camille);
        var (bob, lea) = (await PersonAsync("Bob"), await PersonAsync("Lea"));

        // An invitation: only its target answers it.
        var invitedRequest = await PublishedRequestAsync(victor, bob.Id);
        var invitation = (await GetRequestOkAsync(bob.Client, invitedRequest.Id)).MyApplication!;
        foreach (var client in new[] { victor.Client, camille.Client, lea.Client })
        {
            await AssertProblemAsync(await AcceptApplicationAsync(client, invitedRequest.Id, invitation.Id), HttpStatusCode.Forbidden, "care.forbidden");
            await AssertProblemAsync(await DeclineApplicationAsync(client, invitedRequest.Id, invitation.Id), HttpStatusCode.Forbidden, "care.forbidden");
        }

        var accepted = await OkAsync<CareApplicationResponse>(await AcceptApplicationAsync(bob.Client, invitedRequest.Id, invitation.Id));
        Assert.Equal(CareApplicationStatus.Accepted, accepted.Status);

        // An application: only the creator answers it (not a co-owner, not the candidate).
        var appliedRequest = await PublishedRequestAsync(victor);
        var application = await ApplyOkAsync(lea.Client, appliedRequest.Id);
        foreach (var client in new[] { lea.Client, camille.Client })
        {
            await AssertProblemAsync(await AcceptApplicationAsync(client, appliedRequest.Id, application.Id), HttpStatusCode.Forbidden, "care.forbidden");
            await AssertProblemAsync(await DeclineApplicationAsync(client, appliedRequest.Id, application.Id), HttpStatusCode.Forbidden, "care.forbidden");
        }

        Assert.Equal(CareApplicationStatus.Declined, (await OkAsync<CareApplicationResponse>(await DeclineApplicationAsync(victor.Client, appliedRequest.Id, application.Id))).Status);

        // An unknown application, or one of another request: 404 care.not_found.
        await AssertProblemAsync(await AcceptApplicationAsync(victor.Client, appliedRequest.Id, Guid.NewGuid()), HttpStatusCode.NotFound, "care.not_found");
        await AssertProblemAsync(await AcceptApplicationAsync(bob.Client, appliedRequest.Id, invitation.Id), HttpStatusCode.NotFound, "care.not_found");
    }

    [Fact]
    public async Task Started_request_takes_no_application_before_it_expires()
    {
        var alice = await OwnerAsync("Alice");
        var bob = await PersonAsync("Bob");
        var carol = await PersonAsync("Carol");
        var dave = await PersonAsync("Dave");
        var request = await PublishedRequestAsync(alice, targetUserId: carol.Id);
        var bobs = await ApplyOkAsync(bob.Client, request.Id);
        var invitation = (await GetRequestOkAsync(carol.Client, request.Id)).MyApplication!;

        // Its start has passed, the expiry job has not run yet: it is still Open in the database.
        var now = DateTimeOffset.UtcNow;
        await WithDbAsync(db => db.CareRequests.Where(r => r.Id == request.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(r => r.StartsAt, now.AddMinutes(-5)).SetProperty(r => r.EndsAt, now.AddHours(1)), Ct));
        Assert.Equal(CareRequestStatus.Open, await RequestStatusAsync(request.Id));

        // Applying, accepting the invitation and accepting an application all answer 409 care.not_open; no care exists.
        await AssertProblemAsync(await ApplyAsync(dave.Client, request.Id), HttpStatusCode.Conflict, "care.not_open");
        await AssertProblemAsync(await AcceptApplicationAsync(carol.Client, request.Id, invitation.Id), HttpStatusCode.Conflict, "care.not_open");
        await AssertProblemAsync(await AcceptApplicationAsync(alice.Client, request.Id, bobs.Id), HttpStatusCode.Conflict, "care.not_open");
        Assert.Empty(await CaresOfAsync(request.Id));
        Assert.Equal(CareRequestStatus.Open, await RequestStatusAsync(request.Id));
    }

    [Fact]
    public async Task Application_must_be_pending()
    {
        var victor = await OwnerAsync("Victor");
        var (lea, bob) = (await PersonAsync("Lea"), await PersonAsync("Bob"));
        await RegisterDeviceAsync(victor.Client, "victor");
        await RegisterDeviceAsync(lea.Client, "lea");
        var request = await PublishedRequestAsync(victor, bob.Id);
        var leaApplication = await ApplyOkAsync(lea.Client, request.Id);
        var invitation = (await GetRequestOkAsync(bob.Client, request.Id)).MyApplication!;
        await SentPushesAsync();
        Factory.PushSender.Clear();

        // Declined: neither accepted, nor declined, nor withdrawn any more. The candidate is told.
        Assert.Equal(HttpStatusCode.OK, (await DeclineApplicationAsync(victor.Client, request.Id, leaApplication.Id)).StatusCode);
        await AssertProblemAsync(await AcceptApplicationAsync(victor.Client, request.Id, leaApplication.Id), HttpStatusCode.Conflict, "care.application_not_pending");
        await AssertProblemAsync(await DeclineApplicationAsync(victor.Client, request.Id, leaApplication.Id), HttpStatusCode.Conflict, "care.application_not_pending");
        await AssertProblemAsync(await WithdrawAsync(lea.Client, request.Id, leaApplication.Id), HttpStatusCode.Conflict, "care.application_not_pending");
        var declined = Assert.Single(await PushesOfAsync("care_declined"));
        Assert.Equal((lea.Id, "Demande non retenue", true), (declined.UserId, declined.Title, declined.Body.EndsWith("ne se fera pas avec toi.", StringComparison.Ordinal)));

        // Withdrawing: the candidate only, without notification; then nothing more can be done with it.
        Factory.PushSender.Clear();
        await AssertProblemAsync(await WithdrawAsync(victor.Client, request.Id, invitation.Id), HttpStatusCode.Forbidden, "care.forbidden");
        Assert.Equal(CareApplicationStatus.Withdrawn, (await OkAsync<CareApplicationResponse>(await WithdrawAsync(bob.Client, request.Id, invitation.Id))).Status);
        Assert.Empty(await SentPushesAsync());
        await AssertProblemAsync(await AcceptApplicationAsync(bob.Client, request.Id, invitation.Id), HttpStatusCode.Conflict, "care.application_not_pending");

        // The target declining an invitation tells the creator, with the creator's text.
        var second = await PublishedRequestAsync(victor, lea.Id, published: false);
        var leaInvitation = (await GetRequestOkAsync(lea.Client, second.Id)).MyApplication!;
        Assert.Equal(HttpStatusCode.OK, (await DeclineApplicationAsync(lea.Client, second.Id, leaInvitation.Id)).StatusCode);
        var toCreator = Assert.Single(await PushesOfAsync("care_declined"));
        Assert.Equal((victor.Id, true), (toCreator.UserId, toCreator.Body.StartsWith("Lea ne peut pas assurer promenade le ", StringComparison.Ordinal)));
    }

    [Fact]
    public async Task Accept_confirms_and_declines_others()
    {
        var victor = await OwnerAsync("Victor");
        var camille = await PersonAsync("Camille");
        await ShareDogAsync(victor.Client, victor.Dog.Id, camille);
        var (lea, bob, zoe) = (await PersonAsync("Lea"), await PersonAsync("Bob"), await PersonAsync("Zoe"));
        foreach (var (person, name) in new[] { (lea, "lea"), (bob, "bob"), (zoe, "zoe"), (victor.Person, "victor") })
        {
            await RegisterDeviceAsync(person.Client, name);
        }

        var request = await PublishedRequestAsync(victor);
        var leaApplication = await ApplyOkAsync(lea.Client, request.Id);
        var bobApplication = await ApplyOkAsync(bob.Client, request.Id);
        var zoeApplication = await ApplyOkAsync(zoe.Client, request.Id);
        Assert.Equal(HttpStatusCode.OK, (await WithdrawAsync(zoe.Client, request.Id, zoeApplication.Id)).StatusCode);
        await SentPushesAsync();
        Factory.PushSender.Clear();

        Assert.Equal(HttpStatusCode.OK, (await AcceptApplicationAsync(victor.Client, request.Id, leaApplication.Id)).StatusCode);

        // One care, with the request's dates and the accepted carer; the request is confirmed; the other pending
        // application is declined, the withdrawn one stays withdrawn.
        var care = await WithDbAsync(db => db.Cares.AsNoTracking().SingleAsync(c => c.CareRequestId == request.Id, Ct));
        Assert.Equal((CareStatus.Scheduled, (Guid?)lea.Id, WalkStart, WalkEnd), (care.Status, care.CarerId, care.StartsAt, care.EndsAt));
        var statuses = await WithDbAsync(db => db.CareApplications.AsNoTracking().Where(a => a.CareRequestId == request.Id).ToDictionaryAsync(a => a.CarerId, a => a.Status, Ct));
        Assert.Equal(CareApplicationStatus.Accepted, statuses[lea.Id]);
        Assert.Equal(CareApplicationStatus.Declined, statuses[bob.Id]);
        Assert.Equal(CareApplicationStatus.Withdrawn, statuses[zoe.Id]);

        // The creator, a co-owner and the carer see the confirmed request and its care; a declined candidate does not see the care.
        foreach (var client in new[] { victor.Client, camille.Client, lea.Client })
        {
            var seen = await GetRequestOkAsync(client, request.Id);
            Assert.Equal((CareRequestStatus.Confirmed, (Guid?)care.Id), (seen.Status, seen.CurrentCareId));
        }

        var bobView = await GetRequestOkAsync(bob.Client, request.Id);
        Assert.Equal((CareRequestStatus.Confirmed, (Guid?)null, CareApplicationStatus.Declined), (bobView.Status, bobView.CurrentCareId, bobView.MyApplication!.Status));
        Assert.Equal(bobApplication.Id, bobView.MyApplication.Id);

        // The carer is told it is confirmed (link to the care), the other candidate that it will not happen with them.
        var pushes = await SentPushesAsync();
        Assert.Equal(new[] { (lea.Id, "care_accepted"), (bob.Id, "care_declined") }.Order(), pushes.Select(p => (p.UserId, p.Data["type"])).Order());
        var acceptedPush = pushes.Single(p => p.Data["type"] == "care_accepted");
        Assert.Equal(("Garde confirmée", $"uzu://cares/{care.Id}", true), (acceptedPush.Title, acceptedPush.Data["url"], acceptedPush.Body.EndsWith("c'est confirmé avec Victor.", StringComparison.Ordinal)));

        // Accepting an invitation tells the creator instead.
        Factory.PushSender.Clear();
        var invited = await PublishedRequestAsync(victor, bob.Id, published: false);
        var invitation = (await GetRequestOkAsync(bob.Client, invited.Id)).MyApplication!;
        Assert.Equal(HttpStatusCode.OK, (await AcceptApplicationAsync(bob.Client, invited.Id, invitation.Id)).StatusCode);
        Assert.Equal([victor.Id], (await PushesOfAsync("care_accepted")).Select(p => p.UserId));
    }

    [Fact]
    public async Task Carer_suspension_and_deletion()
    {
        foreach (var deletion in new[] { false, true })
        {
            var prefix = deletion ? "d" : "s";
            var victor = await OwnerAsync($"{prefix}Victor");
            var camille = await PersonAsync($"{prefix}Camille");
            await ShareDogAsync(victor.Client, victor.Dog.Id, camille);
            var other = await OwnerAsync($"{prefix}Other");
            var lea = await PersonAsync($"{prefix}Lea");
            foreach (var (person, name) in new[] { (victor.Person, "victor"), (camille, "camille"), (other.Person, "other") })
            {
                await RegisterDeviceAsync(person.Client, $"{prefix}{name}");
            }

            // Lea cares for Victor's dog, and has a pending application to Other's request.
            var (confirmed, _) = await ConfirmedRequestAsync(victor, lea);
            var open = await PublishedRequestAsync(other);
            var pending = await ApplyOkAsync(lea.Client, open.Id);
            await SentPushesAsync();
            Factory.PushSender.Clear();

            if (deletion)
            {
                Assert.Equal(HttpStatusCode.NoContent, (await lea.Client.DeleteAsync("/api/v1/me", Ct)).StatusCode);
            }
            else
            {
                await SuspendAsync(lea.Id);
            }

            // Her pending application is withdrawn without notification (deleted with her account).
            var application = await WithDbAsync(db => db.CareApplications.AsNoTracking().SingleOrDefaultAsync(a => a.Id == pending.Id, Ct));
            if (deletion)
            {
                Assert.Null(application);
                Assert.Equal(0, await WithDbAsync(db => db.CareApplications.CountAsync(a => a.CarerId == lea.Id, Ct)));
            }
            else
            {
                Assert.Equal(CareApplicationStatus.Withdrawn, application!.Status);
            }

            // Her upcoming care is cancelled and the dog's owners are told (deletion: no carer any more).
            var care = await WithDbAsync(db => db.Cares.AsNoTracking().SingleAsync(c => c.CareRequestId == confirmed.Id, Ct));
            Assert.Equal((CareStatus.Cancelled, deletion ? null : (Guid?)lea.Id), (care.Status, care.CarerId));
            var pushes = await SentPushesAsync();
            Assert.Equal(new[] { victor.Id, camille.Id }.Order(), pushes.Where(p => p.Data["type"] == "care_cancelled").Select(p => p.UserId).Order());
            Assert.DoesNotContain(pushes, p => p.UserId == other.Id);
        }
    }

    /// <summary>The answer without what differs between two requests anyway: ids, people, dogs and dates.</summary>
    private static string Normalize(JsonElement body)
    {
        var copy = JsonSerializer.Deserialize<Dictionary<string, JsonElement>>(body.GetRawText())!;
        foreach (var key in new[] { "id", "createdBy", "target", "dogs", "createdAt" })
        {
            Assert.True(copy.Remove(key), key);
        }

        return JsonSerializer.Serialize(copy);
    }
}
