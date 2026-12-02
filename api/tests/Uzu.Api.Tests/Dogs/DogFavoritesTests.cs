using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;

namespace Uzu.Api.Tests.Dogs;

/// <summary>V2 spec §4.9: the « Il adore » fields and the legal category of a dog (<c>PATCH /dogs/{id}</c>, <c>GET /dogs/{id}</c>).</summary>
public sealed class DogFavoritesTests(ApiFixture fixture) : SharedDogTestBase(fixture)
{
    private static Task<HttpResponseMessage> PatchAsync(HttpClient client, Guid dogId, object body) =>
        client.PatchAsJsonAsync($"/api/v1/dogs/{dogId}", body, Ct);

    [Fact]
    public async Task A_new_dog_has_no_favorites_and_no_legal_category()
    {
        var (client, _, dog) = await DogOwnerAsync("alice");

        foreach (var read in new[] { dog, await GetDogAsync(client, dog.Id), Assert.Single(await MyDogsAsync(client)) })
        {
            Assert.Null(read.FavoriteToy);
            Assert.Null(read.FavoriteTreat);
            Assert.Null(read.FavoriteTerrain);
            Assert.Equal(DogLegalCategory.None, read.LegalCategory);
        }
    }

    [Fact]
    public async Task Favorites_and_category_are_saved_and_read_by_everyone()
    {
        var (owner, _, dog) = await DogOwnerAsync("alice");
        var (other, _) = await SignedInAsync("bob", "Bob");

        var response = await PatchAsync(owner, dog.Id, new { favoriteToy = "  Balle verte ", favoriteTreat = "Fromage", favoriteTerrain = "Forêt", legalCategory = "Category2" });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var updated = (await response.Content.ReadFromJsonAsync<DogResponse>(Json, Ct))!;
        Assert.Equal(("Balle verte", "Fromage", "Forêt", DogLegalCategory.Category2), (updated.FavoriteToy, updated.FavoriteTreat, updated.FavoriteTerrain, updated.LegalCategory));
        var read = await GetDogAsync(other, dog.Id);
        Assert.Equal(("Balle verte", "Fromage", "Forêt", DogLegalCategory.Category2), (read.FavoriteToy, read.FavoriteTreat, read.FavoriteTerrain, read.LegalCategory));
    }

    [Fact]
    public async Task Omitted_fields_are_kept_and_null_or_blank_clears_a_favorite()
    {
        var (owner, _, dog) = await DogOwnerAsync("alice");
        await PatchAsync(owner, dog.Id, new { favoriteToy = "Balle", favoriteTreat = "Fromage", favoriteTerrain = "Forêt", legalCategory = "Category1" });

        // Another field alone changes nothing else.
        Assert.Equal(HttpStatusCode.OK, (await PatchAsync(owner, dog.Id, new { description = "Gentil" })).StatusCode);
        var kept = await GetDogAsync(owner, dog.Id);
        Assert.Equal(("Balle", "Fromage", "Forêt", DogLegalCategory.Category1), (kept.FavoriteToy, kept.FavoriteTreat, kept.FavoriteTerrain, kept.LegalCategory));

        // Null or blank clears a favorite; a null category leaves the category unchanged.
        Assert.Equal(HttpStatusCode.OK, (await PatchAsync(owner, dog.Id, new { favoriteToy = (string?)null, favoriteTreat = "   ", legalCategory = (string?)null })).StatusCode);
        var cleared = await GetDogAsync(owner, dog.Id);
        Assert.Equal((null, null, "Forêt", DogLegalCategory.Category1), (cleared.FavoriteToy, cleared.FavoriteTreat, cleared.FavoriteTerrain, cleared.LegalCategory));

        // The category goes back to None explicitly.
        await PatchAsync(owner, dog.Id, new { legalCategory = "None" });
        Assert.Equal(DogLegalCategory.None, (await GetDogAsync(owner, dog.Id)).LegalCategory);
    }

    [Fact]
    public async Task Favorites_are_bounded()
    {
        var (owner, _, dog) = await DogOwnerAsync("alice");
        await PatchAsync(owner, dog.Id, new { favoriteToy = "Balle" });

        // 60 characters are accepted, 61 are not, field by field, and nothing is saved when one field is too long.
        var sixty = new string('x', 60);
        var tooLong = new string('x', 61);
        Assert.Equal(HttpStatusCode.OK, (await PatchAsync(owner, dog.Id, new { favoriteTreat = sixty })).StatusCode);
        await AssertValidationProblemAsync(await PatchAsync(owner, dog.Id, new { favoriteToy = tooLong }), "favoriteToy");
        await AssertValidationProblemAsync(await PatchAsync(owner, dog.Id, new { favoriteTreat = tooLong }), "favoriteTreat");
        await AssertValidationProblemAsync(await PatchAsync(owner, dog.Id, new { favoriteTerrain = tooLong }), "favoriteTerrain");
        await AssertValidationProblemAsync(await PatchAsync(owner, dog.Id, new { favoriteToy = tooLong, favoriteTreat = tooLong, favoriteTerrain = tooLong }), "favoriteToy", "favoriteTreat", "favoriteTerrain");

        var stored = await GetDogAsync(owner, dog.Id);
        Assert.Equal(("Balle", sixty, null), (stored.FavoriteToy, stored.FavoriteTreat, stored.FavoriteTerrain));
    }

    [Fact]
    public async Task Only_owner_sets_category()
    {
        var (owner, _, coOwner, _, dog) = await CoupleAsync();
        var (stranger, _) = await SignedInAsync("stranger", "Stranger");

        // Each owner (primary or co-owner today: every owner has the same rights) sets the category.
        Assert.Equal(HttpStatusCode.OK, (await PatchAsync(owner, dog.Id, new { legalCategory = "Category1" })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await PatchAsync(coOwner, dog.Id, new { legalCategory = "Category2" })).StatusCode);
        Assert.Equal(DogLegalCategory.Category2, (await GetDogAsync(owner, dog.Id)).LegalCategory);

        // A human with no right on the dog gets 403 dog.forbidden (a carer will get the same answer once task 49 adds carers).
        await AssertProblemAsync(await PatchAsync(stranger, dog.Id, new { legalCategory = "None" }), HttpStatusCode.Forbidden, "dog.forbidden");
        await AssertProblemAsync(await PatchAsync(stranger, dog.Id, new { favoriteToy = "Os" }), HttpStatusCode.Forbidden, "dog.forbidden");
        var stored = await GetDogAsync(owner, dog.Id);
        Assert.Equal((DogLegalCategory.Category2, null), (stored.LegalCategory, stored.FavoriteToy));

        // Unknown category value, unknown dog.
        await AssertValidationProblemAsync(await PatchAsync(owner, dog.Id, new { legalCategory = "Category3" }), "legalCategory");
        await AssertProblemAsync(await PatchAsync(owner, Guid.NewGuid(), new { legalCategory = "None" }), HttpStatusCode.NotFound, "dog.not_found");
    }

    [Fact]
    public async Task Migration_adds_and_removes_dog_favorites()
    {
        const string BeforeDogFavorites = "20261202000714_AddRichProfiles";
        var database = $"migration_{Guid.NewGuid():N}";
        await using (var connection = new NpgsqlConnection(Fixture.ConnectionString))
        {
            await connection.OpenAsync(Ct);
            await using var create = new NpgsqlCommand($"CREATE DATABASE {database}", connection);
            await create.ExecuteNonQueryAsync(Ct);
        }

        var connectionString = new NpgsqlConnectionStringBuilder(Fixture.ConnectionString) { Database = database, Pooling = false }.ConnectionString;
        var options = new DbContextOptionsBuilder<UzuDbContext>()
            .UseNpgsql(connectionString, npgsql => npgsql.UseNetTopologySuite())
            .UseSnakeCaseNamingConvention()
            .Options;
        await using var db = new UzuDbContext(options, TimeProvider.System);
        var migrator = db.GetService<IMigrator>();

        // Existing dogs get no favorites and the category None.
        await migrator.MigrateAsync(BeforeDogFavorites, Ct);
        var owner = Guid.NewGuid();
        var dogId = Guid.NewGuid();
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO users (id, provider, provider_subject, display_name, bio, status, created_at, show_last_active)
            VALUES ({owner}, 'Dev', 'old', 'Old', '', 'Active', now(), true);
            INSERT INTO dogs (id, name, size, sociability, reactivity, leash_habit, description, created_at)
            VALUES ({dogId}, 'Rex', 'Medium', 'Easygoing', 'None', 'OnLeash', '', now());
            INSERT INTO dog_members (dog_id, user_id, role, created_at) VALUES ({dogId}, {owner}, 'Owner', now());
            """,
            Ct);
        await migrator.MigrateAsync(cancellationToken: Ct);
        var dog = await db.Dogs.AsNoTracking().SingleAsync(Ct);
        Assert.Equal((null, null, null, DogLegalCategory.None), (dog.FavoriteToy, dog.FavoriteTreat, dog.FavoriteTerrain, dog.LegalCategory));

        // Rolling back drops the four columns and keeps the dog.
        await migrator.MigrateAsync(BeforeDogFavorites, Ct);
        Assert.Equal(0, await db.Database
            .SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM information_schema.columns WHERE table_name = 'dogs' AND column_name IN ('favorite_toy', 'favorite_treat', 'favorite_terrain', 'legal_category')")
            .SingleAsync(Ct));
        Assert.Equal(1, await db.Database.SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM dogs").SingleAsync(Ct));

        await db.Database.EnsureDeletedAsync(Ct);
    }
}
