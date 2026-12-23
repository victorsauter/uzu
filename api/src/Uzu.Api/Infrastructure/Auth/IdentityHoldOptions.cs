using System.Text;
using Uzu.Api.Common;
using Microsoft.Extensions.Options;

namespace Uzu.Api.Infrastructure.Auth;

/// <summary>
/// Settings of the identity holds (ADR 0075): what makes a suspension or a block survive the deletion of the account.
/// Without a key the feature is off; Production refuses to start then (<see cref="Hosting.StartupChecks"/>).
/// </summary>
public sealed class IdentityHoldOptions
{
    public const string SectionName = "Auth:IdentityHold";
    public const int MinimumKeyBytes = 32;

    /// <summary>Key committed in <c>appsettings.Development.json</c>: public, so refused outside Development.</summary>
    public const string DevelopmentKey = "dev-only-identity-hold-key-not-for-production-0123456789";

    /// <summary>Longest accepted <see cref="Retention"/>: the privacy text of the app promises 12 months at most.</summary>
    public static readonly TimeSpan MaximumRetention = TimeSpan.FromDays(365);

    /// <summary>HMAC-SHA256 key (at least 32 bytes), used for nothing else. Set through the <c>Auth__IdentityHold__Key</c> environment variable.</summary>
    public string? Key { get; set; }

    /// <summary>How long a suspension or a block is held after the deletion of the account.</summary>
    public TimeSpan Retention { get; set; } = TimeSpan.FromDays(365);

    /// <summary>Whether holds are written and applied.</summary>
    public bool Enabled => !string.IsNullOrWhiteSpace(Key);
}

/// <summary>Startup checks of the identity holds. A missing key is accepted here: only Production needs one (<see cref="Hosting.StartupChecks"/>).</summary>
internal sealed class IdentityHoldOptionsValidator(IHostEnvironment environment) : IValidateOptions<IdentityHoldOptions>
{
    public ValidateOptionsResult Validate(string? name, IdentityHoldOptions options)
    {
        if (options.Retention <= TimeSpan.Zero || options.Retention > IdentityHoldOptions.MaximumRetention)
        {
            return ValidateOptionsResult.Fail(
                $"Auth:IdentityHold:Retention must be positive and at most {IdentityHoldOptions.MaximumRetention}, " +
                "the longest the privacy text of the app announces.");
        }

        if (!options.Enabled)
        {
            return ValidateOptionsResult.Success;
        }

        if (Encoding.UTF8.GetByteCount(options.Key!) < IdentityHoldOptions.MinimumKeyBytes)
        {
            return ValidateOptionsResult.Fail(
                $"Auth:IdentityHold:Key is shorter than {IdentityHoldOptions.MinimumKeyBytes} bytes. " +
                "Set it with the Auth__IdentityHold__Key environment variable.");
        }

        // The development key is in the repository: anyone could compute the hash of a known identity with it.
        return options.Key == IdentityHoldOptions.DevelopmentKey && !environment.IsDevelopment()
            ? ValidateOptionsResult.Fail(
                "Auth:IdentityHold:Key is the development key committed in appsettings.Development.json; " +
                "set a secret key with the Auth__IdentityHold__Key environment variable.")
            : ValidateOptionsResult.Success;
    }
}

/// <summary>Says once, at startup, that the identity holds are off because no key is set (never in Production, which does not start).</summary>
internal sealed partial class IdentityHoldNotice(IOptions<IdentityHoldOptions> options, ILogger<IdentityHoldNotice> logger) : IHostedService
{
    public Task StartAsync(CancellationToken cancellationToken)
    {
        if (!options.Value.Enabled && !BuildContext.IsOpenApiGeneration)
        {
            LogOff();
        }

        return Task.CompletedTask;
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;

    [LoggerMessage(Level = LogLevel.Warning, Message = "Auth:IdentityHold:Key is not set: a suspension or a block does not survive the deletion of the account. Set it with the Auth__IdentityHold__Key environment variable")]
    private partial void LogOff();
}
