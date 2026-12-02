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

/// <summary>Downloading the demo photos (avatars and breed photos, see <see cref="DemoPhotoFetcher"/>).</summary>
public sealed class DemoPhotoOptions
{
    /// <summary>
    /// Sent with every download. Generic on purpose (no personal data); Wikimedia grants higher
    /// rate limits to a user agent with a contact, which a developer may add locally.
    /// </summary>
    public string UserAgent { get; set; } = "uzu-demo-data/1.0 (development seed data)";

    /// <summary>Time allowed for each request.</summary>
    public TimeSpan Timeout { get; set; } = TimeSpan.FromSeconds(10);

    /// <summary>
    /// Time allowed for the download phase (breed lookups and downloads, the waits for a throttled lookup included); a picture not
    /// downloaded by then is replaced by a drawn one (see <see cref="DemoPhotoFetcher"/>). The rest of the request (drawing, storing the
    /// drawn files) comes on top of it.
    /// </summary>
    public TimeSpan TotalTimeout { get; set; } = TimeSpan.FromSeconds(75);

    /// <summary>Downloads in progress at the same time, from each of the two sources (DiceBear for the avatars, Wikimedia for the breed photos).</summary>
    public int MaxParallelDownloads { get; set; } = 4;

    /// <summary>Attempts for each request of the breed lookup (Wikipedia and Commons), the first one included.</summary>
    public int LookupAttempts { get; set; } = 3;

    /// <summary>Attempts for the download of one image, the first one included.</summary>
    public int DownloadAttempts { get; set; } = 5;

    /// <summary>Wait before a second attempt (multiplied by the number of attempts already made; a <c>Retry-After</c> header wins, up to 3 s for an image and <see cref="MaxRetryAfter"/> for a lookup).</summary>
    public TimeSpan RetryDelay { get; set; } = TimeSpan.FromMilliseconds(500);

    /// <summary>
    /// Breeds looked up per request pair (the MediaWiki APIs accept up to 50 titles). Few requests matter more than small batches: Wikimedia
    /// answers 429 to an anonymous client above about 10 API requests a minute, and the demo set has 55 breeds (2 pairs of requests).
    /// </summary>
    public int LookupBatchSize { get; set; } = 30;

    /// <summary>
    /// API lookup requests (Wikipedia and Commons together) one generation may make, retries not counted. The lookups of the breed lead photos are
    /// always made (4 for the 55 breeds of the set); the optional ones, which complete a picture (a fallback image of a breed whose lead
    /// photo is not free, the photos of the mixed breeds), stop once this is reached. Wikimedia answers 429 to an anonymous client above
    /// about 10 requests a minute: stay well under.
    /// </summary>
    public int MaxLookupRequests { get; set; } = 6;

    /// <summary>Longest <c>Retry-After</c> waited for on a lookup request (measured: 20 to 50 s); a longer one fails the batch at once.</summary>
    public TimeSpan MaxRetryAfter { get; set; } = TimeSpan.FromSeconds(50);

    /// <summary>How long the result of a breed lookup is reused by the next generations of the same process; zero turns the reuse off.</summary>
    public TimeSpan LookupCacheLifetime { get; set; } = TimeSpan.FromHours(6);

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
