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

    /// <summary>Reads a cursor of <paramref name="list"/>; false when it is malformed or belongs to another list.</summary>
    public static bool TryDecode(string value, string list, out CursorPosition position)
    {
        position = default;
        string text;
        try
        {
            text = Encoding.UTF8.GetString(Base64Url.DecodeFromChars(value));
        }
        catch (FormatException)
        {
            return false;
        }

        var parts = text.Split(Separator);
        if (parts.Length != 3
            || parts[0] != list
            || !long.TryParse(parts[1], NumberStyles.None, CultureInfo.InvariantCulture, out var ticks)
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
