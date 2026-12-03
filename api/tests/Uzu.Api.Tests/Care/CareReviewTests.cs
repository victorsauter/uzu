using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Admin;
using Uzu.Api.Features.Care;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using CareEntity = Uzu.Api.Features.Care.Care;

namespace Uzu.Api.Tests.Care;

/// <summary>
/// Reviews after a care (V2 spec §4.12, ADR 0053): who may write, when, the bounds, one per author and request, the window,
/// the double blind and its publication (both written, or the deadline by the scheduled job), what the summaries count,
/// reports and removal, account deletion and suspension.
/// </summary>
public sealed class CareReviewTests(ApiFixture fixture) : CareTestBase(fixture)
{
    private const string GoodText = "Très sérieux et ponctuel, je recommande.";

    /// <summary>A confirmed request whose only care ended <paramref name="endedAgo"/> ago (a day by default) and is completed; the request itself stays <c>Confirmed</c>.</summary>
    private async Task<CareRequestResponse> CompletedAsync(Owner owner, Person carer, TimeSpan? endedAgo = null)
    {
        var (request, _) = await ConfirmedRequestAsync(owner, carer);
        var end = DateTimeOffset.UtcNow - (endedAgo ?? TimeSpan.FromDays(1));
        var care = await CareOfAsync(request.Id);
        await MoveCareAsync(care.Id, end.AddHours(-2), end);
        await SetCareStatusAsync(care.Id, CareStatus.Completed);
        return request;
    }

    private static Task<HttpResponseMessage> ReviewAsync(HttpClient client, Guid requestId, int rating = 5, string? text = null) =>
        client.PostAsJsonAsync($"/api/v1/care-requests/{requestId}/reviews", new { rating, text = text ?? GoodText }, Ct);

    private static async Task<CareReviewResponse> ReviewOkAsync(HttpClient client, Guid requestId, int rating = 5, string? text = null)
    {
        var response = await ReviewAsync(client, requestId, rating, text);
        Assert.True(response.StatusCode == HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        return (await response.Content.ReadFromJsonAsync<CareReviewResponse>(Json, Ct))!;
    }

    /// <summary>Both parties write: the review of <paramref name="owner"/> about the carer, then the carer's about the owner (so both are published).</summary>
    private async Task<Guid> PublishedPairAsync(Owner owner, Person carer, int ratingOfCarer, int ratingOfOwner = 5)
    {
        var request = await CompletedAsync(owner, carer);
        var review = await ReviewOkAsync(owner.Client, request.Id, ratingOfCarer);
        await ReviewOkAsync(carer.Client, request.Id, ratingOfOwner);
        return review.Id;
    }

    private static Task<HttpResponseMessage> ReviewsOfResponseAsync(HttpClient client, Guid userId, string query = "") =>
        client.GetAsync($"/api/v1/users/{userId}/reviews{query}", Ct);

    private static async Task<CareReviewPageResponse> ReviewsOfAsync(HttpClient client, Guid userId, string query = "") =>
        await OkAsync<CareReviewPageResponse>(await ReviewsOfResponseAsync(client, userId, query));

    private static async Task<ReviewSummaryResponse> SummaryOfAsync(Person viewer, Guid userId) =>
        (await ProfileAsync(viewer, userId)).Reviews;

    private static async Task<Guid> ReportReviewAsync(HttpClient client, Guid reviewId)
    {
        var response = await client.PostAsJsonAsync(
            "/api/v1/reports",
            new { type = "Harassment", facts = "Cet avis est insultant envers moi.", contentKind = "Review", contentId = reviewId },
            Ct);
        Assert.True(response.StatusCode == HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        return (await ReadJsonAsync(response)).GetProperty("id").GetGuid();
    }

    private Task<int> RunPublicationAsync(DateTimeOffset now) => RunCareJobAsync(now, (job, ct) => job.PublishDueReviewsAsync(ct));

    [Fact]
    public async Task Requires_completed_care()
    {
        var alice = await OwnerAsync("Alice");
        var bob = await PersonAsync("Bob");

        // An open request has no care yet; a confirmed one has a scheduled care; an ongoing care is not over: 409 review.not_open.
        var open = await PublishedRequestAsync(alice);
        await AssertProblemAsync(await ReviewAsync(alice.Client, open.Id), HttpStatusCode.Conflict, "review.not_open");
        var (confirmed, _) = await ConfirmedRequestAsync(alice, bob);
        var care = await CareOfAsync(confirmed.Id);
        await AssertProblemAsync(await ReviewAsync(alice.Client, confirmed.Id), HttpStatusCode.Conflict, "review.not_open");
        await AssertProblemAsync(await ReviewAsync(bob.Client, confirmed.Id), HttpStatusCode.Conflict, "review.not_open");
        var now = DateTimeOffset.UtcNow;
        await MoveCareAsync(care.Id, now.AddHours(-1), now.AddHours(1));
        await AssertProblemAsync(await ReviewAsync(bob.Client, confirmed.Id), HttpStatusCode.Conflict, "review.not_open");

        // A cancelled care is not a completed one.
        await SetCareStatusAsync(care.Id, CareStatus.Cancelled);
        await AssertProblemAsync(await ReviewAsync(alice.Client, confirmed.Id), HttpStatusCode.Conflict, "review.not_open");

        // As soon as the job completes a care of the request, both can write.
        await SetCareStatusAsync(care.Id, CareStatus.Scheduled);
        await MoveCareAsync(care.Id, now.AddHours(-3), now.AddHours(-1));
        Assert.True(await RunCareJobAsync(now, (job, ct) => job.CompleteEndedCaresAsync(ct)) > 0);
        Assert.Equal(CareStatus.Completed, (await CareOfAsync(confirmed.Id)).Status);
        Assert.Equal(alice.Id, (await ReviewOkAsync(alice.Client, confirmed.Id)).Author!.Id);
        Assert.Equal(bob.Id, (await ReviewOkAsync(bob.Client, confirmed.Id)).Author!.Id);

        // Eligibility looks at the cares, not at the request: a request cancelled afterwards (a series stopped by its
        // cancellation) still has its completed care, and its reviews.
        var carol = await OwnerAsync("Carol");
        var cancelled = await CompletedAsync(carol, bob);
        await WithDbAsync(db => db.CareRequests.Where(r => r.Id == cancelled.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(r => r.Status, CareRequestStatus.Cancelled), Ct));
        Assert.Equal(CareRequestStatus.Cancelled, (await GetRequestOkAsync(carol.Client, cancelled.Id)).Status);
        Assert.NotNull((await ReviewOkAsync(carol.Client, cancelled.Id)).Subject);
        Assert.NotNull((await GetRequestOkAsync(bob.Client, cancelled.Id)).ReviewDeadline);
    }

    [Fact]
    public async Task Only_parties_review()
    {
        var alice = await OwnerAsync("Alice");
        var bob = await PersonAsync("Bob");
        var carol = await PersonAsync("Carol");
        var colette = await PersonAsync("Colette");
        await ShareDogAsync(alice.Client, alice.Dog.Id, colette);
        var request = await CompletedAsync(alice, bob);

        // Someone who sees the request (published) or the dogs' co-owner is not a party: 403 review.forbidden.
        await AssertProblemAsync(await ReviewAsync(carol.Client, request.Id), HttpStatusCode.Forbidden, "review.forbidden");
        await AssertProblemAsync(await ReviewAsync(colette.Client, request.Id), HttpStatusCode.Forbidden, "review.forbidden");

        // Someone who cannot see it, and an unknown request: 404 care.not_found.
        var hidden = await PublishedRequestAsync(alice, targetUserId: bob.Id, published: false);
        await AssertProblemAsync(await ReviewAsync(carol.Client, hidden.Id), HttpStatusCode.NotFound, "care.not_found");
        await AssertProblemAsync(await ReviewAsync(carol.Client, Guid.NewGuid()), HttpStatusCode.NotFound, "care.not_found");

        // The creator reviews the carer; the carer reviews the creator.
        var byAlice = await ReviewOkAsync(alice.Client, request.Id, 4);
        Assert.Equal((alice.Id, bob.Id, request.Id, 4, GoodText), (byAlice.Author!.Id, byAlice.Subject.Id, byAlice.CareRequestId, byAlice.Rating, byAlice.Text));
        var byBob = await ReviewOkAsync(bob.Client, request.Id, 2);
        Assert.Equal((bob.Id, alice.Id), (byBob.Author!.Id, byBob.Subject.Id));

        // The person to review has deleted their account (the carer, or the creator): 404 user.not_found.
        var dave = await OwnerAsync("Dave");
        var erin = await PersonAsync("Erin");
        var carerGone = await CompletedAsync(dave, erin);
        Assert.Equal(HttpStatusCode.NoContent, (await erin.Client.DeleteAsync("/api/v1/me", Ct)).StatusCode);
        await AssertProblemAsync(await ReviewAsync(dave.Client, carerGone.Id), HttpStatusCode.NotFound, "user.not_found");

        var frank = await OwnerAsync("Frank");
        var gina = await PersonAsync("Gina");
        var creatorGone = await CompletedAsync(frank, gina);
        Assert.Equal(HttpStatusCode.NoContent, (await frank.Client.DeleteAsync("/api/v1/me", Ct)).StatusCode);
        await AssertProblemAsync(await ReviewAsync(gina.Client, creatorGone.Id), HttpStatusCode.NotFound, "user.not_found");

        // A block, in either direction, answers like a deleted account.
        var harry = await OwnerAsync("Harry");
        var ivy = await PersonAsync("Ivy");
        var jack = await OwnerAsync("Jack");
        var kate = await PersonAsync("Kate");
        var blockedByCarer = await CompletedAsync(harry, ivy);
        var blockedByCreator = await CompletedAsync(jack, kate);
        await BlockAsync(ivy, harry.Id);
        await BlockAsync(jack.Person, kate.Id);
        foreach (var (client, requestId) in new[] { (harry.Client, blockedByCarer.Id), (ivy.Client, blockedByCarer.Id), (jack.Client, blockedByCreator.Id), (kate.Client, blockedByCreator.Id) })
        {
            await AssertProblemAsync(await ReviewAsync(client, requestId), HttpStatusCode.NotFound, "user.not_found");
        }

        Assert.Equal(2, await WithDbAsync(db => db.CareReviews.CountAsync(Ct)));
    }

    [Fact]
    public async Task Bounds()
    {
        var alice = await OwnerAsync("Alice");
        var bob = await PersonAsync("Bob");
        var request = await CompletedAsync(alice, bob);

        foreach (var rating in new[] { 0, 6, -1 })
        {
            await AssertValidationProblemAsync(await ReviewAsync(alice.Client, request.Id, rating), "rating");
        }

        // Counted without the spaces around: nine characters are too short, 501 too long.
        foreach (var text in new[] { "", "123456789", "   123456789   ", new string('a', 501) })
        {
            await AssertValidationProblemAsync(await ReviewAsync(alice.Client, request.Id, 3, text), "text");
        }

        Assert.Empty(await WithDbAsync(db => db.CareReviews.ToListAsync(Ct)));

        // The bounds themselves are allowed; the text is stored trimmed.
        var lowest = await ReviewOkAsync(alice.Client, request.Id, 1, "   0123456789   ");
        Assert.Equal((1, "0123456789"), (lowest.Rating, lowest.Text));
        var highest = await ReviewOkAsync(bob.Client, request.Id, 5, new string('é', 500));
        Assert.Equal((5, 500), (highest.Rating, highest.Text.Length));
    }

    [Fact]
    public async Task One_per_request()
    {
        var alice = await OwnerAsync("Alice");
        var bob = await PersonAsync("Bob");
        var request = await CompletedAsync(alice, bob);

        await ReviewOkAsync(alice.Client, request.Id, 4);
        await AssertProblemAsync(await ReviewAsync(alice.Client, request.Id, 5), HttpStatusCode.Conflict, "review.duplicate");

        // The other party has their own review, once.
        await ReviewOkAsync(bob.Client, request.Id, 3);
        await AssertProblemAsync(await ReviewAsync(bob.Client, request.Id, 3), HttpStatusCode.Conflict, "review.duplicate");

        // A series counts for one: a second completed care of the request does not open a second review.
        var first = await CareOfAsync(request.Id);
        await WithDbAsync(async db =>
        {
            db.Cares.Add(new CareEntity
            {
                CareRequestId = request.Id,
                CarerId = bob.Id,
                StartsAt = first.EndsAt.AddDays(6),
                EndsAt = first.EndsAt.AddDays(6).AddHours(2),
                Status = CareStatus.Completed,
            });
            await db.SaveChangesAsync(Ct);
        });
        await AssertProblemAsync(await ReviewAsync(alice.Client, request.Id, 1), HttpStatusCode.Conflict, "review.duplicate");
        Assert.Equal(2, await WithDbAsync(db => db.CareReviews.CountAsync(r => r.CareRequestId == request.Id, Ct)));

        // The same two people on another request each write another review.
        var next = await CompletedAsync(alice, bob);
        await ReviewOkAsync(alice.Client, next.Id, 2);
        Assert.Equal(3, await WithDbAsync(db => db.CareReviews.CountAsync(Ct)));
    }

    [Fact]
    public async Task Window()
    {
        var alice = await OwnerAsync("Alice");
        var bob = await PersonAsync("Bob");

        // Until 14 days after the end of the care: still open a few minutes before; the deadline is shown to both parties.
        var open = await CompletedAsync(alice, bob, TimeSpan.FromDays(14) - TimeSpan.FromMinutes(5));
        var openCare = await CareOfAsync(open.Id);
        Assert.Equal(openCare.EndsAt + CareReviews.Window, (await GetRequestOkAsync(alice.Client, open.Id)).ReviewDeadline);
        Assert.Equal(openCare.EndsAt + CareReviews.Window, (await GetRequestOkAsync(bob.Client, open.Id)).ReviewDeadline);
        await ReviewOkAsync(alice.Client, open.Id);

        // Then 409 review.window_closed, for both parties (the deadline is still shown).
        var closed = await CompletedAsync(alice, bob, TimeSpan.FromDays(14) + TimeSpan.FromMinutes(5));
        await AssertProblemAsync(await ReviewAsync(alice.Client, closed.Id), HttpStatusCode.Conflict, "review.window_closed");
        await AssertProblemAsync(await ReviewAsync(bob.Client, closed.Id), HttpStatusCode.Conflict, "review.window_closed");
        Assert.NotNull((await GetRequestOkAsync(bob.Client, closed.Id)).ReviewDeadline);

        // The deadline follows the last completed care of a series: the first care ended long ago, the second two days ago.
        var series = await CompletedAsync(alice, bob, TimeSpan.FromDays(20));
        await AssertProblemAsync(await ReviewAsync(alice.Client, series.Id), HttpStatusCode.Conflict, "review.window_closed");
        var secondEnd = DateTimeOffset.UtcNow.AddDays(-2);
        await WithDbAsync(async db =>
        {
            db.Cares.Add(new CareEntity
            {
                CareRequestId = series.Id,
                CarerId = bob.Id,
                StartsAt = secondEnd.AddHours(-2),
                EndsAt = secondEnd,
                Status = CareStatus.Completed,
            });
            await db.SaveChangesAsync(Ct);
        });
        var second = (await CaresOfAsync(series.Id))[^1];
        Assert.Equal(second.EndsAt + CareReviews.Window, (await GetRequestOkAsync(alice.Client, series.Id)).ReviewDeadline);
        await ReviewOkAsync(alice.Client, series.Id);
        await ReviewOkAsync(bob.Client, series.Id);

        // Someone who is not a party never sees a deadline or a review.
        var carol = await PersonAsync("Carol");
        var seen = await GetRequestOkAsync(carol.Client, series.Id);
        Assert.Null(seen.ReviewDeadline);
        Assert.Null(seen.MyReview);
    }

    [Fact]
    public async Task Double_blind_publication()
    {
        var alice = await OwnerAsync("Alice");
        var bob = await PersonAsync("Bob");
        var carol = await PersonAsync("Carol");
        await RegisterDeviceAsync(alice.Client, "alice");
        await RegisterDeviceAsync(bob.Client, "bob");
        var request = await CompletedAsync(alice, bob);
        await SentPushesAsync();
        Factory.PushSender.Clear();

        // Alice writes first: her review is hers alone.
        var first = await ReviewOkAsync(alice.Client, request.Id, 4, "Un gardien attentionné, Oslo était ravi.");
        Assert.Null(first.PublishedAt);
        foreach (var viewer in new[] { alice.Person, bob, carol })
        {
            Assert.Empty((await ReviewsOfAsync(viewer.Client, bob.Id)).Items);
            Assert.Equal(new ReviewSummaryResponse(0, null), await SummaryOfAsync(viewer, bob.Id));
        }

        Assert.Empty(await PushesOfAsync("review_published"));
        var aliceView = await GetRequestOkAsync(alice.Client, request.Id);
        Assert.Equal(first.Id, aliceView.MyReview!.Id);
        Assert.Null(aliceView.MyReview.PublishedAt);
        Assert.NotNull(aliceView.ReviewDeadline);

        // Bob learns nothing of it: no review of his own, and nothing of hers in what he reads.
        var bobBody = await (await GetRequestAsync(bob.Client, request.Id)).Content.ReadAsStringAsync(Ct);
        Assert.DoesNotContain("attentionné", bobBody);
        var bobView = await GetRequestOkAsync(bob.Client, request.Id);
        Assert.Null(bobView.MyReview);
        Assert.Empty((await ReviewsOfAsync(bob.Client, alice.Id)).Items);

        // Bob writes: both reviews are published together, and each reviewed person is told once.
        var second = await ReviewOkAsync(bob.Client, request.Id, 5, "Une propriétaire claire et très aimable.");
        Assert.NotNull(second.PublishedAt);
        var afterAlice = await GetRequestOkAsync(alice.Client, request.Id);
        Assert.Equal(second.PublishedAt, afterAlice.MyReview!.PublishedAt);
        var aboutBob = Assert.Single((await ReviewsOfAsync(carol.Client, bob.Id)).Items);
        Assert.Equal((first.Id, alice.Id, 4), (aboutBob.Id, aboutBob.Author!.Id, aboutBob.Rating));
        var aboutAlice = Assert.Single((await ReviewsOfAsync(carol.Client, alice.Id)).Items);
        Assert.Equal((second.Id, bob.Id, 5), (aboutAlice.Id, aboutAlice.Author!.Id, aboutAlice.Rating));
        Assert.Equal(new ReviewSummaryResponse(1, 4.0), await SummaryOfAsync(carol, bob.Id));
        Assert.Equal(new ReviewSummaryResponse(1, 5.0), await SummaryOfAsync(carol, alice.Id));
        var published = await PushesOfAsync("review_published");
        Assert.Equal([alice.Id, bob.Id], published.Select(p => p.UserId).Order());
        Assert.All(published, p =>
        {
            Assert.Equal("Nouvel avis", p.Title);
            Assert.Equal("Un avis sur toi vient d'être publié.", p.Body);
            Assert.Equal($"uzu://reviews/{p.UserId}", p.Data["url"]);
        });

        // At the deadline, a review that stayed alone is published by the job, once, and its subject told once.
        var dave = await OwnerAsync("Dave");
        var eve = await PersonAsync("Eve");
        await RegisterDeviceAsync(eve.Client, "eve");
        var lonely = await CompletedAsync(dave, eve);
        var lonelyReview = await ReviewOkAsync(dave.Client, lonely.Id, 3, "Correct, mais un peu en retard à l'arrivée.");
        var deadline = (await CareOfAsync(lonely.Id)).EndsAt + CareReviews.Window;
        Factory.PushSender.Clear();
        Assert.Equal(0, await RunPublicationAsync(deadline - TimeSpan.FromSeconds(1)));
        Assert.Empty((await ReviewsOfAsync(carol.Client, eve.Id)).Items);
        Assert.Equal(1, await RunPublicationAsync(deadline));
        Assert.Equal(0, await RunPublicationAsync(deadline));
        Assert.Equal(0, await RunPublicationAsync(deadline.AddHours(1)));
        await RunCareJobAsync(deadline.AddHours(2));
        Assert.Equal(lonelyReview.Id, Assert.Single((await ReviewsOfAsync(carol.Client, eve.Id)).Items).Id);
        Assert.Equal(new ReviewSummaryResponse(1, 3.0), await SummaryOfAsync(carol, eve.Id));
        Assert.Equal(eve.Id, Assert.Single(await PushesOfAsync("review_published")).UserId);

        // Nothing left to publish, however late the job runs.
        Assert.Equal(0, await RunPublicationAsync(deadline.AddDays(30)));
        Assert.Single(await PushesOfAsync("review_published"));
    }

    [Fact]
    public async Task Concurrent_reviews_publish_once()
    {
        var alice = await OwnerAsync("Alice");
        var bob = await PersonAsync("Bob");
        await RegisterDeviceAsync(alice.Client, "alice");
        await RegisterDeviceAsync(bob.Client, "bob");
        var request = await CompletedAsync(alice, bob);
        await SentPushesAsync();
        Factory.PushSender.Clear();

        // Both write at the same moment: the request lock makes one of them see the other, so both are published and
        // each person is told once.
        var responses = await Task.WhenAll(ReviewAsync(alice.Client, request.Id, 4), ReviewAsync(bob.Client, request.Id, 5));
        Assert.All(responses, r => Assert.Equal(HttpStatusCode.Created, r.StatusCode));
        var reviews = await WithDbAsync(db => db.CareReviews.AsNoTracking().ToListAsync(Ct));
        Assert.Equal(2, reviews.Count);
        Assert.All(reviews, r => Assert.NotNull(r.PublishedAt));
        Assert.Equal(2, (await PushesOfAsync("review_published")).Count);
    }

    [Fact]
    public async Task Hidden_reviews_excluded()
    {
        var bob = await PersonAsync("Bob");
        var alice = await OwnerAsync("Alice");
        var carol = await OwnerAsync("Carol");
        var dave = await OwnerAsync("Dave");
        var aliceReview = await PublishedPairAsync(alice, bob, 5);
        var carolReview = await PublishedPairAsync(carol, bob, 4);
        await PublishedPairAsync(dave, bob, 2);
        var viewer = await PersonAsync("Viewer");
        var other = await PersonAsync("Other");

        var all = await ReviewsOfAsync(viewer.Client, bob.Id);
        Assert.Equal(3, all.Items.Count);
        Assert.Equal(new ReviewSummaryResponse(3, 3.67), await SummaryOfAsync(viewer, bob.Id));

        // A request owner reading its candidates sees the same summary.
        var zed = await OwnerAsync("Zed");
        var published = await PublishedRequestAsync(zed);
        await ApplyOkAsync(bob.Client, published.Id);
        Assert.Equal(new ReviewSummaryResponse(3, 3.67), Assert.Single(await CandidatesOkAsync(zed.Client, published.Id)).Reviews);

        // Removed by an administrator: out of the list, the profile and the candidates at once; restored: back.
        var reportId = await ReportReviewAsync(viewer.Client, carolReview);
        var (admin, _) = await AdminAsync();
        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsJsonAsync($"/api/v1/admin/reports/{reportId}/remove-content", new { reason = "Propos injurieux" }, Ct)).StatusCode);
        Assert.DoesNotContain(carolReview, (await ReviewsOfAsync(viewer.Client, bob.Id)).Items.Select(r => r.Id));
        Assert.Equal(new ReviewSummaryResponse(2, 3.5), await SummaryOfAsync(other, bob.Id));
        Assert.Equal(new ReviewSummaryResponse(2, 3.5), Assert.Single(await CandidatesOkAsync(zed.Client, published.Id)).Reviews);
        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsync($"/api/v1/admin/reports/{reportId}/restore-content", null, Ct)).StatusCode);
        Assert.Equal(new ReviewSummaryResponse(3, 3.67), await SummaryOfAsync(other, bob.Id));

        // The author is suspended: their review is hidden while the suspension lasts, and counted again after.
        await SuspendAsync(dave.Id);
        Assert.Equal([aliceReview, carolReview], (await ReviewsOfAsync(viewer.Client, bob.Id)).Items.Select(r => r.Id).Order());
        Assert.Equal(new ReviewSummaryResponse(2, 4.5), await SummaryOfAsync(viewer, bob.Id));
        Assert.Equal(new ReviewSummaryResponse(2, 4.5), Assert.Single(await CandidatesOkAsync(zed.Client, published.Id)).Reviews);
        await SuspendAsync(dave.Id, suspended: false);
        Assert.Equal(new ReviewSummaryResponse(3, 3.67), await SummaryOfAsync(viewer, bob.Id));

        // The author is hidden for the reader, in either direction; everyone else still counts it.
        await BlockAsync(viewer, carol.Id);
        Assert.DoesNotContain(carolReview, (await ReviewsOfAsync(viewer.Client, bob.Id)).Items.Select(r => r.Id));
        Assert.Equal(new ReviewSummaryResponse(2, 3.5), await SummaryOfAsync(viewer, bob.Id));
        Assert.Equal(new ReviewSummaryResponse(3, 3.67), await SummaryOfAsync(other, bob.Id));
        await BlockAsync(alice.Person, viewer.Id);
        Assert.Equal(new ReviewSummaryResponse(1, 2.0), await SummaryOfAsync(viewer, bob.Id));
        await BlockAsync(zed.Person, carol.Id);
        Assert.Equal(new ReviewSummaryResponse(2, 3.5), Assert.Single(await CandidatesOkAsync(zed.Client, published.Id)).Reviews);
        await UnblockAsync(viewer, carol.Id);
        await UnblockAsync(alice.Person, viewer.Id);
        Assert.Equal(new ReviewSummaryResponse(3, 3.67), await SummaryOfAsync(viewer, bob.Id));

        // The person reviewed is hidden: the list answers like an unknown person, never with a block-specific code.
        await BlockAsync(viewer, bob.Id);
        var blockedByViewer = await ReviewsOfResponseAsync(viewer.Client, bob.Id);
        await AssertProblemAsync(blockedByViewer, HttpStatusCode.NotFound, "user.not_found");
        await UnblockAsync(viewer, bob.Id);
        await BlockAsync(bob, viewer.Id);
        var blockedByBob = await ReviewsOfResponseAsync(viewer.Client, bob.Id);
        await AssertProblemAsync(blockedByBob, HttpStatusCode.NotFound, "user.not_found");
        var unknown = await ReviewsOfResponseAsync(viewer.Client, Guid.NewGuid());
        await AssertProblemAsync(unknown, HttpStatusCode.NotFound, "user.not_found");

        // Same problem, byte for byte but for the trace id.
        var withoutTrace = (string body) => System.Text.RegularExpressions.Regex.Replace(body, "\"traceId\":\"[^\"]*\"", "");
        Assert.Equal(withoutTrace(await unknown.Content.ReadAsStringAsync(Ct)), withoutTrace(await blockedByBob.Content.ReadAsStringAsync(Ct)));
    }

    [Fact]
    public async Task Account_deletion_and_suspension()
    {
        var alice = await OwnerAsync("Alice");
        var bob = await PersonAsync("Bob");
        var carol = await OwnerAsync("Carol");
        var watcher = await PersonAsync("Watcher");
        await RegisterDeviceAsync(bob.Client, "bob");
        await PublishedPairAsync(alice, bob, 5, 3);
        var carolRequest = await CompletedAsync(carol, bob);
        var carolReview = await ReviewOkAsync(carol.Client, carolRequest.Id, 2, "Un peu décevant au final, dommage pour nous.");

        // Suspension: the reviews Bob wrote are hidden, those he received stay (his profile stays visible, as in V1).
        await SuspendAsync(bob.Id);
        Assert.Empty((await ReviewsOfAsync(watcher.Client, alice.Id)).Items);
        Assert.Equal(new ReviewSummaryResponse(0, null), await SummaryOfAsync(watcher, alice.Id));
        Assert.Equal(new ReviewSummaryResponse(1, 5.0), await SummaryOfAsync(watcher, bob.Id));
        Assert.Single((await ReviewsOfAsync(watcher.Client, bob.Id)).Items);
        await SuspendAsync(bob.Id, suspended: false);
        Assert.Equal(new ReviewSummaryResponse(1, 3.0), await SummaryOfAsync(watcher, alice.Id));

        // The suspension removed his devices: he registers one again.
        await RegisterDeviceAsync(bob.Client, "bob-again");

        // Deleting the author's account keeps their review, without author; the reviews about them are deleted.
        Assert.Equal(HttpStatusCode.NoContent, (await alice.Client.DeleteAsync("/api/v1/me", Ct)).StatusCode);
        var kept = Assert.Single((await ReviewsOfAsync(watcher.Client, bob.Id)).Items);
        Assert.Null(kept.Author);
        Assert.Equal(5, kept.Rating);
        Assert.Equal(new ReviewSummaryResponse(1, 5.0), await SummaryOfAsync(watcher, bob.Id));
        Assert.Equal(0, await WithDbAsync(db => db.CareReviews.CountAsync(r => r.SubjectUserId == alice.Id, Ct)));
        Assert.Null(await WithDbAsync(db => db.CareReviews.Where(r => r.SubjectUserId == bob.Id && r.PublishedAt != null).Select(r => r.AuthorId).SingleAsync(Ct)));

        // A review still private when its author deletes their account stays private, then the job publishes it at the
        // deadline, without author.
        Assert.Equal(HttpStatusCode.NoContent, (await carol.Client.DeleteAsync("/api/v1/me", Ct)).StatusCode);
        Assert.Equal(new ReviewSummaryResponse(1, 5.0), await SummaryOfAsync(watcher, bob.Id));
        var stored = await WithDbAsync(db => db.CareReviews.AsNoTracking().SingleAsync(r => r.Id == carolReview.Id, Ct));
        Assert.Null(stored.AuthorId);
        Assert.Null(stored.PublishedAt);
        Factory.PushSender.Clear();
        var deadline = (await CareOfAsync(carolRequest.Id)).EndsAt + CareReviews.Window;
        Assert.Equal(1, await RunPublicationAsync(deadline));
        Assert.Equal(new ReviewSummaryResponse(2, 3.5), await SummaryOfAsync(watcher, bob.Id));
        Assert.Contains(carolReview.Id, (await ReviewsOfAsync(watcher.Client, bob.Id)).Items.Where(r => r.Author is null).Select(r => r.Id));
        Assert.Equal(bob.Id, Assert.Single(await PushesOfAsync("review_published")).UserId);

        // Deleting the reviewed person's account deletes the reviews received and keeps those they wrote, without author.
        var dave = await OwnerAsync("Dave");
        var erin = await PersonAsync("Erin");
        await PublishedPairAsync(dave, erin, 4, 1);
        Assert.Equal(HttpStatusCode.NoContent, (await erin.Client.DeleteAsync("/api/v1/me", Ct)).StatusCode);
        Assert.Equal(0, await WithDbAsync(db => db.CareReviews.CountAsync(r => r.SubjectUserId == erin.Id, Ct)));
        var aboutDave = Assert.Single((await ReviewsOfAsync(watcher.Client, dave.Id)).Items);
        Assert.Null(aboutDave.Author);
        Assert.Equal(1, aboutDave.Rating);
    }

    [Fact]
    public async Task Review_kind_is_reportable()
    {
        var alice = await OwnerAsync("Alice");
        var bob = await PersonAsync("Bob");
        var carol = await PersonAsync("Carol");
        await RegisterDeviceAsync(alice.Client, "alice");
        var request = await CompletedAsync(alice, bob);
        var byAlice = await ReviewOkAsync(alice.Client, request.Id, 1, "Il a laissé le chien seul toute la matinée.");

        // A private review cannot be read by anyone, so it cannot be reported: 404 review.not_found.
        foreach (var client in new[] { carol.Client, bob.Client, alice.Client })
        {
            var response = await client.PostAsJsonAsync(
                "/api/v1/reports",
                new { type = "Harassment", facts = "Cet avis est faux et diffamatoire.", contentKind = "Review", contentId = byAlice.Id },
                Ct);
            await AssertProblemAsync(response, HttpStatusCode.NotFound, "review.not_found");
        }

        // Published, readable by every member: reported once per person; not one's own; not an unknown one.
        await ReviewOkAsync(bob.Client, request.Id, 5);
        var reportId = await ReportReviewAsync(carol.Client, byAlice.Id);
        var duplicate = await carol.Client.PostAsJsonAsync(
            "/api/v1/reports",
            new { type = "Spam", facts = "Cet avis est faux et diffamatoire.", contentKind = "Review", contentId = byAlice.Id },
            Ct);
        await AssertProblemAsync(duplicate, HttpStatusCode.Conflict, "report.duplicate");
        var own = await alice.Client.PostAsJsonAsync(
            "/api/v1/reports",
            new { type = "Spam", facts = "Cet avis est faux et diffamatoire.", contentKind = "Review", contentId = byAlice.Id },
            Ct);
        await AssertProblemAsync(own, HttpStatusCode.Conflict, "report.self");
        await ReportReviewAsync(bob.Client, byAlice.Id);
        var unknown = await carol.Client.PostAsJsonAsync(
            "/api/v1/reports",
            new { type = "Spam", facts = "Cet avis est faux et diffamatoire.", contentKind = "Review", contentId = Guid.NewGuid() },
            Ct);
        await AssertProblemAsync(unknown, HttpStatusCode.NotFound, "review.not_found");

        // An author hidden for the reporter cannot be reported either.
        var dave = await PersonAsync("Dave");
        await BlockAsync(dave, alice.Id);
        var hidden = await dave.Client.PostAsJsonAsync(
            "/api/v1/reports",
            new { type = "Spam", facts = "Cet avis est faux et diffamatoire.", contentKind = "Review", contentId = byAlice.Id },
            Ct);
        await AssertProblemAsync(hidden, HttpStatusCode.NotFound, "review.not_found");

        // The administrator reads it, removes it (its author is told once, removing again is a no-op), restores it.
        var (admin, _) = await AdminAsync();
        var report = await OkAsync<AdminReportResponse>(await admin.GetAsync($"/api/v1/admin/reports/{reportId}", Ct));
        Assert.Equal(alice.Id, report.TargetUser!.Id);
        Assert.Equal((true, "Il a laissé le chien seul toute la matinée."), (report.Content!.Exists, report.Content.CurrentText));
        await SentPushesAsync();
        Factory.PushSender.Clear();
        for (var i = 0; i < 2; i++)
        {
            var removed = await admin.PostAsJsonAsync($"/api/v1/admin/reports/{reportId}/remove-content", new { reason = "Propos diffamatoires" }, Ct);
            Assert.Equal(HttpStatusCode.OK, removed.StatusCode);
        }

        Assert.Empty((await ReviewsOfAsync(carol.Client, bob.Id)).Items);
        Assert.Equal(new ReviewSummaryResponse(0, null), await SummaryOfAsync(carol, bob.Id));
        Assert.Single(await PushesOfAsync("content_removed"));
        var duringRemoval = await carol.Client.PostAsJsonAsync(
            "/api/v1/reports",
            new { type = "Spam", facts = "Cet avis est faux et diffamatoire.", contentKind = "Review", contentId = byAlice.Id },
            Ct);
        await AssertProblemAsync(duringRemoval, HttpStatusCode.NotFound, "review.not_found");
        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsync($"/api/v1/admin/reports/{reportId}/restore-content", null, Ct)).StatusCode);
        Assert.Single((await ReviewsOfAsync(carol.Client, bob.Id)).Items);
    }

    [Fact]
    public async Task Candidates_show_the_review_summary()
    {
        var alice = await OwnerAsync("Alice");
        var good = await PersonAsync("Good");
        var average = await PersonAsync("Average");
        var none = await PersonAsync("None");
        await PublishedPairAsync(await OwnerAsync("Xavier"), good, 5);
        await PublishedPairAsync(await OwnerAsync("Yann"), average, 3);
        await PublishedPairAsync(await OwnerAsync("Yves"), average, 2);

        // They apply in the reverse order: only the ratings can explain the ranking (no friend, no walk, no area).
        var request = await PublishedRequestAsync(alice);
        foreach (var candidate in new[] { none, average, good })
        {
            await ApplyOkAsync(candidate.Client, request.Id);
        }

        var candidates = await CandidatesOkAsync(alice.Client, request.Id);
        Assert.Equal(["Good", "Average", "None"], candidates.Select(c => c.Carer.DisplayName));
        Assert.Equal(new ReviewSummaryResponse(1, 5.0), candidates[0].Reviews);
        Assert.Equal(new ReviewSummaryResponse(2, 2.5), candidates[1].Reviews);
        Assert.Null(candidates[2].Reviews);
    }

    [Fact]
    public async Task Review_pages_use_an_opaque_cursor()
    {
        var bob = await PersonAsync("Bob");
        var viewer = await PersonAsync("Viewer");
        var ratings = new[] { 5, 4, 3 };
        var ids = new List<Guid>();
        foreach (var (rating, index) in ratings.Select((r, i) => (r, i)))
        {
            ids.Add(await PublishedPairAsync(await OwnerAsync($"Owner{index}"), bob, rating));
        }

        // Newest published first, two by two.
        var firstPage = await ReviewsOfAsync(viewer.Client, bob.Id, "?limit=2");
        Assert.Equal(ids.AsEnumerable().Reverse().Take(2), firstPage.Items.Select(r => r.Id));
        Assert.NotNull(firstPage.Next);
        var secondPage = await ReviewsOfAsync(viewer.Client, bob.Id, $"?limit=2&before={Uri.EscapeDataString(firstPage.Next)}");
        Assert.Equal([ids[0]], secondPage.Items.Select(r => r.Id));
        Assert.Null(secondPage.Next);

        // A malformed cursor, or one of another person's list: 400 request.invalid. A limit out of bounds: 400 validation.
        await AssertProblemAsync(await ReviewsOfResponseAsync(viewer.Client, bob.Id, "?before=%21%21"), HttpStatusCode.BadRequest, "request.invalid");
        await AssertProblemAsync(
            await ReviewsOfResponseAsync(viewer.Client, viewer.Id, $"?before={Uri.EscapeDataString(firstPage.Next)}"),
            HttpStatusCode.BadRequest,
            "request.invalid");
        await AssertValidationProblemAsync(await ReviewsOfResponseAsync(viewer.Client, bob.Id, "?limit=0"), "limit");
        await AssertValidationProblemAsync(await ReviewsOfResponseAsync(viewer.Client, bob.Id, "?limit=101"), "limit");
    }
}
