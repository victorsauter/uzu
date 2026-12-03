using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Care;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Tests.Friends;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using CareEntity = Uzu.Api.Features.Care.Care;

namespace Uzu.Api.Tests.Care;

/// <summary>People, dogs, areas and care requests for the care tests (V2 spec §4.11).</summary>
public abstract class CareTestBase(ApiFixture fixture) : FriendTestBase(fixture)
{
    /// <summary>Midnight UTC ten days from now: the dates built from it fall on a single Paris day for the hours used below.</summary>
    protected static readonly DateTimeOffset Day = new(DateTime.UtcNow.Date.AddDays(10), TimeSpan.Zero);

    /// <summary>A walk of two hours, 10:00 to 12:00 UTC (11:00 or 12:00 in Paris).</summary>
    protected static readonly DateTimeOffset WalkStart = Day.AddHours(10);

    protected static readonly DateTimeOffset WalkEnd = Day.AddHours(12);

    /// <summary>Seppois-le-Haut and a village about 4 km away, and Mulhouse, about 25 km away.</summary>
    protected const double SeppoisLatitude = 47.5339;
    protected const double SeppoisLongitude = 7.1844;
    protected const double NearLatitude = 47.5600;
    protected const double NearLongitude = 7.2200;
    protected const double FarLatitude = 47.7508;
    protected const double FarLongitude = 7.3359;

    protected sealed record Owner(Person Person, DogResponse Dog)
    {
        public HttpClient Client => Person.Client;

        public Guid Id => Person.Id;
    }

    /// <summary>A person with one dog of their own, whose area is Seppois-le-Haut unless <paramref name="withArea"/> is false.</summary>
    protected async Task<Owner> OwnerAsync(string name, bool withArea = true)
    {
        var person = await PersonAsync(name);
        var dog = await CreateDogAsync(person.Client, ValidDog($"Dog of {name}"));
        if (withArea)
        {
            await SetAreaAsync(person, SeppoisLatitude, SeppoisLongitude);
        }

        return new Owner(person, dog);
    }

    protected static async Task SetAreaAsync(Person person, double latitude, double longitude, string label = "Seppois-le-Haut")
    {
        var response = await person.Client.PutAsJsonAsync("/api/v1/me/home-area", new { latitude, longitude, label }, Ct);
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
    }

    /// <summary><paramref name="owner"/> (primary or co-owner of the dog) invites <paramref name="invitee"/> with <paramref name="role"/>, who accepts.</summary>
    protected static async Task ShareDogAsync(HttpClient owner, Guid dogId, Person invitee, string role = "Owner")
    {
        var invitation = await owner.PostAsJsonAsync($"/api/v1/dogs/{dogId}/invitations", new { role }, Ct);
        Assert.True(invitation.StatusCode == HttpStatusCode.Created, await invitation.Content.ReadAsStringAsync(Ct));
        var token = (await invitation.Content.ReadFromJsonAsync<CreatedDogInvitationResponse>(Json, Ct))!.Token;
        var accepted = await invitee.Client.PostAsync($"/api/v1/dog-invitations/{token}/accept", null, Ct);
        Assert.True(accepted.StatusCode == HttpStatusCode.OK, await accepted.Content.ReadAsStringAsync(Ct));
    }

    /// <summary>A create-request body: a published two-hour walk for <paramref name="dogIds"/>; <paramref name="overrides"/> replaces or adds properties.</summary>
    protected static Dictionary<string, object?> RequestBody(IEnumerable<Guid> dogIds, params (string Name, object? Value)[] overrides)
    {
        var body = new Dictionary<string, object?>
        {
            ["kind"] = "OneOffWalk",
            ["place"] = "OwnerHome",
            ["startsAt"] = WalkStart,
            ["endsAt"] = WalkEnd,
            ["dogIds"] = dogIds.ToArray(),
            ["repeatWeekly"] = false,
            ["note"] = "Oslo tire un peu en laisse.",
            ["isPublished"] = true,
        };
        foreach (var (name, value) in overrides)
        {
            body[name] = value;
        }

        return body;
    }

    protected static Task<HttpResponseMessage> CreateRequestAsync(HttpClient client, Dictionary<string, object?> body) =>
        client.PostAsJsonAsync("/api/v1/care-requests", body, Ct);

    protected static async Task<CareRequestResponse> CreateRequestOkAsync(HttpClient client, Dictionary<string, object?> body)
    {
        var response = await CreateRequestAsync(client, body);
        Assert.True(response.StatusCode == HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        return (await response.Content.ReadFromJsonAsync<CareRequestResponse>(Json, Ct))!;
    }

    /// <summary>A published walk request of <paramref name="owner"/> for their dog, optionally targeted.</summary>
    protected static Task<CareRequestResponse> PublishedRequestAsync(Owner owner, Guid? targetUserId = null, bool published = true) =>
        CreateRequestOkAsync(owner.Client, RequestBody([owner.Dog.Id], ("targetUserId", targetUserId), ("isPublished", published)));

    protected static Task<HttpResponseMessage> GetRequestAsync(HttpClient client, Guid id) =>
        client.GetAsync($"/api/v1/care-requests/{id}", Ct);

    protected static async Task<CareRequestResponse> GetRequestOkAsync(HttpClient client, Guid id) =>
        await OkAsync<CareRequestResponse>(await GetRequestAsync(client, id));

    protected static Task<HttpResponseMessage> ApplyAsync(HttpClient client, Guid requestId, string? message = null) =>
        client.PostAsJsonAsync($"/api/v1/care-requests/{requestId}/applications", new { message }, Ct);

    protected static async Task<CareApplicationResponse> ApplyOkAsync(HttpClient client, Guid requestId, string? message = null)
    {
        var response = await ApplyAsync(client, requestId, message);
        Assert.True(response.StatusCode == HttpStatusCode.Created, await response.Content.ReadAsStringAsync(Ct));
        return (await response.Content.ReadFromJsonAsync<CareApplicationResponse>(Json, Ct))!;
    }

    protected static Task<HttpResponseMessage> AcceptApplicationAsync(HttpClient client, Guid requestId, Guid applicationId) =>
        client.PostAsync($"/api/v1/care-requests/{requestId}/applications/{applicationId}/accept", null, Ct);

    protected static Task<HttpResponseMessage> DeclineApplicationAsync(HttpClient client, Guid requestId, Guid applicationId) =>
        client.PostAsync($"/api/v1/care-requests/{requestId}/applications/{applicationId}/decline", null, Ct);

    protected static Task<HttpResponseMessage> WithdrawAsync(HttpClient client, Guid requestId, Guid applicationId) =>
        client.DeleteAsync($"/api/v1/care-requests/{requestId}/applications/{applicationId}", Ct);

    protected static Task<HttpResponseMessage> CandidatesAsync(HttpClient client, Guid requestId) =>
        client.GetAsync($"/api/v1/care-requests/{requestId}/applications", Ct);

    protected static async Task<List<CandidateResponse>> CandidatesOkAsync(HttpClient client, Guid requestId) =>
        await OkAsync<List<CandidateResponse>>(await CandidatesAsync(client, requestId));

    protected static Task<HttpResponseMessage> CancelRequestAsync(HttpClient client, Guid requestId) =>
        client.PostAsync($"/api/v1/care-requests/{requestId}/cancel", null, Ct);

    protected static Task<HttpResponseMessage> PatchRequestAsync(HttpClient client, Guid requestId, object body) =>
        client.PatchAsJsonAsync($"/api/v1/care-requests/{requestId}", body, Ct);

    protected static async Task<List<CareRequestSummaryResponse>> SearchAsync(HttpClient client, string query = "") =>
        await OkAsync<List<CareRequestSummaryResponse>>(await client.GetAsync(
            $"/api/v1/care-requests?lat={SeppoisLatitude}&lng={SeppoisLongitude}{query}", Ct));

    protected static async Task<List<CareRequestResponse>> MyRequestsAsync(HttpClient client, string role, string when = "Upcoming") =>
        await OkAsync<List<CareRequestResponse>>(await client.GetAsync($"/api/v1/me/care-requests?role={role}&when={when}", Ct));

    /// <summary>A published request of <paramref name="owner"/> that <paramref name="carer"/> applied to and the owner accepted.</summary>
    protected static async Task<(CareRequestResponse Request, CareApplicationResponse Application)> ConfirmedRequestAsync(Owner owner, Person carer)
    {
        var request = await PublishedRequestAsync(owner);
        var application = await ApplyOkAsync(carer.Client, request.Id);
        var accepted = await AcceptApplicationAsync(owner.Client, request.Id, application.Id);
        Assert.True(accepted.StatusCode == HttpStatusCode.OK, await accepted.Content.ReadAsStringAsync(Ct));
        return (request, application);
    }

    /// <summary>The cares of a request, oldest occurrence first, read from the database.</summary>
    protected Task<List<CareEntity>> CaresOfAsync(Guid requestId) =>
        WithDbAsync(db => db.Cares.AsNoTracking().Where(c => c.CareRequestId == requestId).OrderBy(c => c.StartsAt).ToListAsync(Ct));

    /// <summary>The only care of a request.</summary>
    protected async Task<CareEntity> CareOfAsync(Guid requestId) => Assert.Single(await CaresOfAsync(requestId));

    protected Task<CareRequestStatus> RequestStatusAsync(Guid requestId) =>
        WithDbAsync(db => db.CareRequests.Where(r => r.Id == requestId).Select(r => r.Status).SingleAsync(Ct));

    /// <summary>Moves a care (and its request, so that they agree) in the database, e.g. into the past to simulate a care that has started.</summary>
    protected async Task MoveCareAsync(Guid careId, DateTimeOffset startsAt, DateTimeOffset endsAt)
    {
        await WithDbAsync(db => db.Cares.Where(c => c.Id == careId)
            .ExecuteUpdateAsync(s => s.SetProperty(c => c.StartsAt, startsAt).SetProperty(c => c.EndsAt, endsAt), Ct));
        await WithDbAsync(db => db.CareRequests.Where(r => r.Cares.Any(c => c.Id == careId))
            .ExecuteUpdateAsync(s => s.SetProperty(r => r.StartsAt, startsAt).SetProperty(r => r.EndsAt, endsAt), Ct));
    }

    protected Task SetCareStatusAsync(Guid careId, CareStatus status) =>
        WithDbAsync(db => db.Cares.Where(c => c.Id == careId).ExecuteUpdateAsync(s => s.SetProperty(c => c.Status, status), Ct));

    /// <summary>Runs one step of the care job, in a fresh scope (a new instance, as after a restart), as if the time were <paramref name="now"/>.</summary>
    protected async Task<int> RunCareJobAsync(DateTimeOffset now, Func<CareJob, CancellationToken, Task<int>>? step = null)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var job = ActivatorUtilities.CreateInstance<CareJob>(scope.ServiceProvider, new FakeTimeProvider(now));
        return await (step ?? ((j, ct) => j.RunAsync(ct)))(job, Ct);
    }

    protected static Task<HttpResponseMessage> GetCareAsync(HttpClient client, Guid careId) =>
        client.GetAsync($"/api/v1/cares/{careId}", Ct);

    protected static async Task<CareResponse> GetCareOkAsync(HttpClient client, Guid careId) =>
        await OkAsync<CareResponse>(await GetCareAsync(client, careId));

    protected static Task<HttpResponseMessage> CancelCareAsync(HttpClient client, Guid careId, string? reason = null) =>
        client.PostAsJsonAsync($"/api/v1/cares/{careId}/cancel", new { reason }, Ct);

    protected static Task<HttpResponseMessage> StopSeriesAsync(HttpClient client, Guid requestId) =>
        client.PostAsync($"/api/v1/care-requests/{requestId}/stop-series", null, Ct);

    protected static async Task<List<CareResponse>> MyCaresAsync(HttpClient client, string role, string when = "Upcoming") =>
        await OkAsync<List<CareResponse>>(await client.GetAsync($"/api/v1/me/cares?role={role}&when={when}", Ct));

    /// <summary>A walk organised by <paramref name="organizer"/> that starts at <paramref name="startsAt"/>.</summary>
    protected static async Task<Guid> WalkStartingAtAsync(Person organizer, DateTimeOffset startsAt) =>
        (await CreateWalkAsync(organizer.Client, ("startsAt", startsAt), ("maxDogs", 10))).Id;

    protected Task<List<Uzu.Api.Features.Walks.Registration>> RegistrationsOfAsync(Guid walkId) =>
        WithDbAsync(db => db.Registrations.AsNoTracking().Where(r => r.WalkId == walkId).ToListAsync(Ct));

    /// <summary>Turns one notification preference off (all others on).</summary>
    protected static async Task PreferencesAsync(HttpClient client, bool reminders = true, bool care = true)
    {
        var response = await client.PutAsJsonAsync(
            "/api/v1/me/notification-preferences",
            new { registrations = true, walkChanges = true, messages = true, reminders, social = true, care },
            Ct);
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
    }
}
