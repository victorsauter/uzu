using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Reflection;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Dogs;

/// <summary>
/// The rights matrix of a dog (V2 spec §4.9, ADR 0050), checked cell by cell against <see cref="DogAccess"/>, the single
/// decision point, for each of the three levels and for an unlinked person.
/// </summary>
public sealed class DogRightsMatrixTests(ApiFixture fixture) : SharedDogTestBase(fixture)
{
    /// <summary>The matrix of the specification, as validated by the project owner: one row per action.</summary>
    private static readonly (string Row, bool Primary, bool CoOwner, bool Carer)[] Specification =
    [
        (nameof(DogAccess.CanEdit), true, true, false),
        (nameof(DogAccess.CanRegisterAsync), true, true, true),
        (nameof(DogAccess.CanTagAsync), true, true, true),
        (nameof(DogAccess.CanCreateCareRequest), true, true, false),
        (nameof(DogAccess.CanManageCarers), true, true, false),
        (nameof(DogAccess.CanInviteOwner), true, false, false),
        (nameof(DogAccess.CanRemoveOwner), true, false, false),
        (nameof(DogAccess.CanDelete), true, false, false),
        (nameof(DogAccess.CanHandOverPrimary), true, false, false),
    ];

    /// <summary>How each row is asked of <see cref="DogAccess"/> for one human of the dog.</summary>
    private static readonly Dictionary<string, Func<UzuDbContext, Dog, Guid, Task<bool>>> Rows = new()
    {
        [nameof(DogAccess.CanEdit)] = (_, dog, user) => Task.FromResult(DogAccess.CanEdit(DogAccess.LinkOf(dog, user))),
        [nameof(DogAccess.CanRegisterAsync)] = (db, dog, user) => DogAccess.CanRegisterAsync(db, dog.Id, user, DateTimeOffset.UtcNow.AddDays(1), Ct),
        [nameof(DogAccess.CanTagAsync)] = (db, dog, user) => DogAccess.CanTagAsync(db, dog.Id, user, DateTimeOffset.UtcNow, Ct),
        [nameof(DogAccess.CanCreateCareRequest)] = (_, dog, user) => Task.FromResult(DogAccess.CanCreateCareRequest(DogAccess.LinkOf(dog, user))),
        [nameof(DogAccess.CanManageCarers)] = (_, dog, user) => Task.FromResult(DogAccess.CanManageCarers(DogAccess.LinkOf(dog, user))),
        [nameof(DogAccess.CanInviteOwner)] = (_, dog, user) => Task.FromResult(DogAccess.CanInviteOwner(DogAccess.LinkOf(dog, user))),
        [nameof(DogAccess.CanRemoveOwner)] = (_, dog, user) => Task.FromResult(DogAccess.CanRemoveOwner(DogAccess.LinkOf(dog, user))),
        [nameof(DogAccess.CanDelete)] = (_, dog, user) => Task.FromResult(DogAccess.CanDelete(DogAccess.LinkOf(dog, user))),
        [nameof(DogAccess.CanHandOverPrimary)] = (_, dog, user) => Task.FromResult(DogAccess.CanHandOverPrimary(DogAccess.LinkOf(dog, user))),
    };

    [Fact]
    public async Task Matrix_matches_specification()
    {
        // Every row of DogAccess is in the table, and nothing else: a new right cannot slip in untested. Removing a
        // tag is a souvenir rule (V2 spec §4.7), not a row of the matrix.
        var rows = typeof(DogAccess).GetMethods(BindingFlags.Public | BindingFlags.Static)
            .Select(m => m.Name)
            .Where(n => n.StartsWith("Can", StringComparison.Ordinal) && n != nameof(DogAccess.CanRemoveTagAsync))
            .ToHashSet();
        Assert.Equal(rows.Order(), Specification.Select(r => r.Row).Order());

        var family = await FamilyAsync();
        var (stranger, strangerSession) = await SignedInAsync("stranger", "Stranger");
        var levels = new (string Level, Guid UserId, Func<(string Row, bool Primary, bool CoOwner, bool Carer), bool> Expected)[]
        {
            ("primary owner", family.Primary.Id, r => r.Primary),
            ("co-owner", family.CoOwner.Id, r => r.CoOwner),
            ("regular carer", family.Carer.Id, r => r.Carer),
            ("unlinked person", strangerSession.User.Id, _ => false),
        };

        var actual = new List<string>();
        var expected = new List<string>();
        await WithDbAsync(async db =>
        {
            var dog = await db.Dogs.AsNoTracking().Include(d => d.Members).SingleAsync(d => d.Id == family.Dog.Id, Ct);
            foreach (var row in Specification)
            {
                foreach (var (level, userId, expectedOf) in levels)
                {
                    expected.Add($"{row.Row} / {level}: {expectedOf(row)}");
                    actual.Add($"{row.Row} / {level}: {await Rows[row.Row](db, dog, userId)}");
                }
            }
        });

        Assert.Equal(expected, actual);
        Assert.Equal(
            [DogMyRole.PrimaryOwner, DogMyRole.CoOwner, DogMyRole.Carer, null],
            [
                (await GetDogAsync(family.Primary.Client, family.Dog.Id)).MyRole,
                (await GetDogAsync(family.CoOwner.Client, family.Dog.Id)).MyRole,
                (await GetDogAsync(family.Carer.Client, family.Dog.Id)).MyRole,
                (await GetDogAsync(stranger, family.Dog.Id)).MyRole,
            ]);
    }

    [Fact]
    public async Task Unlinked_person_is_refused()
    {
        var family = await FamilyAsync();
        var dogId = family.Dog.Id;
        var (stranger, strangerSession) = await SignedInAsync("stranger", "Stranger");
        var invitation = await InviteOkAsync(family.Primary.Client, dogId, "Carer");

        foreach (var response in await ReservedActionsAsync(stranger, dogId, invitation.Id, family.Carer.Id, family.CoOwner.Id))
        {
            await AssertProblemAsync(response, HttpStatusCode.Forbidden, "dog.forbidden");
        }

        // An unknown dog is not found.
        foreach (var response in await ReservedActionsAsync(stranger, Guid.NewGuid(), invitation.Id, family.Carer.Id, family.CoOwner.Id))
        {
            await AssertProblemAsync(response, HttpStatusCode.NotFound, "dog.not_found");
        }

        // A dog all of whose humans are hidden from the person is not found either (V2 spec §4.4).
        foreach (var human in new[] { family.Primary, family.CoOwner, family.Carer })
        {
            Assert.True((await human.Client.PostAsJsonAsync("/api/v1/blocks", new { userId = strangerSession.User.Id }, Ct)).IsSuccessStatusCode);
        }

        foreach (var response in await ReservedActionsAsync(stranger, dogId, invitation.Id, family.Carer.Id, family.CoOwner.Id))
        {
            await AssertProblemAsync(response, HttpStatusCode.NotFound, "dog.not_found");
        }

        Assert.Equal(3, (await GetDogAsync(family.Primary.Client, dogId)).Members.Count);
    }

    /// <summary>Every endpoint of a reserved action on the dog (V2 spec §4.9), as <paramref name="client"/>.</summary>
    private static async Task<List<HttpResponseMessage>> ReservedActionsAsync(HttpClient client, Guid dogId, Guid invitationId, Guid carerId, Guid coOwnerId)
    {
        var photo = new ByteArrayContent(TestImages.Jpeg());
        photo.Headers.ContentType = new MediaTypeHeaderValue("image/jpeg");
        return
        [
            await client.PatchAsJsonAsync($"/api/v1/dogs/{dogId}", new { name = "Mine" }, Ct),
            await client.PutAsync($"/api/v1/dogs/{dogId}/photo", new MultipartFormDataContent { { photo, "file", "photo.jpg" } }, Ct),
            await client.DeleteAsync($"/api/v1/dogs/{dogId}/photo", Ct),
            await InviteAsync(client, dogId, "Carer"),
            await InviteAsync(client, dogId, "Owner"),
            await client.GetAsync($"/api/v1/dogs/{dogId}/invitations", Ct),
            await client.DeleteAsync($"/api/v1/dogs/{dogId}/invitations/{invitationId}", Ct),
            await RemoveMemberAsync(client, dogId, carerId),
            await RemoveMemberAsync(client, dogId, coOwnerId),
            await HandOverAsync(client, dogId, coOwnerId),
            await DeleteDogAsync(client, dogId),
            await LeaveAsync(client, dogId),
        ];
    }
}
