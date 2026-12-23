using Uzu.Api.Features.DemoData;
using Uzu.Api.Features.Reports;
using Uzu.Api.Infrastructure.Auth;
using Uzu.Api.Infrastructure.Push;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Options;
using System.Runtime.ExceptionServices;

namespace Uzu.Api.Tests.Infrastructure;

/// <summary>
/// In-memory API host for tests: "Testing" environment, fake identity token validator,
/// photos in a temporary directory, push notifications recorded (never sent) and scheduled
/// jobs disabled (tests call them directly with a controlled clock), reports recorded (and still notified),
/// demo data enabled with its photo sources and manifest faked. <paramref name="overrides"/> replaces configuration values,
/// <paramref name="configureServices"/> services.
/// </summary>
public sealed class UzuApiFactory(
    string connectionString,
    IReadOnlyDictionary<string, string?>? overrides = null,
    string environment = "Testing",
    Action<IServiceCollection>? configureServices = null) : WebApplicationFactory<Program>
{
    public const string SigningKey = "test-signing-key-0123456789-abcdefghij";
    public const string IdentityHoldKey = "test-identity-hold-key-0123456789-abcdefghij";
    public const string AdminEmail = "admin@dogo.test";

    public string PhotoPath { get; } = Path.Combine(Path.GetTempPath(), "uzu-tests", Guid.NewGuid().ToString("N"));

    public RecordingPushSender PushSender { get; } = new();

    public RecordingReportNotifier ReportNotifier { get; } = new();

    public FakeDemoPhotoServer DemoPhotos { get; } = new();

    private ExceptionDispatchInfo? _startupFailure;

    private bool DevTools => environment is "Development" or "Testing" or "Demo";

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment(environment);

        var settings = new Dictionary<string, string?>
        {
            ["ConnectionStrings:Dogo"] = connectionString,
            // Like the configuration files: dev tools on only where they are allowed (Development, Testing, Demo).
            ["Auth:AllowDevLogin"] = DevTools ? "true" : "false",
            ["Auth:Jwt:SigningKey"] = SigningKey,
            ["Auth:IdentityHold:Key"] = IdentityHoldKey,
            ["Storage:Local:Path"] = PhotoPath,
            ["Admin:Emails:0"] = AdminEmail,
            ["BackgroundJobs:Enabled"] = "false",
            ["Notifications:Provider"] = "Log",
            ["DemoData:Enabled"] = DevTools ? "true" : "false",
            // Off for the suite (hundreds of requests a minute); RateLimitingTests turn it on.
            ["RateLimiting:Enabled"] = "false",
            ["DemoData:Photos:AvatarInterval"] = "00:00:00",
            ["DemoData:Photos:RetryDelay"] = "00:00:00",
        };
        foreach (var (key, value) in overrides ?? new Dictionary<string, string?>())
        {
            settings[key] = value;
        }

        builder.ConfigureAppConfiguration(config => config.AddInMemoryCollection(settings));
        builder.ConfigureTestServices(services =>
        {
            services.RemoveAll<IIdentityTokenValidator>();
            services.AddSingleton<IIdentityTokenValidator, FakeIdentityTokenValidator>();
            services.RemoveAll<IPushSender>();
            services.AddSingleton<IPushSender>(PushSender);
            services.RemoveAll<IReportNotifier>();
            services.AddScoped<AdminReportNotifier>();
            services.AddScoped(provider => ReportNotifier.Around(provider.GetRequiredService<AdminReportNotifier>()));
            services.AddHttpClient(DemoPhotoFetcher.HttpClientName).ConfigurePrimaryHttpMessageHandler(DemoPhotos.CreateHandler);
            // The tests have their own pictures: the committed manifest never changes what they see.
            services.RemoveAll<DemoPhotoManifest>();
            services.AddScoped(_ => new DemoPhotoManifest([.. DemoPhotos.Manifest]));
            configureServices?.Invoke(services);
            RecordStartupFailures(services);
        });
    }

    /// <summary>
    /// Starts the host, and reports the startup failure itself when the host fails to start.
    /// </summary>
    /// <remarks>
    /// The entry point (<c>Program</c>) runs on its own thread and starts the host there; the factory thread only waits
    /// for it. When the start fails (options validated on start), <c>app.RunAsync()</c> disposes the host at once, and
    /// the factory thread, if it is late, finds a disposed service provider and throws an
    /// <see cref="ObjectDisposedException"/> instead of the real failure (a race in <c>DeferredHostBuilder</c>). The
    /// failure is recorded on the entry point thread before the host is disposed, so it is surfaced here.
    /// </remarks>
    protected override IHost CreateHost(IHostBuilder builder)
    {
        try
        {
            return base.CreateHost(builder);
        }
        catch (ObjectDisposedException) when (Volatile.Read(ref _startupFailure) is { } failure)
        {
            failure.Throw();
            throw;
        }
    }

    /// <summary>Wraps the startup validation (<c>ValidateOnStart</c>) to keep the exception it throws.</summary>
    private void RecordStartupFailures(IServiceCollection services)
    {
        var descriptor = services.LastOrDefault(d => d.ServiceType == typeof(IStartupValidator));
        if (descriptor?.ImplementationType is not { } validatorType)
        {
            return;
        }

        services.Remove(descriptor);
        services.AddTransient<IStartupValidator>(provider => new RecordingStartupValidator(
            (IStartupValidator)ActivatorUtilities.CreateInstance(provider, validatorType),
            failure => Volatile.Write(ref _startupFailure, ExceptionDispatchInfo.Capture(failure))));
    }

    private sealed class RecordingStartupValidator(IStartupValidator inner, Action<Exception> record) : IStartupValidator
    {
        public void Validate()
        {
            try
            {
                inner.Validate();
            }
            catch (Exception exception)
            {
                record(exception);
                throw;
            }
        }
    }

    public override async ValueTask DisposeAsync()
    {
        await base.DisposeAsync();
        if (Directory.Exists(PhotoPath))
        {
            Directory.Delete(PhotoPath, recursive: true);
        }
    }
}
