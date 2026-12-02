using System.Text;
using Uzu.Api.Features.Calendar;

namespace Uzu.Api.Tests.Calendar;

/// <summary>The hand-written iCalendar serializer (RFC 5545): escaping, folding, line endings, and a golden calendar.</summary>
public sealed class IcsWriterTests
{
    [Theory]
    [InlineData("plain", "plain")]
    [InlineData(@"a\b", @"a\\b")]
    [InlineData("a;b", @"a\;b")]
    [InlineData("a,b", @"a\,b")]
    [InlineData("une\nautre", @"une\nautre")]
    [InlineData("une\r\nautre", @"une\nautre")]
    [InlineData("une\rautre", @"une\nautre")]
    [InlineData(@"\;,", @"\\\;\,")]
    [InlineData("tab\there", "tab\there")]
    [InlineData("bell\u0007gone", "bellgone")]
    [InlineData("Forêt de Hardt 🐕", "Forêt de Hardt 🐕")]
    public void Text_values_are_escaped(string value, string expected) =>
        Assert.Equal(expected, IcsWriter.EscapeText(value));

    [Fact]
    public void A_line_break_in_a_value_can_never_start_a_new_property()
    {
        var calendar = new IcsWriter().Text("SUMMARY", "Innocent\r\nBEGIN:VEVENT\nATTENDEE:evil").ToString();

        Assert.Equal("SUMMARY:Innocent\\nBEGIN:VEVENT\\nATTENDEE:evil\r\n", calendar);
    }

    [Fact]
    public void Lines_end_with_crlf_and_never_with_a_bare_lf()
    {
        var calendar = new IcsWriter().Begin("VCALENDAR").Raw("VERSION", "2.0").End("VCALENDAR").ToString();

        Assert.Equal("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n", calendar);
        Assert.DoesNotContain("\n", calendar.Replace("\r\n", ""), StringComparison.Ordinal);
    }

    [Fact]
    public void A_short_line_is_not_folded_and_a_75_octet_line_is_the_longest_kept_whole()
    {
        var exactly75 = "SUMMARY:" + new string('a', 67);
        var tooLong = exactly75 + "a";

        Assert.Equal(exactly75, IcsWriter.Fold(exactly75));
        Assert.Equal(exactly75 + "\r\n a", IcsWriter.Fold(tooLong));
    }

    [Fact]
    public void Folding_counts_octets_and_never_cuts_a_multi_byte_character()
    {
        // 2-octet (é), 3-octet (€) and 4-octet (emoji, one rune of two UTF-16 units) characters, at every possible alignment.
        foreach (var filler in new[] { "", "x", "xx", "xxx" })
        {
            var line = "SUMMARY:" + filler + string.Concat(Enumerable.Repeat("é€🐕", 40));
            var folded = IcsWriter.Fold(line);

            var physical = folded.Split("\r\n");
            Assert.True(physical.Length > 1);
            Assert.All(physical, part => Assert.True(Encoding.UTF8.GetByteCount(part) <= IcsWriter.MaxLineOctets, part));
            Assert.All(physical.Skip(1), part => Assert.StartsWith(" ", part, StringComparison.Ordinal));

            // Unfolding gives the line back, with no replacement character from a split sequence.
            var unfolded = string.Concat(physical.Select((part, i) => i == 0 ? part : part[1..]));
            Assert.Equal(line, unfolded);
            Assert.DoesNotContain('�', folded);
        }
    }

    [Fact]
    public void Folded_lines_are_filled_as_much_as_possible()
    {
        var line = "DESCRIPTION:" + new string('b', 300);

        var physical = IcsWriter.Fold(line).Split("\r\n");

        Assert.Equal(75, Encoding.UTF8.GetByteCount(physical[0]));
        Assert.All(physical[1..^1], part => Assert.Equal(75, Encoding.UTF8.GetByteCount(part)));
    }

    [Fact]
    public void Times_are_written_in_utc_with_a_z()
    {
        var paris = new DateTimeOffset(2026, 12, 2, 10, 30, 5, TimeSpan.FromHours(1));

        Assert.Equal("20261202T093005Z", IcsWriter.FormatUtc(paris));
        Assert.Equal("DTSTART:20261202T093005Z\r\n", new IcsWriter().DateTimeUtc("DTSTART", paris).ToString());
    }

    [Fact]
    public void A_small_calendar_matches_the_golden_text()
    {
        var events = new[]
        {
            new CalendarEvent(
                "walk-0194f2a0-0000-7000-8000-000000000001@uzu",
                new DateTimeOffset(2026, 12, 1, 8, 0, 0, TimeSpan.Zero),
                new DateTimeOffset(2026, 12, 5, 9, 0, 0, TimeSpan.Zero),
                new DateTimeOffset(2026, 12, 5, 10, 30, 0, TimeSpan.Zero),
                "Balade : Tour du lac, côté nord",
                "Parvis de Notre-Dame",
                "Tu organises cette balade.",
                "uzu://walks/0194f2a0-0000-7000-8000-000000000001"),
            new CalendarEvent(
                "care-0194f2a0-0000-7000-8000-000000000002@uzu",
                new DateTimeOffset(2026, 12, 1, 9, 0, 0, TimeSpan.Zero),
                new DateTimeOffset(2026, 12, 6, 10, 0, 0, TimeSpan.Zero),
                new DateTimeOffset(2026, 12, 6, 12, 0, 0, TimeSpan.Zero),
                "Promenade de Oslo et Rex (en garde)",
                null,
                "Tu gardes ces chiens.",
                "uzu://cares/0194f2a0-0000-7000-8000-000000000002"),
        };

        var golden = string.Join(
            "\r\n",
            "BEGIN:VCALENDAR",
            "VERSION:2.0",
            "PRODID:-//Uzu//Calendar feed//FR",
            "CALSCALE:GREGORIAN",
            "METHOD:PUBLISH",
            "X-WR-CALNAME:Uzu",
            "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
            "X-PUBLISHED-TTL:PT1H",
            "BEGIN:VEVENT",
            "UID:walk-0194f2a0-0000-7000-8000-000000000001@uzu",
            "DTSTAMP:20261201T080000Z",
            "DTSTART:20261205T090000Z",
            "DTEND:20261205T103000Z",
            "SUMMARY:Balade : Tour du lac\\, côté nord",
            "LOCATION:Parvis de Notre-Dame",
            "DESCRIPTION:Tu organises cette balade.",
            "URL:uzu://walks/0194f2a0-0000-7000-8000-000000000001",
            "BEGIN:VALARM",
            "ACTION:DISPLAY",
            "DESCRIPTION:Balade : Tour du lac\\, côté nord",
            "TRIGGER:-PT1H",
            "END:VALARM",
            "END:VEVENT",
            "BEGIN:VEVENT",
            "UID:care-0194f2a0-0000-7000-8000-000000000002@uzu",
            "DTSTAMP:20261201T090000Z",
            "DTSTART:20261206T100000Z",
            "DTEND:20261206T120000Z",
            "SUMMARY:Promenade de Oslo et Rex (en garde)",
            "DESCRIPTION:Tu gardes ces chiens.",
            "URL:uzu://cares/0194f2a0-0000-7000-8000-000000000002",
            "BEGIN:VALARM",
            "ACTION:DISPLAY",
            "DESCRIPTION:Promenade de Oslo et Rex (en garde)",
            "TRIGGER:-PT1H",
            "END:VALARM",
            "END:VEVENT",
            "END:VCALENDAR",
            "");

        Assert.Equal(golden, CalendarFeedBuilder.Render(events));
    }

    [Fact]
    public void Rendering_the_same_events_twice_gives_the_same_text()
    {
        var events = new[]
        {
            new CalendarEvent("walk-1@uzu", DateTimeOffset.UnixEpoch, DateTimeOffset.UnixEpoch.AddDays(1), DateTimeOffset.UnixEpoch.AddDays(1).AddHours(1), "Balade : a", "b", "c", "uzu://walks/1"),
        };

        Assert.Equal(CalendarFeedBuilder.Render(events), CalendarFeedBuilder.Render(events));
    }

    [Theory]
    [InlineData("", "")]
    [InlineData("Rex", "Rex")]
    [InlineData("Rex,Oslo", "Rex et Oslo")]
    [InlineData("Rex,Oslo,Luna", "Rex, Oslo et Luna")]
    public void Dog_names_are_joined_in_french(string names, string expected) =>
        Assert.Equal(expected, CalendarFeedBuilder.JoinNames(names.Length == 0 ? [] : names.Split(',')));
}
