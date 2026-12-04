using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Souvenirs;
using Uzu.Api.Features.Users;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;
using Npgsql;

namespace Uzu.Api.Tests.Souvenirs;

/// <summary>V2 spec §4.7, ADR 0051: publishing, editing and deleting souvenirs; their photos (§4.1) and area.</summary>
public sealed class SouvenirTests(ApiFixture fixture) : SouvenirTestBase(fixture)
{
    [Fact]
    public async Task Photo_count_is_bounded()
    {
        var alice = await PersonAsync("Alice");
        var drafts = await DraftsAsync(alice, 7);

        await AssertValidationProblemAsync(await PublishAsync(alice, new { photoIds = Array.Empty<Guid>() }), "photoIds");
        await AssertValidationProblemAsync(await PublishAsync(alice, new { text = "Sans photo" }), "photoIds");
        await AssertValidationProblemAsync(await PublishAsync(alice, new { photoIds = drafts }), "photoIds");
        await AssertValidationProblemAsync(await PublishAsync(alice, new { photoIds = new[] { drafts[0], drafts[0] } }), "photoIds");
        await AssertValidationProblemAsync(
            await PublishAsync(alice, new { photoIds = drafts.Take(1), text = new string('a', Souvenir.TextMaxLength + 1) }), "text");
        Assert.Equal(0, await WithDbAsync(db => db.Souvenirs.CountAsync(Ct)));
        Assert.Equal(7, await WithDbAsync(db => db.Photos.Drafts().CountAsync(Ct)));

        // Six photos are accepted; each takes its position from its order in photoIds.
        var six = drafts.Take(6).Reverse().ToList();
        var souvenir = await PublishOkAsync(alice, new { photoIds = six, text = "  Six photos  " });
        Assert.Equal(six, souvenir.Photos.Select(p => p.Id));
        Assert.Equal("Six photos", souvenir.Text);
        Assert.Equal(six, await WithDbAsync(db => db.Photos.Where(p => p.SouvenirId == souvenir.Id).OrderBy(p => p.Position).Select(p => p.Id).ToListAsync(Ct)));
        Assert.Equal([0, 1, 2, 3, 4, 5], await WithDbAsync(db => db.Photos.Where(p => p.SouvenirId == souvenir.Id).OrderBy(p => p.Position).Select(p => p.Position).ToListAsync(Ct)));

        // A souvenir without text is fine.
        var bare = await PublishOkAsync(alice, new { photoIds = new[] { drafts[6] } });
        Assert.Equal("", bare.Text);
    }

    [Fact]
    public async Task Photos_must_be_own_drafts()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var mine = await DraftAsync(alice);
        var bobs = await DraftAsync(bob);

        // Someone else's draft, an unknown id, or a mix: 404, and nothing is attached.
        await AssertProblemAsync(await PublishAsync(alice, new { photoIds = new[] { bobs.Id } }), HttpStatusCode.NotFound, "photo.not_found");
        await AssertProblemAsync(await PublishAsync(alice, new { photoIds = new[] { Guid.NewGuid() } }), HttpStatusCode.NotFound, "photo.not_found");
        await AssertProblemAsync(await PublishAsync(alice, new { photoIds = new[] { mine.Id, bobs.Id } }), HttpStatusCode.NotFound, "photo.not_found");
        Assert.Equal(2, await WithDbAsync(db => db.Photos.Drafts().CountAsync(Ct)));

        // A photo already attached is no longer a draft.
        await PublishOkAsync(alice, new { photoIds = new[] { mine.Id } });
        await AssertProblemAsync(await PublishAsync(alice, new { photoIds = new[] { mine.Id } }), HttpStatusCode.NotFound, "photo.not_found");
        Assert.Equal(1, await WithDbAsync(db => db.Souvenirs.CountAsync(Ct)));
    }

    [Fact]
    public async Task Attached_photo_is_no_longer_a_draft()
    {
        var alice = await PersonAsync("Alice");
        var attached = await DraftAsync(alice);
        var stale = await DraftAsync(alice);
        await PublishOkAsync(alice, new { photoIds = new[] { attached.Id } });

        // Deleting it as a draft: 404, like someone else's photo.
        await AssertProblemAsync(await alice.Client.DeleteAsync($"/api/v1/photos/{attached.Id}", Ct), HttpStatusCode.NotFound, "photo.not_found");

        // It no longer counts towards the drafts, and the purge leaves it alone while it deletes the stale draft.
        Assert.Equal([stale.Id], await WithDbAsync(db => db.Photos.Drafts().Select(p => p.Id).ToListAsync(Ct)));
        await using (var scope = Factory.Services.CreateAsyncScope())
        {
            var job = ActivatorUtilities.CreateInstance<DraftPhotoPurgeJob>(scope.ServiceProvider, new FakeTimeProvider(DateTimeOffset.UtcNow.AddDays(2)));
            Assert.Equal(1, await job.RunAsync(Ct));
        }

        Assert.Equal([attached.Id], await WithDbAsync(db => db.Photos.Select(p => p.Id).ToListAsync(Ct)));
        Assert.True(File.Exists(StoredPath(attached.Url)));
        Assert.False(File.Exists(StoredPath(stale.Url)));
    }

    [Fact]
    public async Task Walk_link_requires_attendance()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var dog = await DogOfAsync(alice, "Oslo");

        // Bob's walk, which Alice did not attend: refused once it has started.
        var notMine = await CreateWalkAsync(bob.Client);
        await MoveWalkStartAsync(notMine.Id, LastWeek);
        var refused = await PublishAsync(alice, new { photoIds = await DraftsAsync(alice, 1), walkId = notMine.Id });
        await AssertProblemAsync(refused, HttpStatusCode.Conflict, "souvenir.walk_not_attended");

        // A walk Alice is accepted on, not started yet: refused; started: accepted.
        var walk = await CreateWalkAsync(bob.Client);
        await RegisterOkAsync(alice.Client, walk.Id, dog);
        var draft = await DraftsAsync(alice, 1);
        await AssertProblemAsync(await PublishAsync(alice, new { photoIds = draft, walkId = walk.Id }), HttpStatusCode.Conflict, "souvenir.walk_not_attended");
        await MoveWalkStartAsync(walk.Id, LastWeek);
        var linked = await PublishOkAsync(alice, new { photoIds = draft, walkId = walk.Id });
        Assert.Equal(new SouvenirWalkResponse(walk.Id, walk.Title, LastWeek), linked.Walk);
        Assert.Null(linked.CareId);

        // The organizer attended it too.
        Assert.Equal(walk.Id, (await SouvenirAsync(bob, walkId: walk.Id)).Walk!.Id);

        // A cancelled walk was not done; an unknown walk was not attended.
        await WithDbAsync(db => db.Walks.Where(w => w.Id == walk.Id).ExecuteUpdateAsync(s => s.SetProperty(w => w.Status, WalkStatus.Cancelled), Ct));
        await AssertProblemAsync(
            await PublishAsync(alice, new { photoIds = await DraftsAsync(alice, 1), walkId = walk.Id }), HttpStatusCode.Conflict, "souvenir.walk_not_attended");
        await AssertProblemAsync(
            await PublishAsync(alice, new { photoIds = await DraftsAsync(alice, 1), walkId = Guid.NewGuid() }), HttpStatusCode.Conflict, "souvenir.walk_not_attended");
        Assert.Equal(2, await WithDbAsync(db => db.Souvenirs.CountAsync(Ct)));
    }

    [Fact]
    public async Task Cannot_remove_last_photo()
    {
        var alice = await PersonAsync("Alice");
        var souvenir = await SouvenirAsync(alice, photos: 2);
        var other = await SouvenirAsync(alice);
        var (first, second) = (souvenir.Photos[0], souvenir.Photos[1]);

        // A photo of another souvenir, or unknown: 404.
        await AssertProblemAsync(await DeletePhotoAsync(alice, souvenir.Id, other.Photos[0].Id), HttpStatusCode.NotFound, "photo.not_found");
        await AssertProblemAsync(await DeletePhotoAsync(alice, souvenir.Id, Guid.NewGuid()), HttpStatusCode.NotFound, "photo.not_found");

        // Removing one photo erases its files at once.
        Assert.Equal(HttpStatusCode.NoContent, (await DeletePhotoAsync(alice, souvenir.Id, first.Id)).StatusCode);
        Assert.False(File.Exists(StoredPath(first.Url)));
        Assert.False(File.Exists(StoredPath(first.ThumbnailUrl)));
        Assert.False(File.Exists(StoredPath(first.SmallThumbnailUrl!)));
        Assert.Equal([second.Id], (await GetOkAsync(alice, souvenir.Id)).Photos.Select(p => p.Id));

        // The last one stays.
        await AssertProblemAsync(await DeletePhotoAsync(alice, souvenir.Id, second.Id), HttpStatusCode.Conflict, "souvenir.last_photo");
        Assert.True(File.Exists(StoredPath(second.Url)));
    }

    [Fact]
    public async Task Only_author_edits()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var souvenir = await SouvenirAsync(alice, photos: 2, text: "Avant");
        Assert.Null(souvenir.EditedAt);

        await AssertProblemAsync(await PatchAsync(bob, souvenir.Id, new { text = "Pirate" }), HttpStatusCode.Forbidden, "souvenir.forbidden");
        await AssertProblemAsync(await DeleteAsync(bob, souvenir.Id), HttpStatusCode.Forbidden, "souvenir.forbidden");
        await AssertProblemAsync(await DeletePhotoAsync(bob, souvenir.Id, souvenir.Photos[0].Id), HttpStatusCode.Forbidden, "souvenir.forbidden");
        await AssertProblemAsync(await PatchAsync(bob, Guid.NewGuid(), new { text = "Pirate" }), HttpStatusCode.NotFound, "souvenir.not_found");
        Assert.Equal(souvenir, await GetOkAsync(alice, souvenir.Id) with { Photos = souvenir.Photos, Dogs = souvenir.Dogs });
        Assert.Equal(2, (await GetOkAsync(alice, souvenir.Id)).Photos.Count);

        // The author edits: changing the text sets editedAt; other fields leave it as it is.
        await AssertValidationProblemAsync(await PatchAsync(alice, souvenir.Id, new { text = new string('a', Souvenir.TextMaxLength + 1) }), "text");
        var unchanged = await OkAsync<SouvenirResponse>(await PatchAsync(alice, souvenir.Id, new { text = "Avant", showInFeed = false }));
        Assert.Null(unchanged.EditedAt);
        Assert.False(unchanged.ShowInFeed);
        var edited = await OkAsync<SouvenirResponse>(await PatchAsync(alice, souvenir.Id, new { text = " Après " }));
        Assert.Equal("Après", edited.Text);
        Assert.NotNull(edited.EditedAt);
        Assert.False(edited.ShowInFeed);
        var cleared = await OkAsync<SouvenirResponse>(await PatchAsync(alice, souvenir.Id, new { text = "" }));
        Assert.Equal("", cleared.Text);
        Assert.Equal(HttpStatusCode.NoContent, (await DeleteAsync(alice, souvenir.Id)).StatusCode);
    }

    [Fact]
    public async Task Area_comes_from_walk_then_home()
    {
        var alice = await PersonAsync("Alice");
        var grid = Factory.Services.GetRequiredService<HomeAreaGrid>();

        // No walk, no area: none.
        var none = await SouvenirAsync(alice);
        Assert.Null(await AreaOfAsync(none.Id));

        // The author's area: its cell centre, never the point sent.
        var home = await alice.Client.PutAsJsonAsync("/api/v1/me/home-area", new { latitude = 47.5312, longitude = 7.1859, label = "Seppois-le-Haut" }, Ct);
        Assert.Equal(HttpStatusCode.OK, home.StatusCode);
        var homeCell = grid.Snap(47.5312, 7.1859);
        var fromHome = await SouvenirAsync(alice);
        Assert.Equal((homeCell.Latitude, homeCell.Longitude), await AreaOfAsync(fromHome.Id));

        // A linked walk wins: the cell of its meeting point (Paris), not the walk's exact point.
        var walk = await CreateWalkAsync(alice.Client);
        await MoveWalkStartAsync(walk.Id, LastWeek);
        var fromWalk = await SouvenirAsync(alice, walkId: walk.Id);
        var walkCell = grid.Snap(ParisLatitude, ParisLongitude);
        Assert.Equal((walkCell.Latitude, walkCell.Longitude), await AreaOfAsync(fromWalk.Id));
        Assert.NotEqual((ParisLatitude, ParisLongitude), await AreaOfAsync(fromWalk.Id));
    }

    [Fact]
    public async Task Audience_defaults_to_members_and_can_change()
    {
        var alice = await PersonAsync("Alice");
        var carol = await PersonAsync("Carol");
        var souvenir = await PublishOkAsync(alice, new { photoIds = await DraftsAsync(alice, 1) });
        Assert.Equal(SouvenirAudience.Members, souvenir.Audience);
        Assert.True(souvenir.ShowInFeed);
        Assert.Equal(souvenir.Id, (await GetOkAsync(carol, souvenir.Id)).Id);

        // « Amis seulement »: hidden from a stranger at once; back to everyone at once.
        Assert.Equal(SouvenirAudience.Friends, (await OkAsync<SouvenirResponse>(await PatchAsync(alice, souvenir.Id, new { audience = "Friends" }))).Audience);
        await AssertSouvenirNotFoundAsync(carol, souvenir.Id);
        Assert.Empty(await UserSouvenirIdsAsync(carol, alice.Id));
        Assert.Equal(SouvenirAudience.Members, (await OkAsync<SouvenirResponse>(await PatchAsync(alice, souvenir.Id, new { audience = "Members" }))).Audience);
        Assert.Equal([souvenir.Id], await UserSouvenirIdsAsync(carol, alice.Id));

        // Chosen at publication too.
        var friendsOnly = await SouvenirAsync(alice, audience: "Friends");
        Assert.Equal(SouvenirAudience.Friends, friendsOnly.Audience);
        await AssertSouvenirNotFoundAsync(carol, friendsOnly.Id);
    }

    [Fact]
    public async Task Delete_removes_files()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var dog = await DogOfAsync(alice, "Oslo");
        var souvenir = await SouvenirAsync(alice, photos: 2, dogIds: [dog], text: "Souvenir à effacer");
        var reportId = await ReportOkAsync(bob, "Souvenir", souvenir.Id);
        var files = souvenir.Photos.SelectMany(p => new[] { StoredPath(p.Url), StoredPath(p.ThumbnailUrl), StoredPath(p.SmallThumbnailUrl!) }).ToList();
        Assert.All(files, f => Assert.True(File.Exists(f)));

        Assert.Equal(HttpStatusCode.NoContent, (await DeleteAsync(alice, souvenir.Id)).StatusCode);

        // Rows and files are gone at once: the 90-day retention only concerns removed content.
        Assert.All(files, f => Assert.False(File.Exists(f)));
        Assert.Equal(0, await WithDbAsync(db => db.Souvenirs.CountAsync(Ct)));
        Assert.Equal(0, await WithDbAsync(db => db.Photos.CountAsync(Ct)));
        Assert.Equal(0, await WithDbAsync(db => db.SouvenirDogs.CountAsync(Ct)));
        await AssertSouvenirNotFoundAsync(alice, souvenir.Id);
        await AssertProblemAsync(await DeleteAsync(alice, souvenir.Id), HttpStatusCode.NotFound, "souvenir.not_found");

        // The report keeps its copy only; removal and restoration have nothing to act on.
        var report = await AdminReportAsync(reportId);
        Assert.StartsWith("Souvenir à effacer", report.ContentSnapshot);
        Assert.False(report.Content!.Exists);
        await AssertProblemAsync(await RemoveContentAsync(reportId), HttpStatusCode.Conflict, "report.no_content");
        await AssertProblemAsync(await RestoreContentAsync(reportId), HttpStatusCode.Conflict, "report.no_content");
    }

    [Fact]
    public async Task Account_deletion_removes_souvenirs()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var shared = await DogOfAsync(alice, "Oslo");
        await ShareDogAsync(alice, shared, bob);
        var alicesDog = await DogOfAsync(alice, "Ulysse");

        var hers = await SouvenirAsync(alice, photos: 2, dogIds: [shared, alicesDog]);
        var his = await SouvenirAsync(bob, dogIds: [shared]);

        // Tags Alice made on Bob's souvenir (only possible today through the database): one of the shared dog, one of her own dog.
        await WithDbAsync(async db =>
        {
            await db.SouvenirDogs.Where(d => d.SouvenirId == his.Id).ExecuteDeleteAsync(Ct);
            db.SouvenirDogs.Add(new SouvenirDog { SouvenirId = his.Id, DogId = shared, TaggedById = alice.Id });
            db.SouvenirDogs.Add(new SouvenirDog { SouvenirId = his.Id, DogId = alicesDog, TaggedById = alice.Id });
            await db.SaveChangesAsync(Ct);
        });
        var herFiles = hers.Photos.SelectMany(p => new[] { StoredPath(p.Url), StoredPath(p.ThumbnailUrl), StoredPath(p.SmallThumbnailUrl!) }).ToList();
        Assert.All(herFiles, f => Assert.True(File.Exists(f)));

        Assert.Equal(HttpStatusCode.NoContent, (await alice.Client.DeleteAsync("/api/v1/me", Ct)).StatusCode);

        // Her souvenirs and photos are gone, files included.
        Assert.False(await WithDbAsync(db => db.Souvenirs.AnyAsync(s => s.Id == hers.Id, Ct)));
        Assert.Equal(his.Photos.Select(p => p.Id), await WithDbAsync(db => db.Photos.Select(p => p.Id).ToListAsync(Ct)));
        Assert.All(herFiles, f => Assert.False(File.Exists(f)));

        // Her own dog went with her, and its tag with it; the shared dog stays tagged, without tagger.
        var tags = await WithDbAsync(db => db.SouvenirDogs.Where(d => d.SouvenirId == his.Id).ToListAsync(Ct));
        var tag = Assert.Single(tags);
        Assert.Equal(shared, tag.DogId);
        Assert.Null(tag.TaggedById);
        Assert.Equal(shared, Assert.Single((await GetOkAsync(bob, his.Id)).Dogs).Id);
    }

    [Fact]
    public async Task Migration_adds_and_removes_souvenirs()
    {
        const string BeforeSouvenirs = "20261202003424_AddFriendships";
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

        // An existing draft stays a draft.
        await migrator.MigrateAsync(BeforeSouvenirs, Ct);
        var userId = Guid.NewGuid();
        var photoId = Guid.NewGuid();
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO users (id, provider, provider_subject, display_name, bio, status, created_at, show_last_active)
            VALUES ({userId}, 'Dev', 'old', 'Old', '', 'Active', now(), true);
            INSERT INTO photos (id, uploader_id, file_name, thumbnail_file_name, width, height, position, created_at)
            VALUES ({photoId}, {userId}, 'a.jpg', 'b.jpg', 10, 10, 0, now());
            """,
            Ct);
        await migrator.MigrateAsync(cancellationToken: Ct);
        Assert.Equal([photoId], await db.Photos.Drafts().Select(p => p.Id).ToListAsync(Ct));

        // A souvenir with the photo; rolling back drops both tables and the column, and keeps the photo (a draft again).
        var souvenirId = Guid.NewGuid();
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO souvenirs (id, author_id, text, show_in_feed, audience, created_at)
            VALUES ({souvenirId}, {userId}, 'Texte', true, 'Members', now());
            UPDATE photos SET souvenir_id = {souvenirId}, position = 3;
            """,
            Ct);
        await migrator.MigrateAsync(BeforeSouvenirs, Ct);
        Assert.Equal(0, await db.Database
            .SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM information_schema.tables WHERE table_name IN ('souvenirs', 'souvenir_dogs')")
            .SingleAsync(Ct));
        Assert.Equal(0, await db.Database
            .SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM information_schema.columns WHERE table_name = 'photos' AND column_name = 'souvenir_id'")
            .SingleAsync(Ct));
        Assert.Equal(0, await db.Database.SqlQuery<int>($"SELECT position AS \"Value\" FROM photos").SingleAsync(Ct));

        await db.Database.EnsureDeletedAsync(Ct);
    }

    [Fact]
    public async Task Delete_erases_a_variant_the_backfill_commits_while_the_deletion_runs()
    {
        var alice = await PersonAsync("Alice");
        var souvenir = await SouvenirAsync(alice, photos: 2);
        var (photo, variant) = await VariantBeingBackfilledAsync(souvenir.Photos[0]);

        Assert.Equal(HttpStatusCode.NoContent, (await WhileTheBackfillWritesAsync(photo, variant, () => DeleteAsync(alice, souvenir.Id))).StatusCode);

        Assert.False(File.Exists(StoredPath(variant)));
        Assert.All(souvenir.Photos, p => Assert.False(File.Exists(StoredPath(p.Url))));
    }

    [Fact]
    public async Task Removing_a_photo_erases_a_variant_the_backfill_commits_while_the_removal_runs()
    {
        var alice = await PersonAsync("Alice");
        var souvenir = await SouvenirAsync(alice, photos: 2);
        var (photo, variant) = await VariantBeingBackfilledAsync(souvenir.Photos[0]);

        var response = await WhileTheBackfillWritesAsync(photo, variant, () => DeletePhotoAsync(alice, souvenir.Id, photo));

        Assert.Equal(HttpStatusCode.NoContent, response.StatusCode);
        Assert.False(File.Exists(StoredPath(variant)));
        Assert.False(File.Exists(StoredPath(souvenir.Photos[0].Url)));
        Assert.True(File.Exists(StoredPath(souvenir.Photos[1].SmallThumbnailUrl!)));
    }

    /// <summary>
    /// Makes the photo look older than the variants (no small thumbnail on its row); its small thumbnail file stays, as the
    /// variant the backfill has just stored and is about to write on the row.
    /// </summary>
    private async Task<(Guid Photo, string Variant)> VariantBeingBackfilledAsync(PhotoResponse photo)
    {
        var variant = photo.SmallThumbnailUrl!.Split('/')[^1];
        await WithDbAsync(db => db.Photos.Where(p => p.Id == photo.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(p => p.SmallThumbnailFileName, (string?)null).SetProperty(p => p.Placeholder, (string?)null), Ct));
        Assert.True(File.Exists(StoredPath(variant)));
        return (photo.Id, variant);
    }

    /// <summary>
    /// Runs <paramref name="deletion"/> while the backfill's conditional update of the photo row is in progress: the update
    /// holds the row, the deletion waits for it, then the update commits. The deletion must erase the variant it wrote.
    /// </summary>
    private async Task<HttpResponseMessage> WhileTheBackfillWritesAsync(Guid photoId, string variant, Func<Task<HttpResponseMessage>> deletion)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<UzuDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync(Ct);
        Assert.Equal(1, await db.Photos
            .Where(p => p.Id == photoId && p.SmallThumbnailFileName == null)
            .ExecuteUpdateAsync(s => s.SetProperty(p => p.SmallThumbnailFileName, variant), Ct));

        var pending = deletion();
        for (var attempt = 0; ; attempt++)
        {
            var waiting = await WithDbAsync(other => other.Database.SqlQuery<int>($"""
                SELECT count(*)::int AS "Value" FROM pg_stat_activity
                WHERE wait_event_type = 'Lock' AND query LIKE '%photos%'
                """).SingleAsync(Ct));
            if (waiting > 0)
            {
                break;
            }

            Assert.True(attempt < 200, "The deletion never waited for the photo row.");
            await Task.Delay(25, Ct);
        }

        await transaction.CommitAsync(Ct);
        return await pending;
    }

    private async Task<(double Latitude, double Longitude)?> AreaOfAsync(Guid souvenirId)
    {
        var area = await WithDbAsync(db => db.Souvenirs.Where(s => s.Id == souvenirId).Select(s => s.Area).SingleAsync(Ct));
        return area is null ? null : (area.Y, area.X);
    }
}
