using System.ComponentModel;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Caching;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Hybrid;

namespace Uzu.Api.Infrastructure.Auth;

/// <summary>What the account check needs to know about an account: whether it exists, and whether it is suspended.</summary>
[ImmutableObject(true)]
public sealed record AccountState(bool Exists, UserStatus Status)
{
    /// <summary>No such account (deleted, or a token for an account that never existed). Never kept in the cache.</summary>
    public static readonly AccountState Missing = new(false, UserStatus.Active);
}

/// <summary>
/// The status of each account, read by <see cref="AccountStatusMiddleware"/> on every authenticated request, kept in the
/// memory of this instance for <see cref="Lifetime"/> instead of being read from the database each time (every database
/// command costs a round trip). One entry per user id.
/// <para>
/// Every place that suspends, reinstates or deletes an account removes the entry (<see cref="InvalidateAsync"/>), after its
/// transaction commits, so that the very next request on this instance sees the change; the lifetime only bounds a change
/// made by another instance, by hand in the database, or a read that was in flight while the change committed (ADR 0065:
/// anything that decides who may do what lives at most 60 s).
/// </para>
/// <para>
/// The day of last activity (<c>User.LastActiveOn</c>, V2 spec §4.5) is written while the entry is loaded: the load reads it
/// with the status, and writes today's date when it is older. The entry then stays for a minute, and the next load finds
/// today's date, so the row is written once a day per user and no request pays a command for it (after a restart, one
/// extra write at most, which the statement makes a no-op when the day is already there).
/// </para>
/// </summary>
public sealed class AccountStatusCache(HybridCache cache, IHttpContextAccessor accessor, TimeProvider timeProvider)
{
    public static readonly TimeSpan Lifetime = ServerCache.MaxLifetime;

    private static readonly HybridCacheEntryOptions EntryOptions = ServerCache.Options(Lifetime);

    /// <summary>The state of the account; <see cref="AccountState.Missing"/> when it does not exist.</summary>
    public async ValueTask<AccountState> GetAsync(HttpContext httpContext, UzuDbContext db, Guid userId, CancellationToken cancellationToken)
    {
        var state = await cache.GetOrCreateAsync(
            ServerCache.AccountStatus(userId),
            (accessor, httpContext, db, userId, today: UserActivity.Today(timeProvider)),
            static async (arguments, cancel) =>
            {
                // The cache runs the loader outside the request's execution context, where the request timing
                // (RequestTiming.cs) would not find the request and would not count the commands: hand it over.
                arguments.accessor.HttpContext ??= arguments.httpContext;
                return await LoadAsync(arguments.db, arguments.userId, arguments.today, cancel);
            },
            EntryOptions,
            cancellationToken: cancellationToken);
        if (!state.Exists)
        {
            // A missing account is not remembered: the answer must be right as soon as it exists (or is again refused).
            await cache.RemoveAsync(ServerCache.AccountStatus(userId), cancellationToken);
        }

        return state;
    }

    /// <summary>Forgets the account, so that the next request reads it again. Call it after the change has been committed.</summary>
    public ValueTask InvalidateAsync(Guid userId, CancellationToken cancellationToken = default) =>
        cache.RemoveAsync(ServerCache.AccountStatus(userId), cancellationToken);

    /// <summary>Forgets several accounts (removal of the demo data).</summary>
    public ValueTask InvalidateAsync(IEnumerable<Guid> userIds, CancellationToken cancellationToken = default) =>
        cache.RemoveAsync(userIds.Select(ServerCache.AccountStatus).ToList(), cancellationToken);

    // Internal: the start-up warm-up runs this query once for an account that does not exist.
    internal static async ValueTask<AccountState> LoadAsync(UzuDbContext db, Guid userId, DateOnly today, CancellationToken cancellationToken)
    {
        var account = await db.Users.Where(u => u.Id == userId)
            .Select(u => new { u.Status, u.LastActiveOn })
            .SingleOrDefaultAsync(cancellationToken);
        if (account is null)
        {
            return AccountState.Missing;
        }

        // Once a day at most: the condition is repeated in the statement, so concurrent loads of the day write the row
        // once. Only the date is kept, never the time (spec §4.5).
        if (account.LastActiveOn != today)
        {
            await db.Users
                .Where(u => u.Id == userId && (u.LastActiveOn == null || u.LastActiveOn < today))
                .ExecuteUpdateAsync(set => set.SetProperty(u => u.LastActiveOn, today), cancellationToken);
        }

        return new AccountState(true, account.Status);
    }
}
