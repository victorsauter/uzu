using System.Security.Cryptography;
using System.Text;
using Uzu.Api.Common;
using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Auth;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Uzu.Api.Features.Auth;

/// <summary>
/// Makes a suspension or a block survive the deletion of the account (ADR 0075). The deletion writes the holds
/// (<see cref="Users.AccountDeletion"/>), the first sign-in of the same identity applies them (<see cref="SessionService"/>).
/// An account has exactly one identity, so one hash covers it; an account of the same person at the other provider is
/// another account, as everywhere else. Without a key (<see cref="IdentityHoldOptions.Enabled"/>) nothing is written nor read.
/// </summary>
public sealed class IdentityHolds(UzuDbContext db, IOptions<IdentityHoldOptions> options, TimeProvider timeProvider)
{
    /// <summary>
    /// Locks the account to delete and loads it, null when it does not exist. The people who blocked it are locked with it
    /// (<c>FOR KEY SHARE</c>, what the foreign key of their hold takes), all by increasing id: two people who blocked each
    /// other and delete their accounts at the same time wait for one another instead of deadlocking.
    /// </summary>
    public async Task<User?> LockAccountToDeleteAsync(Guid userId, CancellationToken cancellationToken)
    {
        var blockerIds = options.Value.Enabled
            ? await db.Blocks.Where(b => b.BlockedId == userId).Select(b => b.BlockerId).ToListAsync(cancellationToken)
            : [];
        await LockBlockersAsync(blockerIds.Where(id => id.CompareTo(userId) < 0), cancellationToken);
        var user = await db.LockAndLoadUserAsync(userId, RowLock.Update, cancellationToken);
        await LockBlockersAsync(blockerIds.Where(id => id.CompareTo(userId) > 0), cancellationToken);
        return user;
    }

    /// <summary>
    /// Writes what must survive the deletion of this account: one hold if it is suspended, one per person who blocked it,
    /// nothing for any other account. Called in the transaction of the deletion, under the account lock (no block nor
    /// suspension can be added meanwhile) and before its blocks are deleted.
    /// </summary>
    public async Task HoldAsync(User user, CancellationToken cancellationToken)
    {
        if (!options.Value.Enabled)
        {
            return;
        }

        var hash = Hash(options.Value.Key!, user.Provider, user.ProviderSubject);

        // A suspension has no end date of its own (it lasts until an administrator lifts it): the retention is its only limit.
        var expiresAt = timeProvider.GetUtcNowMicroseconds() + options.Value.Retention;
        if (user.Status == UserStatus.Suspended)
        {
            db.IdentityHolds.Add(new IdentityHold { Kind = IdentityHoldKind.Suspension, IdentityHash = hash, ExpiresAt = expiresAt });
        }

        var blockerIds = await db.Blocks.Where(b => b.BlockedId == user.Id).Select(b => b.BlockerId).ToListAsync(cancellationToken);
        db.IdentityHolds.AddRange(blockerIds.Select(blockerId =>
            new IdentityHold { Kind = IdentityHoldKind.Block, IdentityHash = hash, BlockerId = blockerId, ExpiresAt = expiresAt }));
        await db.SaveChangesAsync(cancellationToken);
    }

    /// <summary>The holds that still apply to an identity without account; empty for almost everyone.</summary>
    public async Task<List<IdentityHold>> FindAsync(IdentityProvider provider, string subject, CancellationToken cancellationToken)
    {
        if (!options.Value.Enabled)
        {
            return [];
        }

        var hash = Hash(options.Value.Key!, provider, subject);
        var now = timeProvider.GetUtcNow();
        return await db.IdentityHolds.AsNoTracking().Where(h => h.IdentityHash == hash && h.ExpiresAt > now).ToListAsync(cancellationToken);
    }

    /// <summary>
    /// Gives the account being created the blocks that were held for its identity, and consumes them. Called in the
    /// transaction that creates the account, before it is saved: no request of the new account can come before its blocks.
    /// A blocker who deleted their account meanwhile took their hold with them.
    /// </summary>
    public async Task RestoreBlocksAsync(User user, IReadOnlyCollection<IdentityHold> held, CancellationToken cancellationToken)
    {
        var blocks = held.Where(h => h.Kind == IdentityHoldKind.Block).ToList();
        if (blocks.Count == 0)
        {
            return;
        }

        var blockerIds = await LockBlockersAsync(blocks.Select(h => h.BlockerId!.Value).Distinct(), cancellationToken);
        db.Blocks.AddRange(blockerIds.Select(blockerId => new Block { BlockerId = blockerId, BlockedId = user.Id }));
        var consumed = blocks.Select(h => h.Id).ToList();
        await db.IdentityHolds.Where(h => consumed.Contains(h.Id)).ExecuteDeleteAsync(cancellationToken);
    }

    /// <summary>
    /// Keyed hash of an identity: lowercase hex HMAC-SHA256 of the provider name, a line feed and the subject. Provider
    /// subjects can be known or guessed, so a plain hash could be matched against a list; without the key this one cannot.
    /// </summary>
    internal static string Hash(string key, IdentityProvider provider, string subject) =>
        Convert.ToHexStringLower(HMACSHA256.HashData(Encoding.UTF8.GetBytes(key), Encoding.UTF8.GetBytes($"{provider}\n{subject}")));

    /// <summary>Keeps these accounts from being deleted until the transaction ends; returns those that still exist.</summary>
    private async Task<List<Guid>> LockBlockersAsync(IEnumerable<Guid> blockerIds, CancellationToken cancellationToken)
    {
        var ids = blockerIds.ToArray();
        return ids.Length == 0 ? [] : await db.LockUsersAsync(ids, RowLock.KeyShare, cancellationToken);
    }
}
