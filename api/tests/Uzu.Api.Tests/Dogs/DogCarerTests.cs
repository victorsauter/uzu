using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Users;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Dogs;

/// <summary>The regular carer of a dog (V2 spec §4.9, ADR 0050): what they may not do, how owners manage them, their own cap.</summary>
public sealed class DogCarerTests(ApiFixture fixture) : SharedDogTestBase(fixture)
{
    private static MultipartFormDataContent PhotoContent()
    {
        var file = new ByteArrayContent(TestImages.Jpeg());
        file.Headers.ContentType = new MediaTypeHeaderValue("image/jpeg");
        return new MultipartFormDataContent { { file, "file", "photo.jpg" } };
    }

    [Fact]
    public async Task Carer_cannot_edit_dog()
    {
        var family = await FamilyAsync();
        var carer = family.Carer.Client;
        var dogId = family.Dog.Id;
        Assert.Equal(HttpStatusCode.OK, (await family.Primary.Client.PutAsync($"/api/v1/dogs/{dogId}/photo", PhotoContent(), Ct)).StatusCode);

        await AssertProblemAsync(await carer.PatchAsJsonAsync($"/api/v1/dogs/{dogId}", new { name = "Mine" }, Ct), HttpStatusCode.Forbidden, "dog.forbidden");
        await AssertProblemAsync(await carer.PatchAsJsonAsync($"/api/v1/dogs/{dogId}", new { favoriteToy = "Balle" }, Ct), HttpStatusCode.Forbidden, "dog.forbidden");
        await AssertProblemAsync(await carer.PatchAsJsonAsync($"/api/v1/dogs/{dogId}", new { legalCategory = "Category2" }, Ct), HttpStatusCode.Forbidden, "dog.forbidden");
        await AssertProblemAsync(await carer.PutAsync($"/api/v1/dogs/{dogId}/photo", PhotoContent(), Ct), HttpStatusCode.Forbidden, "dog.forbidden");
        await AssertProblemAsync(await carer.DeleteAsync($"/api/v1/dogs/{dogId}/photo", Ct), HttpStatusCode.Forbidden, "dog.forbidden");

        var dog = await GetDogAsync(family.Primary.Client, dogId);
        Assert.Equal((family.Dog.Name, (string?)null, DogLegalCategory.None), (dog.Name, dog.FavoriteToy, dog.LegalCategory));
        Assert.NotNull(dog.PhotoUrl);

        // The co-owner edits the page, the legal category included.
        var edited = await family.CoOwner.Client.PatchAsJsonAsync($"/api/v1/dogs/{dogId}", new { favoriteToy = "Balle", legalCategory = "Category2" }, Ct);
        Assert.Equal(HttpStatusCode.OK, edited.StatusCode);
        Assert.Equal(DogLegalCategory.Category2, (await edited.Content.ReadFromJsonAsync<DogResponse>(Json, Ct))!.LegalCategory);
    }

    [Fact]
    public async Task Carer_cannot_create_care_request()
    {
        // The care request endpoints arrive with task 50 (which answers 403 care.forbidden, not dog.forbidden); the row of
        // the matrix they will ask is checked here.
        var family = await FamilyAsync();

        var rights = await WithDbAsync(async db =>
        {
            var dog = await db.Dogs.AsNoTracking().Include(d => d.Members).SingleAsync(d => d.Id == family.Dog.Id, Ct);
            return new[] { family.Primary.Id, family.CoOwner.Id, family.Carer.Id, Guid.NewGuid() }
                .Select(id => DogAccess.CanCreateCareRequest(DogAccess.LinkOf(dog, id)))
                .ToList();
        });

        Assert.Equal([true, true, false, false], rights);
    }

    [Fact]
    public async Task Carer_cannot_manage_carers()
    {
        var family = await FamilyAsync();
        var dogId = family.Dog.Id;
        var (other, otherSession) = await SignedInAsync("other", "Other");
        await AddCarerAsync(family.Primary.Client, dogId, other);
        var invitation = await InviteOkAsync(family.Primary.Client, dogId, "Carer");
        var carer = family.Carer.Client;

        await AssertProblemAsync(await InviteAsync(carer, dogId, "Carer"), HttpStatusCode.Forbidden, "dog.forbidden");
        await AssertProblemAsync(await carer.GetAsync($"/api/v1/dogs/{dogId}/invitations", Ct), HttpStatusCode.Forbidden, "dog.forbidden");
        await AssertProblemAsync(await carer.DeleteAsync($"/api/v1/dogs/{dogId}/invitations/{invitation.Id}", Ct), HttpStatusCode.Forbidden, "dog.forbidden");
        await AssertProblemAsync(await RemoveMemberAsync(carer, dogId, otherSession.User.Id), HttpStatusCode.Forbidden, "dog.forbidden");

        Assert.Equal(4, (await GetDogAsync(family.Primary.Client, dogId)).Members.Count);
        Assert.Equal(1, await WithDbAsync(db => db.DogInvitations.CountAsync(i => i.RevokedAt == null && i.UsedAt == null, Ct)));
    }

    [Fact]
    public async Task Carer_cannot_do_owner_only_actions()
    {
        var family = await FamilyAsync();
        var dogId = family.Dog.Id;
        var ownerInvitation = await InviteOkAsync(family.Primary.Client, dogId);
        var carer = family.Carer.Client;

        await AssertProblemAsync(await InviteAsync(carer, dogId, "Owner"), HttpStatusCode.Forbidden, "dog.forbidden");
        await AssertProblemAsync(await carer.DeleteAsync($"/api/v1/dogs/{dogId}/invitations/{ownerInvitation.Id}", Ct), HttpStatusCode.Forbidden, "dog.forbidden");
        await AssertProblemAsync(await RemoveMemberAsync(carer, dogId, family.CoOwner.Id), HttpStatusCode.Forbidden, "dog.forbidden");
        await AssertProblemAsync(await DeleteDogAsync(carer, dogId), HttpStatusCode.Forbidden, "dog.forbidden");
        await AssertProblemAsync(await HandOverAsync(carer, dogId, family.CoOwner.Id), HttpStatusCode.Forbidden, "dog.forbidden");

        var dog = await GetDogAsync(family.Primary.Client, dogId);
        Assert.Equal(3, dog.Members.Count);
        Assert.Equal(family.Primary.Id, Assert.Single(dog.Members, m => m.IsPrimary).User.Id);
    }

    [Fact]
    public async Task Owners_manage_carers()
    {
        var family = await FamilyAsync();
        var dogId = family.Dog.Id;
        var primary = family.Primary.Client;
        var coOwner = family.CoOwner.Client;

        // Both owners invite a carer, and remove one.
        var (anna, annaSession) = await SignedInAsync("anna", "Anna");
        var shared = await ShareAsync(coOwner, dogId, anna, "Carer");
        Assert.Equal((DogMemberRole.Carer, false), shared.Members.Where(m => m.User.Id == annaSession.User.Id).Select(m => (m.Role, m.IsPrimary)).Single());
        Assert.Equal(DogMyRole.Carer, shared.MyRole);
        Assert.Equal(HttpStatusCode.NoContent, (await RemoveMemberAsync(coOwner, dogId, annaSession.User.Id)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await RemoveMemberAsync(primary, dogId, family.Carer.Id)).StatusCode);
        Assert.Equal([family.Primary.Id, family.CoOwner.Id], (await GetDogAsync(primary, dogId)).Members.Select(m => m.User.Id));
        Assert.Empty(await MyDogsAsync(family.Carer.Client));

        // Invitations: the primary owner sees and revokes all of them; a co-owner lists and revokes carer ones only.
        var ownerInvitation = await InviteOkAsync(primary, dogId);
        var carerByPrimary = await InviteOkAsync(primary, dogId, "Carer");
        var carerByCoOwner = await InviteOkAsync(coOwner, dogId, "Carer");
        var all = (await primary.GetFromJsonAsync<List<DogInvitationResponse>>($"/api/v1/dogs/{dogId}/invitations", Json, Ct))!;
        Assert.Equal([ownerInvitation.Id, carerByPrimary.Id, carerByCoOwner.Id], all.Select(i => i.Id));
        var carerOnly = (await coOwner.GetFromJsonAsync<List<DogInvitationResponse>>($"/api/v1/dogs/{dogId}/invitations", Json, Ct))!;
        Assert.Equal([carerByPrimary.Id, carerByCoOwner.Id], carerOnly.Select(i => i.Id));
        Assert.All(carerOnly, i => Assert.Equal(DogMemberRole.Carer, i.Role));

        await AssertProblemAsync(await coOwner.DeleteAsync($"/api/v1/dogs/{dogId}/invitations/{ownerInvitation.Id}", Ct), HttpStatusCode.Forbidden, "dog.not_primary_owner");
        Assert.Equal(HttpStatusCode.NoContent, (await coOwner.DeleteAsync($"/api/v1/dogs/{dogId}/invitations/{carerByPrimary.Id}", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await primary.DeleteAsync($"/api/v1/dogs/{dogId}/invitations/{carerByCoOwner.Id}", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await primary.DeleteAsync($"/api/v1/dogs/{dogId}/invitations/{ownerInvitation.Id}", Ct)).StatusCode);
        Assert.Empty((await primary.GetFromJsonAsync<List<DogInvitationResponse>>($"/api/v1/dogs/{dogId}/invitations", Json, Ct))!);
    }

    [Fact]
    public async Task Remove_unlinked_member_is_not_found()
    {
        var family = await FamilyAsync();
        var (stranger, strangerSession) = await SignedInAsync("stranger", "Stranger");

        await AssertProblemAsync(await RemoveMemberAsync(family.Primary.Client, family.Dog.Id, strangerSession.User.Id), HttpStatusCode.NotFound, "dog.member_not_found");
        await AssertProblemAsync(await RemoveMemberAsync(family.CoOwner.Client, family.Dog.Id, Guid.NewGuid()), HttpStatusCode.NotFound, "dog.member_not_found");
        await AssertProblemAsync(await RemoveMemberAsync(family.Primary.Client, Guid.NewGuid(), family.Carer.Id), HttpStatusCode.NotFound, "dog.not_found");
        Assert.Equal(3, (await GetDogAsync(stranger, family.Dog.Id)).Members.Count);
    }

    [Fact]
    public async Task Self_removal()
    {
        var family = await FamilyAsync();
        var dogId = family.Dog.Id;
        var (organizer, _) = await SignedInAsync("organizer", "Organizer");
        var walk = await CreateWalkAsync(organizer);
        var byCarer = Assert.Single(await RegisterOkAsync(family.Carer.Client, walk.Id, dogId));

        // The carer leaves at any time; the registration they made stays theirs (V2 spec §4.9).
        Assert.Equal(HttpStatusCode.NoContent, (await LeaveAsync(family.Carer.Client, dogId)).StatusCode);
        Assert.Empty(await MyDogsAsync(family.Carer.Client));
        Assert.Equal(family.Carer.Id, (await GetWalkAsync(organizer, walk.Id)).Participants.Single(p => p.RegistrationId == byCarer.Id).Owner.Id);

        // So does the co-owner; the primary owner stays alone, still primary.
        Assert.Equal(HttpStatusCode.NoContent, (await LeaveAsync(family.CoOwner.Client, dogId)).StatusCode);
        var dog = await GetDogAsync(family.Primary.Client, dogId);
        Assert.Equal((family.Primary.Id, true), (Assert.Single(dog.Members).User.Id, dog.Members[0].IsPrimary));
        await AssertProblemAsync(await LeaveAsync(family.CoOwner.Client, dogId), HttpStatusCode.Forbidden, "dog.forbidden");
    }

    [Fact]
    public async Task Carer_links_have_own_limit()
    {
        var (thomas, thomasSession) = await SignedInAsync("thomas", "Thomas");
        var thomasId = thomasSession.User.Id;

        // Twenty dogs of his own: carer links do not count towards them.
        for (var i = 0; i < Dog.MaxPerOwner; i++)
        {
            await CreateDogAsync(thomas, ValidDog($"Mine {i}"));
        }

        // Thirty-one dogs, spread over two owners (each below their own cap of twenty).
        var (first, _) = await SignedInAsync("first", "First");
        var (second, _) = await SignedInAsync("second", "Second");
        var dogs = new List<(HttpClient Owner, DogResponse Dog)>();
        for (var i = 0; i <= Dog.MaxCarerLinksPerUser; i++)
        {
            var owner = i < Dog.MaxPerOwner ? first : second;
            dogs.Add((owner, await CreateDogAsync(owner, ValidDog($"Pension {i}"))));
        }

        for (var i = 0; i < Dog.MaxCarerLinksPerUser; i++)
        {
            await AddCarerAsync(dogs[i].Owner, dogs[i].Dog.Id, thomas);
        }

        var (owner31, dog31) = dogs[^1];

        var last = await InviteOkAsync(owner31, dog31.Id, "Carer");
        await AssertProblemAsync(await AcceptInvitationAsync(thomas, last.Token), HttpStatusCode.Conflict, "dog.carer_limit_reached");
        Assert.Equal(
            (Dog.MaxPerOwner, Dog.MaxCarerLinksPerUser),
            await WithDbAsync(async db => (
                await db.DogMembers.CountAsync(m => m.UserId == thomasId && m.Role == DogMemberRole.Owner, Ct),
                await db.DogMembers.CountAsync(m => m.UserId == thomasId && m.Role == DogMemberRole.Carer, Ct))));

        // An owner invitation is still refused by the cap of twenty dogs, not by the carer cap.
        var coOwnerInvitation = await InviteOkAsync(owner31, dog31.Id);
        await AssertProblemAsync(await AcceptInvitationAsync(thomas, coOwnerInvitation.Token), HttpStatusCode.Conflict, "dog.limit_reached");
    }

    [Fact]
    public async Task My_dogs_include_carer_links()
    {
        var family = await FamilyAsync();
        var mine = await CreateDogOfSizeAsync(family.Carer.Client, "Pistache", "Small");

        var carerDogs = await MyDogsAsync(family.Carer.Client);

        Assert.Equal([(family.Dog.Id, DogMyRole.Carer), (mine.Id, DogMyRole.PrimaryOwner)], carerDogs.Select(d => (d.Id, d.MyRole!.Value)));
        Assert.Equal(DogMyRole.PrimaryOwner, Assert.Single(await MyDogsAsync(family.Primary.Client)).MyRole);
        Assert.Equal(DogMyRole.CoOwner, Assert.Single(await MyDogsAsync(family.CoOwner.Client)).MyRole);
        Assert.Equal(
            [(family.Primary.Id, DogMemberRole.Owner, true), (family.CoOwner.Id, DogMemberRole.Owner, false), (family.Carer.Id, DogMemberRole.Carer, false)],
            carerDogs[0].Members.Select(m => (m.User.Id, m.Role, m.IsPrimary)));

        // The public profile keeps listing the dogs a person owns, not those they look after (ADR 0050).
        var profile = (await family.Primary.Client.GetFromJsonAsync<PublicUserResponse>($"/api/v1/users/{family.Carer.Id}", Json, Ct))!;
        Assert.Equal([mine.Id], profile.Dogs.Select(d => d.Id));
        var coOwnerProfile = (await family.Carer.Client.GetFromJsonAsync<PublicUserResponse>($"/api/v1/users/{family.CoOwner.Id}", Json, Ct))!;
        Assert.Equal((family.Dog.Id, DogMyRole.Carer), (Assert.Single(coOwnerProfile.Dogs).Id, coOwnerProfile.Dogs[0].MyRole!.Value));
    }
}
