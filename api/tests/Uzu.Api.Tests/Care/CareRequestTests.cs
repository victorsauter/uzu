using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Care;
using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;

namespace Uzu.Api.Tests.Care;

/// <summary>V2 spec §4.11, ADR 0053: creating, reading, editing and cancelling care requests.</summary>
public sealed class CareRequestTests(ApiFixture fixture) : CareTestBase(fixture)
{
    [Fact]
    public async Task Only_owners_create()
    {
        var victor = await OwnerAsync("Victor");
        var camille = await PersonAsync("Camille");
        await ShareDogAsync(victor.Client, victor.Dog.Id, camille);
        var stranger = await OwnerAsync("Stranger");

        // The primary owner and a co-owner create a request for the dog.
        var byPrimary = await CreateRequestOkAsync(victor.Client, RequestBody([victor.Dog.Id]));
        Assert.Equal(CareRequestStatus.Open, byPrimary.Status);
        Assert.Equal(victor.Dog.Id, Assert.Single(byPrimary.Dogs).Id);
        Assert.Equal(victor.Id, byPrimary.CreatedBy!.Id);
        await CreateRequestOkAsync(camille.Client, RequestBody([victor.Dog.Id], ("isPublished", false), ("targetUserId", stranger.Id)));

        // Someone else's dog, or one owned dog and one not: 403 care.forbidden; an unknown dog: 404 dog.not_found.
        await AssertProblemAsync(await CreateRequestAsync(stranger.Client, RequestBody([victor.Dog.Id])), HttpStatusCode.Forbidden, "care.forbidden");
        await AssertProblemAsync(await CreateRequestAsync(stranger.Client, RequestBody([stranger.Dog.Id, victor.Dog.Id])), HttpStatusCode.Forbidden, "care.forbidden");
        await AssertProblemAsync(await CreateRequestAsync(victor.Client, RequestBody([victor.Dog.Id, Guid.NewGuid()])), HttpStatusCode.NotFound, "dog.not_found");

        // From 1 to 5 distinct dogs.
        var dogs = new List<Guid> { victor.Dog.Id };
        for (var i = 0; i < 5; i++)
        {
            dogs.Add((await CreateDogAsync(victor.Client, ValidDog($"Dog {i}"))).Id);
        }

        await AssertValidationProblemAsync(await CreateRequestAsync(victor.Client, RequestBody(dogs)), "dogIds");
        await AssertValidationProblemAsync(await CreateRequestAsync(victor.Client, RequestBody([])), "dogIds");
        await AssertValidationProblemAsync(await CreateRequestAsync(victor.Client, RequestBody([victor.Dog.Id, victor.Dog.Id])), "dogIds");
        Assert.Equal(5, (await CreateRequestOkAsync(victor.Client, RequestBody(dogs.Take(5)))).Dogs.Count);
    }

    [Fact]
    public async Task Carer_cannot_create()
    {
        var victor = await OwnerAsync("Victor");
        var thomas = await PersonAsync("Thomas");
        await ShareDogAsync(victor.Client, victor.Dog.Id, thomas, "Carer");

        // A regular carer: 403 care.forbidden, not dog.forbidden.
        await AssertProblemAsync(await CreateRequestAsync(thomas.Client, RequestBody([victor.Dog.Id])), HttpStatusCode.Forbidden, "care.forbidden");

        // The carer of a confirmed care (one-off carer) cannot either.
        var lea = await PersonAsync("Lea");
        await ConfirmedRequestAsync(victor, lea);
        await AssertProblemAsync(await CreateRequestAsync(lea.Client, RequestBody([victor.Dog.Id])), HttpStatusCode.Forbidden, "care.forbidden");
    }

    [Fact]
    public async Task Targeting_and_walk_place_rules()
    {
        var victor = await OwnerAsync("Victor");
        var camille = await PersonAsync("Camille");
        await ShareDogAsync(victor.Client, victor.Dog.Id, camille);
        var dogIds = new[] { victor.Dog.Id };

        // Neither target nor publication; oneself or an owner of the dogs as target; a walk at the carer's: 400.
        await AssertValidationProblemAsync(await CreateRequestAsync(victor.Client, RequestBody(dogIds, ("isPublished", false))), "targetUserId");
        await AssertValidationProblemAsync(await CreateRequestAsync(victor.Client, RequestBody(dogIds, ("targetUserId", victor.Id))), "targetUserId");
        await AssertValidationProblemAsync(await CreateRequestAsync(victor.Client, RequestBody(dogIds, ("targetUserId", camille.Id))), "targetUserId");
        await AssertValidationProblemAsync(await CreateRequestAsync(victor.Client, RequestBody(dogIds, ("place", "CarerHome"))), "place");

        // Day care may take place at the carer's.
        await CreateRequestOkAsync(victor.Client, RequestBody(
            dogIds, ("kind", "DayCare"), ("place", "CarerHome"), ("startsAt", Day.AddHours(7)), ("endsAt", Day.AddHours(15))));

        // An unknown target, or one whose account was deleted: 404 user.not_found.
        await AssertProblemAsync(await CreateRequestAsync(victor.Client, RequestBody(dogIds, ("targetUserId", Guid.NewGuid()))), HttpStatusCode.NotFound, "user.not_found");
        var gone = await PersonAsync("Gone");
        Assert.Equal(HttpStatusCode.NoContent, (await gone.Client.DeleteAsync("/api/v1/me", Ct)).StatusCode);
        await AssertProblemAsync(await CreateRequestAsync(victor.Client, RequestBody(dogIds, ("targetUserId", gone.Id))), HttpStatusCode.NotFound, "user.not_found");

        // A valid target: an invitation, the target shown to the creator.
        var bob = await PersonAsync("Bob");
        var targeted = await CreateRequestOkAsync(victor.Client, RequestBody(dogIds, ("targetUserId", bob.Id), ("isPublished", false)));
        Assert.Equal(bob.Id, targeted.Target!.Id);
        Assert.False(targeted.IsPublished);
        Assert.Null(targeted.AreaLabel);
    }

    [Fact]
    public async Task Period_rules_by_kind()
    {
        var victor = await OwnerAsync("Victor");
        var dogIds = new[] { victor.Dog.Id };

        async Task AssertInvalidAsync(params (string Name, object? Value)[] overrides) =>
            await AssertProblemAsync(await CreateRequestAsync(victor.Client, RequestBody(dogIds, overrides)), HttpStatusCode.BadRequest, "care.invalid_period");

        async Task AssertValidAsync(params (string Name, object? Value)[] overrides) =>
            await CreateRequestOkAsync(victor.Client, RequestBody(dogIds, overrides));

        // For every kind: the end after the start, the start in the future and within 6 months.
        await AssertInvalidAsync(("endsAt", WalkStart));
        await AssertInvalidAsync(("endsAt", WalkStart.AddHours(-1)));
        await AssertInvalidAsync(("startsAt", DateTimeOffset.UtcNow.AddHours(-1)), ("endsAt", DateTimeOffset.UtcNow.AddHours(1)));
        await AssertInvalidAsync(("startsAt", DateTimeOffset.UtcNow.AddMonths(6).AddDays(1)), ("endsAt", DateTimeOffset.UtcNow.AddMonths(6).AddDays(1).AddHours(1)));
        await AssertValidAsync(("startsAt", DateTimeOffset.UtcNow.AddMonths(6).AddDays(-1)), ("endsAt", DateTimeOffset.UtcNow.AddMonths(6).AddDays(-1).AddHours(1)));

        // A walk: 3 h at most.
        await AssertValidAsync(("endsAt", WalkStart.AddHours(3)));
        await AssertInvalidAsync(("endsAt", WalkStart.AddHours(3).AddMinutes(1)));

        // Day care: one local date (Paris), 14 h at most.
        var dayCare = ("kind", (object?)"DayCare");
        await AssertValidAsync(dayCare, ("startsAt", Day.AddHours(5)), ("endsAt", Day.AddHours(19)));
        await AssertInvalidAsync(dayCare, ("startsAt", Day.AddHours(5)), ("endsAt", Day.AddHours(19).AddMinutes(1)));
        await AssertInvalidAsync(dayCare, ("startsAt", Day.AddHours(20)), ("endsAt", Day.AddHours(25)));

        // Care with nights: 1 to 30 nights (local end date minus local start date).
        var nights = ("kind", (object?)"OvernightCare");
        await AssertValidAsync(nights, ("startsAt", Day.AddHours(16)), ("endsAt", Day.AddDays(1).AddHours(9)));
        await AssertValidAsync(nights, ("startsAt", Day.AddHours(16)), ("endsAt", Day.AddDays(30).AddHours(9)));
        await AssertInvalidAsync(nights, ("startsAt", Day.AddHours(8)), ("endsAt", Day.AddHours(18)));
        await AssertInvalidAsync(nights, ("startsAt", Day.AddHours(16)), ("endsAt", Day.AddDays(31).AddHours(9)));

        // A repeating request lasts less than 7 days, and its series ends after its start.
        var repeat = ("repeatWeekly", (object?)true);
        await AssertValidAsync(nights, repeat, ("startsAt", Day.AddHours(16)), ("endsAt", Day.AddDays(6).AddHours(15)));
        await AssertInvalidAsync(nights, repeat, ("startsAt", Day.AddHours(16)), ("endsAt", Day.AddDays(7).AddHours(16)));
        await AssertValidAsync(repeat, ("repeatUntil", WalkStart.AddDays(28)));
        await AssertInvalidAsync(repeat, ("repeatUntil", WalkStart));

        // Without repetition, an end of series is a malformed body.
        await AssertValidationProblemAsync(await CreateRequestAsync(victor.Client, RequestBody(dogIds, ("repeatUntil", WalkStart.AddDays(28)))), "repeatUntil");
    }

    [Fact]
    public async Task Publishing_requires_home_area()
    {
        var victor = await OwnerAsync("Victor", withArea: false);
        var bob = await PersonAsync("Bob");

        await AssertProblemAsync(await CreateRequestAsync(victor.Client, RequestBody([victor.Dog.Id])), HttpStatusCode.Conflict, "care.home_area_required");

        // Targeted only: no area needed, none copied.
        var targeted = await CreateRequestOkAsync(victor.Client, RequestBody([victor.Dog.Id], ("isPublished", false), ("targetUserId", bob.Id)));
        await AssertProblemAsync(await PatchRequestAsync(victor.Client, targeted.Id, new { isPublished = true }), HttpStatusCode.Conflict, "care.home_area_required");

        // The published area is the creator's cell and commune, never the point sent.
        await SetAreaAsync(victor.Person, SeppoisLatitude, SeppoisLongitude, "Seppois-le-Haut");
        var published = await CreateRequestOkAsync(victor.Client, RequestBody([victor.Dog.Id]));
        Assert.Equal("Seppois-le-Haut", published.AreaLabel);
        var (area, home) = await WithDbAsync(async db => (
            await db.CareRequests.Where(r => r.Id == published.Id).Select(r => r.Area).SingleAsync(Ct),
            await db.Users.Where(u => u.Id == victor.Id).Select(u => u.HomeArea).SingleAsync(Ct)));
        Assert.NotNull(area);
        Assert.Equal((home!.X, home.Y), (area.X, area.Y));
        Assert.NotEqual((SeppoisLongitude, SeppoisLatitude), (area.X, area.Y));

        // Publishing later copies the cell too; members around find it, without any coordinate in the answer.
        var later = await OkAsync<CareRequestResponse>(await PatchRequestAsync(victor.Client, targeted.Id, new { isPublished = true }));
        Assert.Equal("Seppois-le-Haut", later.AreaLabel);
        var stranger = await PersonAsync("Stranger");
        Assert.Equal(new[] { published.Id, later.Id }.Order(), (await SearchAsync(stranger.Client)).Select(r => r.Id).Order());
        var json = await (await GetRequestAsync(stranger.Client, published.Id)).Content.ReadAsStringAsync(Ct);
        Assert.DoesNotContain("latitude", json, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("longitude", json, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task Edit_only_while_open_by_creator()
    {
        var victor = await OwnerAsync("Victor");
        var camille = await PersonAsync("Camille");
        await ShareDogAsync(victor.Client, victor.Dog.Id, camille);
        var request = await PublishedRequestAsync(victor);
        var stranger = await PersonAsync("Stranger");

        // Only the creator edits: a co-owner or a member who sees the request gets 403 care.forbidden.
        await AssertProblemAsync(await PatchRequestAsync(camille.Client, request.Id, new { note = "Autre" }), HttpStatusCode.Forbidden, "care.forbidden");
        await AssertProblemAsync(await PatchRequestAsync(stranger.Client, request.Id, new { note = "Autre" }), HttpStatusCode.Forbidden, "care.forbidden");

        var edited = await OkAsync<CareRequestResponse>(await PatchRequestAsync(victor.Client, request.Id, new
        {
            note = "  Nouvelle note  ",
            startsAt = WalkStart.AddDays(1),
            endsAt = WalkEnd.AddDays(1),
            repeatWeekly = true,
            repeatUntil = WalkStart.AddDays(30),
        }));
        Assert.Equal(("Nouvelle note", WalkStart.AddDays(1), WalkEnd.AddDays(1), true, (DateTimeOffset?)WalkStart.AddDays(30)), (edited.Note, edited.StartsAt, edited.EndsAt, edited.RepeatWeekly, edited.RepeatUntil));
        await AssertProblemAsync(await PatchRequestAsync(victor.Client, request.Id, new { place = "CarerHome" }), HttpStatusCode.BadRequest, "validation.failed");
        await AssertProblemAsync(await PatchRequestAsync(victor.Client, request.Id, new { endsAt = WalkStart.AddDays(1).AddHours(4) }), HttpStatusCode.BadRequest, "care.invalid_period");
        await AssertProblemAsync(await PatchRequestAsync(victor.Client, request.Id, new { isPublished = false }), HttpStatusCode.BadRequest, "validation.failed");
        var cleared = await OkAsync<CareRequestResponse>(await PatchRequestAsync(victor.Client, request.Id, new { repeatWeekly = false }));
        Assert.Equal((false, (DateTimeOffset?)null), (cleared.RepeatWeekly, cleared.RepeatUntil));

        // Once confirmed: editing, applying and accepting answer 409 care.not_open.
        var lea = await PersonAsync("Lea");
        var leaApplication = await ApplyOkAsync(lea.Client, request.Id);
        var bob = await PersonAsync("Bob");
        var bobApplication = await ApplyOkAsync(bob.Client, request.Id);
        Assert.Equal(HttpStatusCode.OK, (await AcceptApplicationAsync(victor.Client, request.Id, leaApplication.Id)).StatusCode);
        await AssertProblemAsync(await PatchRequestAsync(victor.Client, request.Id, new { note = "Trop tard" }), HttpStatusCode.Conflict, "care.not_open");
        await AssertProblemAsync(await ApplyAsync(stranger.Client, request.Id), HttpStatusCode.Conflict, "care.not_open");
        await AssertProblemAsync(await AcceptApplicationAsync(victor.Client, request.Id, bobApplication.Id), HttpStatusCode.Conflict, "care.not_open");
    }

    [Fact]
    public async Task Cancel_request()
    {
        var victor = await OwnerAsync("Victor");
        var camille = await PersonAsync("Camille");
        await ShareDogAsync(victor.Client, victor.Dog.Id, camille);
        var (lea, bob, stranger) = (await PersonAsync("Lea"), await PersonAsync("Bob"), await PersonAsync("Stranger"));
        foreach (var (person, name) in new[] { (victor.Person, "victor"), (camille, "camille"), (lea, "lea"), (bob, "bob") })
        {
            await RegisterDeviceAsync(person.Client, name);
        }

        // A confirmed request (Lea is its carer) with a pending candidate on an open one.
        var (confirmed, _) = await ConfirmedRequestAsync(victor, lea);
        var open = await PublishedRequestAsync(victor);
        var bobApplication = await ApplyOkAsync(bob.Client, open.Id);
        await SentPushesAsync();
        Factory.PushSender.Clear();

        // Someone who is neither the creator nor an owner of a dog: 403 care.forbidden.
        await AssertProblemAsync(await CancelRequestAsync(stranger.Client, confirmed.Id), HttpStatusCode.Forbidden, "care.forbidden");
        await AssertProblemAsync(await CancelRequestAsync(lea.Client, confirmed.Id), HttpStatusCode.Forbidden, "care.forbidden");

        // A co-owner cancels the confirmed request: its upcoming care is cancelled and its carer told.
        var cancelled = await OkAsync<CareRequestResponse>(await CancelRequestAsync(camille.Client, confirmed.Id));
        Assert.Equal((CareRequestStatus.Cancelled, (Guid?)null), (cancelled.Status, cancelled.CurrentCareId));
        var care = await WithDbAsync(db => db.Cares.AsNoTracking().SingleAsync(c => c.CareRequestId == confirmed.Id, Ct));
        Assert.Equal((CareStatus.Cancelled, (Guid?)camille.Id), (care.Status, care.CancelledById));

        // The creator cancels the open one: the pending application is declined and its candidate told.
        Assert.Equal(CareRequestStatus.Cancelled, (await OkAsync<CareRequestResponse>(await CancelRequestAsync(victor.Client, open.Id))).Status);
        Assert.Equal(CareApplicationStatus.Declined, await WithDbAsync(db => db.CareApplications.Where(a => a.Id == bobApplication.Id).Select(a => a.Status).SingleAsync(Ct)));

        Assert.Equal(
            [(lea.Id, confirmed.Id), (bob.Id, open.Id)],
            (await PushesOfAsync("care_request_cancelled")).Select(p => (p.UserId, Guid.Parse(p.Data["careRequestId"]))));
        var push = (await PushesOfAsync("care_request_cancelled"))[0];
        Assert.Equal("Demande annulée", push.Title);
        Assert.StartsWith("Promenade le ", push.Body);
        Assert.Equal($"uzu://care-requests/{confirmed.Id}", push.Data["url"]);

        // Cancelling again changes nothing and tells no one; an expired request cannot be cancelled.
        Factory.PushSender.Clear();
        Assert.Equal(HttpStatusCode.OK, (await CancelRequestAsync(victor.Client, open.Id)).StatusCode);
        Assert.Empty(await SentPushesAsync());
        var expired = await PublishedRequestAsync(victor);
        await WithDbAsync(db => db.CareRequests.Where(r => r.Id == expired.Id).ExecuteUpdateAsync(s => s.SetProperty(r => r.Status, CareRequestStatus.Expired), Ct));
        await AssertProblemAsync(await CancelRequestAsync(victor.Client, expired.Id), HttpStatusCode.Forbidden, "care.forbidden");
    }

    [Fact]
    public async Task Visibility_and_hidden_requests()
    {
        var victor = await OwnerAsync("Victor");
        var camille = await PersonAsync("Camille");
        await ShareDogAsync(victor.Client, victor.Dog.Id, camille);
        var (bob, stranger, blocker, blocked) = (await PersonAsync("Bob"), await PersonAsync("Stranger"), await PersonAsync("Blocker"), await PersonAsync("Blocked"));

        // Published: any member sees it, in the search too.
        var published = await PublishedRequestAsync(victor);
        await OkAsync<CareRequestResponse>(await GetRequestAsync(stranger.Client, published.Id));
        Assert.Contains(published.Id, (await SearchAsync(stranger.Client)).Select(r => r.Id));

        // Hidden people, both ways: answered like an unknown request, absent from the search.
        await BlockAsync(blocker, victor.Id);
        await BlockAsync(victor.Person, blocked.Id);
        var unknown = await GetRequestAsync(stranger.Client, Guid.NewGuid());
        var unknownBody = WithoutTrace(await AssertProblemAsync(unknown, HttpStatusCode.NotFound, "care.not_found"));
        foreach (var hidden in new[] { blocker, blocked })
        {
            var response = await GetRequestAsync(hidden.Client, published.Id);
            Assert.Equal(unknownBody, WithoutTrace(await AssertProblemAsync(response, HttpStatusCode.NotFound, "care.not_found")));
            Assert.DoesNotContain(published.Id, (await SearchAsync(hidden.Client)).Select(r => r.Id));
            await AssertProblemAsync(await ApplyAsync(hidden.Client, published.Id), HttpStatusCode.NotFound, "care.not_found");
        }

        // Unpublished: the creator, the dogs' owners, the target and the candidates only.
        var targeted = await PublishedRequestAsync(victor, bob.Id, published: false);
        await OkAsync<CareRequestResponse>(await GetRequestAsync(victor.Client, targeted.Id));
        await OkAsync<CareRequestResponse>(await GetRequestAsync(camille.Client, targeted.Id));
        var seenByTarget = await OkAsync<CareRequestResponse>(await GetRequestAsync(bob.Client, targeted.Id));
        Assert.Equal((CareApplicationOrigin.Invited, CareApplicationStatus.Pending), (seenByTarget.MyApplication!.Origin, seenByTarget.MyApplication.Status));
        // The invitation's care conversation (task 56) is the target's to open.
        Assert.NotNull(seenByTarget.MyApplication.ConversationId);
        await AssertProblemAsync(await GetRequestAsync(stranger.Client, targeted.Id), HttpStatusCode.NotFound, "care.not_found");
        Assert.DoesNotContain(targeted.Id, (await SearchAsync(stranger.Client)).Select(r => r.Id));

        // A candidate keeps seeing a request that is no longer published; others no longer do.
        var lea = await PersonAsync("Lea");
        var later = await PublishedRequestAsync(victor, bob.Id);
        await ApplyOkAsync(lea.Client, later.Id);
        await OkAsync<CareRequestResponse>(await PatchRequestAsync(victor.Client, later.Id, new { isPublished = false }));
        await OkAsync<CareRequestResponse>(await GetRequestAsync(lea.Client, later.Id));
        await AssertProblemAsync(await GetRequestAsync(stranger.Client, later.Id), HttpStatusCode.NotFound, "care.not_found");
        Assert.Equal([later.Id], (await MyRequestsAsync(lea.Client, "Carer")).Select(r => r.Id));
        Assert.Equal(3, (await MyRequestsAsync(camille.Client, "Owner")).Count);
        Assert.Null((await GetRequestOkAsync(lea.Client, later.Id)).Target);
        Assert.Equal(bob.Id, (await GetRequestOkAsync(camille.Client, later.Id)).Target!.Id);

        // A removed request: nobody, its creator included.
        await WithDbAsync(db => db.CareRequests.Where(r => r.Id == later.Id).ExecuteUpdateAsync(s => s.SetProperty(r => r.RemovedAt, DateTimeOffset.UtcNow), Ct));
        await AssertProblemAsync(await GetRequestAsync(victor.Client, later.Id), HttpStatusCode.NotFound, "care.not_found");
        Assert.DoesNotContain(later.Id, (await MyRequestsAsync(victor.Client, "Owner")).Select(r => r.Id));

        // A suspended creator: their published requests are hidden (and were cancelled).
        await SuspendAsync(victor.Id);
        await AssertProblemAsync(await GetRequestAsync(stranger.Client, published.Id), HttpStatusCode.NotFound, "care.not_found");
        Assert.DoesNotContain(published.Id, (await SearchAsync(stranger.Client)).Select(r => r.Id));
    }

    [Fact]
    public async Task Creator_suspension_and_deletion()
    {
        foreach (var deletion in new[] { false, true })
        {
            var prefix = deletion ? "d" : "s";
            var victor = await OwnerAsync($"{prefix}Victor");
            var (lea, bob) = (await PersonAsync($"{prefix}Lea"), await PersonAsync($"{prefix}Bob"));
            await RegisterDeviceAsync(lea.Client, $"{prefix}lea");
            await RegisterDeviceAsync(bob.Client, $"{prefix}bob");
            var (confirmed, _) = await ConfirmedRequestAsync(victor, lea);
            var open = await PublishedRequestAsync(victor);
            await ApplyOkAsync(bob.Client, open.Id);
            await SentPushesAsync();
            Factory.PushSender.Clear();

            if (deletion)
            {
                Assert.Equal(HttpStatusCode.NoContent, (await victor.Client.DeleteAsync("/api/v1/me", Ct)).StatusCode);
            }
            else
            {
                await SuspendAsync(victor.Id);
            }

            var requests = await WithDbAsync(db => db.CareRequests.AsNoTracking()
                .Where(r => r.Id == confirmed.Id || r.Id == open.Id)
                .Select(r => new { r.Id, r.Status, r.CreatedById })
                .ToListAsync(Ct));
            Assert.All(requests, r => Assert.Equal(CareRequestStatus.Cancelled, r.Status));
            Assert.All(requests, r => Assert.Equal(deletion ? null : victor.Id, r.CreatedById));
            Assert.Equal(CareStatus.Cancelled, await WithDbAsync(db => db.Cares.Where(c => c.CareRequestId == confirmed.Id).Select(c => c.Status).SingleAsync(Ct)));
            Assert.Equal(CareApplicationStatus.Declined, await WithDbAsync(db => db.CareApplications.Where(a => a.CareRequestId == open.Id).Select(a => a.Status).SingleAsync(Ct)));
            Assert.Equal(
                new[] { (lea.Id, confirmed.Id), (bob.Id, open.Id) }.Order(),
                (await PushesOfAsync("care_request_cancelled")).Select(p => (p.UserId, Guid.Parse(p.Data["careRequestId"]))).Order());

            // The carer and the candidate still see the request (without creator once deleted), cancelled.
            if (deletion)
            {
                var seen = await GetRequestOkAsync(lea.Client, confirmed.Id);
                Assert.Equal((CareRequestStatus.Cancelled, (Guid?)null), (seen.Status, seen.CreatedBy?.Id));
            }
        }
    }

    [Fact]
    public async Task Report_and_removal()
    {
        var victor = await OwnerAsync("Victor");
        var (stranger, bob) = (await PersonAsync("Stranger"), await PersonAsync("Bob"));
        await RegisterDeviceAsync(victor.Client, "victor");
        await RegisterDeviceAsync(bob.Client, "bob");
        var (admin, _) = await AdminAsync();
        var request = await PublishedRequestAsync(victor);
        await ApplyOkAsync(bob.Client, request.Id);

        // A reader reports it; the copy is its note. Its creator cannot; an unpublished request is unreadable to others.
        var report = await stranger.Client.PostAsJsonAsync("/api/v1/reports", new { type = "Spam", facts = "Cette demande est une arnaque.", contentKind = "CareRequest", contentId = request.Id }, Ct);
        Assert.Equal(HttpStatusCode.Created, report.StatusCode);
        var reportId = (await ReadJsonAsync(report)).GetProperty("id").GetGuid();
        await AssertProblemAsync(
            await victor.Client.PostAsJsonAsync("/api/v1/reports", new { type = "Spam", facts = "Je me signale moi-même.", contentKind = "CareRequest", contentId = request.Id }, Ct),
            HttpStatusCode.Conflict,
            "report.self");
        var hidden = await PublishedRequestAsync(victor, bob.Id, published: false);
        await AssertProblemAsync(
            await stranger.Client.PostAsJsonAsync("/api/v1/reports", new { type = "Spam", facts = "Je ne peux pas la lire.", contentKind = "CareRequest", contentId = hidden.Id }, Ct),
            HttpStatusCode.NotFound,
            "care.not_found");
        var adminView = await ReadJsonAsync(await admin.GetAsync($"/api/v1/admin/reports/{reportId}", Ct));
        Assert.Equal("Oslo tire un peu en laisse.", adminView.GetProperty("contentSnapshot").GetString());
        Assert.Equal(victor.Id, adminView.GetProperty("targetUser").GetProperty("id").GetGuid());
        await SentPushesAsync();
        Factory.PushSender.Clear();

        // Removing it hides it from everyone and cancels it, since it was open: the candidate is told.
        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsJsonAsync($"/api/v1/admin/reports/{reportId}/remove-content", new { reason = "Arnaque" }, Ct)).StatusCode);
        await AssertProblemAsync(await GetRequestAsync(victor.Client, request.Id), HttpStatusCode.NotFound, "care.not_found");
        Assert.Equal(CareRequestStatus.Cancelled, await WithDbAsync(db => db.CareRequests.Where(r => r.Id == request.Id).Select(r => r.Status).SingleAsync(Ct)));
        Assert.Equal(
            new[] { (victor.Id, "content_removed"), (bob.Id, "care_request_cancelled") }.Order(),
            (await SentPushesAsync()).Select(p => (p.UserId, p.Data["type"])).Order());

        // Restoring shows it again, still cancelled.
        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsync($"/api/v1/admin/reports/{reportId}/restore-content", null, Ct)).StatusCode);
        Assert.Equal(CareRequestStatus.Cancelled, (await GetRequestOkAsync(victor.Client, request.Id)).Status);
    }

    [Fact]
    public async Task A_creator_who_no_longer_owns_the_dog_no_longer_manages_the_request()
    {
        var alice = await OwnerAsync("Alice");
        var bob = await PersonAsync("Bob");
        var (carol, dave, frank, stranger) = (await PersonAsync("Carol"), await PersonAsync("Dave"), await PersonAsync("Frank"), await PersonAsync("Sam"));
        await ShareDogAsync(alice.Client, alice.Dog.Id, bob);
        await SetAreaAsync(bob, SeppoisLatitude, SeppoisLongitude);
        await RegisterDeviceAsync(carol.Client, "carol");
        await RegisterDeviceAsync(dave.Client, "dave");
        await RegisterDeviceAsync(frank.Client, "frank");

        // Bob, co-owner, created an open request Carol applied to, a confirmed one (Dave cares), and an unpublished one for Frank.
        var open = await CreateRequestOkAsync(bob.Client, RequestBody([alice.Dog.Id]));
        var carols = await ApplyOkAsync(carol.Client, open.Id);
        var confirmed = await CreateRequestOkAsync(bob.Client, RequestBody([alice.Dog.Id], ("startsAt", WalkStart.AddDays(1)), ("endsAt", WalkEnd.AddDays(1))));
        var daves = await ApplyOkAsync(dave.Client, confirmed.Id);
        Assert.Equal(HttpStatusCode.OK, (await AcceptApplicationAsync(bob.Client, confirmed.Id, daves.Id)).StatusCode);
        var targeted = await CreateRequestOkAsync(bob.Client, RequestBody([alice.Dog.Id], ("targetUserId", frank.Id), ("isPublished", false), ("startsAt", WalkStart.AddDays(2)), ("endsAt", WalkEnd.AddDays(2))));
        await SentPushesAsync();
        Factory.PushSender.Clear();

        // Alice removes Bob from the dog: his open requests that include it are cancelled, candidates told; the confirmed one stays.
        Assert.Equal(HttpStatusCode.NoContent, (await alice.Client.DeleteAsync($"/api/v1/dogs/{alice.Dog.Id}/members/{bob.Id}", Ct)).StatusCode);
        Assert.Equal(CareRequestStatus.Cancelled, await RequestStatusAsync(open.Id));
        Assert.Equal(CareRequestStatus.Cancelled, await RequestStatusAsync(targeted.Id));
        Assert.Equal(CareRequestStatus.Confirmed, await RequestStatusAsync(confirmed.Id));
        Assert.Equal(new[] { carol.Id, frank.Id }.Order(), (await PushesOfAsync("care_request_cancelled")).Select(p => p.UserId).Order());

        // Bob is now an unlinked person for them: no edit, no decision, no cancellation, no stop, no candidates.
        await AssertProblemAsync(await PatchRequestAsync(bob.Client, open.Id, new { note = "Toujours là" }), HttpStatusCode.Forbidden, "care.forbidden");
        await AssertProblemAsync(await PatchRequestAsync(bob.Client, confirmed.Id, new { note = "Toujours là" }), HttpStatusCode.Forbidden, "care.forbidden");
        await AssertProblemAsync(await AcceptApplicationAsync(bob.Client, open.Id, carols.Id), HttpStatusCode.Forbidden, "care.forbidden");
        await AssertProblemAsync(await DeclineApplicationAsync(bob.Client, open.Id, carols.Id), HttpStatusCode.Forbidden, "care.forbidden");
        await AssertProblemAsync(await CancelRequestAsync(bob.Client, confirmed.Id), HttpStatusCode.Forbidden, "care.forbidden");
        await AssertProblemAsync(await StopSeriesAsync(bob.Client, confirmed.Id), HttpStatusCode.Forbidden, "care.forbidden");
        await AssertProblemAsync(await CandidatesAsync(bob.Client, confirmed.Id), HttpStatusCode.Forbidden, "care.forbidden");

        // He reads them as a stranger does: the unpublished one is unknown, the published one shows no target nor current care.
        await AssertProblemAsync(await GetRequestAsync(bob.Client, targeted.Id), HttpStatusCode.NotFound, "care.not_found");
        await AssertProblemAsync(await GetRequestAsync(stranger.Client, targeted.Id), HttpStatusCode.NotFound, "care.not_found");
        var asBob = await GetRequestOkAsync(bob.Client, confirmed.Id);
        var asStranger = await GetRequestOkAsync(stranger.Client, confirmed.Id);
        Assert.Equal((asStranger.Target, asStranger.CurrentCareId), (asBob.Target, asBob.CurrentCareId));
        Assert.Null(asBob.CurrentCareId);
        Assert.DoesNotContain(await MyRequestsAsync(bob.Client, "Owner"), r => r.Id == confirmed.Id);

        // The remaining owner still cancels the confirmed request and its care; Dave is told.
        Factory.PushSender.Clear();
        Assert.Equal(CareRequestStatus.Cancelled, (await OkAsync<CareRequestResponse>(await CancelRequestAsync(alice.Client, confirmed.Id))).Status);
        Assert.Equal(CareStatus.Cancelled, (await CareOfAsync(confirmed.Id)).Status);
        Assert.Equal(dave.Id, Assert.Single(await PushesOfAsync("care_request_cancelled")).UserId);
    }

    [Fact]
    public async Task Leaving_the_dog_cancels_ones_open_requests_but_handing_over_does_not()
    {
        var alice = await OwnerAsync("Alice");
        var colette = await PersonAsync("Colette");
        var carol = await PersonAsync("Carol");
        await ShareDogAsync(alice.Client, alice.Dog.Id, colette);
        await SetAreaAsync(colette, SeppoisLatitude, SeppoisLongitude);

        // A hand-over of the primary role changes no one's ownership: Alice's request stays open.
        var alices = await PublishedRequestAsync(alice);
        Assert.Equal(HttpStatusCode.OK, (await alice.Client.PostAsJsonAsync($"/api/v1/dogs/{alice.Dog.Id}/primary-owner", new { userId = colette.Id }, Ct)).StatusCode);
        Assert.Equal(CareRequestStatus.Open, await RequestStatusAsync(alices.Id));

        // Colette, now primary, leaves the dog: her open request is cancelled, Alice's (still an owner) is not.
        var colettes = await CreateRequestOkAsync(colette.Client, RequestBody([alice.Dog.Id]));
        await ApplyOkAsync(carol.Client, colettes.Id);
        Assert.Equal(HttpStatusCode.NoContent, (await colette.Client.DeleteAsync($"/api/v1/dogs/{alice.Dog.Id}/members/me", Ct)).StatusCode);
        Assert.Equal(CareRequestStatus.Cancelled, await RequestStatusAsync(colettes.Id));
        Assert.Equal(CareRequestStatus.Open, await RequestStatusAsync(alices.Id));
        Assert.Equal(CareApplicationStatus.Declined, await WithDbAsync(db => db.CareApplications.Where(a => a.CareRequestId == colettes.Id).Select(a => a.Status).SingleAsync(Ct)));
    }

    [Fact]
    public async Task Removal_cancels_a_confirmed_request_and_its_cares()
    {
        var victor = await OwnerAsync("Victor");
        var bob = await PersonAsync("Bob");
        var organizer = await PersonAsync("Olga");
        await RegisterDeviceAsync(victor.Client, "victor");
        await RegisterDeviceAsync(bob.Client, "bob");
        var (admin, _) = await AdminAsync();

        // A confirmed weekly request; Bob registers Victor's dog for a walk during the care (one-off carer).
        var request = await CreateRequestOkAsync(victor.Client, RequestBody([victor.Dog.Id], ("repeatWeekly", true)));
        var application = await ApplyOkAsync(bob.Client, request.Id);
        Assert.Equal(HttpStatusCode.OK, (await AcceptApplicationAsync(victor.Client, request.Id, application.Id)).StatusCode);
        var care = await CareOfAsync(request.Id);
        var walk = await WalkStartingAtAsync(organizer, WalkStart.AddMinutes(30));
        await RegisterOkAsync(bob.Client, walk, victor.Dog.Id);
        var report = await bob.Client.PostAsJsonAsync("/api/v1/reports", new { type = "Spam", facts = "Cette demande est une arnaque.", contentKind = "CareRequest", contentId = request.Id }, Ct);
        Assert.Equal(HttpStatusCode.Created, report.StatusCode);
        var reportId = (await ReadJsonAsync(report)).GetProperty("id").GetGuid();
        await SentPushesAsync();
        Factory.PushSender.Clear();

        // Removed: the request and its care are cancelled, the one-off right and registration with them; both parties
        // receive the ordinary care_cancelled (and the creator content_removed).
        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsJsonAsync($"/api/v1/admin/reports/{reportId}/remove-content", new { reason = "Arnaque" }, Ct)).StatusCode);
        Assert.Equal(CareRequestStatus.Cancelled, await RequestStatusAsync(request.Id));
        Assert.Equal(CareStatus.Cancelled, (await CareOfAsync(request.Id)).Status);
        Assert.Equal(Uzu.Api.Features.Walks.RegistrationStatus.Cancelled, Assert.Single(await RegistrationsOfAsync(walk)).Status);
        Assert.False(await WithDbAsync(db => Uzu.Api.Features.Dogs.DogAccess.CanRegisterAsync(db, victor.Dog.Id, bob.Id, WalkStart.AddMinutes(30), Ct)));
        Assert.Equal(
            new[] { (victor.Id, "content_removed"), (victor.Id, "care_cancelled"), (bob.Id, "care_cancelled") }.Order(),
            (await SentPushesAsync()).Select(p => (p.UserId, p.Data["type"])).Order());

        // The job sends no reminder, completes nothing and creates no next occurrence.
        Assert.Equal(0, await RunCareJobAsync(WalkStart - CareJob.ReminderLead));
        Assert.Equal(0, await RunCareJobAsync(WalkEnd.AddDays(1)));
        Assert.Equal(0, await RunCareJobAsync(WalkStart.AddDays(7).AddMinutes(1)));
        Assert.Equal(care.Id, (await CareOfAsync(request.Id)).Id);
        Assert.Null((await CareOfAsync(request.Id)).ReminderSentAt);

        // Restoring shows it again, still cancelled, its care too.
        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsync($"/api/v1/admin/reports/{reportId}/restore-content", null, Ct)).StatusCode);
        Assert.Equal(CareRequestStatus.Cancelled, (await GetRequestOkAsync(victor.Client, request.Id)).Status);
        Assert.Equal(CareStatus.Cancelled, (await GetCareOkAsync(bob.Client, care.Id)).Status);
    }

    [Fact]
    public async Task Migration_rolls_back()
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
        await migrator.MigrateAsync(cancellationToken: Ct);
        Assert.Equal(4, await CareTableCountAsync(db));

        // Down drops the four tables of task 50 and nothing else.
        await migrator.MigrateAsync("AddDogCarerRole", Ct);
        Assert.Equal(0, await CareTableCountAsync(db));
        Assert.Equal(1, await db.Database.SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM information_schema.tables WHERE table_name = 'dog_members'").SingleAsync(Ct));

        await db.Database.EnsureDeletedAsync(Ct);
    }

    /// <summary>A problem without its trace id, which differs on every request.</summary>
    private static string WithoutTrace(System.Text.Json.JsonElement problem) =>
        string.Join('|', problem.EnumerateObject().Where(p => p.Name != "traceId").Select(p => $"{p.Name}={p.Value}"));

    private static Task<int> CareTableCountAsync(UzuDbContext db) =>
        db.Database
            .SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM information_schema.tables WHERE table_name IN ('care_requests', 'care_request_dogs', 'care_applications', 'cares')")
            .SingleAsync(Ct);
}
