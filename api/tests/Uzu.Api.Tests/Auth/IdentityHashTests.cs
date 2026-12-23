using Uzu.Api.Features.Auth;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Auth;
using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Uzu.Api.Tests.Auth;

/// <summary>ADR 0075, what needs no database: the keyed hash, the columns of a hold, the settings and the startup warning.</summary>
public sealed class IdentityHashTests
{
    private const string Key = UzuApiFactory.IdentityHoldKey;

    [Fact]
    public void The_hash_is_the_hmac_of_the_provider_and_the_subject()
    {
        // Computed apart: printf 'Apple\nsubject-1' | openssl dgst -sha256 -hmac "$KEY". Changing it orphans the stored holds.
        Assert.Equal(
            "0452ccac79efd19d1beb659a988b2c9a5e9ec9a87242e8736cf6e44364b8b46d",
            IdentityHolds.Hash(Key, IdentityProvider.Apple, "subject-1"));
    }

    [Fact]
    public void Another_key_another_provider_or_another_subject_gives_another_hash()
    {
        string[] hashes =
        [
            IdentityHolds.Hash(Key, IdentityProvider.Apple, "subject-1"),
            IdentityHolds.Hash("another-identity-hold-key-0123456789-abcdef", IdentityProvider.Apple, "subject-1"),
            IdentityHolds.Hash(Key, IdentityProvider.Google, "subject-1"),
            IdentityHolds.Hash(Key, IdentityProvider.Apple, "subject-2"),
        ];

        Assert.Equal(hashes.Length, hashes.Distinct().Count());
        Assert.All(hashes, hash => Assert.Matches("^[0-9a-f]{64}$", hash));
    }

    [Fact]
    public void A_hold_has_no_other_column_than_the_hash_its_kind_its_expiry_and_the_blocker()
    {
        using var db = new UzuDbContext(
            new DbContextOptionsBuilder<UzuDbContext>().UseNpgsql("Host=unused", npgsql => npgsql.UseNetTopologySuite()).Options,
            TimeProvider.System);

        // A new column is a new piece of data kept about someone who asked for erasure: ADR 0075 decides it, not a refactoring.
        Assert.Equal(
            ["BlockerId", "ExpiresAt", "Id", "IdentityHash", "Kind"],
            db.Model.FindEntityType(typeof(IdentityHold))!.GetProperties().Select(p => p.Name).Order(StringComparer.Ordinal));
    }

    [Theory]
    [InlineData("Development", IdentityHoldOptions.DevelopmentKey, 365, true)]
    [InlineData("Testing", IdentityHoldOptions.DevelopmentKey, 365, false)]
    [InlineData("Demo", IdentityHoldOptions.DevelopmentKey, 365, false)]
    [InlineData("Production", IdentityHoldOptions.DevelopmentKey, 365, false)]
    [InlineData("Production", Key, 365, true)]
    [InlineData("Production", Key, 1, true)]
    [InlineData("Production", Key, 0, false)]
    [InlineData("Production", Key, -1, false)]
    [InlineData("Production", Key, 366, false)]
    [InlineData("Demo", "too-short", 365, false)]
    // A missing key is not this validator's concern: StartupChecks refuses it, in Production only.
    [InlineData("Demo", null, 365, true)]
    [InlineData("Demo", "", 365, true)]
    [InlineData("Development", " ", 365, true)]
    public void The_settings_are_checked(string environment, string? key, int retentionDays, bool accepted)
    {
        var result = new IdentityHoldOptionsValidator(new HostEnvironment(environment)).Validate(
            null, new IdentityHoldOptions { Key = key, Retention = TimeSpan.FromDays(retentionDays) });

        Assert.Equal(accepted, result.Succeeded);
        if (!accepted && !string.IsNullOrEmpty(key))
        {
            Assert.DoesNotContain(key, result.FailureMessage, StringComparison.Ordinal);
        }
    }

    [Fact]
    public void The_retention_is_365_days_by_default() =>
        Assert.Equal(TimeSpan.FromDays(365), new IdentityHoldOptions().Retention);

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData(" ")]
    public async Task Without_a_key_one_warning_is_logged_at_startup(string? key)
    {
        var logger = new RecordingLogger();

        await new IdentityHoldNotice(Options.Create(new IdentityHoldOptions { Key = key }), logger).StartAsync(CancellationToken.None);

        var (level, message) = Assert.Single(logger.Entries);
        Assert.Equal(LogLevel.Warning, level);
        Assert.Contains("Auth__IdentityHold__Key", message, StringComparison.Ordinal);
    }

    [Fact]
    public async Task With_a_key_nothing_is_logged_at_startup()
    {
        var logger = new RecordingLogger();

        await new IdentityHoldNotice(Options.Create(new IdentityHoldOptions { Key = Key }), logger).StartAsync(CancellationToken.None);

        Assert.Empty(logger.Entries);
    }

    private sealed class RecordingLogger : ILogger<IdentityHoldNotice>
    {
        public List<(LogLevel Level, string Message)> Entries { get; } = [];

        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

        public bool IsEnabled(LogLevel logLevel) => true;

        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter) =>
            Entries.Add((logLevel, formatter(state, exception)));
    }

    private sealed class HostEnvironment(string name) : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = name;

        public string ApplicationName { get; set; } = "Uzu.Api";

        public string ContentRootPath { get; set; } = "";

        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }
}
