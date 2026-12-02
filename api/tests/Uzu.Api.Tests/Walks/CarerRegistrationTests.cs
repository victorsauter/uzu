using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Walks;
using Uzu.Api.Tests.Dogs;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Walks;

/// <summary>A regular carer registers the dog for walks (V2 spec §4.10, ADR 0050): marked, announced to the owners, under the V1 rules.</summary>
public sealed class CarerRegistrationTests(ApiFixture fixture) : SharedDogTestBase(fixture)
{
    [Fact]
    public async Task Carer_registration_is_marked_and_notified()
    {
        var family = await FamilyAsync();
        var dog = family.Dog;
        await RegisterDeviceAsync(family.Primary.Client, "victor");
        await RegisterDeviceAsync(family.CoOwner.Client, "camille");
        await RegisterDeviceAsync(family.Carer.Client, "thomas");

        // Camille turned the care preference off: only Victor is told.
        Assert.Equal(HttpStatusCode.OK, (await family.CoOwner.Client.PutAsJsonAsync(
            "/api/v1/me/notification-preferences", new { registrations = true, walkChanges = true, messages = true, reminders = true, care = false }, Ct)).StatusCode);
        var (organizer, _) = await SignedInAsync("organizer", "Organizer");
        var walk = await CreateWalkAsync(organizer, ("title", "Tour du lac"));

        var registration = Assert.Single(await RegisterOkAsync(family.Carer.Client, walk.Id, dog.Id));

        Assert.Equal(family.Carer.Id, registration.UserId);
        var stored = await WithDbAsync(db => db.Registrations.AsNoTracking().SingleAsync(r => r.Id == registration.Id, Ct));
        Assert.Equal(BroughtAs.RegularCarer, stored.BroughtAs);
        var participant = Assert.Single((await GetWalkAsync(organizer, walk.Id)).Participants);
        Assert.Equal((family.Carer.Id, BroughtAs.RegularCarer), (participant.Owner.Id, participant.BroughtAs));
        var push = Assert.Single(await SentPushesAsync());
        Assert.Equal((family.Primary.Id, "dog_registered_by_carer"), (push.UserId, push.Data["type"]));
        Assert.Equal("Inscription par un gardien", push.Title);
        Assert.Equal($"thomas a inscrit {dog.Name} à « Tour du lac ».", push.Body);
        Assert.Equal($"uzu://walks/{walk.Id}", push.Data["url"]);

        // Registered by an owner: brought as owner, nobody is told.
        Assert.Equal(HttpStatusCode.NoContent, (await CancelRegistrationAsync(family.Carer.Client, walk.Id, registration.Id)).StatusCode);
        var before = (await SentPushesAsync()).Count;
        Assert.Single(await RegisterOkAsync(family.CoOwner.Client, walk.Id, dog.Id));
        Assert.Equal(BroughtAs.Owner, Assert.Single((await GetWalkAsync(organizer, walk.Id)).Participants).BroughtAs);
        Assert.Empty((await SentPushesAsync()).Skip(before));
    }

    [Fact]
    public async Task V1_rules_apply_to_carer()
    {
        var family = await FamilyAsync();
        var dogId = family.Dog.Id;
        var carer = family.Carer.Client;
        var (organizer, _) = await SignedInAsync("organizer", "Organizer");

        // Duplicate: the dog is already registered by an owner.
        var walk = await CreateWalkAsync(organizer);
        await RegisterOkAsync(family.Primary.Client, walk.Id, dogId);
        await AssertProblemAsync(await RegisterAsync(carer, walk.Id, dogId), HttpStatusCode.Conflict, "registration.duplicate");

        // Size not allowed.
        var smallOnly = await CreateWalkAsync(organizer, ("allowedSizes", new[] { "Small" }));
        await AssertProblemAsync(await RegisterAsync(carer, smallOnly.Id, dogId), HttpStatusCode.Conflict, "walk.size_not_allowed");

        // Capacity.
        var tiny = await CreateWalkAsync(organizer, ("maxDogs", 1));
        var (other, _, otherDog) = await DogOwnerAsync("other");
        await RegisterOkAsync(other, tiny.Id, otherDog.Id);
        await AssertProblemAsync(await RegisterAsync(carer, tiny.Id, dogId), HttpStatusCode.Conflict, "walk.full");

        // The block targets the registration's human: a carer blocked by the organizer is refused like on a full walk,
        // an owner who is not blocked registers the same dog.
        var blockedWalk = await CreateWalkAsync(organizer);
        Assert.True((await organizer.PostAsJsonAsync("/api/v1/blocks", new { userId = family.Carer.Id }, Ct)).IsSuccessStatusCode);
        await AssertProblemAsync(await RegisterAsync(carer, blockedWalk.Id, dogId), HttpStatusCode.Conflict, "walk.full");
        await RegisterOkAsync(family.CoOwner.Client, blockedWalk.Id, dogId);

        // Someone neither owner nor carer of the dog gets a 404, as for a dog that does not exist.
        var (stranger, _) = await SignedInAsync("stranger", "Stranger");
        await AssertProblemAsync(await RegisterAsync(stranger, smallOnly.Id, dogId), HttpStatusCode.NotFound, "dog.not_found");
    }

    [Fact]
    public async Task Who_can_cancel()
    {
        var family = await FamilyAsync();
        var dogId = family.Dog.Id;
        var carer = family.Carer.Client;
        await RegisterDeviceAsync(carer, "thomas");
        var (organizer, _) = await SignedInAsync("organizer", "Organizer");

        // An owner cancels the carer's registration; the carer is told.
        var first = await CreateWalkAsync(organizer, ("title", "Première"));
        var byCarer = Assert.Single(await RegisterOkAsync(carer, first.Id, dogId));
        Assert.Equal(HttpStatusCode.NoContent, (await CancelRegistrationAsync(family.CoOwner.Client, first.Id, byCarer.Id)).StatusCode);
        var push = Assert.Single(await SentPushesAsync());
        Assert.Equal((family.Carer.Id, "registration_cancelled_by_owner"), (push.UserId, push.Data["type"]));

        // A carer cancels only their own: not an owner's, although they see it among their dog's registrations.
        var second = await CreateWalkAsync(organizer);
        var byCoOwner = Assert.Single(await RegisterOkAsync(family.CoOwner.Client, second.Id, dogId));
        Assert.Equal([byCoOwner.Id], (await GetWalkAsync(carer, second.Id)).MyDogsRegistrations.Select(r => r.Id));
        await AssertProblemAsync(await CancelRegistrationAsync(carer, second.Id, byCoOwner.Id), HttpStatusCode.Forbidden, "registration.forbidden");
        Assert.Equal(HttpStatusCode.NoContent, (await CancelRegistrationAsync(family.Primary.Client, second.Id, byCoOwner.Id)).StatusCode);
        var own = Assert.Single(await RegisterOkAsync(carer, second.Id, dogId));
        Assert.Equal(HttpStatusCode.NoContent, (await CancelRegistrationAsync(carer, second.Id, own.Id)).StatusCode);

        // Removing the carer does not touch the registrations they made; they can still cancel them.
        var third = await CreateWalkAsync(organizer);
        var kept = Assert.Single(await RegisterOkAsync(carer, third.Id, dogId));
        Assert.Equal(HttpStatusCode.NoContent, (await RemoveMemberAsync(family.Primary.Client, dogId, family.Carer.Id)).StatusCode);
        var stored = await WithDbAsync(db => db.Registrations.AsNoTracking().SingleAsync(r => r.Id == kept.Id, Ct));
        Assert.Equal((RegistrationStatus.Accepted, BroughtAs.RegularCarer), (stored.Status, stored.BroughtAs));
        await AssertProblemAsync(await RegisterAsync(carer, first.Id, dogId), HttpStatusCode.NotFound, "dog.not_found");
        Assert.Equal(HttpStatusCode.NoContent, (await CancelRegistrationAsync(carer, third.Id, kept.Id)).StatusCode);
    }
}
