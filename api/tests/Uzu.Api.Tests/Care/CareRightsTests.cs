using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Care;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Walks;
using Uzu.Api.Tests.Infrastructure;
using Uzu.Api.Tests.Photos;

namespace Uzu.Api.Tests.Care;

/// <summary>
/// The temporary rights of a one-off carer (V2 spec §4.9, §4.10, §4.11, ADR 0053): registering the request's dogs for a
/// walk that starts during a <c>Scheduled</c> care, tagging them during the care and 24 h after; nothing else.
/// </summary>
public sealed class CareRightsTests(ApiFixture fixture) : CareTestBase(fixture)
{
    [Fact]
    public async Task Registration_window()
    {
        var alice = await OwnerAsync("Alice");
        var bob = await PersonAsync("Bob");
        var organizer = await PersonAsync("Olga");
        await RegisterDeviceAsync(alice.Client, "alice");
        var (request, _) = await ConfirmedRequestAsync(alice, bob);
        var care = await CareOfAsync(request.Id);
        Assert.Equal((WalkStart, WalkEnd), (care.StartsAt, care.EndsAt));

        // The exact bounds of the care are inside the window, for the API as for DogAccess.
        var atStart = await WalkStartingAtAsync(organizer, WalkStart);
        var atEnd = await WalkStartingAtAsync(organizer, WalkEnd);
        var during = await WalkStartingAtAsync(organizer, WalkStart.AddMinutes(30));
        Assert.Single(await RegisterOkAsync(bob.Client, atStart, alice.Dog.Id));
        Assert.Single(await RegisterOkAsync(bob.Client, atEnd, alice.Dog.Id));
        Assert.Single(await RegisterOkAsync(bob.Client, during, alice.Dog.Id));
        Assert.True(await WithDbAsync(db => DogAccess.CanRegisterAsync(db, alice.Dog.Id, bob.Id, WalkStart, Ct)));
        Assert.True(await WithDbAsync(db => DogAccess.CanRegisterAsync(db, alice.Dog.Id, bob.Id, WalkEnd, Ct)));

        // Brought as one-off carer, shown « En garde », and the owner is told (dog_registered_by_carer).
        var registration = Assert.Single(await RegistrationsOfAsync(during));
        Assert.Equal((BroughtAs.OneOffCarer, bob.Id), (registration.BroughtAs, registration.UserId));
        var participant = Assert.Single((await GetWalkAsync(bob.Client, during)).Participants);
        Assert.Equal(BroughtAs.OneOffCarer, participant.BroughtAs);
        var told = Assert.Single(await PushesOfAsync("dog_registered_by_carer"), p => p.Data["walkId"] == during.ToString());
        Assert.Equal(alice.Id, told.UserId);

        // A walk starting just before or just after the care is refused like an unknown dog (spec §4.10: 404).
        var before = await WalkStartingAtAsync(organizer, WalkStart.AddMinutes(-1));
        var after = await WalkStartingAtAsync(organizer, WalkEnd.AddMinutes(1));
        await AssertProblemAsync(await RegisterAsync(bob.Client, before, alice.Dog.Id), HttpStatusCode.NotFound, "dog.not_found");
        await AssertProblemAsync(await RegisterAsync(bob.Client, after, alice.Dog.Id), HttpStatusCode.NotFound, "dog.not_found");
        Assert.False(await WithDbAsync(db => DogAccess.CanRegisterAsync(db, alice.Dog.Id, bob.Id, WalkStart.AddTicks(-10), Ct)));
        Assert.False(await WithDbAsync(db => DogAccess.CanRegisterAsync(db, alice.Dog.Id, bob.Id, WalkEnd.AddTicks(10), Ct)));

        // Only the request's dogs: another dog of Alice's is not Bob's to register.
        var other = await CreateDogAsync(alice.Client, ValidDog("Nala"));
        await AssertProblemAsync(await RegisterAsync(bob.Client, during, other.Id), HttpStatusCode.NotFound, "dog.not_found");
    }

    [Fact]
    public async Task Tag_window()
    {
        var alice = await OwnerAsync("Alice");
        var bob = await PersonAsync("Bob");
        var (request, _) = await ConfirmedRequestAsync(alice, bob);
        var care = await CareOfAsync(request.Id);

        // The exact bounds: from the start of the care to 24 h after its end.
        Assert.False(await CanTagAsync(alice.Dog.Id, bob.Id, WalkStart.AddTicks(-10)));
        Assert.True(await CanTagAsync(alice.Dog.Id, bob.Id, WalkStart));
        Assert.True(await CanTagAsync(alice.Dog.Id, bob.Id, WalkEnd));
        Assert.True(await CanTagAsync(alice.Dog.Id, bob.Id, WalkEnd.AddHours(24)));
        Assert.False(await CanTagAsync(alice.Dog.Id, bob.Id, WalkEnd.AddHours(24).AddTicks(10)));

        // Through the API (the clock is the real one): before the care, refused.
        await AssertProblemAsync(await PublishTaggingAsync(bob, alice.Dog.Id), HttpStatusCode.Forbidden, "dog.forbidden");

        // During the care: allowed.
        var now = DateTimeOffset.UtcNow;
        await MoveCareAsync(care.Id, now.AddHours(-1), now.AddHours(1));
        Assert.Equal(HttpStatusCode.Created, (await PublishTaggingAsync(bob, alice.Dog.Id)).StatusCode);

        // Completed 23 hours ago: still allowed (the job has set it to Completed).
        await MoveCareAsync(care.Id, now.AddHours(-26), now.AddHours(-23));
        await SetCareStatusAsync(care.Id, CareStatus.Completed);
        Assert.Equal(HttpStatusCode.Created, (await PublishTaggingAsync(bob, alice.Dog.Id)).StatusCode);
    }

    [Fact]
    public async Task No_rights_outside_window()
    {
        var alice = await OwnerAsync("Alice");
        var bob = await PersonAsync("Bob");
        var organizer = await PersonAsync("Olga");
        var (request, _) = await ConfirmedRequestAsync(alice, bob);
        var care = await CareOfAsync(request.Id);
        var during = await WalkStartingAtAsync(organizer, WalkStart.AddMinutes(30));

        // Before acceptance there is no care: a candidate has no right at all.
        var carol = await PersonAsync("Carol");
        var open = await PublishedRequestAsync(await OwnerAsync("Dave"));
        await ApplyOkAsync(carol.Client, open.Id);
        Assert.False(await WithDbAsync(db => DogAccess.CanRegisterAsync(db, open.Dogs[0].Id, carol.Id, WalkStart.AddMinutes(30), Ct)));
        Assert.False(await CanTagAsync(open.Dogs[0].Id, carol.Id, WalkStart.AddMinutes(30)));

        // After the care, through the API: tagging 25 hours after its end is refused.
        var now = DateTimeOffset.UtcNow;
        await MoveCareAsync(care.Id, now.AddHours(-28), now.AddHours(-25));
        await SetCareStatusAsync(care.Id, CareStatus.Completed);
        await AssertProblemAsync(await PublishTaggingAsync(bob, alice.Dog.Id), HttpStatusCode.Forbidden, "dog.forbidden");

        // A completed care no longer registers, even for a walk that would fall inside it.
        Assert.False(await WithDbAsync(db => DogAccess.CanRegisterAsync(db, alice.Dog.Id, bob.Id, now.AddHours(-26), Ct)));

        // A cancelled care gives nothing, during its window or not.
        await MoveCareAsync(care.Id, WalkStart, WalkEnd);
        await SetCareStatusAsync(care.Id, CareStatus.Scheduled);
        await AssertOkStatusAsync(await CancelCareAsync(alice.Client, care.Id));
        await AssertProblemAsync(await RegisterAsync(bob.Client, during, alice.Dog.Id), HttpStatusCode.NotFound, "dog.not_found");
        Assert.False(await CanTagAsync(alice.Dog.Id, bob.Id, WalkStart.AddMinutes(30)));
        Assert.False(await WithDbAsync(db => DogAccess.CanRegisterAsync(db, alice.Dog.Id, bob.Id, WalkStart.AddMinutes(30), Ct)));

        // The one-off carer never gets the dog's other rows: it is not in their dogs, and they cannot edit it.
        var myDogs = await OkAsync<List<DogResponse>>(await bob.Client.GetAsync("/api/v1/me/dogs", Ct));
        Assert.Empty(myDogs);
        var edit = await bob.Client.PatchAsJsonAsync($"/api/v1/dogs/{alice.Dog.Id}", new { name = "Pirate" }, Ct);
        Assert.Equal(HttpStatusCode.Forbidden, edit.StatusCode);
    }

    private Task<bool> CanTagAsync(Guid dogId, Guid userId, DateTimeOffset at) =>
        WithDbAsync(db => DogAccess.CanTagAsync(db, dogId, userId, at, Ct));

    private static async Task<HttpResponseMessage> PublishTaggingAsync(Person who, Guid dogId)
    {
        var draft = await PhotoDraftTests.UploadDraftAsync(who.Client);
        return await who.Client.PostAsJsonAsync("/api/v1/souvenirs", new { photoIds = new[] { draft.Id }, dogIds = new[] { dogId } }, Ct);
    }

    private static async Task AssertOkStatusAsync(HttpResponseMessage response) =>
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
}
