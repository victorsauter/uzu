using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Uzu.Api.Features.Auth;
using Uzu.Api.Features.Calendar;
using Uzu.Api.Infrastructure.Http;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace Uzu.Api.Tests.Calendar;

/// <summary>The calendar feed settings and the anonymous feed route (V2 spec §4.18, ADR 0059): lifecycle, secrecy, errors.</summary>
public sealed class CalendarFeedTests(ApiFixture fixture) : CalendarTestBase(fixture)
{
    [Fact]
    public async Task The_feed_is_off_until_it_is_enabled()
    {
        var alice = await PersonAsync("Alice");

        Assert.Equal(new CalendarFeedResponse(false, null, null, null), await GetFeedAsync(alice.Client));
    }

    [Fact]
    public async Task Enabling_is_idempotent_and_the_address_can_be_shown_again()
    {
        var alice = await PersonAsync("Alice");

        var enabled = await EnableFeedAsync(alice.Client);
        var again = await EnableFeedAsync(alice.Client);
        var shown = await GetFeedAsync(alice.Client);

        Assert.True(enabled.Enabled);
        Assert.NotNull(enabled.CreatedAt);
        Assert.Equal(enabled, again);
        Assert.Equal(enabled, shown);

        // https everywhere but on a local host, where the request's scheme is kept (the test server is http://localhost).
        Assert.StartsWith("http://localhost/api/v1/calendar/", enabled.Url, StringComparison.Ordinal);
        Assert.EndsWith(".ics", enabled.Url, StringComparison.Ordinal);
        Assert.Equal("webcal://" + enabled.Url![("http://".Length)..], enabled.WebcalUrl);
        Assert.Equal(CalendarFeedTokens.TokenLength, TokenOf(enabled.Url).Length);
    }

    [Fact]
    public async Task The_feed_of_a_member_is_theirs_alone()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");

        var url = (await EnableFeedAsync(alice.Client)).Url;

        Assert.False((await GetFeedAsync(bob.Client)).Enabled);
        Assert.NotEqual(url, (await EnableFeedAsync(bob.Client)).Url);
        Assert.Equal(url, (await GetFeedAsync(alice.Client)).Url);
    }

    [Fact]
    public async Task Resetting_replaces_the_address_and_the_old_one_stops_at_once()
    {
        var alice = await PersonAsync("Alice");
        var first = await EnableFeedAsync(alice.Client);
        Assert.Equal(HttpStatusCode.OK, (await ReadFeedAsync(first.Url!)).StatusCode);

        var second = await ResetFeedAsync(alice.Client);

        Assert.NotEqual(first.Url, second.Url);
        Assert.Equal(second, await GetFeedAsync(alice.Client));
        await AssertNotFoundAsync(await ReadFeedAsync(first.Url!));
        Assert.Equal(HttpStatusCode.OK, (await ReadFeedAsync(second.Url!)).StatusCode);
    }

    [Fact]
    public async Task Resetting_a_feed_that_is_off_is_a_conflict()
    {
        var alice = await PersonAsync("Alice");

        await AssertProblemAsync(await alice.Client.PostAsync("/api/v1/calendar-feed/reset", null, Ct), HttpStatusCode.Conflict, "calendar_feed.not_enabled");
        Assert.False((await GetFeedAsync(alice.Client)).Enabled);

        await EnableFeedAsync(alice.Client);
        Assert.Equal(HttpStatusCode.NoContent, (await alice.Client.DeleteAsync("/api/v1/calendar-feed", Ct)).StatusCode);
        await AssertProblemAsync(await alice.Client.PostAsync("/api/v1/calendar-feed/reset", null, Ct), HttpStatusCode.Conflict, "calendar_feed.not_enabled");
    }

    [Fact]
    public async Task Disabling_stops_the_address_at_once_is_idempotent_and_enabling_again_gives_a_new_one()
    {
        var alice = await PersonAsync("Alice");
        var first = await EnableFeedAsync(alice.Client);

        Assert.Equal(HttpStatusCode.NoContent, (await alice.Client.DeleteAsync("/api/v1/calendar-feed", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await alice.Client.DeleteAsync("/api/v1/calendar-feed", Ct)).StatusCode);

        Assert.Equal(new CalendarFeedResponse(false, null, null, null), await GetFeedAsync(alice.Client));
        await AssertNotFoundAsync(await ReadFeedAsync(first.Url!));

        var second = await EnableFeedAsync(alice.Client);
        Assert.NotEqual(first.Url, second.Url);
        await AssertNotFoundAsync(await ReadFeedAsync(first.Url!));
        Assert.Equal(HttpStatusCode.OK, (await ReadFeedAsync(second.Url!)).StatusCode);
    }

    [Fact]
    public async Task The_settings_need_an_access_token_and_a_suspended_account_cannot_change_them()
    {
        var anonymous = CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/v1/calendar-feed", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.PostAsync("/api/v1/calendar-feed", null, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.PostAsync("/api/v1/calendar-feed/reset", null, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.DeleteAsync("/api/v1/calendar-feed", Ct)).StatusCode);

        var alice = await PersonAsync("Alice");
        await SuspendAsync(alice.Id);
        await AssertProblemAsync(await alice.Client.PostAsync("/api/v1/calendar-feed", null, Ct), HttpStatusCode.Forbidden, "account.suspended");
        Assert.False((await GetFeedAsync(alice.Client)).Enabled);
    }

    [Fact]
    public async Task The_feed_is_served_as_a_private_calendar_to_a_client_without_credentials()
    {
        var alice = await PersonAsync("Alice");
        var url = (await EnableFeedAsync(alice.Client)).Url!;

        var response = await ReadFeedAsync(url);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("text/calendar", response.Content.Headers.ContentType?.MediaType);
        Assert.Equal("utf-8", response.Content.Headers.ContentType?.CharSet);
        AssertPrivateNoStore(response);
        Assert.Equal("inline", response.Content.Headers.ContentDisposition?.DispositionType);
        Assert.Equal("uzu.ics", response.Content.Headers.ContentDisposition?.FileName?.Trim('"'));
        Assert.NotNull(response.Headers.ETag);
        var body = await response.Content.ReadAsStringAsync(Ct);
        Assert.StartsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n", body, StringComparison.Ordinal);
        Assert.EndsWith("END:VCALENDAR\r\n", body, StringComparison.Ordinal);
        Assert.Contains("\r\nX-WR-CALNAME:Uzu\r\n", body, StringComparison.Ordinal);
        Assert.Contains("\r\nMETHOD:PUBLISH\r\n", body, StringComparison.Ordinal);
        Assert.Contains("\r\nREFRESH-INTERVAL;VALUE=DURATION:PT1H\r\n", body, StringComparison.Ordinal);
        Assert.Contains("\r\nX-PUBLISHED-TTL:PT1H\r\n", body, StringComparison.Ordinal);
        Assert.Empty(Events(body));
    }

    [Fact]
    public async Task Every_refusal_is_the_same_404()
    {
        var alice = await PersonAsync("Alice");
        var current = (await EnableFeedAsync(alice.Client)).Url!;
        var token = TokenOf(current);

        var rotatedPerson = await PersonAsync("Rotating");
        var old = (await EnableFeedAsync(rotatedPerson.Client)).Url!;
        await ResetFeedAsync(rotatedPerson.Client);

        var disabled = await PersonAsync("Disabled");
        var disabledUrl = (await EnableFeedAsync(disabled.Client)).Url!;
        await disabled.Client.DeleteAsync("/api/v1/calendar-feed", Ct);

        var deleted = await PersonAsync("Deleted");
        var deletedUrl = (await EnableFeedAsync(deleted.Client)).Url!;
        Assert.Equal(HttpStatusCode.NoContent, (await deleted.Client.DeleteAsync("/api/v1/me", Ct)).StatusCode);

        var suspended = await PersonAsync("Suspended");
        var suspendedUrl = (await EnableFeedAsync(suspended.Client)).Url!;
        await SuspendAsync(suspended.Id);

        // Right shape, wrong MAC: the identifier of Alice's feed with another member's MAC.
        var otherToken = TokenOf((await EnableFeedAsync((await PersonAsync("Other")).Client)).Url!);
        var forged = token[..22] + otherToken[22..];

        var client = CreateClient();
        var refusals = new List<string>
        {
            PathOf(old),
            PathOf(disabledUrl),
            PathOf(deletedUrl),
            PathOf(suspendedUrl),
            $"/api/v1/calendar/{CalendarFeedTokens.NewFeedId():N}.ics",
            $"/api/v1/calendar/{new string('A', CalendarFeedTokens.TokenLength)}.ics",
            $"/api/v1/calendar/{forged}.ics",
            "/api/v1/calendar/short.ics",
            $"/api/v1/calendar/{token}x.ics",
            $"/api/v1/calendar/{token[..43]}!.ics",
            $"/api/v1/calendar/{new string('é', CalendarFeedTokens.TokenLength)}.ics",
        };
        string? expected = null;
        foreach (var path in refusals)
        {
            var response = await client.GetAsync(path, Ct);
            Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
            var observed = await ObservableAsync(response);
            Assert.Contains("calendar_feed.not_found", observed, StringComparison.Ordinal);
            expected ??= observed;
            Assert.True(expected == observed, $"{path}: {observed}");
            Assert.Null(response.Headers.ETag);
        }

        // The live addresses still work, a suspended account's feed comes back with the account.
        Assert.Equal(HttpStatusCode.OK, (await ReadFeedAsync(current)).StatusCode);
        await SuspendAsync(suspended.Id, suspended: false);
        Assert.Equal(HttpStatusCode.OK, (await ReadFeedAsync(suspendedUrl)).StatusCode);
    }

    [Fact]
    public async Task A_bearer_token_is_neither_needed_nor_looked_at()
    {
        var alice = await PersonAsync("Alice");
        var url = (await EnableFeedAsync(alice.Client)).Url!;

        var client = CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", "not-a-token");

        Assert.Equal(HttpStatusCode.OK, (await ReadFeedAsync(url, client)).StatusCode);
    }

    [Fact]
    public async Task The_etag_is_stable_and_a_matching_request_gets_a_304()
    {
        var alice = await PersonAsync("Alice");
        var url = (await EnableFeedAsync(alice.Client)).Url!;
        await CreateWalkAsync(alice.Client);

        var first = await ReadFeedAsync(url);
        var second = await ReadFeedAsync(url);
        var etag = first.Headers.ETag!;
        Assert.Equal(etag, second.Headers.ETag);
        Assert.False(etag.IsWeak);
        Assert.Equal(await first.Content.ReadAsStringAsync(Ct), await second.Content.ReadAsStringAsync(Ct));

        foreach (var header in new[] { etag.ToString(), "W/" + etag.Tag, "\"other\", " + etag, "*" })
        {
            var request = new HttpRequestMessage(HttpMethod.Get, PathOf(url));
            request.Headers.TryAddWithoutValidation("If-None-Match", header);
            var conditional = await CreateClient().SendAsync(request, Ct);

            Assert.Equal(HttpStatusCode.NotModified, conditional.StatusCode);
            Assert.Equal(etag, conditional.Headers.ETag);
            AssertPrivateNoStore(conditional);
            Assert.Empty(await conditional.Content.ReadAsStringAsync(Ct));
        }

        var stale = new HttpRequestMessage(HttpMethod.Get, PathOf(url));
        stale.Headers.TryAddWithoutValidation("If-None-Match", "\"stale\"");
        Assert.Equal(HttpStatusCode.OK, (await CreateClient().SendAsync(stale, Ct)).StatusCode);
    }

    [Fact]
    public async Task The_etag_changes_when_a_registration_changes_the_feed()
    {
        var alice = await PersonAsync("Alice");
        var bob = await DogOwnerAsync("bob");
        var url = (await EnableFeedAsync(bob.Client)).Url!;
        var walk = await CreateWalkAsync(alice.Client);
        var before = (await ReadFeedAsync(url)).Headers.ETag;

        await RegisterOkAsync(bob.Client, walk.Id, bob.Dog.Id);

        var after = await ReadFeedAsync(url);
        Assert.NotEqual(before, after.Headers.ETag);
        Assert.Single(Events(await after.Content.ReadAsStringAsync(Ct)));
    }

    [Fact]
    public async Task The_database_keeps_nothing_from_which_the_address_can_be_rebuilt_without_the_server_key()
    {
        var alice = await PersonAsync("Alice");
        var url = (await EnableFeedAsync(alice.Client)).Url!;
        var token = TokenOf(url);
        var stored = await WithDbAsync(db => db.Users.Where(u => u.Id == alice.Id).Select(u => u.CalendarFeedId).SingleAsync(Ct));

        // Only the random identifier is stored: it is not the token, nor enough to compute it without the key.
        Assert.NotNull(stored);
        Assert.NotEqual(token, stored.Value.ToString());
        Assert.Equal(token, new CalendarFeedTokens(UzuApiFactory.SigningKey).Create(stored.Value));
        Assert.NotEqual(token, new CalendarFeedTokens("another-signing-key-0123456789-abcdefghij").Create(stored.Value));

        // A server with another key does not accept the address, whoever holds the same database.
        await using var other = new UzuApiFactory(Fixture.ConnectionString, new Dictionary<string, string?>
        {
            ["Auth:Jwt:SigningKey"] = "another-signing-key-0123456789-abcdefghij",
        });
        await AssertNotFoundAsync(await other.CreateClient().GetAsync(PathOf(url), Ct));
        Assert.Equal(HttpStatusCode.OK, (await ReadFeedAsync(url)).StatusCode);
    }

    [Fact]
    public async Task The_token_is_url_safe_and_unique_per_member_and_per_reset()
    {
        var seen = new HashSet<string>();
        var people = new List<Person>();
        for (var i = 0; i < 5; i++)
        {
            people.Add(await PersonAsync($"Person{i}"));
        }

        foreach (var person in people)
        {
            seen.Add(TokenOf((await EnableFeedAsync(person.Client)).Url!));
            seen.Add(TokenOf((await ResetFeedAsync(person.Client)).Url!));
        }

        Assert.Equal(10, seen.Count);
        Assert.All(seen, token => Assert.Matches("^[A-Za-z0-9_-]{44}$", token));
    }

    [Fact]
    public async Task A_deleted_account_takes_its_feed_with_it()
    {
        var alice = await PersonAsync("Alice");
        await EnableFeedAsync(alice.Client);

        Assert.Equal(HttpStatusCode.NoContent, (await alice.Client.DeleteAsync("/api/v1/me", Ct)).StatusCode);

        Assert.Equal(0, await WithDbAsync(db => db.Users.CountAsync(u => u.CalendarFeedId != null, Ct)));
    }

    [Fact]
    public void Rate_limiting_has_a_generous_default_for_the_feed()
    {
        var limit = new RateLimitingOptions().CalendarFeed;

        Assert.True(limit.PermitLimit >= 100);
        Assert.True(limit.Window >= TimeSpan.FromMinutes(1));
    }

    [Fact]
    public async Task The_feed_is_limited_per_client_address_and_the_settings_by_the_write_limits()
    {
        await using var limited = new UzuApiFactory(Fixture.ConnectionString, new Dictionary<string, string?>
        {
            ["RateLimiting:Enabled"] = "true",
            ["RateLimiting:Auth:PermitLimit"] = "1000",
            ["RateLimiting:Writes:PermitLimit"] = "1000",
            ["RateLimiting:SensitiveWrites:PermitLimit"] = "2",
            ["RateLimiting:CalendarFeed:PermitLimit"] = "3",
        });
        var alice = await SignedInOnAsync(limited, "alice");

        // Enabling, resetting and disabling are sensitive writes: the third is refused.
        Assert.Equal(HttpStatusCode.OK, (await alice.PostAsync("/api/v1/calendar-feed", null, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await alice.PostAsync("/api/v1/calendar-feed/reset", null, Ct)).StatusCode);
        await AssertProblemAsync(await alice.DeleteAsync("/api/v1/calendar-feed", Ct), HttpStatusCode.TooManyRequests, "rate_limit.exceeded");

        // Reading the settings is a plain read; the anonymous feed has its own limit per address, wrong tokens included.
        Assert.Equal(HttpStatusCode.OK, (await alice.GetAsync("/api/v1/calendar-feed", Ct)).StatusCode);
        var anonymous = limited.CreateClient();
        var path = $"/api/v1/calendar/{new string('A', CalendarFeedTokens.TokenLength)}.ics";
        for (var i = 0; i < 3; i++)
        {
            Assert.Equal(HttpStatusCode.NotFound, (await anonymous.GetAsync(path, Ct)).StatusCode);
        }

        var refused = await anonymous.GetAsync(path, Ct);
        await AssertProblemAsync(refused, HttpStatusCode.TooManyRequests, "rate_limit.exceeded");
        Assert.True(refused.Headers.Contains("Retry-After"));
        Assert.Equal(HttpStatusCode.OK, (await alice.GetAsync("/api/v1/calendar-feed", Ct)).StatusCode);
    }

    [Fact]
    public async Task The_public_base_address_can_be_configured()
    {
        await using var configured = new UzuApiFactory(Fixture.ConnectionString, new Dictionary<string, string?>
        {
            ["Calendar:PublicBaseUrl"] = "https://api.uzu.example/",
        });
        var alice = await SignedInOnAsync(configured, "alice");

        var response = (await (await alice.PostAsync("/api/v1/calendar-feed", null, Ct)).Content.ReadFromJsonAsync<CalendarFeedResponse>(Json, Ct))!;

        Assert.StartsWith("https://api.uzu.example/api/v1/calendar/", response.Url, StringComparison.Ordinal);
        Assert.StartsWith("webcal://api.uzu.example/api/v1/calendar/", response.WebcalUrl, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("http", "localhost", "http://localhost")]
    [InlineData("http", "localhost:5080", "http://localhost:5080")]
    [InlineData("http", "127.0.0.1:5080", "http://127.0.0.1:5080")]
    [InlineData("http", "[::1]:5080", "http://[::1]:5080")]
    [InlineData("http", "dev.localhost", "http://dev.localhost")]
    [InlineData("http", "api.example.com", "https://api.example.com")]
    [InlineData("https", "api.example.com:8443", "https://api.example.com:8443")]
    [InlineData("http", "192.168.1.20:5080", "https://192.168.1.20:5080")]
    public void The_base_address_is_https_except_on_a_local_host(string scheme, string host, string expected)
    {
        var context = new DefaultHttpContext();
        context.Request.Scheme = scheme;
        context.Request.Host = new HostString(host);

        Assert.Equal(expected, CalendarFeedEndpoints.BaseAddress(new CalendarOptions(), context.Request));
    }

    [Fact]
    public async Task A_request_carrying_the_token_leaves_no_trace_of_it_in_the_logs()
    {
        // Everything is logged, down to Trace, by every category, with scopes and exceptions; the rate limit is crossed too.
        var logs = new CapturingLoggerProvider();
        await using var factory = new UzuApiFactory(Fixture.ConnectionString, new Dictionary<string, string?>
        {
            ["RateLimiting:Enabled"] = "true",
            ["RateLimiting:Auth:PermitLimit"] = "1000",
            ["RateLimiting:Writes:PermitLimit"] = "1000",
            ["RateLimiting:SensitiveWrites:PermitLimit"] = "1000",
            ["RateLimiting:CalendarFeed:PermitLimit"] = "4",
        });
        await using var logged = factory.WithWebHostBuilder(builder => builder.ConfigureLogging(logging =>
        {
            logging.SetMinimumLevel(LogLevel.Trace);
            logging.AddProvider(logs);
        }));
        var alice = await SignedInOnAsync(logged, "alice");
        var url = (await (await alice.PostAsync("/api/v1/calendar-feed", null, Ct)).Content.ReadFromJsonAsync<CalendarFeedResponse>(Json, Ct))!.Url!;
        var token = TokenOf(url);
        var feedId = await WithDbAsync(db => db.Users.Select(u => u.CalendarFeedId).SingleAsync(u => u != null, Ct));
        var anonymous = logged.CreateClient();

        Assert.Equal(HttpStatusCode.OK, (await anonymous.GetAsync(PathOf(url), Ct)).StatusCode);
        var conditional = new HttpRequestMessage(HttpMethod.Get, PathOf(url));
        conditional.Headers.TryAddWithoutValidation("If-None-Match", (await anonymous.GetAsync(PathOf(url), Ct)).Headers.ETag!.ToString());
        Assert.Equal(HttpStatusCode.NotModified, (await anonymous.SendAsync(conditional, Ct)).StatusCode);
        // The last character carries two bits of the signature: one token in four already ends with « A ».
        var tampered = token[..43] + (token[43] == 'A' ? 'Q' : 'A');
        Assert.Equal(HttpStatusCode.NotFound, (await anonymous.GetAsync($"/api/v1/calendar/{tampered}.ics", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await anonymous.GetAsync(PathOf(url), Ct)).StatusCode);

        var text = logs.Text();
        Assert.NotEmpty(logs.Entries);
        foreach (var entry in logs.Entries.Where(e => e.Contains(token[..22], StringComparison.Ordinal) || e.Contains(token[22..], StringComparison.Ordinal) || e.Contains(feedId!.Value.ToString(), StringComparison.OrdinalIgnoreCase)))
        {
            Assert.Fail(entry);
        }

        Assert.DoesNotContain(token, text, StringComparison.Ordinal);
        Assert.DoesNotContain(token[..22], text, StringComparison.Ordinal);
        Assert.DoesNotContain(token[22..], text, StringComparison.Ordinal);
        Assert.DoesNotContain(feedId!.Value.ToString(), text, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(logs.Entries, entry => entry.StartsWith("Microsoft.AspNetCore.Hosting.Diagnostics", StringComparison.Ordinal));
    }

    private static void AssertPrivateNoStore(HttpResponseMessage response)
    {
        Assert.True(response.Headers.CacheControl?.Private);
        Assert.True(response.Headers.CacheControl?.NoStore);
    }

    private static async Task AssertNotFoundAsync(HttpResponseMessage response)
    {
        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
        Assert.Contains("calendar_feed.not_found", await response.Content.ReadAsStringAsync(Ct), StringComparison.Ordinal);
    }

    private static async Task<HttpClient> SignedInOnAsync(WebApplicationFactory<Program> factory, string subject)
    {
        var response = await factory.CreateClient().PostAsJsonAsync("/api/v1/auth/dev", new { subject, displayName = subject }, Ct);
        var session = (await response.Content.ReadFromJsonAsync<SessionResponse>(Json, Ct))!;
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", session.AccessToken);
        return client;
    }

    /// <summary>Records everything written to the log: formatted messages, structured values, scopes and exceptions.</summary>
    private sealed class CapturingLoggerProvider : ILoggerProvider, ISupportExternalScope
    {
        private IExternalScopeProvider _scopes = new LoggerExternalScopeProvider();

        public List<string> Entries { get; } = [];

        public string Text() => string.Join('\n', Entries);

        public ILogger CreateLogger(string categoryName) => new CapturingLogger(this, categoryName);

        public void SetScopeProvider(IExternalScopeProvider scopeProvider) => _scopes = scopeProvider;

        public void Dispose()
        {
        }

        private sealed class CapturingLogger(CapturingLoggerProvider owner, string category) : ILogger
        {
            public IDisposable? BeginScope<TState>(TState state) where TState : notnull => owner._scopes.Push(state);

            public bool IsEnabled(LogLevel logLevel) => true;

            public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
            {
                var parts = new List<string> { category, formatter(state, exception) };
                if (state is IEnumerable<KeyValuePair<string, object?>> values)
                {
                    parts.AddRange(values.Select(v => $"{v.Key}={v.Value}"));
                }

                owner._scopes.ForEachScope(
                    static (scope, list) =>
                    {
                        list.Add(scope?.ToString() ?? "");
                        if (scope is IEnumerable<KeyValuePair<string, object?>> pairs)
                        {
                            list.AddRange(pairs.Select(v => $"{v.Key}={v.Value}"));
                        }
                    },
                    parts);
                if (exception is not null)
                {
                    parts.Add(exception.ToString());
                }

                lock (owner.Entries)
                {
                    owner.Entries.Add(string.Join(" | ", parts));
                }
            }
        }
    }
}
