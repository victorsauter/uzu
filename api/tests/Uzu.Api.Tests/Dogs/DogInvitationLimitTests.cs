using System.Net;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Dogs;

/// <summary>Invitations with roles (V2 spec §4.9, ADR 0050): already linked, whatever the role, and the cap of pending invitations.</summary>
public sealed class DogInvitationLimitTests(ApiFixture fixture) : SharedDogTestBase(fixture)
{
    [Fact]
    public async Task Already_member_is_refused()
    {
        var family = await FamilyAsync();
        var dogId = family.Dog.Id;
        var asOwner = await InviteOkAsync(family.Primary.Client, dogId);
        var asCarer = await InviteOkAsync(family.Primary.Client, dogId, "Carer");

        // Every linked human, whatever the role offered: a carer is never promoted in place.
        foreach (var human in new[] { family.Primary, family.CoOwner, family.Carer })
        {
            await AssertProblemAsync(await AcceptInvitationAsync(human.Client, asOwner.Token), HttpStatusCode.Conflict, "dog.already_member");
            await AssertProblemAsync(await AcceptInvitationAsync(human.Client, asCarer.Token), HttpStatusCode.Conflict, "dog.already_member");
        }

        // The V1 order of the checks is kept: an expired invitation answers « expired » first.
        await WithDbAsync(db => db.DogInvitations.Where(i => i.Id == asCarer.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(i => i.ExpiresAt, DateTimeOffset.UtcNow.AddMinutes(-1)), Ct));
        await AssertProblemAsync(await AcceptInvitationAsync(family.Carer.Client, asCarer.Token), HttpStatusCode.Gone, "invitation.expired");

        // To become a co-owner, the carer leaves first, then accepts.
        Assert.Equal(HttpStatusCode.NoContent, (await LeaveAsync(family.Carer.Client, dogId)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await AcceptInvitationAsync(family.Carer.Client, asOwner.Token)).StatusCode);
        Assert.Equal(DogMyRole.CoOwner, (await GetDogAsync(family.Carer.Client, dogId)).MyRole);
    }

    [Fact]
    public async Task Eleventh_pending_invitation_is_refused()
    {
        var (victor, _, camille, _, dog) = await CoupleAsync();
        for (var i = 0; i < DogInvitation.MaxPendingPerDog; i++)
        {
            await InviteOkAsync(i % 2 == 0 ? victor : camille, dog.Id, i % 2 == 0 ? "Owner" : "Carer");
        }

        // All roles combined, whoever invites.
        await AssertProblemAsync(await InviteAsync(victor, dog.Id, "Carer"), HttpStatusCode.Conflict, "invitation.limit_reached");
        await AssertProblemAsync(await InviteAsync(camille, dog.Id, "Carer"), HttpStatusCode.Conflict, "invitation.limit_reached");

        // Used, revoked and expired invitations are no longer pending: room again.
        var pending = await WithDbAsync(db => db.DogInvitations.AsNoTracking().Where(i => i.UsedAt == null).OrderBy(i => i.CreatedAt).Select(i => i.Id).ToListAsync(Ct));
        Assert.Equal(HttpStatusCode.NoContent, (await victor.DeleteAsync($"/api/v1/dogs/{dog.Id}/invitations/{pending[0]}", Ct)).StatusCode);
        await InviteOkAsync(camille, dog.Id, "Carer");
        await WithDbAsync(db => db.DogInvitations.Where(i => i.Id == pending[1])
            .ExecuteUpdateAsync(s => s.SetProperty(i => i.ExpiresAt, DateTimeOffset.UtcNow.AddMinutes(-1)), Ct));
        await InviteOkAsync(victor, dog.Id);
        await AssertProblemAsync(await InviteAsync(victor, dog.Id), HttpStatusCode.Conflict, "invitation.limit_reached");

        // Simultaneous creations cannot pass the cap together (the dog row is locked).
        await WithDbAsync(db => db.DogInvitations.Where(i => i.RevokedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(i => i.RevokedAt, DateTimeOffset.UtcNow), Ct));
        using var start = new SemaphoreSlim(0);
        var requests = Enumerable.Range(0, 15).Select(i => Task.Run(async () =>
        {
            await start.WaitAsync(Ct);
            return await InviteAsync(i % 2 == 0 ? victor : camille, dog.Id, "Carer");
        }, Ct)).ToList();
        start.Release(15);
        var responses = await Task.WhenAll(requests);
        Assert.Equal(DogInvitation.MaxPendingPerDog, responses.Count(r => r.StatusCode == HttpStatusCode.Created));
        foreach (var refused in responses.Where(r => r.StatusCode != HttpStatusCode.Created))
        {
            await AssertProblemAsync(refused, HttpStatusCode.Conflict, "invitation.limit_reached");
        }
    }
}
