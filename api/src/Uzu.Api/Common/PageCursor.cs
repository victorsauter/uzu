using System.Buffers.Text;
using System.Globalization;
using System.Text;

namespace Uzu.Api.Common;

/// <summary>A position in a list sorted from newest to oldest: the sort instant, then the row id.</summary>
public readonly record struct CursorPosition(DateTimeOffset At, Guid Id);

/// <summary>
/// The opaque cursor of the V2 lists (spec §1, plan "Common rules"): <c>before</c> and <c>limit</c> in,
/// <c>{ items, next }</c> out. A cursor names its list, so that one from another list is refused like a malformed one
/// (400 <c>request.invalid</c>). It is base64url text: clients must send it back unchanged and never parse it.
/// </summary>
public static class PageCursor
{
    private const char Separator = '|';

    /// <summary>The cursor that continues <paramref name="list"/> after the row at <paramref name="position"/>.</summary>
    public static string Encode(string list, CursorPosition position)
    {
        var text = string.Join(
            Separator,
            list,
            position.At.UtcTicks.ToString(CultureInfo.InvariantCulture),
            position.Id.ToString("N"));
        return Base64Url.EncodeToString(Encoding.UTF8.GetBytes(text));
    }

    /// <summary>
    /// The cursor that continues <paramref name="list"/> after the item at <paramref name="rank"/> within the row at
    /// <paramref name="position"/>: for lists whose rows hold several ordered items (the photos of a souvenir in a
    /// gallery). Read it back with <see cref="TryDecode(string, string, out CursorPosition, out int)"/>.
    /// </summary>
    public static string Encode(string list, CursorPosition position, int rank) =>
        Base64Url.EncodeToString(Encoding.UTF8.GetBytes(string.Join(
            Separator,
            list,
            position.At.UtcTicks.ToString(CultureInfo.InvariantCulture),
            position.Id.ToString("N"),
            rank.ToString(CultureInfo.InvariantCulture))));

    /// <summary>Reads a cursor of <paramref name="list"/>; false when it is malformed or belongs to another list.</summary>
    public static bool TryDecode(string value, string list, out CursorPosition position)
    {
        var parts = Split(value, list, 3);
        position = default;
        return parts is not null && TryReadPosition(parts, out position);
    }

    /// <summary>Reads a cursor written by <see cref="Encode(string, CursorPosition, int)"/>; false when malformed or of another list.</summary>
    public static bool TryDecode(string value, string list, out CursorPosition position, out int rank)
    {
        var parts = Split(value, list, 4);
        position = default;
        rank = 0;
        return parts is not null
            && TryReadPosition(parts, out position)
            && int.TryParse(parts[3], NumberStyles.None, CultureInfo.InvariantCulture, out rank);
    }

    private static string[]? Split(string value, string list, int count)
    {
        string text;
        try
        {
            text = Encoding.UTF8.GetString(Base64Url.DecodeFromChars(value));
        }
        catch (FormatException)
        {
            return null;
        }

        var parts = text.Split(Separator);
        return parts.Length == count && parts[0] == list ? parts : null;
    }

    private static bool TryReadPosition(string[] parts, out CursorPosition position)
    {
        position = default;
        if (!long.TryParse(parts[1], NumberStyles.None, CultureInfo.InvariantCulture, out var ticks)
            || ticks < DateTimeOffset.MinValue.UtcTicks || ticks > DateTimeOffset.MaxValue.UtcTicks
            || !Guid.TryParseExact(parts[2], "N", out var id))
        {
            return false;
        }

        position = new CursorPosition(new DateTimeOffset(ticks, TimeSpan.Zero), id);
        return true;
    }

    /// <summary>The 400 <c>request.invalid</c> answer to a malformed cursor, or one from another list.</summary>
    public static Microsoft.AspNetCore.Http.HttpResults.ProblemHttpResult Invalid() =>
        Problems.BadRequest(ErrorCodes.InvalidRequest, "The cursor is invalid.", "Send back the 'next' value of the same list unchanged.");
}
