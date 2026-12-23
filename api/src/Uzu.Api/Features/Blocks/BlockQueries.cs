using System.Linq.Expressions;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Blocks;

/// <summary>
/// The mandatory path of every read of a member's content (V2 spec §4.4, ADR 0048): a block hides, both ways, one
/// person from the other. A person is <b>hidden</b> for a viewer when either of them blocked the other; the viewer
/// is never hidden from themselves.
/// </summary>
/// <remarks>
/// <para>
/// What the hiding looks like is decided by the specification and always the same: content of a hidden person is
/// answered as content that does not exist (404 with the code of that content, or absence from a list), never with a
/// block-specific code. Walks are the exception (V1 rule, ADR 0037): they stay visible with their participants, and
/// only the messages of a hidden person are masked there.
/// </para>
/// <para>Which method to use:</para>
/// <list type="bullet">
/// <item><description>
/// <b>A list or a single row read from the database</b> (souvenirs, comments, friends, requests, pins…): compose
/// <see cref="WhereNotHidden{T}(IQueryable{T}, UzuDbContext, Guid, Expression{Func{T, Guid}})"/> into the query, with
/// the column that holds the person. The nullable overload is for an author that may be gone (deleted account):
/// content without author is never hidden. Hidden rows are then absent from the list, from counts and from a lookup
/// by id, so a lookup by id answers 404 exactly like an unknown id, by construction.
/// </description></item>
/// <item><description>
/// <b>A graph already loaded</b>, or a person nested in a response (the humans of a dog, the author of a message):
/// load <see cref="HiddenUserIdSetAsync"/> once per request and test membership in memory.
/// </description></item>
/// <item><description>
/// <b>Two known people</b>, with no content to filter (profile access, writing to someone, sending a request):
/// <see cref="IsBlockedEitherWayAsync"/>.
/// </description></item>
/// <item><description>
/// <b>A custom query</b> that needs the subquery itself (joins, aggregates, counts): <see cref="HiddenUserIds"/>,
/// used as <c>!BlockQueries.HiddenUserIds(db, viewerId).Contains(x)</c>.
/// </description></item>
/// </list>
/// <para>
/// Do not query <c>db.Blocks</c> directly for visibility, and do not hide on the client: the blocked person would
/// receive the data. Every new read of member content has a test with a block in each direction.
/// </para>
/// <para>
/// One exception (ADR 0072): the friend requests a person sent (<c>GET /me/friend-requests?direction=Sent</c>) hide only
/// the people the sender blocked, read from <c>db.Blocks</c> directly. A request that disappeared when its addressee blocks
/// the sender would tell the sender about the block.
/// </para>
/// </remarks>
public static class BlockQueries
{
    /// <summary>Whether <paramref name="a"/> blocked <paramref name="b"/> or <paramref name="b"/> blocked <paramref name="a"/>.</summary>
    public static Task<bool> IsBlockedEitherWayAsync(UzuDbContext db, Guid a, Guid b, CancellationToken cancellationToken = default) =>
        db.Blocks.AnyAsync(
            x => (x.BlockerId == a && x.BlockedId == b) || (x.BlockerId == b && x.BlockedId == a),
            cancellationToken);

    /// <summary>
    /// The people hidden for <paramref name="viewerId"/>: those they blocked and those who blocked them. A subquery to
    /// compose into a query (<c>!HiddenUserIds(db, viewerId).Contains(x.AuthorId)</c>), not a list: it is evaluated by
    /// the database together with the rest of the query. Served by the indexes on <c>blocker_id</c> and <c>blocked_id</c>.
    /// </summary>
    public static IQueryable<Guid> HiddenUserIds(UzuDbContext db, Guid viewerId) =>
        db.Blocks.Where(b => b.BlockerId == viewerId).Select(b => b.BlockedId)
            .Union(db.Blocks.Where(b => b.BlockedId == viewerId).Select(b => b.BlockerId));

    /// <summary>
    /// <see cref="HiddenUserIds"/> read once, for filtering what is already in memory (the humans of a dog, the author
    /// of a message). Block lists are short; never use it to filter a list that the database can filter.
    /// </summary>
    public static async Task<IReadOnlySet<Guid>> HiddenUserIdSetAsync(UzuDbContext db, Guid viewerId, CancellationToken cancellationToken = default) =>
        (await HiddenUserIds(db, viewerId).ToListAsync(cancellationToken)).ToHashSet();

    /// <summary>
    /// Keeps the rows whose person (<paramref name="userId"/>: the author, the friend, the addressee…) is not hidden for
    /// <paramref name="viewerId"/>.
    /// </summary>
    public static IQueryable<T> WhereNotHidden<T>(
        this IQueryable<T> source, UzuDbContext db, Guid viewerId, Expression<Func<T, Guid>> userId) =>
        source.Where(NotHidden(db, viewerId, userId));

    /// <summary>
    /// Same, for a person that may be absent (deleted account): rows without a person are kept, since nobody is hidden
    /// in them.
    /// </summary>
    public static IQueryable<T> WhereNotHidden<T>(
        this IQueryable<T> source, UzuDbContext db, Guid viewerId, Expression<Func<T, Guid?>> userId) =>
        source.Where(NotHidden(db, viewerId, userId));

    private static Expression<Func<T, bool>> NotHidden<T>(UzuDbContext db, Guid viewerId, Expression<Func<T, Guid>> userId) =>
        Expression.Lambda<Func<T, bool>>(NotContained(db, viewerId, userId.Body), userId.Parameters);

    private static Expression<Func<T, bool>> NotHidden<T>(UzuDbContext db, Guid viewerId, Expression<Func<T, Guid?>> userId)
    {
        // Explicit null test: "NOT (NULL IN (…))" is unknown in SQL and would drop the rows without a person.
        var isAbsent = Expression.Equal(userId.Body, Expression.Constant(null, typeof(Guid?)));
        var value = Expression.Property(userId.Body, nameof(Nullable<Guid>.Value));
        return Expression.Lambda<Func<T, bool>>(Expression.OrElse(isAbsent, NotContained(db, viewerId, value)), userId.Parameters);
    }

    private static Expression NotContained(UzuDbContext db, Guid viewerId, Expression user) =>
        Expression.Not(Expression.Call(
            typeof(Queryable),
            nameof(Queryable.Contains),
            [typeof(Guid)],
            HiddenUserIds(db, viewerId).Expression,
            user));
}
