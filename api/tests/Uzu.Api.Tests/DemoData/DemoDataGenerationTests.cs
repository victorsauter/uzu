using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Uzu.Api.Features.DemoData;
using Uzu.Api.Infrastructure.Storage;
using Uzu.Api.Tests.Infrastructure;
using static Uzu.Api.Tests.DemoData.DemoPhotoTests;

namespace Uzu.Api.Tests.DemoData;

/// <summary>
/// The life of a generation (ADR 0061): it belongs to the application and not to the request that asked for it, only one runs
/// at a time, and a failure or a shutdown leaves the previous data. Each test has a host of its own, whose photo storage it
/// can hold or break, listening on a real port: a client that leaves closes a connection, as a phone does (the in-memory test
/// server only gives up a request once the application has answered it).
/// </summary>
public sealed class DemoDataGenerationTests(ApiFixture fixture) : DemoDataTestBase(fixture)
{
    private const string Running = "demo.generation_running";

    private static readonly TimeSpan Patience = TimeSpan.FromSeconds(90);

    [Fact]
    public async Task A_generation_goes_on_to_the_end_when_its_client_leaves()
    {
        await using var host = Host();
        var client = host.Factory.CreateClient();
        await PostAsync(client, photos: false);
        var before = await MarieAsync();
        var previousFiles = host.Files();
        var held = host.HoldDownloads();
        using var leaving = CancellationTokenSource.CreateLinkedTokenSource(Ct);

        var request = client.PostAsJsonAsync(Url, new { photos = true }, leaving.Token);
        await held.Reached;
        await leaving.CancelAsync();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => request);

        // Still running, with nobody waiting for it.
        await AssertProblemAsync(await client.PostAsJsonAsync(Url, new { photos = false }, Ct), HttpStatusCode.Conflict, Running);
        Assert.Equal(before, await MarieAsync());
        held.Release();

        await UntilAsync(async () => await MarieAsync() != before && !host.Files().Intersect(previousFiles).Any());
        var status = (await client.GetFromJsonAsync<DemoDataStatusResponse>(Url, Json, Ct))!;
        Assert.True(status.Exists);
        Assert.Equal(TablePeopleCount + TableDogCount, status.Counts.Photos);
        Assert.NotEmpty(host.Factory.DemoPhotos.Requests);
        await UntilAsync(async () => (await client.PostAsJsonAsync(Url, new { photos = false }, Ct)).StatusCode == HttpStatusCode.OK);
        Assert.DoesNotContain(host.Logs.Entries, e => e.Level >= LogLevel.Error);
    }

    [Fact]
    public async Task A_second_generation_is_refused_while_one_runs()
    {
        await using var host = Host();
        var client = host.Factory.CreateClient();
        var held = host.HoldDownloads();

        var first = client.PostAsJsonAsync(Url, new { photos = true }, Ct);
        await held.Reached;

        foreach (var photos in new[] { true, false })
        {
            await AssertProblemAsync(await client.PostAsJsonAsync(Url, new { photos }, Ct), HttpStatusCode.Conflict, Running);
        }

        // Reading is not held up.
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync(Url, Ct)).StatusCode);
        held.Release();
        Assert.Equal(HttpStatusCode.OK, (await first).StatusCode);
        await PostAsync(client, photos: false);
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task A_failed_generation_keeps_the_previous_data_and_frees_the_place(bool clientLeaves)
    {
        await using var host = Host();
        var client = host.Factory.CreateClient();
        await PostAsync(client, photos: false);
        var before = await MarieAsync();
        var previousFiles = host.Files();
        var held = host.HoldDownloads();
        using var leaving = CancellationTokenSource.CreateLinkedTokenSource(Ct);

        var request = client.PostAsJsonAsync(Url, new { photos = true }, leaving.Token);
        await held.Reached;
        if (clientLeaves)
        {
            await leaving.CancelAsync();
            await Assert.ThrowsAnyAsync<OperationCanceledException>(() => request);
        }

        // Drawing fails too once the storage is broken: a real failure of the generation.
        host.Storage.Broken = true;
        held.Release();
        if (!clientLeaves)
        {
            Assert.Equal(HttpStatusCode.InternalServerError, (await request).StatusCode);
        }

        await UntilAsync(() => Task.FromResult(host.Logs.Entries.Any(e => e.Level >= LogLevel.Error)));
        await UntilAsync(() => Task.FromResult(host.Files().SequenceEqual(previousFiles)));
        Assert.Equal(before, await MarieAsync());
        host.Storage.Broken = false;
        await UntilAsync(async () => (await client.PostAsJsonAsync(Url, new { photos = false }, Ct)).StatusCode == HttpStatusCode.OK);
        if (clientLeaves)
        {
            Assert.Single(host.Logs.Entries, e => e.Level >= LogLevel.Error);
        }
    }

    [Theory]
    [InlineData(false, false)]
    [InlineData(true, false)]
    [InlineData(false, true)]
    [InlineData(true, true)]
    public async Task A_shutdown_stops_the_generation_keeps_the_previous_data_and_erases_the_new_files(bool whileStoring, bool clientLeft)
    {
        await using var host = Host();
        var client = host.Factory.CreateClient();
        await PostAsync(client, photos: false);
        var before = await MarieAsync();
        var previousFiles = host.Files();
        var held = whileStoring ? host.Storage.HoldSaves() : host.HoldDownloads();
        var lifetime = host.Factory.Services.GetRequiredService<IHostApplicationLifetime>();

        using var leaving = CancellationTokenSource.CreateLinkedTokenSource(Ct);
        var request = client.PostAsJsonAsync(Url, new { photos = true }, leaving.Token);
        await held.Reached;
        if (clientLeft)
        {
            await leaving.CancelAsync();
        }

        lifetime.StopApplication();
        held.Release();

        // The answer is whatever a stopping server gives; never a success.
        try
        {
            Assert.False((await request).IsSuccessStatusCode);
        }
        catch (Exception e) when (e is HttpRequestException or OperationCanceledException or ObjectDisposedException or IOException)
        {
        }

        await UntilAsync(() => Task.FromResult(host.Files().SequenceEqual(previousFiles)));
        Assert.Equal(before, await MarieAsync());
        // A write is never cut short: it would leave a file nobody knows.
        Assert.All(host.Files(), f => Assert.True(new FileInfo(f).Length > 0, f));
    }

    [Theory]
    [InlineData("Demo", 8)]
    [InlineData("Testing", 3)]
    [InlineData("Development", 3)]
    public async Task The_demo_environment_gives_the_photos_eight_minutes(string environment, int minutes)
    {
        await using var factory = new UzuApiFactory(Fixture.ConnectionString, environment: environment);
        factory.CreateClient();

        var options = factory.Services.GetRequiredService<IOptions<DemoDataOptions>>().Value;

        Assert.Equal(TimeSpan.FromMinutes(minutes), options.Photos.TotalTimeout);
    }

    [Fact]
    public async Task The_time_of_the_demo_environment_can_still_be_set()
    {
        await using var factory = new UzuApiFactory(
            Fixture.ConnectionString, new Dictionary<string, string?> { ["DemoData:Photos:TotalTimeout"] = "00:00:42" }, environment: "Demo");
        factory.CreateClient();

        Assert.Equal(TimeSpan.FromSeconds(42), factory.Services.GetRequiredService<IOptions<DemoDataOptions>>().Value.Photos.TotalTimeout);
    }

    private static async Task PostAsync(HttpClient client, bool photos)
    {
        var response = await client.PostAsJsonAsync(Url, new { photos }, Ct);
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
    }

    private static async Task UntilAsync(Func<Task<bool>> condition)
    {
        using var deadline = CancellationTokenSource.CreateLinkedTokenSource(Ct);
        deadline.CancelAfter(Patience);
        while (!await condition())
        {
            await Task.Delay(100, deadline.Token);
        }
    }

    /// <summary>The identifier of Marie's account: another one after each generation.</summary>
    private Task<Guid> MarieAsync() => WithDbAsync(db => db.Users.Where(u => u.ProviderSubject == "demo-marie-schmitt").Select(u => u.Id).SingleAsync(Ct));

    private TestHost Host()
    {
        var logs = new RecordedLogs();
        var storage = new StorageControl();
        var factory = new UzuApiFactory(Fixture.ConnectionString, configureServices: services =>
        {
            services.AddSingleton<ILoggerProvider>(logs);
            services.RemoveAll<IPhotoStorage>();
            services.AddSingleton<IPhotoStorage>(provider => new ControlledStorage(ActivatorUtilities.CreateInstance<LocalPhotoStorage>(provider), storage));
        });
        factory.DemoPhotos.Respond = Sources();
        factory.UseKestrel(0);
        return new TestHost(factory, logs, storage);
    }

    private sealed record TestHost(UzuApiFactory Factory, RecordedLogs Logs, StorageControl Storage) : IAsyncDisposable
    {
        public List<string> Files() => Directory.Exists(Factory.PhotoPath) ? [.. Directory.GetFiles(Factory.PhotoPath).Order(StringComparer.Ordinal)] : [];

        /// <summary>The photo sources answer only once released.</summary>
        public Held HoldDownloads()
        {
            var held = new Held();
            Factory.DemoPhotos.Delay = (_, cancellationToken) => held.WaitAsync(cancellationToken);
            return held;
        }

        public ValueTask DisposeAsync() => Factory.DisposeAsync();
    }

    /// <summary>A point of the generation the test waits for, and holds until it releases it.</summary>
    private sealed class Held
    {
        private readonly TaskCompletionSource _reached = new(TaskCreationOptions.RunContinuationsAsynchronously);
        private readonly TaskCompletionSource _released = new(TaskCreationOptions.RunContinuationsAsynchronously);

        public Task Reached => _reached.Task.WaitAsync(Patience, Ct);

        public void Release() => _released.TrySetResult();

        public Task WaitAsync(CancellationToken cancellationToken)
        {
            _reached.TrySetResult();
            return _released.Task.WaitAsync(cancellationToken);
        }
    }

    private sealed class StorageControl
    {
        public volatile bool Broken;

        public Held? Saves { get; private set; }

        public Held HoldSaves() => Saves = new Held();
    }

    private sealed class ControlledStorage(LocalPhotoStorage inner, StorageControl control) : IPhotoStorage
    {
        public async Task<string> SaveAsync(Stream content, string extension, CancellationToken cancellationToken)
        {
            if (control.Broken)
            {
                throw new IOException("The storage is broken.");
            }

            if (control.Saves is { } held)
            {
                await held.WaitAsync(cancellationToken);
            }

            return await inner.SaveAsync(content, extension, cancellationToken);
        }

        public Task<PhotoContent?> OpenReadAsync(string fileName, CancellationToken cancellationToken) => inner.OpenReadAsync(fileName, cancellationToken);

        public Task DeleteAsync(string fileName, CancellationToken cancellationToken) => inner.DeleteAsync(fileName, cancellationToken);
    }

    private sealed class RecordedLogs : ILoggerProvider
    {
        public ConcurrentQueue<(LogLevel Level, string Category, string Message)> Entries { get; } = new();

        public ILogger CreateLogger(string categoryName) => new Logger(this, categoryName);

        public void Dispose()
        {
        }

        private sealed class Logger(RecordedLogs logs, string category) : ILogger
        {
            public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

            public bool IsEnabled(LogLevel logLevel) => true;

            public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) =>
                logs.Entries.Enqueue((logLevel, category, $"{formatter(state, exception)} {exception?.GetType().Name}"));
        }
    }
}
