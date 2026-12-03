using System.ComponentModel;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Caching;
using Uzu.Api.Infrastructure.Http;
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
/// transaction commits, so that the next request on this instance reads the change. The lifetime bounds a change made by
/// another instance or by hand in the database, and a load whose read of the status ran just before the change committed
/// and whose result is stored just after the removal (ADR 0065: anything that decides who may do what lives at most 60 s).
/// A load that writes the day of last activity takes the status from that write, which waits for the change's row lock: it
/// never stores the status from before a change it waited for.
/// </para>
/// <para>
/// The day of last activity (<c>User.LastActiveOn</c>, V2 spec §4.5) is written while the entry is loaded: the load reads it
/// with the status, and writes today's date when it is older. The entry then stays for a minute, and the next load finds
/// today's date, so the row is written once a day per user and no request pays a command for it (after a restart, one
/// extra write at most, which the statement makes a no-op when the day is already there).
/// </para>
/// <para>
/// The loader owns its resources: the cache runs it under a token of its own and shares one run between the concurrent
/// requests for the same user, so it may outlive the request that started it. It opens its own scope and database context
/// and uses nothing of the request but the request timing counter (a plain counter, see
/// <see cref="RequestTimingInterceptor.CountInto"/>).
/// </para>
/// </summary>
public sealed class AccountStatusCache(HybridCache cache, IServiceScopeFactory scopeFactory, TimeProvider timeProvider)
{
    public static readonly TimeSpan Lifetime = ServerCache.MaxLifetime;

    private static readonly HybridCacheEntryOptions EntryOptions = ServerCache.Options(Lifetime);

    /// <summary>
    /// The state of the account; <see cref="AccountState.Missing"/> when it does not exist. <paramref name="timing"/>, when
    /// the request timing is on, counts the commands of a load this call starts.
    /// </summary>
    public async ValueTask<AccountState> GetAsync(Guid userId, RequestTimingMetrics? timing, CancellationToken cancellationToken)
    {
        var state = await cache.GetOrCreateAsync(
            ServerCache.AccountStatus(userId),
            (scopeFactory, timing, userId, today: UserActivity.Today(timeProvider)),
            static async (arguments, cancel) =>
            {
                using var counting = RequestTimingInterceptor.CountInto(arguments.timing);
                await using var scope = arguments.scopeFactory.CreateAsyncScope();
                var db = scope.ServiceProvider.GetRequiredService<UzuDbContext>();
                return await LoadAsync(db, arguments.userId, arguments.today, cancel);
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
            // The write waits for any transaction holding the row (a suspension, a reinstatement) and returns the status as
            // it is after that transaction: the value kept is never the one read before a change the load waited for.
            var stamped = await db.Database.SqlQuery<string>($"""
                UPDATE users SET last_active_on = {today}
                WHERE id = {userId} AND (last_active_on IS NULL OR last_active_on < {today})
                RETURNING status AS "Value"
                """).ToListAsync(cancellationToken);
            if (stamped is [var status])
            {
                return new AccountState(true, Enum.Parse<UserStatus>(status));
            }
        }

        return new AccountState(true, account.Status);
    }
}
