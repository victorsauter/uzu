using Uzu.Api.Common;
using Uzu.Api.Infrastructure.Auth;
using Microsoft.Extensions.Options;

namespace Uzu.Api.Features.DemoData;

public sealed class DemoDataOptions
{
    public const string SectionName = "DemoData";

    /// <summary>
    /// Enables <c>/dev/demo-data</c>. Only allowed in Development, Testing and Demo (<see cref="UzuEnvironments"/>), and requires
    /// <c>Auth:AllowDevLogin</c> since demo accounts sign in through the dev sign-in.
    /// </summary>
    public bool Enabled { get; set; }

    public DemoPhotoOptions Photos { get; set; } = new();
}

/// <summary>Fetching the demo pictures: curated photos and drawn avatars (see <see cref="DemoPhotoFetcher"/>).</summary>
public sealed class DemoPhotoOptions
{
    /// <summary>
    /// The folder of the local photo pack (ADR 0061), relative to the application folder if not absolute; empty for none. Its
    /// files are named <c>{source}-{sourceId}.jpg</c> (or <c>.jpeg</c>, <c>.png</c>, <c>.webp</c>) after the entries of the
    /// manifest, and come before their address.
    /// </summary>
    public string PackDirectory { get; set; } = "";

    /// <summary>
    /// Sent with every download. Generic on purpose (no personal data); Wikimedia grants higher
    /// rate limits to a user agent with a contact, which a developer may add locally.
    /// </summary>
    public string UserAgent { get; set; } = "uzu-demo-data/1.0 (development seed data)";

    /// <summary>Time allowed for each request.</summary>
    public TimeSpan Timeout { get; set; } = TimeSpan.FromSeconds(10);

    /// <summary>
    /// Time allowed for all the downloads, the waits asked by <c>Retry-After</c> included; a picture not downloaded by then is
    /// replaced by its fallback. The rest of the request (drawing, storing) comes on top of it.
    /// </summary>
    public TimeSpan TotalTimeout { get; set; } = TimeSpan.FromSeconds(180);

    /// <summary>Downloads in progress at the same time from each host (the Wikimedia servers get two at most, whatever this says).</summary>
    public int MaxParallelDownloads { get; set; } = 4;

    /// <summary>Attempts for each download, the first one included.</summary>
    public int DownloadAttempts { get; set; } = 5;

    /// <summary>Wait before a second attempt (multiplied by the number of attempts already made; a <c>Retry-After</c> header wins).</summary>
    public TimeSpan RetryDelay { get; set; } = TimeSpan.FromMilliseconds(500);

    /// <summary>Minimum delay between two avatar requests: DiceBear limits PNG avatars to 10 per second.</summary>
    public TimeSpan AvatarInterval { get; set; } = TimeSpan.FromMilliseconds(150);
}

/// <summary>Startup checks: demo data is a development tool, refused outside the allowed environments (ADR 0031).</summary>
internal sealed class DemoDataOptionsValidator(IHostEnvironment environment, IOptions<AuthOptions> authOptions) : IValidateOptions<DemoDataOptions>
{
    public ValidateOptionsResult Validate(string? name, DemoDataOptions options)
    {
        if (!options.Enabled)
        {
            return ValidateOptionsResult.Success;
        }

        if (!environment.AllowsDevTools())
        {
            return ValidateOptionsResult.Fail(
                $"DemoData:Enabled must not be enabled in the '{environment.EnvironmentName}' environment: " +
                $"only {string.Join(" and ", UzuEnvironments.DevToolEnvironments)} allow it.");
        }

        return authOptions.Value.AllowDevLogin
            ? ValidateOptionsResult.Success
            : ValidateOptionsResult.Fail("DemoData:Enabled requires Auth:AllowDevLogin: demo accounts sign in through the dev sign-in.");
    }
}
