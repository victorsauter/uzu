using System.Net;
using Uzu.Api.Features.Care;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Care;

/// <summary>
/// V2 spec §4.11, ADR 0053 point 5: accepting locks the request (single winner), in the lock order account, care request,
/// dogs, walks, so that it never deadlocks with a dog or account change (a deadlock would surface as a 500).
/// </summary>
public sealed class CareAcceptConcurrencyTests(ApiFixture fixture) : CareTestBase(fixture)
{
    private const int Rounds = 6;

    private static async Task<HttpResponseMessage[]> RaceAsync(params Func<Task<HttpResponseMessage>>[] sends)
    {
        using var start = new SemaphoreSlim(0);
        var requests = sends.Select(send => Task.Run(async () => { await start.WaitAsync(Ct); return await send(); }, Ct)).ToList();
        start.Release(requests.Count);
        return await Task.WhenAll(requests);
    }

    private static async Task AssertNeverFailsAsync(HttpResponseMessage response)
    {
        var body = await response.Content.ReadAsStringAsync(Ct);
        Assert.True((int)response.StatusCode < 500, $"{(int)response.StatusCode}: {body}");
    }

    [Fact]
    public async Task Single_winner()
    {
        for (var round = 0; round < Rounds; round++)
        {
            // The target accepts their invitation while the creator accepts a candidate.
            var victor = await OwnerAsync($"r{round}Victor");
            var (bob, lea) = (await PersonAsync($"r{round}Bob"), await PersonAsync($"r{round}Lea"));
            var request = await PublishedRequestAsync(victor, bob.Id);
            var invitation = (await GetRequestOkAsync(bob.Client, request.Id)).MyApplication!;
            var application = await ApplyOkAsync(lea.Client, request.Id);

            var responses = await RaceAsync(
                () => AcceptApplicationAsync(bob.Client, request.Id, invitation.Id),
                () => AcceptApplicationAsync(victor.Client, request.Id, application.Id));

            Assert.Single(responses, r => r.StatusCode == HttpStatusCode.OK);
            await AssertProblemAsync(responses.Single(r => r.StatusCode != HttpStatusCode.OK), HttpStatusCode.Conflict, "care.not_open");
            var (cares, accepted) = await WithDbAsync(async db => (
                await db.Cares.CountAsync(c => c.CareRequestId == request.Id, Ct),
                await db.CareApplications.CountAsync(a => a.CareRequestId == request.Id && a.Status == CareApplicationStatus.Accepted, Ct)));
            Assert.Equal((1, 1), (cares, accepted));
        }
    }

    [Fact]
    public async Task No_deadlock_with_dog_or_account_changes()
    {
        var (admin, _) = await AdminAsync();
        for (var round = 0; round < Rounds * 2; round++)
        {
            var victor = await OwnerAsync($"r{round}Victor");
            var lea = await PersonAsync($"r{round}Lea");
            var request = await PublishedRequestAsync(victor);
            var application = await ApplyOkAsync(lea.Client, request.Id);

            // The acceptance races, in turn: deleting the dog, deleting the creator's account, suspending the carer,
            // deleting the carer's account.
            Func<Task<HttpResponseMessage>> other = (round % 4) switch
            {
                0 => () => victor.Client.DeleteAsync($"/api/v1/dogs/{victor.Dog.Id}", Ct),
                1 => () => victor.Client.DeleteAsync("/api/v1/me", Ct),
                2 => () => admin.PostAsync($"/api/v1/admin/users/{lea.Id}/suspend", null, Ct),
                _ => () => lea.Client.DeleteAsync("/api/v1/me", Ct),
            };
            var responses = await RaceAsync(() => AcceptApplicationAsync(victor.Client, request.Id, application.Id), other);
            foreach (var response in responses)
            {
                await AssertNeverFailsAsync(response);
            }

            Assert.True(responses[1].IsSuccessStatusCode, await responses[1].Content.ReadAsStringAsync(Ct));

            // Whatever the order, no care is left scheduled with a suspended or deleted carer, nor for a deleted creator.
            if (round % 4 != 0)
            {
                Assert.Equal(0, await WithDbAsync(db => db.Cares.CountAsync(c => c.CareRequestId == request.Id && c.Status == CareStatus.Scheduled, Ct)));
            }
        }
    }

    [Fact]
    public async Task One_off_carer_registration_racing_their_suspension()
    {
        var (admin, _) = await AdminAsync();
        for (var round = 0; round < 10; round++)
        {
            // Bob looks after Alice's dog and registers it for his own walk during the care while an administrator suspends
            // him: the suspension cancels his care and his walk, the registration takes the care before the walk.
            var alice = await OwnerAsync($"r{round}Alice");
            var bob = await PersonAsync($"r{round}Bob");
            var (request, _) = await ConfirmedRequestAsync(alice, bob);
            var walk = await WalkStartingAtAsync(bob, WalkStart.AddMinutes(30));

            var responses = await RaceAsync(
                () => bob.Client.PostAsync($"/api/v1/walks/{walk}/registrations", System.Net.Http.Json.JsonContent.Create(new { dogIds = new[] { alice.Dog.Id } }), Ct),
                () => admin.PostAsync($"/api/v1/admin/users/{bob.Id}/suspend", null, Ct));
            foreach (var response in responses)
            {
                await AssertNeverFailsAsync(response);
            }

            // Consistent whatever the order: the care is cancelled and no registration of the dog by Bob is still active.
            Assert.Equal(HttpStatusCode.OK, responses[1].StatusCode);
            Assert.Equal(CareStatus.Cancelled, (await CareOfAsync(request.Id)).Status);
            Assert.DoesNotContain(await RegistrationsOfAsync(walk), r => r.Status is Uzu.Api.Features.Walks.RegistrationStatus.Pending or Uzu.Api.Features.Walks.RegistrationStatus.Accepted);
        }
    }
}
