using System.Linq.Expressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Query;

namespace Uzu.Api.Common;

/// <summary>
/// The keyset pagination of the V2 lists (<see cref="PageCursor"/>), shared by the comments, the reviews, the friends and
/// friend requests, the souvenirs and the conversations: read one row more than the page (<see cref="Before"/>), then keep
/// the page and encode the cursor of its last item (<c>Cut</c>). The galleries, whose key has a third part, share
/// <c>Cut</c> only.
/// </summary>
internal static class KeysetPaging
{
    /// <summary>
    /// The rows of <paramref name="list"/> strictly before the cursor <paramref name="before"/> (all of them without one),
    /// newest first by (<paramref name="at"/>, <paramref name="id"/>), one more than <paramref name="limit"/> so that
    /// <c>Cut</c> knows whether a next page exists. Null when the cursor is invalid: answer
    /// <see cref="PageCursor.Invalid"/>.
    /// </summary>
    public static IQueryable<T>? Before<T>(
        this IQueryable<T> query,
        string? before,
        string list,
        int limit,
        Expression<Func<T, DateTimeOffset>> at,
        Expression<Func<T, Guid>> id)
    {
        if (before is not null)
        {
            if (!PageCursor.TryDecode(before, list, out var cursor))
            {
                return null;
            }

            // Row value comparison: strictly older in the (at, id) order. The cursor stays a captured variable, so that EF
            // Core sends it as parameters; the row's two values replace the parameters of this template.
            Expression<Func<DateTimeOffset, Guid, bool>> isBefore = (rowAt, rowId) => EF.Functions.LessThan(
                ValueTuple.Create(rowAt, rowId), ValueTuple.Create(cursor.At, cursor.Id));
            var row = at.Parameters[0];
            var rowIdBody = ReplacingExpressionVisitor.Replace(id.Parameters[0], row, id.Body);
            var filter = new ReplacingExpressionVisitor(isBefore.Parameters, [at.Body, rowIdBody]).Visit(isBefore.Body);
            query = query.Where(Expression.Lambda<Func<T, bool>>(filter, row));
        }

        return query.OrderByDescending(at).ThenByDescending(id).Take(limit + 1);
    }

    /// <summary>
    /// Cuts a "<paramref name="limit"/> + 1" fetch to the page, and encodes the cursor of its last item for
    /// <paramref name="list"/> (null on the last page).
    /// </summary>
    public static (List<T> Items, string? Next) Cut<T>(List<T> fetched, int limit, string list, Func<T, CursorPosition> position) =>
        Cut(fetched, limit, last => PageCursor.Encode(list, position(last)));

    /// <summary>Same, for a list whose cursor holds more than a position (the galleries): <paramref name="cursorOf"/> encodes it.</summary>
    public static (List<T> Items, string? Next) Cut<T>(List<T> fetched, int limit, Func<T, string> cursorOf)
    {
        var items = fetched.Take(limit).ToList();
        return (items, fetched.Count > limit ? cursorOf(items[^1]) : null);
    }
}
