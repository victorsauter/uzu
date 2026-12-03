using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Storage;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace Uzu.Api.Tests.Photos;

/// <summary>
/// <c>GET /photos/{fileName}</c>: a photo never changes under its name, so it is cached for a year (private, immutable) with
/// a strong ETag and answered 304 to a matching <c>If-None-Match</c>; and the bytes go from the storage to the client without
/// being loaded in memory first.
/// </summary>
public sealed class PhotoServingTests(ApiFixture fixture) : ApiTestBase(fixture)
{
    private async Task<(string Url, string Name, byte[] Bytes)> UploadAsync()
    {
        var (client, _) = await SignedInAsync();
        var file = new ByteArrayContent(TestImages.Jpeg());
        file.Headers.ContentType = new MediaTypeHeaderValue("image/jpeg");
        var response = await client.PutAsync("/api/v1/me/photo", new MultipartFormDataContent { { file, "file", "photo.jpg" } }, Ct);
        var me = (await response.Content.ReadFromJsonAsync<MeResponse>(Json, Ct))!;
        var served = await CreateClient().GetAsync(me.PhotoUrl, Ct);
        return (me.PhotoUrl!, me.PhotoUrl!.Split('/')[^1], await served.Content.ReadAsByteArrayAsync(Ct));
    }

    /// <summary>Private, one year, immutable (the directives come back in the client's own order).</summary>
    internal static void AssertImmutableCache(HttpResponseMessage response)
    {
        var cache = response.Headers.CacheControl!;
        Assert.True(cache.Private);
        Assert.False(cache.Public);
        Assert.Equal(TimeSpan.FromDays(365), cache.MaxAge);
        Assert.Contains("immutable", Assert.Single(response.Headers.GetValues("Cache-Control")), StringComparison.Ordinal);
    }

    private static HttpRequestMessage Get(string url, string? ifNoneMatch = null)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, url);
        if (ifNoneMatch is not null)
        {
            request.Headers.TryAddWithoutValidation("If-None-Match", ifNoneMatch);
        }

        return request;
    }

    [Fact]
    public async Task A_photo_is_cached_for_a_year_privately_and_immutably_with_a_strong_etag_and_its_length()
    {
        var (url, name, bytes) = await UploadAsync();

        var served = await CreateClient().GetAsync(url, Ct);

        Assert.Equal(HttpStatusCode.OK, served.StatusCode);
        AssertImmutableCache(served);
        Assert.True(served.Headers.CacheControl!.Private);
        Assert.False(served.Headers.CacheControl.Public);
        Assert.Equal(TimeSpan.FromDays(365), served.Headers.CacheControl.MaxAge);
        Assert.Equal($"\"{name}\"", served.Headers.ETag!.Tag);
        Assert.False(served.Headers.ETag.IsWeak);
        Assert.Equal(bytes.Length, served.Content.Headers.ContentLength);
        Assert.Equal("image/jpeg", served.Content.Headers.ContentType?.MediaType);
        // The hardening headers of ADR 0032 are still there.
        Assert.Equal("nosniff", Assert.Single(served.Headers.GetValues("X-Content-Type-Options")));
        Assert.Equal("default-src 'none'; sandbox", Assert.Single(served.Headers.GetValues("Content-Security-Policy")));
    }

    [Theory]
    [InlineData("exact")]
    [InlineData("weak")]
    [InlineData("list")]
    public async Task A_matching_If_None_Match_gets_304_without_a_body(string form)
    {
        var (url, name, _) = await UploadAsync();
        var header = form switch
        {
            "exact" => $"\"{name}\"",
            "weak" => $"W/\"{name}\"",
            _ => $"\"0123\", \"{name}\", \"4567\"",
        };

        var response = await CreateClient().SendAsync(Get(url, header), Ct);

        Assert.Equal(HttpStatusCode.NotModified, response.StatusCode);
        Assert.Empty(await response.Content.ReadAsByteArrayAsync(Ct));
        Assert.Equal($"\"{name}\"", response.Headers.ETag!.Tag);
        AssertImmutableCache(response);
        Assert.Equal("nosniff", Assert.Single(response.Headers.GetValues("X-Content-Type-Options")));
    }

    [Fact]
    public async Task Another_etag_gets_the_photo()
    {
        var (url, _, bytes) = await UploadAsync();

        var response = await CreateClient().SendAsync(Get(url, "\"something-else\""), Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(bytes, await response.Content.ReadAsByteArrayAsync(Ct));
    }

    [Fact]
    public async Task A_star_is_not_a_validator_for_a_read()
    {
        var (url, _, bytes) = await UploadAsync();

        var response = await CreateClient().SendAsync(Get(url, "*"), Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(bytes, await response.Content.ReadAsByteArrayAsync(Ct));
    }

    [Fact]
    public async Task A_missing_or_invalid_photo_is_still_404_with_no_cache_headers_even_with_a_validator()
    {
        var unknown = $"{Guid.NewGuid():N}.jpg";
        foreach (var (path, validator) in new[]
        {
            ($"/photos/{unknown}", $"\"{unknown}\""),
            ($"/photos/{unknown}", "*"),
            ("/photos/not-a-photo.jpg", "\"not-a-photo.jpg\""),
            ("/photos/0123456789abcdef0123456789abcdef", "*"),
        })
        {
            var response = await CreateClient().SendAsync(Get(path, validator), Ct);

            await AssertProblemAsync(response, HttpStatusCode.NotFound, "photo.not_found");
            Assert.Null(response.Headers.ETag);
            Assert.False(response.Headers.TryGetValues("Cache-Control", out var cache) && cache.Any(c => c.Contains("immutable", StringComparison.Ordinal)));
        }

        await AssertProblemAsync(await CreateClient().GetAsync($"/photos/{unknown}", Ct), HttpStatusCode.NotFound, "photo.not_found");
    }

    [Fact]
    public async Task A_replaced_photo_gets_a_new_name_and_the_old_address_is_404()
    {
        var (client, _) = await SignedInAsync();
        var file = new ByteArrayContent(TestImages.Jpeg());
        file.Headers.ContentType = new MediaTypeHeaderValue("image/jpeg");
        var first = (await (await client.PutAsync("/api/v1/me/photo", new MultipartFormDataContent { { file, "file", "a.jpg" } }, Ct)).Content.ReadFromJsonAsync<MeResponse>(Json, Ct))!;
        var file2 = new ByteArrayContent(TestImages.Jpeg());
        file2.Headers.ContentType = new MediaTypeHeaderValue("image/jpeg");
        var second = (await (await client.PutAsync("/api/v1/me/photo", new MultipartFormDataContent { { file2, "file", "b.jpg" } }, Ct)).Content.ReadFromJsonAsync<MeResponse>(Json, Ct))!;

        // A replaced photo gets a new name: the old address is gone, the new one is a different resource.
        Assert.NotEqual(first.PhotoUrl, second.PhotoUrl);
        await AssertProblemAsync(await CreateClient().GetAsync(first.PhotoUrl, Ct), HttpStatusCode.NotFound, "photo.not_found");
        Assert.Equal(HttpStatusCode.OK, (await CreateClient().GetAsync(second.PhotoUrl, Ct)).StatusCode);
    }

    [Fact]
    public async Task A_stored_file_is_never_rewritten_under_its_name()
    {
        // The only writer of the storage creates a new random name each time, and the local one refuses to overwrite.
        var path = Path.Combine(Path.GetTempPath(), "uzu-tests", Guid.NewGuid().ToString("N"));
        try
        {
            var storage = new LocalPhotoStorage(
                Options.Create(new LocalStorageOptions { Path = path }), new TestHostEnvironment(path), NullLogger<LocalPhotoStorage>.Instance);

            var first = await storage.SaveAsync(new MemoryStream([1, 2, 3]), ".jpg", Ct);
            var second = await storage.SaveAsync(new MemoryStream([4, 5, 6]), ".jpg", Ct);

            Assert.NotEqual(first, second);
            await using var content = (await storage.OpenReadAsync(first, Ct))!;
            Assert.Equal(3, content.Length);
            using var copy = new MemoryStream();
            await content.Stream.CopyToAsync(copy, Ct);
            Assert.Equal(new byte[] { 1, 2, 3 }, copy.ToArray());
            Assert.Null(await storage.OpenReadAsync($"{Guid.NewGuid():N}.jpg", Ct));
        }
        finally
        {
            if (Directory.Exists(path))
            {
                Directory.Delete(path, recursive: true);
            }
        }
    }

    [Fact]
    public async Task A_large_photo_is_streamed_to_the_client_without_being_read_ahead_of_it()
    {
        const long Size = 64L * 1024 * 1024;
        var source = new GeneratedStream(Size);
        var name = $"{Guid.NewGuid():N}.jpg";
        await using var host = new UzuApiFactory(Fixture.ConnectionString, configureServices: services =>
        {
            services.RemoveAll<IPhotoStorage>();
            services.AddSingleton<IPhotoStorage>(new GeneratedStorage(name, source));
        });

        using var response = await host.CreateClient().SendAsync(Get($"/photos/{name}"), HttpCompletionOption.ResponseHeadersRead, Ct);

        // The headers arrive before the body is read, with the length the storage gave.
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(Size, response.Content.Headers.ContentLength);
        await using var body = await response.Content.ReadAsStreamAsync(Ct);
        var first = new byte[64 * 1024];
        Assert.Equal(first.Length, await body.ReadAtLeastAsync(first, first.Length, cancellationToken: Ct));

        // 64 KB were read by the client; the server pulled at most a few buffers more, never the 64 MB.
        Assert.InRange(source.BytesRead, first.Length, 8 * 1024 * 1024);
        Assert.False(source.Disposed);

        // The client goes away: the storage stream is released.
        response.Dispose();
        var deadline = DateTime.UtcNow.AddSeconds(15);
        while (!source.Disposed && DateTime.UtcNow < deadline)
        {
            await Task.Delay(25, Ct);
        }

        Assert.True(source.Disposed, "the storage stream is disposed when the client goes away");
        Assert.True(source.BytesRead < Size);
    }

    [Fact]
    public async Task A_photo_whose_storage_does_not_know_its_length_is_still_served()
    {
        var source = new GeneratedStream(100_000);
        var name = $"{Guid.NewGuid():N}.jpg";
        await using var host = new UzuApiFactory(Fixture.ConnectionString, configureServices: services =>
        {
            services.RemoveAll<IPhotoStorage>();
            services.AddSingleton<IPhotoStorage>(new GeneratedStorage(name, source, knownLength: false));
        });

        var response = await host.CreateClient().GetAsync($"/photos/{name}", Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(100_000, (await response.Content.ReadAsByteArrayAsync(Ct)).Length);
        Assert.True(source.Disposed);
    }

    private sealed class GeneratedStorage(string name, GeneratedStream stream, bool knownLength = true) : IPhotoStorage
    {
        public Task<string> SaveAsync(Stream content, string extension, CancellationToken cancellationToken) => throw new NotSupportedException();

        public Task<PhotoContent?> OpenReadAsync(string fileName, CancellationToken cancellationToken) =>
            Task.FromResult<PhotoContent?>(fileName == name ? new PhotoContent(stream, knownLength ? stream.Total : null) : null);

        public Task DeleteAsync(string fileName, CancellationToken cancellationToken) => Task.CompletedTask;
    }

    /// <summary>A forward-only stream of <see cref="Total"/> bytes that counts what was read from it and when it was disposed.</summary>
    private sealed class GeneratedStream(long total) : Stream
    {
        private long _read;
        private volatile bool _disposed;

        public long Total { get; } = total;

        public long BytesRead => Interlocked.Read(ref _read);

        public bool Disposed => _disposed;

        public override bool CanRead => true;

        public override bool CanSeek => false;

        public override bool CanWrite => false;

        public override long Length => throw new NotSupportedException();

        public override long Position
        {
            get => throw new NotSupportedException();
            set => throw new NotSupportedException();
        }

        public override int Read(byte[] buffer, int offset, int count) => Read(buffer.AsSpan(offset, count));

        public override int Read(Span<byte> buffer)
        {
            var remaining = Total - Interlocked.Read(ref _read);
            var count = (int)Math.Min(buffer.Length, remaining);
            buffer[..count].Fill(0xAB);
            Interlocked.Add(ref _read, count);
            return count;
        }

        public override ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default) =>
            ValueTask.FromResult(Read(buffer.Span));

        public override void Flush()
        {
        }

        public override long Seek(long offset, SeekOrigin origin) => throw new NotSupportedException();

        public override void SetLength(long value) => throw new NotSupportedException();

        public override void Write(byte[] buffer, int offset, int count) => throw new NotSupportedException();

        protected override void Dispose(bool disposing)
        {
            _disposed = true;
            base.Dispose(disposing);
        }
    }

    private sealed class TestHostEnvironment(string contentRoot) : Microsoft.Extensions.Hosting.IHostEnvironment
    {
        public string EnvironmentName { get; set; } = "Testing";

        public string ApplicationName { get; set; } = "Uzu.Api.Tests";

        public string ContentRootPath { get; set; } = contentRoot;

        public Microsoft.Extensions.FileProviders.IFileProvider ContentRootFileProvider { get; set; } = new Microsoft.Extensions.FileProviders.NullFileProvider();
    }
}
