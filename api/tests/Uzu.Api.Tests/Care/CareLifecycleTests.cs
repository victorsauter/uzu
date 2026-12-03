using System.Net;
using Uzu.Api.Features.Care;
using Uzu.Api.Features.Walks;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Care;

/// <summary>
/// The life of a care (V2 spec §4.11, §4.15, §4.16, ADR 0019, ADR 0053): the end and the expiry by the scheduled job, at
/// most once; cancelling a care and what it cleans; the reminder; the carer's suspension or deletion; a deleted dog.
/// </summary>
public sealed class CareLifecycleTests(ApiFixture fixture) : CareTestBase(fixture)
{
    [Fact]
    public async Task Completion_is_once()
    {
        var alice = await OwnerAsync("Alice");
        var bob = await PersonAsync("Bob");
        await RegisterDeviceAsync(alice.Client, "alice");
        await RegisterDeviceAsync(bob.Client, "bob");
        var (request, _) = await ConfirmedRequestAsync(alice, bob);
        var care = await CareOfAsync(request.Id);
        await SentPushesAsync();
        Factory.PushSender.Clear();

        // Not before its end.
        Assert.Equal(0, await RunCareJobAsync(WalkEnd.AddSeconds(-1), (job, ct) => job.CompleteEndedCaresAsync(ct)));
        Assert.Equal(CareStatus.Scheduled, (await CareOfAsync(request.Id)).Status);

        // At its end: completed, the request with it (its last care, no occurrence follows), carer and creator told.
        Assert.Equal(2, await RunCareJobAsync(WalkEnd));
        Assert.Equal(CareStatus.Completed, (await CareOfAsync(request.Id)).Status);
        Assert.Equal(CareRequestStatus.Completed, await RequestStatusAsync(request.Id));
        var completed = await PushesOfAsync("care_completed");
        Assert.Equal([alice.Id, bob.Id], completed.Select(p => p.UserId).Order());
        Assert.All(completed, p => Assert.Equal($"uzu://cares/{care.Id}", p.Data["url"]));
        Assert.Equal("Promenade est terminé. Tu peux laisser un avis pendant 14 jours.", completed[0].Body);

        // Run again by a new instance (a restart), or later: nothing happens twice.
        Assert.Equal(0, await RunCareJobAsync(WalkEnd));
        Assert.Equal(0, await RunCareJobAsync(WalkEnd.AddHours(1)));
        Assert.Equal(2, (await PushesOfAsync("care_completed")).Count);
        Assert.Equal(CareStatus.Completed, (await GetCareOkAsync(bob.Client, care.Id)).Status);
    }

    [Fact]
    public async Task Open_request_expires_at_start()
    {
        var alice = await OwnerAsync("Alice");
        var bob = await PersonAsync("Bob");
        var open = await PublishedRequestAsync(alice);
        var (confirmed, _) = await ConfirmedRequestAsync(await OwnerAsync("Carol"), bob);

        Assert.Equal(0, await RunCareJobAsync(WalkStart.AddSeconds(-1), (job, ct) => job.ExpireOpenRequestsAsync(ct)));
        Assert.Equal(CareRequestStatus.Open, await RequestStatusAsync(open.Id));

        Assert.Equal(1, await RunCareJobAsync(WalkStart, (job, ct) => job.ExpireOpenRequestsAsync(ct)));
        Assert.Equal(CareRequestStatus.Expired, await RequestStatusAsync(open.Id));
        Assert.Equal(CareRequestStatus.Confirmed, await RequestStatusAsync(confirmed.Id));
        Assert.Equal(0, await RunCareJobAsync(WalkStart.AddMinutes(1), (job, ct) => job.ExpireOpenRequestsAsync(ct)));

        // An expired request takes no application and leaves the searches.
        await AssertProblemAsync(await ApplyAsync(bob.Client, open.Id), HttpStatusCode.Conflict, "care.not_open");
        Assert.Equal(CareRequestStatus.Expired, (await GetRequestOkAsync(alice.Client, open.Id)).Status);
    }

    [Fact]
    public async Task Cancel_cleans_registrations()
    {
        var alice = await OwnerAsync("Alice");
        var bob = await PersonAsync("Bob");
        var organizer = await PersonAsync("Olga");
        await RegisterDeviceAsync(alice.Client, "alice");
        await RegisterDeviceAsync(bob.Client, "bob");
        var (request, _) = await ConfirmedRequestAsync(alice, bob);
        var care = await CareOfAsync(request.Id);

        // Bob registers Alice's dog during the care; Alice registers it herself to a later walk; Bob his own dog.
        var during = await WalkStartingAtAsync(organizer, WalkStart.AddMinutes(30));
        var later = await WalkStartingAtAsync(organizer, WalkStart.AddDays(2));
        await RegisterOkAsync(bob.Client, during, alice.Dog.Id);
        await RegisterOkAsync(alice.Client, later, alice.Dog.Id);
        var bobsDog = await CreateDogAsync(bob.Client, ValidDog("Rex"));
        await RegisterOkAsync(bob.Client, during, bobsDog.Id);
        await SentPushesAsync();
        Factory.PushSender.Clear();

        // Alice cancels with a reason: the care is cancelled, Bob's registration of her dog with it, nothing else.
        var cancelled = await OkAsync<CareResponse>(await CancelCareAsync(alice.Client, care.Id, "  Finalement je reste à la maison.  "));
        Assert.Equal(CareStatus.Cancelled, cancelled.Status);
        Assert.Equal(("Finalement je reste à la maison.", (Guid?)alice.Id), (cancelled.CancelReason, cancelled.CancelledBy?.Id));
        var duringRegistrations = await RegistrationsOfAsync(during);
        Assert.Equal(RegistrationStatus.Cancelled, duringRegistrations.Single(r => r.DogId == alice.Dog.Id).Status);
        Assert.Equal(RegistrationStatus.Accepted, duringRegistrations.Single(r => r.DogId == bobsDog.Id).Status);
        Assert.Equal(RegistrationStatus.Accepted, Assert.Single(await RegistrationsOfAsync(later)).Status);

        // The other party is told; a one-off request whose only care is cancelled is cancelled.
        var told = Assert.Single(await PushesOfAsync("care_cancelled"));
        Assert.Equal(bob.Id, told.UserId);
        Assert.Equal($"uzu://cares/{care.Id}", told.Data["url"]);
        Assert.StartsWith("Alice a annulé promenade le ", told.Body);
        Assert.Equal(CareRequestStatus.Cancelled, await RequestStatusAsync(request.Id));

        // The carer cancelling tells the creator.
        Factory.PushSender.Clear();
        var carol = await OwnerAsync("Carol");
        await RegisterDeviceAsync(carol.Client, "carol");
        var (second, _) = await ConfirmedRequestAsync(carol, bob);
        var secondCare = await CareOfAsync(second.Id);
        await SentPushesAsync();
        Factory.PushSender.Clear();
        Assert.Null((await OkAsync<CareResponse>(await CancelCareAsync(bob.Client, secondCare.Id))).CancelReason);
        Assert.Equal(carol.Id, Assert.Single(await PushesOfAsync("care_cancelled")).UserId);
    }

    [Fact]
    public async Task Cancel_rules()
    {
        var alice = await OwnerAsync("Alice");
        var bob = await PersonAsync("Bob");
        var stranger = await PersonAsync("Sam");
        var regular = await PersonAsync("Regis");
        var coOwner = await PersonAsync("Colette");
        await ShareDogAsync(alice.Client, alice.Dog.Id, regular, "Carer");
        await ShareDogAsync(alice.Client, alice.Dog.Id, coOwner);
        var (request, _) = await ConfirmedRequestAsync(alice, bob);
        var care = await CareOfAsync(request.Id);

        // Someone who does not see the care: 404; a regular carer of the dog sees it but cannot cancel it: 403.
        await AssertProblemAsync(await CancelCareAsync(stranger.Client, care.Id), HttpStatusCode.NotFound, "care.not_found");
        await AssertProblemAsync(await GetCareAsync(stranger.Client, care.Id), HttpStatusCode.NotFound, "care.not_found");
        Assert.Equal(care.Id, (await GetCareOkAsync(regular.Client, care.Id)).Id);
        await AssertProblemAsync(await CancelCareAsync(regular.Client, care.Id), HttpStatusCode.Forbidden, "care.forbidden");

        // A reason longer than 500 characters is refused.
        await AssertValidationProblemAsync(await CancelCareAsync(coOwner.Client, care.Id, new string('a', 501)), "reason");

        // Over (its end has passed, not completed yet), completed or already cancelled: 409 care.not_cancellable.
        var now = DateTimeOffset.UtcNow;
        await MoveCareAsync(care.Id, now.AddHours(-3), now.AddMinutes(-1));
        await AssertProblemAsync(await CancelCareAsync(coOwner.Client, care.Id), HttpStatusCode.Conflict, "care.not_cancellable");
        await SetCareStatusAsync(care.Id, CareStatus.Completed);
        await AssertProblemAsync(await CancelCareAsync(bob.Client, care.Id), HttpStatusCode.Conflict, "care.not_cancellable");

        // An ongoing care can be cancelled, by a co-owner of the dog; then no longer.
        await MoveCareAsync(care.Id, now.AddHours(-1), now.AddHours(1));
        await SetCareStatusAsync(care.Id, CareStatus.Scheduled);
        Assert.Equal(CareStatus.Cancelled, (await OkAsync<CareResponse>(await CancelCareAsync(coOwner.Client, care.Id))).Status);
        await AssertProblemAsync(await CancelCareAsync(alice.Client, care.Id), HttpStatusCode.Conflict, "care.not_cancellable");
        await AssertProblemAsync(await CancelCareAsync(alice.Client, Guid.NewGuid()), HttpStatusCode.NotFound, "care.not_found");

        // My cares: Alice as owner, Bob as carer; the cancelled one stays with its status.
        Assert.Equal(care.Id, Assert.Single(await MyCaresAsync(alice.Client, "Owner")).Id);
        Assert.Equal(CareStatus.Cancelled, Assert.Single(await MyCaresAsync(bob.Client, "Carer")).Status);
        Assert.Empty(await MyCaresAsync(bob.Client, "Owner"));
        Assert.Empty(await MyCaresAsync(alice.Client, "Owner", "Past"));
        await AssertValidationProblemAsync(await bob.Client.GetAsync("/api/v1/me/cares", Ct), "role");
    }

    [Fact]
    public async Task Reminder_once()
    {
        var alice = await OwnerAsync("Alice");
        var bob = await PersonAsync("Bob");
        var carol = await OwnerAsync("Carol");
        await RegisterDeviceAsync(alice.Client, "alice");
        await RegisterDeviceAsync(bob.Client, "bob");
        await RegisterDeviceAsync(carol.Client, "carol");
        var (request, _) = await ConfirmedRequestAsync(alice, bob);
        var care = await CareOfAsync(request.Id);

        // Carol turned reminders off: her care is reserved but she gets nothing; Bob, its carer, does.
        await PreferencesAsync(carol.Client, reminders: false);
        var (other, _) = await ConfirmedRequestAsync(carol, bob);
        await SentPushesAsync();
        Factory.PushSender.Clear();

        var reminderAt = WalkStart - CareJob.ReminderLead;
        Assert.Equal(0, await RunCareJobAsync(reminderAt.AddSeconds(-1), (job, ct) => job.SendRemindersAsync(ct)));
        Assert.Equal(2, await RunCareJobAsync(reminderAt, (job, ct) => job.SendRemindersAsync(ct)));
        Assert.Equal(0, await RunCareJobAsync(reminderAt.AddMinutes(1), (job, ct) => job.SendRemindersAsync(ct)));
        Assert.Equal(0, await RunCareJobAsync(reminderAt.AddMinutes(30)));

        var reminders = await PushesOfAsync("care_starting");
        Assert.Equal(3, reminders.Count);
        Assert.Equal(2, reminders.Count(p => p.UserId == bob.Id));
        var toAlice = Assert.Single(reminders, p => p.UserId == alice.Id);
        Assert.Equal("Garde bientôt", toAlice.Title);
        Assert.Matches(@"^Promenade commence à \d\d:\d\d\.$", toAlice.Body);
        Assert.Equal($"uzu://cares/{care.Id}", toAlice.Data["url"]);
        Assert.DoesNotContain(reminders, p => p.UserId == carol.Id);
        Assert.NotNull((await CareOfAsync(other.Id)).ReminderSentAt);

        // A cancelled care is never reminded.
        var (third, _) = await ConfirmedRequestAsync(await OwnerAsync("Dave"), bob);
        await CancelCareAsync(bob.Client, (await CareOfAsync(third.Id)).Id);
        Assert.Equal(0, await RunCareJobAsync(reminderAt.AddMinutes(1), (job, ct) => job.SendRemindersAsync(ct)));
    }

    [Fact]
    public async Task Carer_suspension_cancels()
    {
        var alice = await OwnerAsync("Alice");
        var bob = await PersonAsync("Bob");
        var carol = await OwnerAsync("Carol");
        await RegisterDeviceAsync(alice.Client, "alice");
        await RegisterDeviceAsync(carol.Client, "carol");
        var (aliceRequest, _) = await ConfirmedRequestAsync(alice, bob);
        var aliceCare = await CareOfAsync(aliceRequest.Id);
        var dave = await PersonAsync("Dave");
        var (carolRequest, _) = await ConfirmedRequestAsync(carol, dave);
        await SentPushesAsync();
        Factory.PushSender.Clear();

        // Bob is suspended: his upcoming care is cancelled, the owner told, the request settled (nothing else to happen).
        await SuspendAsync(bob.Id);
        var suspended = await CareOfAsync(aliceRequest.Id);
        Assert.Equal((CareStatus.Cancelled, (Guid?)bob.Id), (suspended.Status, suspended.CancelledById));
        Assert.Equal(alice.Id, Assert.Single(await PushesOfAsync("care_cancelled")).UserId);
        Assert.Equal(CareRequestStatus.Cancelled, await RequestStatusAsync(aliceRequest.Id));

        // Reinstatement restores nothing.
        await SuspendAsync(bob.Id, suspended: false);
        Assert.Equal(CareStatus.Cancelled, (await CareOfAsync(aliceRequest.Id)).Status);

        // Dave deletes his account: his care is cancelled, the owner told, and it keeps no carer.
        Factory.PushSender.Clear();
        Assert.Equal(HttpStatusCode.NoContent, (await dave.Client.DeleteAsync("/api/v1/me", Ct)).StatusCode);
        var deleted = await CareOfAsync(carolRequest.Id);
        Assert.Equal((CareStatus.Cancelled, (Guid?)null), (deleted.Status, deleted.CarerId));
        Assert.Equal(carol.Id, Assert.Single(await PushesOfAsync("care_cancelled")).UserId);
        Assert.Equal(CareRequestStatus.Cancelled, await RequestStatusAsync(carolRequest.Id));
        Assert.Null((await GetCareOkAsync(carol.Client, deleted.Id)).Carer);
        Assert.Equal(aliceCare.Id, (await GetCareOkAsync(alice.Client, aliceCare.Id)).Id);
    }

    [Fact]
    public async Task Dog_deletion()
    {
        var alice = await OwnerAsync("Alice");
        var bob = await PersonAsync("Bob");
        var colette = await PersonAsync("Colette");
        var carer = await PersonAsync("Carl");
        await ShareDogAsync(alice.Client, alice.Dog.Id, colette);
        var nala = await CreateDogAsync(alice.Client, ValidDog("Nala"));
        await RegisterDeviceAsync(bob.Client, "bob");
        await RegisterDeviceAsync(colette.Client, "colette");
        await RegisterDeviceAsync(carer.Client, "carl");

        // A confirmed request for Oslo alone, and an open request for Oslo and Nala that Carl applied to.
        var (alone, _) = await ConfirmedRequestAsync(alice, bob);
        var both = await CreateRequestOkAsync(alice.Client, RequestBody([alice.Dog.Id, nala.Id]));
        await ApplyOkAsync(carer.Client, both.Id);
        await SentPushesAsync();
        Factory.PushSender.Clear();

        var deleted = await alice.Client.DeleteAsync($"/api/v1/dogs/{alice.Dog.Id}", Ct);
        Assert.Equal(HttpStatusCode.NoContent, deleted.StatusCode);

        // The request left without a dog is cancelled with its care, its carer told; the other one goes on with Nala.
        Assert.Equal(CareRequestStatus.Cancelled, await RequestStatusAsync(alone.Id));
        Assert.Equal(CareStatus.Cancelled, (await CareOfAsync(alone.Id)).Status);
        Assert.Equal(bob.Id, Assert.Single(await PushesOfAsync("care_request_cancelled")).UserId);
        var remaining = await GetRequestOkAsync(alice.Client, both.Id);
        Assert.Equal((CareRequestStatus.Open, nala.Id), (remaining.Status, Assert.Single(remaining.Dogs).Id));

        // The dog's other humans are told it is gone (task 49).
        Assert.Equal(colette.Id, Assert.Single(await PushesOfAsync("dog_deleted")).UserId);

        // Deleting Nala, now the last dog of the open request, cancels it too; Carl, pending candidate, is told.
        Factory.PushSender.Clear();
        Assert.Equal(HttpStatusCode.NoContent, (await alice.Client.DeleteAsync($"/api/v1/dogs/{nala.Id}", Ct)).StatusCode);
        Assert.Equal(CareRequestStatus.Cancelled, await RequestStatusAsync(both.Id));
        Assert.Equal(carer.Id, Assert.Single(await PushesOfAsync("care_request_cancelled")).UserId);
        Assert.Equal(0, await WithDbAsync(db => db.CareRequestDogs.CountAsync(d => d.CareRequestId == both.Id, Ct)));
    }
}
