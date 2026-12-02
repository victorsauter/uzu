using System.Net;
using Uzu.Api.Features.Photos;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Souvenirs;

/// <summary>V2 spec §4.7, §4.9: who tags a dog in a souvenir (<c>DogAccess.CanTagAsync</c>) and who removes a tag.</summary>
public sealed class SouvenirTagTests(ApiFixture fixture) : SouvenirTestBase(fixture)
{
    [Fact]
    public async Task Can_tag_only_allowed_dogs()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var oslo = await DogOfAsync(alice, "Oslo");
        var bobsDog = await DogOfAsync(bob, "Rex");
        var shared = await DogOfAsync(bob, "Nala");
        await ShareDogAsync(bob, shared, alice);
        var draft = await DraftsAsync(alice, 1);

        // Someone else's dog: 403, nothing published, the draft stays a draft.
        await AssertProblemAsync(await PublishAsync(alice, new { photoIds = draft, dogIds = new[] { oslo, bobsDog } }), HttpStatusCode.Forbidden, "dog.forbidden");
        await AssertProblemAsync(await PublishAsync(alice, new { photoIds = draft, dogIds = new[] { Guid.NewGuid() } }), HttpStatusCode.NotFound, "dog.not_found");
        await AssertValidationProblemAsync(
            await PublishAsync(alice, new { photoIds = draft, dogIds = Enumerable.Range(0, 11).Select(_ => Guid.NewGuid()) }), "dogIds");
        await AssertValidationProblemAsync(await PublishAsync(alice, new { photoIds = draft, dogIds = new[] { oslo, oslo } }), "dogIds");
        Assert.Equal(0, await WithDbAsync(db => db.Souvenirs.CountAsync(Ct)));
        Assert.Equal(draft, await WithDbAsync(db => db.Photos.Drafts().Select(p => p.Id).ToListAsync(Ct)));

        // Her own dog and a dog she co-owns.
        var souvenir = await PublishOkAsync(alice, new { photoIds = draft, dogIds = new[] { shared, oslo } });
        Assert.Equal(["Nala", "Oslo"], souvenir.Dogs.Select(d => d.Name).Order());
        Assert.All(await WithDbAsync(db => db.SouvenirDogs.ToListAsync(Ct)), tag => Assert.Equal(alice.Id, tag.TaggedById));

        // Ten dogs are fine.
        var many = new List<Guid>();
        for (var i = 0; i < 10; i++)
        {
            many.Add(await DogOfAsync(bob, $"Chien {i}"));
        }

        Assert.Equal(10, (await SouvenirAsync(bob, dogIds: [.. many])).Dogs.Count);
    }

    [Fact]
    public async Task Owner_can_untag_dog()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var carol = await PersonAsync("Carol");
        var shared = await DogOfAsync(alice, "Oslo");
        await ShareDogAsync(alice, shared, bob);
        var hers = await DogOfAsync(alice, "Ulysse");
        var souvenir = await SouvenirAsync(alice, dogIds: [shared, hers]);

        // Neither the author nor an owner of the dog: 403.
        await AssertProblemAsync(await UntagAsync(carol, souvenir.Id, shared), HttpStatusCode.Forbidden, "souvenir.forbidden");
        await AssertProblemAsync(await UntagAsync(bob, souvenir.Id, hers), HttpStatusCode.Forbidden, "souvenir.forbidden");

        // An owner of the tagged dog removes its tag; the author removes any tag.
        Assert.Equal(HttpStatusCode.NoContent, (await UntagAsync(bob, souvenir.Id, shared)).StatusCode);
        Assert.Equal(["Ulysse"], (await GetOkAsync(alice, souvenir.Id)).Dogs.Select(d => d.Name));
        Assert.Empty(await DogSouvenirIdsAsync(bob, shared));
        Assert.Equal(HttpStatusCode.NoContent, (await UntagAsync(alice, souvenir.Id, hers)).StatusCode);
        Assert.Empty((await GetOkAsync(alice, souvenir.Id)).Dogs);

        // A dog that is not tagged, or an unknown souvenir.
        await AssertProblemAsync(await UntagAsync(alice, souvenir.Id, hers), HttpStatusCode.NotFound, "dog.not_found");
        await AssertProblemAsync(await UntagAsync(alice, Guid.NewGuid(), hers), HttpStatusCode.NotFound, "souvenir.not_found");
    }
}
