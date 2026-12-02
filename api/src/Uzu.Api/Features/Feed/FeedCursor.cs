using Uzu.Api.Common;

namespace Uzu.Api.Features.Feed;

/// <summary>
/// The position of a feed item in the single stream: newest first, then, for the same instant, the highest kind, then
/// the highest id. Every item has a distinct key (an id is unique within its kind; a dog has at most one birthday card),
/// so the order is total and a cursor never skips or repeats an item.
/// </summary>
public readonly record struct FeedKey(DateTimeOffset At, FeedItemKind Kind, Guid Id) : IComparable<FeedKey>
{
    /// <summary>Negative when this item comes first in the feed (it is newer).</summary>
    public int CompareTo(FeedKey other)
    {
        var byTime = other.At.UtcTicks.CompareTo(At.UtcTicks);
        if (byTime != 0)
        {
            return byTime;
        }

        var byKind = ((int)other.Kind).CompareTo((int)Kind);
        return byKind != 0 ? byKind : CompareIds(other.Id, Id);
    }

    /// <summary>
    /// The order PostgreSQL gives to <c>uuid</c> values (bytes compared in their textual order). <see cref="Guid.CompareTo(Guid)"/>
    /// compares the fields of the .NET layout and disagrees with it for some pairs: the in-memory merge must agree with
    /// the per-source <c>ORDER BY</c>, or the cursor could skip an item.
    /// </summary>
    public static int CompareIds(Guid a, Guid b) => string.CompareOrdinal(a.ToString("N"), b.ToString("N"));
}

/// <summary>
/// The opaque cursor of <c>GET /feed</c>: the key of the last item of a page, written with <see cref="PageCursor"/>
/// (the kind in the rank slot). A cursor of another list, or with an unknown kind, is refused (400 <c>request.invalid</c>).
/// </summary>
public static class FeedCursor
{
    private const string List = "feed";

    public static string Encode(FeedKey key) => PageCursor.Encode(List, new CursorPosition(key.At, key.Id), (int)key.Kind);

    public static bool TryDecode(string value, out FeedKey key)
    {
        key = default;
        if (!PageCursor.TryDecode(value, List, out var position, out var rank) || !Enum.IsDefined((FeedItemKind)rank))
        {
            return false;
        }

        key = new FeedKey(position.At, (FeedItemKind)rank, position.Id);
        return true;
    }
}
