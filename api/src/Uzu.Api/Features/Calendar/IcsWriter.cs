using System.Globalization;
using System.Text;

namespace Uzu.Api.Features.Calendar;

/// <summary>
/// Minimal iCalendar (RFC 5545) serializer for the calendar feed: content lines ended by CRLF, folded at 75 octets without
/// ever cutting a UTF-8 sequence, TEXT values escaped. No dependency: the feed only needs <c>VCALENDAR</c>, <c>VEVENT</c>
/// and <c>VALARM</c> with a handful of properties.
/// </summary>
public sealed class IcsWriter
{
    /// <summary>Longest content line, in octets, the CRLF excluded (RFC 5545 §3.1).</summary>
    public const int MaxLineOctets = 75;

    private readonly StringBuilder _output = new();

    /// <summary>The calendar written so far.</summary>
    public override string ToString() => _output.ToString();

    public IcsWriter Begin(string component) => Raw("BEGIN:" + component);

    public IcsWriter End(string component) => Raw("END:" + component);

    /// <summary>A property whose value is written as is (names, numbers, durations, URIs, enumerations).</summary>
    public IcsWriter Raw(string name, string value) => Raw($"{name}:{value}");

    /// <summary>A TEXT property: the value is escaped.</summary>
    public IcsWriter Text(string name, string value) => Raw($"{name}:{EscapeText(value)}");

    /// <summary>A UTC DATE-TIME property (<c>20261202T093000Z</c>).</summary>
    public IcsWriter DateTimeUtc(string name, DateTimeOffset value) => Raw(name, FormatUtc(value));

    /// <summary>One content line, already in the form <c>NAME[;PARAM=…]:value</c>: folded and ended by CRLF.</summary>
    public IcsWriter Raw(string line)
    {
        _output.Append(Fold(line)).Append("\r\n");
        return this;
    }

    public static string FormatUtc(DateTimeOffset value) =>
        value.UtcDateTime.ToString("yyyyMMdd'T'HHmmss'Z'", CultureInfo.InvariantCulture);

    /// <summary>
    /// Escapes a TEXT value (RFC 5545 §3.3.11): backslash, semicolon and comma get a backslash, line breaks become
    /// <c>\n</c>, and the other control characters, which a calendar cannot carry, are dropped.
    /// </summary>
    public static string EscapeText(string value)
    {
        var escaped = new StringBuilder(value.Length + 8);
        for (var i = 0; i < value.Length; i++)
        {
            var c = value[i];
            switch (c)
            {
                case '\\':
                    escaped.Append("\\\\");
                    break;
                case ';':
                    escaped.Append("\\;");
                    break;
                case ',':
                    escaped.Append("\\,");
                    break;
                case '\r':
                    escaped.Append("\\n");
                    if (i + 1 < value.Length && value[i + 1] == '\n')
                    {
                        i++;
                    }

                    break;
                case '\n':
                    escaped.Append("\\n");
                    break;
                case '\t':
                    escaped.Append(c);
                    break;
                default:
                    if (!char.IsControl(c))
                    {
                        escaped.Append(c);
                    }

                    break;
            }
        }

        return escaped.ToString();
    }

    /// <summary>
    /// Folds a content line: no line longer than <see cref="MaxLineOctets"/> octets, each continuation starting with one
    /// space (which counts in the 75). The cut falls between characters (never inside a surrogate pair or a multi-byte
    /// sequence). The line itself must not contain a line break.
    /// </summary>
    public static string Fold(string line)
    {
        if (Encoding.UTF8.GetByteCount(line) <= MaxLineOctets)
        {
            return line;
        }

        var folded = new StringBuilder(line.Length + line.Length / 70 * 3 + 3);
        var octets = 0;
        foreach (var rune in line.EnumerateRunes())
        {
            var size = rune.Utf8SequenceLength;
            if (octets + size > MaxLineOctets)
            {
                folded.Append("\r\n ");
                octets = 1;
            }

            folded.Append(rune.ToString());
            octets += size;
        }

        return folded.ToString();
    }
}
