using Amazon.S3;
using Amazon.S3.Model;
using Uzu.Api.Features.Photos;
using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Infrastructure.Persistence.Migrations;
using Uzu.Api.Infrastructure.Storage;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Npgsql;

namespace Uzu.Api.Tests.Photos;

/// <summary>
/// The removal of the profile cover (V2 spec §4.1, ADR 0069): the migration <c>RemoveProfileCover</c> queues every cover file
/// (original and variant) and clears the cover columns in one transaction, keeping the columns for the version still running;
/// <see cref="CoverFileErasureJob"/> then erases the files from the storage, on disk or in a bucket, leaves no orphan, keeps a
/// file it could not erase queued, and is idempotent.
/// </summary>
public sealed class CoverFileErasureTests(ApiFixture fixture, MinioFixture minio) : ApiTestBase(fixture), IClassFixture<MinioFixture>
{
    private const string Before = "20261204190812_AddUserFeedSeenAt";
    private const string Migration = "20261204194612_RemoveProfileCover";

    private static string NewName(string extension) => $"{Guid.NewGuid():N}.{extension}";

    [Fact]
    public async Task Migration_queues_every_cover_file_and_the_job_erases_them_from_the_bucket()
    {
        var (connectionString, db) = await NewDatabaseAsync();
        await using var _ = db;
        var migrator = db.GetService<IMigrator>();
        await migrator.MigrateAsync(Before, Ct);

        var options = await minio.CreateBucketAsync(Ct);
        using var bucket = MinioFixture.CreateClient(options);
        using var storage = new S3PhotoStorage(S3PhotoStorage.CreateClient(options), options.Bucket!, NullLogger<S3PhotoStorage>.Instance);

        // Alice: avatar and cover, each with its variant. Bob: a cover whose backfill found no usable original (its variant
        // column names the original). Carol: no cover. Dan: a cover already missing from the bucket.
        var (avatar, avatarVariant) = (await SaveAsync(storage, "jpg"), await SaveAsync(storage, "webp"));
        var (aliceCover, aliceCoverVariant) = (await SaveAsync(storage, "jpg"), await SaveAsync(storage, "webp"));
        var bobCover = await SaveAsync(storage, "png");
        var carolAvatar = await SaveAsync(storage, "jpg");
        var danCover = NewName("jpg");
        await InsertUserAsync(connectionString, "alice", avatar, avatarVariant, aliceCover, aliceCoverVariant, "cover-hash");
        await InsertUserAsync(connectionString, "bob", null, null, bobCover, bobCover, null);
        await InsertUserAsync(connectionString, "carol", carolAvatar, null, null, null, null);
        await InsertUserAsync(connectionString, "dan", null, null, danCover, null, null);
        var avatars = new[] { avatar, avatarVariant, carolAvatar }.Order().ToList();
        var covers = new[] { aliceCover, aliceCoverVariant, bobCover, danCover }.Order().ToList();
        Assert.Equal(avatars.Concat(covers.Where(c => c != danCover)).Order(), await KeysAsync(bucket, options.Bucket!));

        await migrator.MigrateAsync(Migration, Ct);

        // Queued once each; the cover columns are cleared but still there for the version still running; the avatars untouched.
        Assert.Equal(covers, await QueuedAsync(db));
        Assert.Equal(3, await CoverColumnCountAsync(connectionString));
        Assert.Equal(0, await ScalarAsync(connectionString,
            "SELECT count(*)::int FROM users WHERE cover_photo_file_name IS NOT NULL OR cover_thumbnail_file_name IS NOT NULL OR cover_placeholder IS NOT NULL"));
        Assert.Equal(3, await ScalarAsync(connectionString, "SELECT count(photo_file_name)::int + count(photo_thumbnail_file_name)::int FROM users"));
        Assert.Equal(avatars.Concat(covers.Where(c => c != danCover)).Order(), await KeysAsync(bucket, options.Bucket!)); // nothing erased yet

        // Running its statement again (an interrupted deployment retried) queues nothing more.
        await db.Database.ExecuteSqlRawAsync(RemoveProfileCover.QueueAndClearCovers, Ct);
        Assert.Equal(covers, await QueuedAsync(db));

        var job = new CoverFileErasureJob(db, storage, NullLogger<CoverFileErasureJob>.Instance);
        Assert.Equal(4, await job.RunAsync(Ct));

        // Every cover file is gone from the bucket, no orphan is left, and the queue is empty.
        Assert.Equal(avatars, await KeysAsync(bucket, options.Bucket!));
        Assert.Empty(await QueuedAsync(db));

        // Idempotent: a second run finds nothing and changes nothing.
        Assert.Equal(0, await job.RunAsync(Ct));
        Assert.Equal(avatars, await KeysAsync(bucket, options.Bucket!));

        // Down drops the queue; the cover columns stay, empty, as the previous model expects.
        await migrator.MigrateAsync(Before, Ct);
        Assert.Equal(3, await CoverColumnCountAsync(connectionString));
        Assert.Equal(0, await ScalarAsync(connectionString, "SELECT count(*)::int FROM information_schema.tables WHERE table_name = 'cover_file_erasures'"));
        await db.Database.EnsureDeletedAsync(Ct);
    }

    [Fact]
    public async Task A_file_the_storage_could_not_erase_stays_queued_and_is_erased_at_a_later_run()
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<UzuDbContext>();
        var storage = scope.ServiceProvider.GetRequiredService<IPhotoStorage>();
        Assert.IsType<LocalPhotoStorage>(storage);
        var files = new[] { await SaveAsync(storage, "jpg"), await SaveAsync(storage, "webp"), await SaveAsync(storage, "jpg") };
        var kept = await SaveAsync(storage, "jpg");
        db.CoverFileErasures.AddRange(files.Append("not-a-file-name").Select(f => new CoverFileErasure { FileName = f }));
        await db.SaveChangesAsync(Ct);

        // A storage that answers without deleting (a failure it only logs), then one that fails outright.
        var silent = new FailingStorage(storage, unreachable: false);
        Assert.Equal(1, await new CoverFileErasureJob(db, silent, NullLogger<CoverFileErasureJob>.Instance).RunAsync(Ct)); // the invalid name only
        Assert.Equal(files.Order(), await QueuedAsync(db));
        var broken = new FailingStorage(storage, unreachable: true);
        Assert.Equal(0, await new CoverFileErasureJob(db, broken, NullLogger<CoverFileErasureJob>.Instance).RunAsync(Ct));
        Assert.Equal(files.Order(), await QueuedAsync(db));

        // The next run with a working storage erases them all; the file nobody queued stays.
        Assert.Equal(3, await new CoverFileErasureJob(db, storage, NullLogger<CoverFileErasureJob>.Instance).RunAsync(Ct));
        Assert.Empty(await QueuedAsync(db));
        Assert.Equal([Path.Combine(Factory.PhotoPath, kept)], Directory.GetFiles(Factory.PhotoPath));
    }

    [Fact]
    public async Task Works_through_batches()
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<UzuDbContext>();
        var storage = scope.ServiceProvider.GetRequiredService<IPhotoStorage>();
        var files = new List<string>();
        for (var i = 0; i < CoverFileErasureJob.BatchSize + 5; i++)
        {
            files.Add(await SaveAsync(storage, "jpg"));
        }

        db.CoverFileErasures.AddRange(files.Select(f => new CoverFileErasure { FileName = f }));
        await db.SaveChangesAsync(Ct);

        Assert.Equal(files.Count, await new CoverFileErasureJob(db, storage, NullLogger<CoverFileErasureJob>.Instance).RunAsync(Ct));

        Assert.Empty(await QueuedAsync(db));
        Assert.Empty(Directory.GetFiles(Factory.PhotoPath));
    }

    private static async Task<string> SaveAsync(IPhotoStorage storage, string extension)
    {
        await using var content = new MemoryStream(TestImages.Jpeg());
        return await storage.SaveAsync(content, "." + extension, Ct);
    }

    private static Task<List<string>> QueuedAsync(UzuDbContext db) =>
        db.CoverFileErasures.AsNoTracking().Select(e => e.FileName).OrderBy(n => n).ToListAsync(Ct);

    private static async Task<List<string>> KeysAsync(IAmazonS3 bucket, string name) =>
        ((await bucket.ListObjectsV2Async(new ListObjectsV2Request { BucketName = name }, Ct)).S3Objects ?? []).Select(o => o.Key).Order().ToList();

    private async Task<(string ConnectionString, UzuDbContext Db)> NewDatabaseAsync()
    {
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
        return (connectionString, new UzuDbContext(options, TimeProvider.System));
    }

    /// <summary>A user row as the previous version wrote it (raw SQL: the model no longer knows the cover columns).</summary>
    private static async Task InsertUserAsync(
        string connectionString, string subject, string? photo, string? photoVariant, string? cover, string? coverVariant, string? coverPlaceholder)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync(Ct);
        await using var insert = new NpgsqlCommand(
            """
            INSERT INTO users (id, provider, provider_subject, display_name, bio, status, created_at, show_last_active, interest_tags,
                photo_file_name, photo_thumbnail_file_name, cover_photo_file_name, cover_thumbnail_file_name, cover_placeholder)
            VALUES (@id, 'Dev', @subject, @subject, '', 'Active', now(), true, '{}', @photo, @photoVariant, @cover, @coverVariant, @coverPlaceholder)
            """, connection);
        insert.Parameters.AddWithValue("id", Guid.NewGuid());
        insert.Parameters.AddWithValue("subject", subject);
        insert.Parameters.AddWithValue("photo", (object?)photo ?? DBNull.Value);
        insert.Parameters.AddWithValue("photoVariant", (object?)photoVariant ?? DBNull.Value);
        insert.Parameters.AddWithValue("cover", (object?)cover ?? DBNull.Value);
        insert.Parameters.AddWithValue("coverVariant", (object?)coverVariant ?? DBNull.Value);
        insert.Parameters.AddWithValue("coverPlaceholder", (object?)coverPlaceholder ?? DBNull.Value);
        await insert.ExecuteNonQueryAsync(Ct);
    }

    private static Task<int> CoverColumnCountAsync(string connectionString) => ScalarAsync(connectionString,
        "SELECT count(*)::int FROM information_schema.columns WHERE table_name = 'users' AND column_name LIKE 'cover%'");

    private static async Task<int> ScalarAsync(string connectionString, string sql)
    {
        await using var connection = new NpgsqlConnection(connectionString);
        await connection.OpenAsync(Ct);
        await using var command = new NpgsqlCommand(sql, connection);
        return (int)(await command.ExecuteScalarAsync(Ct))!;
    }

    /// <summary>
    /// A storage whose deletion leaves the file in place: silently, as <see cref="IPhotoStorage.DeleteAsync"/> does when it
    /// fails, or, when <paramref name="unreachable"/>, by throwing on every call.
    /// </summary>
    private sealed class FailingStorage(IPhotoStorage inner, bool unreachable) : IPhotoStorage
    {
        public Task<string> SaveAsync(Stream content, string extension, CancellationToken cancellationToken) =>
            inner.SaveAsync(content, extension, cancellationToken);

        public Task<PhotoContent?> OpenReadAsync(string fileName, CancellationToken cancellationToken) =>
            unreachable ? throw new IOException("storage unreachable") : inner.OpenReadAsync(fileName, cancellationToken);

        public Task DeleteAsync(string fileName, CancellationToken cancellationToken) =>
            unreachable ? throw new IOException("storage unreachable") : Task.CompletedTask;
    }
}
