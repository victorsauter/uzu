using System.Net;
using System.Net.Http.Json;
using System.Text.RegularExpressions;
using Uzu.Api.Features.Calendar;
using Uzu.Api.Tests.Care;
using Uzu.Api.Tests.Infrastructure;

namespace Uzu.Api.Tests.Calendar;

/// <summary>Helpers of the calendar feed tests: the feed settings, the anonymous feed and a tiny iCalendar reader.</summary>
public abstract partial class CalendarTestBase(ApiFixture fixture) : CareTestBase(fixture)
{
    /// <summary>One <c>VEVENT</c>: its own properties (the alarm's are in <see cref="Alarm"/>), values unescaped except for text escapes kept as written.</summary>
    protected sealed record Event(Dictionary<string, string> Properties, Dictionary<string, string> Alarm)
    {
        public string this[string name] => Properties[name];

        public bool Has(string name) => Properties.ContainsKey(name);
    }

    protected static async Task<CalendarFeedResponse> GetFeedAsync(HttpClient client) =>
        await OkAsync<CalendarFeedResponse>(await client.GetAsync("/api/v1/calendar-feed", Ct));

    protected static async Task<CalendarFeedResponse> EnableFeedAsync(HttpClient client) =>
        await OkAsync<CalendarFeedResponse>(await client.PostAsync("/api/v1/calendar-feed", null, Ct));

    protected static async Task<CalendarFeedResponse> ResetFeedAsync(HttpClient client) =>
        await OkAsync<CalendarFeedResponse>(await client.PostAsync("/api/v1/calendar-feed/reset", null, Ct));

    /// <summary>The path and query of a feed URL, to call it through the test server.</summary>
    protected static string PathOf(string url) => new Uri(url).PathAndQuery;

    /// <summary>The 44-character token of a feed URL.</summary>
    protected static string TokenOf(string url)
    {
        var match = TokenPattern().Match(url);
        Assert.True(match.Success, url);
        return match.Groups[1].Value;
    }

    /// <summary>Reads the feed at <paramref name="url"/> with no credentials at all, as a calendar app does.</summary>
    protected Task<HttpResponseMessage> ReadFeedAsync(string url, HttpClient? anonymous = null) =>
        (anonymous ?? CreateClient()).GetAsync(PathOf(url), Ct);

    protected async Task<string> FeedBodyAsync(string url)
    {
        var response = await ReadFeedAsync(url);
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
        return await response.Content.ReadAsStringAsync(Ct);
    }

    /// <summary>Enables the feed of <paramref name="person"/> and returns what a calendar app downloads.</summary>
    protected async Task<string> FeedOfAsync(Person person) => await FeedBodyAsync((await EnableFeedAsync(person.Client)).Url!);

    /// <summary>Unfolds the content lines (RFC 5545 §3.1).</summary>
    protected static List<string> Lines(string body)
    {
        Assert.EndsWith("\r\n", body, StringComparison.Ordinal);
        var lines = new List<string>();
        foreach (var line in body[..^2].Split("\r\n"))
        {
            if (line.StartsWith(' ') && lines.Count > 0)
            {
                lines[^1] += line[1..];
            }
            else
            {
                lines.Add(line);
            }
        }

        return lines;
    }

    protected static List<Event> Events(string body)
    {
        var events = new List<Event>();
        Dictionary<string, string>? current = null;
        Dictionary<string, string>? alarm = null;
        foreach (var line in Lines(body))
        {
            switch (line)
            {
                case "BEGIN:VEVENT":
                    current = [];
                    alarm = new Dictionary<string, string>();
                    events.Add(new Event(current, alarm));
                    break;
                case "END:VEVENT":
                    current = null;
                    break;
                case "BEGIN:VALARM":
                    current = alarm;
                    break;
                case "END:VALARM":
                    current = events[^1].Properties;
                    break;
                default:
                    if (current is not null)
                    {
                        var colon = line.IndexOf(':', StringComparison.Ordinal);
                        current[line[..colon]] = line[(colon + 1)..];
                    }

                    break;
            }
        }

        return events;
    }

    protected static Event EventWithUid(string body, string uid) =>
        Assert.Single(Events(body), e => e["UID"] == uid);

    protected static string Utc(DateTimeOffset value) => IcsWriter.FormatUtc(value);

    /// <summary>The status, content type and body of a response: what a client can tell apart.</summary>
    protected static async Task<string> ObservableAsync(HttpResponseMessage response) =>
        $"{(int)response.StatusCode}|{response.Content.Headers.ContentType}|{await response.Content.ReadAsStringAsync(Ct)}";

    [GeneratedRegex(@"/calendar/([A-Za-z0-9_-]{44})\.ics$")]
    private static partial Regex TokenPattern();
}
