using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Users;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Users;

/// <summary>V2 spec §3.2, §4.2, §4.5, §4.16, ADR 0053, 0054: the « Je peux garder des chiens » block.</summary>
public sealed class CarerProfileTests(ApiFixture fixture) : ApiTestBase(fixture)
{
    private static Dictionary<string, object?> Available(params (string Name, object? Value)[] overrides)
    {
        var body = new Dictionary<string, object?>
        {
            ["isAvailable"] = true,
            ["showOnMap"] = false,
            ["careKinds"] = new[] { "OvernightCare", "OneOffWalk" },
            ["places"] = new[] { "OwnerHome", "CarerHome" },
            ["acceptedSizes"] = new[] { "Large", "Small" },
            ["housing"] = "House",
            ["hasEnclosedGarden"] = true,
            ["otherAnimals"] = "  Un chat  ",
            ["usualDays"] = new[] { "Sunday", "Saturday", "Monday" },
            ["note"] = "  Disponible le week-end.  ",
        };
        foreach (var (name, value) in overrides)
        {
            body[name] = value;
        }

        return body;
    }

    private static Task<HttpResponseMessage> PutAsync(HttpClient client, object body) =>
        client.PutAsJsonAsync("/api/v1/me/carer-profile", body, Ct);

    private static async Task<CarerProfileResponse> PutOkAsync(HttpClient client, object body)
    {
        var response = await PutAsync(client, body);
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
        return (await response.Content.ReadFromJsonAsync<CarerProfileResponse>(Json, Ct))!;
    }

    private static async Task<CarerProfileResponse> GetAsync(HttpClient client) =>
        (await client.GetFromJsonAsync<CarerProfileResponse>("/api/v1/me/carer-profile", Json, Ct))!;

    private static async Task<JsonElement> PublicCarerProfileAsync(HttpClient viewer, Guid userId) =>
        (await ReadJsonAsync(await viewer.GetAsync($"/api/v1/users/{userId}", Ct))).GetProperty("carerProfile");

    private static async Task SetAreaAsync(HttpClient client)
    {
        var response = await client.PutAsJsonAsync("/api/v1/me/home-area", new { latitude = 47.53, longitude = 7.18, label = "Seppois-le-Haut" }, Ct);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    private Task<int> StoredProfilesAsync(Guid userId) => WithDbAsync(db => db.CarerProfiles.CountAsync(p => p.UserId == userId, Ct));

    [Fact]
    public async Task Show_on_map_requires_home_area()
    {
        var (client, session) = await SignedInAsync();

        await AssertProblemAsync(await PutAsync(client, Available(("showOnMap", true))), HttpStatusCode.Conflict, "carer.home_area_required");
        Assert.Equal(0, await StoredProfilesAsync(session.User.Id));

        // An existing profile is not changed either.
        await PutOkAsync(client, Available());
        await AssertProblemAsync(await PutAsync(client, Available(("showOnMap", true), ("note", "Changé"))), HttpStatusCode.Conflict, "carer.home_area_required");
        Assert.Equal("Disponible le week-end.", (await GetAsync(client)).Note);

        await SetAreaAsync(client);
        Assert.True((await PutOkAsync(client, Available(("showOnMap", true)))).ShowOnMap);
        Assert.True((await GetAsync(client)).ShowOnMap);
    }

    [Fact]
    public async Task Clearing_area_turns_off_show_on_map()
    {
        var (client, session) = await SignedInAsync();
        await SetAreaAsync(client);
        var before = await PutOkAsync(client, Available(("showOnMap", true)));

        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync("/api/v1/me/home-area", Ct)).StatusCode);

        // Only showOnMap changes; the rest of the profile, still available, stays.
        var after = await GetAsync(client);
        Assert.False(after.ShowOnMap);
        Assert.True(after.IsAvailable);
        Assert.Equal((before.Note, before.Housing, before.UpdatedAt), (after.Note, after.Housing, after.UpdatedAt));
        Assert.Equal(before.CareKinds, after.CareKinds);
        Assert.Equal(before.UsualDays, after.UsualDays);
        var stored = await WithDbAsync(db => db.CarerProfiles.AsNoTracking().SingleAsync(p => p.UserId == session.User.Id, Ct));
        Assert.False(stored.ShowOnMap);
        Assert.True(stored.IsAvailable);

        // Turning it on again needs a new area.
        await AssertProblemAsync(await PutAsync(client, Available(("showOnMap", true))), HttpStatusCode.Conflict, "carer.home_area_required");
    }

    [Fact]
    public async Task Available_requires_sizes_and_kinds()
    {
        var (client, session) = await SignedInAsync();

        await AssertValidationProblemAsync(await PutAsync(client, Available(("careKinds", Array.Empty<string>()))), "careKinds");
        await AssertValidationProblemAsync(await PutAsync(client, Available(("acceptedSizes", null))), "acceptedSizes");
        await AssertValidationProblemAsync(await PutAsync(client, new { isAvailable = true }), "careKinds", "acceptedSizes");
        Assert.Equal(0, await StoredProfilesAsync(session.User.Id));

        // Validation comes before the area check.
        await AssertValidationProblemAsync(await PutAsync(client, new { isAvailable = true, showOnMap = true }), "careKinds", "acceptedSizes");

        // Other bounds of the specification.
        await AssertValidationProblemAsync(await PutAsync(client, Available(("usualDays", new[] { "Monday", "Monday" }))), "usualDays");
        await AssertValidationProblemAsync(await PutAsync(client, Available(("otherAnimals", new string('a', 201)))), "otherAnimals");
        await AssertValidationProblemAsync(await PutAsync(client, Available(("note", new string('a', 501)))), "note");
        Assert.Equal(HttpStatusCode.BadRequest, (await PutAsync(client, Available(("usualDays", new[] { "Lundi" })))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await PutAsync(client, Available(("housing", "Castle")))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await PutAsync(client, Available(("isAvailable", null)))).StatusCode);

        // Not available: nothing is required.
        var unavailable = await PutOkAsync(client, new { isAvailable = false });
        Assert.False(unavailable.IsAvailable);
        Assert.Empty(unavailable.CareKinds);
        Assert.Empty(unavailable.AcceptedSizes);
        Assert.NotNull(unavailable.UpdatedAt);
        Assert.Equal(200, (await PutOkAsync(client, Available(("otherAnimals", new string('a', 200)), ("note", new string('b', 500))))).OtherAnimals.Length);
    }

    [Fact]
    public async Task Empty_profile_and_public_visibility()
    {
        var (client, session) = await SignedInAsync("carer", "Carer");
        var (viewer, _) = await SignedInAsync("viewer", "Viewer");

        // No profile: an empty one, no error; nothing on the public profile.
        var empty = await ReadJsonAsync(await client.GetAsync("/api/v1/me/carer-profile", Ct));
        Assert.Equal(
            ["isAvailable", "showOnMap", "careKinds", "places", "acceptedSizes", "housing", "hasEnclosedGarden", "otherAnimals", "usualDays", "note", "updatedAt"],
            empty.EnumerateObject().Select(p => p.Name));
        Assert.False(empty.GetProperty("isAvailable").GetBoolean());
        Assert.Equal(JsonValueKind.Null, empty.GetProperty("updatedAt").ValueKind);
        Assert.Equal(0, empty.GetProperty("careKinds").GetArrayLength());
        Assert.Equal(JsonValueKind.Null, (await PublicCarerProfileAsync(viewer, session.User.Id)).ValueKind);

        // Available: shown, lists in a stable order, days by name from Monday, texts trimmed.
        var saved = await PutOkAsync(client, Available());
        Assert.Equal([CareKind.OneOffWalk, CareKind.OvernightCare], saved.CareKinds);
        Assert.Equal([CarePlace.CarerHome, CarePlace.OwnerHome], saved.Places);
        Assert.Equal([DogSize.Small, DogSize.Large], saved.AcceptedSizes);
        Assert.Equal([DayOfWeek.Monday, DayOfWeek.Saturday, DayOfWeek.Sunday], saved.UsualDays);
        Assert.Equal((Housing.House, true, "Un chat", "Disponible le week-end."), (saved.Housing, saved.HasEnclosedGarden, saved.OtherAnimals, saved.Note));
        var shown = await PublicCarerProfileAsync(viewer, session.User.Id);
        Assert.Equal(["Monday", "Saturday", "Sunday"], shown.GetProperty("usualDays").EnumerateArray().Select(d => d.GetString()));
        Assert.Equal(empty.EnumerateObject().Select(p => p.Name), shown.EnumerateObject().Select(p => p.Name));
        var mine = await GetAsync(client);
        Assert.Equal(saved.UpdatedAt, mine.UpdatedAt);
        Assert.Equal(saved.UsualDays, mine.UsualDays);

        // PUT replaces everything: omitted fields are emptied.
        var replaced = await PutOkAsync(client, new { isAvailable = true, careKinds = new[] { "DayCare" }, acceptedSizes = new[] { "Medium" } });
        Assert.Equal((Housing?)null, replaced.Housing);
        Assert.Equal(("", "", false), (replaced.Note, replaced.OtherAnimals, replaced.HasEnclosedGarden));
        Assert.Empty(replaced.Places);
        Assert.Empty(replaced.UsualDays);

        // Not available: kept for its owner, absent from the public profile.
        await PutOkAsync(client, Available(("isAvailable", false)));
        Assert.Equal(JsonValueKind.Null, (await PublicCarerProfileAsync(viewer, session.User.Id)).ValueKind);
        Assert.Equal("Disponible le week-end.", (await GetAsync(client)).Note);

        // Deleted: empty again; deleting twice is fine.
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync("/api/v1/me/carer-profile", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync("/api/v1/me/carer-profile", Ct)).StatusCode);
        Assert.Equal(0, await StoredProfilesAsync(session.User.Id));
        Assert.False((await GetAsync(client)).IsAvailable);
        Assert.Null((await GetAsync(client)).UpdatedAt);
    }

    [Fact]
    public async Task Account_deletion_removes_carer_profile()
    {
        var (client, session) = await SignedInAsync();
        var userId = session.User.Id;
        await SetAreaAsync(client);
        await PutOkAsync(client, Available(("showOnMap", true)));
        await client.PatchAsJsonAsync("/api/v1/me", new { interestTags = new[] { "Hiking" }, showLastActive = false }, Ct);
        Assert.NotNull(await WithDbAsync(db => db.Users.Where(u => u.Id == userId).Select(u => u.LastActiveOn).SingleAsync(Ct)));

        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync("/api/v1/me", Ct)).StatusCode);

        Assert.Equal(0, await WithDbAsync(db => db.CarerProfiles.CountAsync(Ct)));
        Assert.Equal(0, await WithDbAsync(db => db.Users.CountAsync(u => u.Id == userId, Ct)));
        var (viewer, _) = await SignedInAsync("viewer", "Viewer");
        await AssertProblemAsync(await viewer.GetAsync($"/api/v1/users/{userId}", Ct), HttpStatusCode.NotFound, "user.not_found");
    }

    [Fact]
    public async Task Suspension_hides_carer_profile()
    {
        var (admin, _) = await AdminAsync();
        var (client, session) = await SignedInAsync("carer", "Carer");
        var userId = session.User.Id;
        await SetAreaAsync(client);
        await PutOkAsync(client, Available(("showOnMap", true)));
        await client.PatchAsJsonAsync("/api/v1/me", new { interestTags = new[] { "Hiking", "Nature" } }, Ct);
        var (viewer, _) = await SignedInAsync("viewer", "Viewer");

        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsync($"/api/v1/admin/users/{userId}/suspend", null, Ct)).StatusCode);

        // The profile stays visible as in V1, with its V1-like fields; the carer profile is left out.
        var profile = await viewer.GetFromJsonAsync<PublicUserResponse>($"/api/v1/users/{userId}", Json, Ct);
        Assert.Equal(("Carer", "Seppois-le-Haut"), (profile!.DisplayName, profile.HomeAreaLabel));
        Assert.Equal([InterestTag.Hiking, InterestTag.Nature], profile.InterestTags);
        Assert.Null(profile.CarerProfile);

        // Kept untouched, readable by its owner, not writable.
        var stored = await WithDbAsync(db => db.CarerProfiles.AsNoTracking().SingleAsync(p => p.UserId == userId, Ct));
        Assert.True(stored.IsAvailable && stored.ShowOnMap);
        Assert.True((await GetAsync(client)).IsAvailable);
        await AssertProblemAsync(await PutAsync(client, Available()), HttpStatusCode.Forbidden, "account.suspended");
        await AssertProblemAsync(await client.DeleteAsync("/api/v1/me/carer-profile", Ct), HttpStatusCode.Forbidden, "account.suspended");

        // Back on reinstatement.
        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsync($"/api/v1/admin/users/{userId}/unsuspend", null, Ct)).StatusCode);
        Assert.True((await viewer.GetFromJsonAsync<PublicUserResponse>($"/api/v1/users/{userId}", Json, Ct))!.CarerProfile!.ShowOnMap);
    }
}
