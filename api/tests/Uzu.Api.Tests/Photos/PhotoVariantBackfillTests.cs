using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Infrastructure.Storage;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using SkiaSharp;

namespace Uzu.Api.Tests.Photos;

/// <summary>
/// The backfill of the variants and placeholders of photos stored before they existed (<see cref="PhotoVariantBackfillJob"/>):
/// it fills every kind, is idempotent, keeps to its budget, can be disabled, marks unusable originals once, skips removed
/// and purged photos, never leaves a file behind when a row changes meanwhile, and leaves a storage failure for later.
/// </summary>
public sealed class PhotoVariantBackfillTests(ApiFixture fixture) : ApiTestBase(fixture)
{
    private string StoredPath(string fileName) => Path.Combine(Factory.PhotoPath, fileName);

    // What the job remembers between runs, per process: one per test (a test is one process lifetime of the job).
    private PhotoBackfillState _state = new();

    private async Task<PhotoBackfillResult> RunAsync(int photosPerRun = 10, bool enabled = true, IPhotoStorage? storage = null)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var options = Options.Create(new PhotoBackfillOptions { Enabled = enabled, PhotosPerRun = photosPerRun, Pause = TimeSpan.Zero });
        var job = storage is null
            ? ActivatorUtilities.CreateInstance<PhotoVariantBackfillJob>(scope.ServiceProvider, options, _state)
            : ActivatorUtilities.CreateInstance<PhotoVariantBackfillJob>(scope.ServiceProvider, options, _state, storage);
        return await job.RunAsync(Ct);
    }

    private static async Task<T> PutAsync<T>(HttpClient client, string url)
    {
        var response = await client.PutAsync(url, PhotoDraftTests.PhotoContent(TestImages.SolidJpeg(2048, 1536)), Ct);
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
        return (await response.Content.ReadFromJsonAsync<T>(Json, Ct))!;
    }

    /// <summary>Makes every photo look stored before the variants: no variant column, no placeholder, no variant file.</summary>
    private async Task ForgetVariantsAsync()
    {
        var variants = await WithDbAsync(async db => (await db.Users.Select(u => new[] { u.PhotoThumbnailFileName, u.CoverThumbnailFileName }).ToListAsync(Ct))
            .SelectMany(n => n)
            .Concat(await db.Dogs.Select(d => d.PhotoThumbnailFileName).ToListAsync(Ct))
            .Concat(await db.Photos.Select(p => p.SmallThumbnailFileName).ToListAsync(Ct))
            .OfType<string>()
            .ToList());
        foreach (var variant in variants)
        {
            File.Delete(StoredPath(variant));
        }

        await WithDbAsync(async db =>
        {
            await db.Users.ExecuteUpdateAsync(
                s => s.SetProperty(u => u.PhotoThumbnailFileName, (string?)null).SetProperty(u => u.PhotoPlaceholder, (string?)null)
                    .SetProperty(u => u.CoverThumbnailFileName, (string?)null).SetProperty(u => u.CoverPlaceholder, (string?)null),
                Ct);
            await db.Dogs.ExecuteUpdateAsync(s => s.SetProperty(d => d.PhotoThumbnailFileName, (string?)null).SetProperty(d => d.PhotoPlaceholder, (string?)null), Ct);
            await db.Photos.ExecuteUpdateAsync(s => s.SetProperty(p => p.SmallThumbnailFileName, (string?)null).SetProperty(p => p.Placeholder, (string?)null), Ct);
        });
    }

    private (int Width, int Height) SizeOf(string fileName)
    {
        using var codec = SKCodec.Create(StoredPath(fileName));
        Assert.Equal(SKEncodedImageFormat.Webp, codec.EncodedFormat);
        return (codec.Info.Width, codec.Info.Height);
    }

    private async Task<List<string>> NamedFilesAsync() => await WithDbAsync(async db =>
        (await db.Users.ToListAsync(Ct)).SelectMany(u => u.PhotoFileNames())
            .Concat((await db.Dogs.ToListAsync(Ct)).SelectMany(d => d.PhotoFileNames()))
            .Concat((await db.Photos.ToListAsync(Ct)).SelectMany(p => p.FileNames()))
            .Distinct()
            .Order()
            .ToList());

    private List<string> FilesOnDisk() => Directory.GetFiles(Factory.PhotoPath).Select(f => Path.GetFileName(f)!).Order().ToList();

    [Fact]
    public async Task Fills_avatars_covers_dog_photos_and_gallery_photos_then_finishes()
    {
        var (client, session) = await SignedInAsync();
        var dog = await CreateDogAsync(client);
        await PutAsync<MeResponse>(client, "/api/v1/me/photo");
        await PutAsync<MeResponse>(client, "/api/v1/me/cover");
        await PutAsync<DogResponse>(client, $"/api/v1/dogs/{dog.Id}/photo");
        var draft = await PhotoDraftTests.UploadDraftAsync(client, TestImages.SolidJpeg(2048, 1536));
        await ForgetVariantsAsync();

        var result = await RunAsync();

        Assert.Equal(new PhotoBackfillResult(4, 0, 0, Finished: false), result);
        var user = await WithDbAsync(db => db.Users.AsNoTracking().SingleAsync(u => u.Id == session.User.Id, Ct));
        var storedDog = await WithDbAsync(db => db.Dogs.AsNoTracking().SingleAsync(d => d.Id == dog.Id, Ct));
        var photo = await WithDbAsync(db => db.Photos.AsNoTracking().SingleAsync(p => p.Id == draft.Id, Ct));
        Assert.Equal((341, 256), SizeOf(user.PhotoThumbnailFileName!));
        Assert.Equal((828, 621), SizeOf(user.CoverThumbnailFileName!));
        Assert.Equal((341, 256), SizeOf(storedDog.PhotoThumbnailFileName!));
        Assert.Equal((512, 384), SizeOf(photo.SmallThumbnailFileName!)); // from the 640 px thumbnail
        Assert.All(new[] { user.PhotoPlaceholder, user.CoverPlaceholder, storedDog.PhotoPlaceholder, photo.Placeholder }, p => Assert.InRange(Convert.FromBase64String(p!).Length, 5, 25));
        Assert.Equal(await NamedFilesAsync(), FilesOnDisk());

        // Served through the API like a variant made at upload.
        var me = (await client.GetFromJsonAsync<MeResponse>("/api/v1/me", Json, Ct))!;
        Assert.Equal(PhotoUrls.For(user.PhotoThumbnailFileName), me.PhotoThumbnailUrl);
        Assert.Equal("image/webp", (await CreateClient().GetAsync(me.PhotoThumbnailUrl, Ct)).Content.Headers.ContentType?.MediaType);

        // Idempotent: nothing left, nothing changed.
        Assert.Equal(new PhotoBackfillResult(0, 0, 0, Finished: true), await RunAsync());
        Assert.Equal(user.PhotoThumbnailFileName, await WithDbAsync(db => db.Users.Where(u => u.Id == session.User.Id).Select(u => u.PhotoThumbnailFileName).SingleAsync(Ct)));
        Assert.Equal(await NamedFilesAsync(), FilesOnDisk());
    }

    [Fact]
    public async Task Keeps_to_its_budget_per_run()
    {
        foreach (var name in new[] { "alice", "bob", "carol" })
        {
            var (client, _) = await SignedInAsync(name, name);
            await PutAsync<MeResponse>(client, "/api/v1/me/photo");
        }

        await ForgetVariantsAsync();

        Assert.Equal(new PhotoBackfillResult(2, 0, 0, Finished: false), await RunAsync(photosPerRun: 2));
        Assert.Equal(2, await WithDbAsync(db => db.Users.CountAsync(u => u.PhotoThumbnailFileName != null, Ct)));
        Assert.Equal(new PhotoBackfillResult(1, 0, 0, Finished: false), await RunAsync(photosPerRun: 2));
        Assert.Equal(new PhotoBackfillResult(0, 0, 0, Finished: true), await RunAsync(photosPerRun: 2));
        Assert.Equal(3, await WithDbAsync(db => db.Users.CountAsync(u => u.PhotoThumbnailFileName != null && u.PhotoPlaceholder != null, Ct)));
    }

    [Fact]
    public async Task Does_nothing_when_disabled()
    {
        var (client, _) = await SignedInAsync();
        await PutAsync<MeResponse>(client, "/api/v1/me/photo");
        await ForgetVariantsAsync();
        var before = FilesOnDisk();

        Assert.Equal(new PhotoBackfillResult(0, 0, 0, Finished: true), await RunAsync(enabled: false));

        Assert.Null(await WithDbAsync(db => db.Users.Select(u => u.PhotoThumbnailFileName).SingleAsync(Ct)));
        Assert.Equal(before, FilesOnDisk());
    }

    [Fact]
    public async Task A_missing_or_undecodable_original_is_marked_once_with_its_own_name()
    {
        var (missing, missingSession) = await SignedInAsync("missing", "Missing");
        var (broken, brokenSession) = await SignedInAsync("broken", "Broken");
        await PutAsync<MeResponse>(missing, "/api/v1/me/photo");
        await PutAsync<MeResponse>(broken, "/api/v1/me/photo");
        await ForgetVariantsAsync();
        var missingFile = await WithDbAsync(db => db.Users.Where(u => u.Id == missingSession.User.Id).Select(u => u.PhotoFileName!).SingleAsync(Ct));
        var brokenFile = await WithDbAsync(db => db.Users.Where(u => u.Id == brokenSession.User.Id).Select(u => u.PhotoFileName!).SingleAsync(Ct));
        File.Delete(StoredPath(missingFile));
        await File.WriteAllBytesAsync(StoredPath(brokenFile), TestImages.BrokenJpeg(), Ct);

        Assert.Equal(new PhotoBackfillResult(0, 2, 0, Finished: false), await RunAsync());

        var users = await WithDbAsync(db => db.Users.AsNoTracking().ToListAsync(Ct));
        Assert.All(users, u => Assert.Equal((u.PhotoFileName, null), (u.PhotoThumbnailFileName, u.PhotoPlaceholder)));
        Assert.Equal([brokenFile], FilesOnDisk());
        Assert.Equal(new PhotoBackfillResult(0, 0, 0, Finished: true), await RunAsync());
    }

    [Fact]
    public async Task Removed_and_purged_photos_are_left_alone()
    {
        var (client, _) = await SignedInAsync();
        var removed = await PhotoDraftTests.UploadDraftAsync(client);
        var purged = await PhotoDraftTests.UploadDraftAsync(client);
        await ForgetVariantsAsync();
        await WithDbAsync(async db =>
        {
            await db.Photos.Where(p => p.Id == removed.Id).ExecuteUpdateAsync(s => s.SetProperty(p => p.RemovedAt, DateTimeOffset.UtcNow), Ct);
            await db.Photos.Where(p => p.Id == purged.Id).ExecuteUpdateAsync(s => s.SetProperty(p => p.RemovedAt, DateTimeOffset.UtcNow).SetProperty(p => p.PurgedAt, DateTimeOffset.UtcNow), Ct);
        });

        Assert.Equal(new PhotoBackfillResult(0, 0, 0, Finished: true), await RunAsync());
        Assert.Equal(0, await WithDbAsync(db => db.Photos.CountAsync(p => p.SmallThumbnailFileName != null, Ct)));
    }

    [Fact]
    public async Task A_photo_replaced_meanwhile_keeps_its_new_state_and_no_file_is_left_behind()
    {
        var (client, session) = await SignedInAsync();
        await PutAsync<MeResponse>(client, "/api/v1/me/photo");
        await ForgetVariantsAsync();
        var before = FilesOnDisk();

        // While the backfill reads the old original, the user's photo is replaced (here: a new original without variant).
        await using var scope = Factory.Services.CreateAsyncScope();
        var inner = scope.ServiceProvider.GetRequiredService<IPhotoStorage>();
        var storage = new MeddlingStorage(inner, () => WithDbAsync(db => db.Users.Where(u => u.Id == session.User.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.PhotoFileName, "0123456789abcdef0123456789abcdef.jpg"), Ct)));

        Assert.Equal(new PhotoBackfillResult(0, 0, 1, Finished: false), await RunAsync(storage: storage));

        var user = await WithDbAsync(db => db.Users.AsNoTracking().SingleAsync(u => u.Id == session.User.Id, Ct));
        Assert.Equal(("0123456789abcdef0123456789abcdef.jpg", null, null), (user.PhotoFileName, user.PhotoThumbnailFileName, user.PhotoPlaceholder));
        Assert.Equal(before, FilesOnDisk()); // the variant stored for the old original was erased
    }

    [Fact]
    public async Task A_storage_failure_leaves_the_photo_for_a_later_run()
    {
        var (client, _) = await SignedInAsync();
        await PutAsync<MeResponse>(client, "/api/v1/me/photo");
        await ForgetVariantsAsync();
        await using var scope = Factory.Services.CreateAsyncScope();
        var inner = scope.ServiceProvider.GetRequiredService<IPhotoStorage>();

        Assert.Equal(new PhotoBackfillResult(0, 0, 1, Finished: false), await RunAsync(storage: new MeddlingStorage(inner, () => throw new IOException("unreachable"))));
        Assert.Null(await WithDbAsync(db => db.Users.Select(u => u.PhotoThumbnailFileName).SingleAsync(Ct)));

        Assert.Equal(new PhotoBackfillResult(1, 0, 0, Finished: false), await RunAsync());
    }

    [Fact]
    public async Task A_photo_whose_read_keeps_failing_holds_back_neither_the_others_nor_the_end_of_the_backfill()
    {
        var (alice, _) = await SignedInAsync("alice");
        var (bob, _) = await SignedInAsync("bob");
        await PutAsync<MeResponse>(alice, "/api/v1/me/photo");
        await PutAsync<MeResponse>(bob, "/api/v1/me/photo");
        await ForgetVariantsAsync();

        // The storage always fails to read the avatar that comes first by id, which every run would otherwise pick first.
        var users = await WithDbAsync(db => db.Users.OrderBy(u => u.Id).Select(u => new { u.Id, u.PhotoFileName }).ToListAsync(Ct));
        var (failing, other) = (users[0], users[1]);
        await using var scope = Factory.Services.CreateAsyncScope();
        var inner = scope.ServiceProvider.GetRequiredService<IPhotoStorage>();
        var storage = new FailingStorage(inner, failing.PhotoFileName!);

        // First pass: the failing photo is left aside, the next run reaches the other one.
        Assert.Equal(new PhotoBackfillResult(0, 0, 1, Finished: false), await RunAsync(photosPerRun: 1, storage: storage));
        Assert.Equal(new PhotoBackfillResult(1, 0, 0, Finished: false), await RunAsync(photosPerRun: 1, storage: storage));
        Assert.NotNull(await WithDbAsync(db => db.Users.Where(u => u.Id == other.Id).Select(u => u.PhotoThumbnailFileName).SingleAsync(Ct)));

        // Second pass (something was done in the first): tried again, fails. Third pass: tried again, fails, nothing done
        // in two passes in a row. Then the job reports itself finished instead of trying every minute forever.
        Assert.Equal(new PhotoBackfillResult(0, 0, 1, Finished: false), await RunAsync(photosPerRun: 1, storage: storage));
        Assert.Equal(new PhotoBackfillResult(0, 0, 1, Finished: false), await RunAsync(photosPerRun: 1, storage: storage));
        Assert.Equal(new PhotoBackfillResult(0, 0, 0, Finished: true), await RunAsync(photosPerRun: 1, storage: storage));
        Assert.Null(await WithDbAsync(db => db.Users.Where(u => u.Id == failing.Id).Select(u => u.PhotoThumbnailFileName).SingleAsync(Ct)));

        // After a restart (state lost) and with the storage back, the photo is done.
        _state = new PhotoBackfillState();
        Assert.Equal(new PhotoBackfillResult(1, 0, 0, Finished: false), await RunAsync(photosPerRun: 1));
        Assert.Equal(new PhotoBackfillResult(0, 0, 0, Finished: true), await RunAsync(photosPerRun: 1));
    }

    /// <summary>Fails every read of <paramref name="fileName"/> with a storage error; reads the others from <paramref name="inner"/>.</summary>
    private sealed class FailingStorage(IPhotoStorage inner, string fileName) : IPhotoStorage
    {
        public Task<string> SaveAsync(Stream content, string extension, CancellationToken cancellationToken) => inner.SaveAsync(content, extension, cancellationToken);

        public Task<PhotoContent?> OpenReadAsync(string name, CancellationToken cancellationToken) =>
            name == fileName ? throw new IOException("unreachable") : inner.OpenReadAsync(name, cancellationToken);

        public Task DeleteAsync(string name, CancellationToken cancellationToken) => inner.DeleteAsync(name, cancellationToken);
    }

    /// <summary>Runs <paramref name="onRead"/> before each read, then reads from <paramref name="inner"/>.</summary>
    private sealed class MeddlingStorage(IPhotoStorage inner, Func<Task> onRead) : IPhotoStorage
    {
        public Task<string> SaveAsync(Stream content, string extension, CancellationToken cancellationToken) => inner.SaveAsync(content, extension, cancellationToken);

        public async Task<PhotoContent?> OpenReadAsync(string fileName, CancellationToken cancellationToken)
        {
            await onRead();
            return await inner.OpenReadAsync(fileName, cancellationToken);
        }

        public Task DeleteAsync(string fileName, CancellationToken cancellationToken) => inner.DeleteAsync(fileName, cancellationToken);
    }
}
