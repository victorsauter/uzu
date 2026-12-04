using System.Globalization;
using System.Net;
using System.Text.RegularExpressions;

namespace Uzu.Api.Tests.Infrastructure;

/// <summary>
/// Counts the database commands an endpoint runs for one request, through the <c>Server-Timing</c> header of a second host
/// on the same database with <c>Diagnostics:RequestTiming</c> on. The account check of the middleware is measured on a
/// request the feed endpoint refuses before any query (<c>lat</c> without <c>lng</c>) and subtracted, so that the count
/// is the endpoint's own, whatever the middleware costs.
/// </summary>
public sealed partial class DatabaseRoundTrips(ApiFixture fixture) : IAsyncDisposable
{
    private const string AccountCheckOnly = "/api/v1/feed?lat=48.85";

    private readonly UzuApiFactory _factory = new(
        fixture.ConnectionString,
        new Dictionary<string, string?> { ["Diagnostics:RequestTiming:Enabled"] = "true" });

    [GeneratedRegex("""desc="(?<queries>\d+) queries"$""")]
    private static partial Regex QueryCount();

    /// <summary>The commands run by the endpoint behind <paramref name="url"/> (a GET answered 200) for the person of <paramref name="signedIn"/>.</summary>
    public async Task<int> EndpointCommandsAsync(HttpClient signedIn, string url)
    {
        var client = _factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = signedIn.DefaultRequestHeaders.Authorization;

        // Twice: the first request of a host may fill what the account check keeps between requests.
        await CommandsAsync(client, AccountCheckOnly, HttpStatusCode.BadRequest);
        var accountCheck = await CommandsAsync(client, AccountCheckOnly, HttpStatusCode.BadRequest);
        return await CommandsAsync(client, url, HttpStatusCode.OK) - accountCheck;
    }

    private static async Task<int> CommandsAsync(HttpClient client, string url, HttpStatusCode expected)
    {
        var response = await client.GetAsync(url, TestContext.Current.CancellationToken);
        Assert.True(
            response.StatusCode == expected,
            $"{url}: expected {expected}, got {response.StatusCode}: {await response.Content.ReadAsStringAsync(TestContext.Current.CancellationToken)}");
        var header = Assert.Single(response.Headers.GetValues("Server-Timing"));
        return int.Parse(QueryCount().Match(header).Groups["queries"].Value, CultureInfo.InvariantCulture);
    }

    public ValueTask DisposeAsync() => _factory.DisposeAsync();
}
