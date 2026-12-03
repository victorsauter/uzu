using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Uzu.Api.Features.Friends;

/// <summary>Where a <see cref="Friendship"/> row stands (V2 spec §2, §3.2).</summary>
public enum FriendshipStatus
{
    /// <summary>A request waiting for its addressee, ignored or not.</summary>
    Pending,

    /// <summary>The two people are friends.</summary>
    Accepted,
}

/// <summary>
/// The relation between the viewer and another person, as shown on a profile (spec §2, §4.6). A request the viewer
/// ignored counts as <see cref="None"/> for them; the sender of an ignored request still sees <see cref="RequestSent"/>.
/// </summary>
public enum FriendshipState
{
    None,
    RequestSent,
    RequestReceived,
    Friend,
}

/// <summary>Which side of the requests to list (spec §2).</summary>
public enum FriendRequestDirection
{
    /// <summary>Requests sent to me, ignored ones excluded.</summary>
    Received,

    /// <summary>Requests I sent, ignored ones included: the sender never sees the difference.</summary>
    Sent,
}

/// <summary>Why a person is suggested (spec §2).</summary>
public enum FriendSuggestionReason
{
    WalkedTogether,
    FriendsOfFriends,
}

/// <summary>
/// A friend request, then the friendship (V2 spec §3.2, §4.6, ADR 0056): one row per pair of people, whatever the
/// direction (<see cref="PairKey"/> is unique). Read friendships through <see cref="FriendQueries"/>, never directly,
/// and change them only while holding the pair lock (<see cref="FriendshipWrites.LockPairAsync"/>).
/// </summary>
public sealed class Friendship : IHasCreatedAt
{
    public const int MessageMaxLength = 300;
    public const int PairKeyMaxLength = 65;

    public Guid Id { get; init; } = Guid.CreateVersion7();

    /// <summary>Who sent the request.</summary>
    public Guid RequesterId { get; init; }

    public User Requester { get; init; } = null!;

    /// <summary>Who received it; only they can accept or ignore it.</summary>
    public Guid AddresseeId { get; init; }

    public User Addressee { get; init; } = null!;

    /// <summary>Both ids sorted, <c>{smaller}_{larger}</c> in <c>N</c> format (<see cref="PairKeyOf"/>); unique.</summary>
    public required string PairKey { get; init; }

    public FriendshipStatus Status { get; set; } = FriendshipStatus.Pending;

    /// <summary>Optional request message, at most <see cref="MessageMaxLength"/> characters.</summary>
    public string? Message { get; init; }

    /// <summary>The message was removed by an administrator (spec §4.3): the request stays, without its message.</summary>
    public DateTimeOffset? MessageRemovedAt { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset? AcceptedAt { get; set; }

    /// <summary>
    /// Ignored by its addressee, or created already ignored because either person blocked the other. An ignored request
    /// leaves the addressee's received requests; its sender still sees it sent.
    /// </summary>
    public DateTimeOffset? IgnoredAt { get; set; }

    /// <summary>The unique key of the pair <paramref name="a"/>, <paramref name="b"/>, the same in both directions.</summary>
    public static string PairKeyOf(Guid a, Guid b)
    {
        var (first, second) = (a.ToString("N"), b.ToString("N"));
        return string.CompareOrdinal(first, second) <= 0 ? $"{first}_{second}" : $"{second}_{first}";
    }

    /// <summary>The other person of the pair, seen from <paramref name="userId"/>.</summary>
    public Guid OtherThan(Guid userId) => RequesterId == userId ? AddresseeId : RequesterId;
}

internal sealed class FriendshipConfiguration : IEntityTypeConfiguration<Friendship>
{
    public void Configure(EntityTypeBuilder<Friendship> builder)
    {
        builder.Property(f => f.PairKey).HasMaxLength(Friendship.PairKeyMaxLength);
        builder.Property(f => f.Message).HasMaxLength(Friendship.MessageMaxLength);
        builder.HasIndex(f => f.PairKey).IsUnique();
        builder.HasIndex(f => new { f.AddresseeId, f.Status });
        builder.HasIndex(f => new { f.RequesterId, f.Status });
        builder.HasOne(f => f.Requester).WithMany().HasForeignKey(f => f.RequesterId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(f => f.Addressee).WithMany().HasForeignKey(f => f.AddresseeId).OnDelete(DeleteBehavior.Cascade);
        builder.ToTable(table =>
        {
            table.HasCheckConstraint("ck_friendships_not_self", "requester_id <> addressee_id");
            table.HasCheckConstraint("ck_friendships_accepted_at", "(status = 'Accepted') = (accepted_at IS NOT NULL)");
        });
    }
}

/// <summary>
/// The locks and the shared writes of friendships. Every change of a pair (send, accept, ignore, cancel, remove, block)
/// first takes <see cref="LockPairAsync"/> in its transaction: the two account rows, in id order. This serialises every
/// operation on one pair (crossing requests, accept against cancel, a block against a request) and every request sent
/// by one person (the cap of pending sent requests), without deadlock: the account rows are always taken first, in the
/// same order, before any friendship row (lock order of ADR 0037: accounts, dogs, walks; friendships come after the
/// accounts and touch nothing else).
/// </summary>
internal static class FriendshipWrites
{
    /// <summary>
    /// Locks both account rows (<c>FOR NO KEY UPDATE</c>: compatible with the foreign-key checks of other writes, and
    /// waits for a deletion of either account, which takes <c>FOR UPDATE</c>). False when either account no longer
    /// exists. Call inside a transaction.
    /// </summary>
    public static async Task<bool> LockPairAsync(UzuDbContext db, Guid a, Guid b, CancellationToken cancellationToken)
    {
        Guid[] ids = a == b ? [a] : [a, b];
        var locked = await db.Database
            .SqlQuery<Guid>($"""SELECT id AS "Value" FROM users WHERE id = ANY({ids}) ORDER BY id FOR NO KEY UPDATE""")
            .ToListAsync(cancellationToken);
        return locked.Count == ids.Length;
    }

    /// <summary>
    /// What a block does to the pair (spec §4.4, §4.6), in the block's transaction and under the pair lock: the
    /// friendship and the blocker's request are deleted, the blocked person's request becomes ignored. Unblocking
    /// recreates nothing.
    /// </summary>
    public static async Task ApplyBlockAsync(UzuDbContext db, Guid blockerId, Guid blockedId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var pairKey = Friendship.PairKeyOf(blockerId, blockedId);
        await db.Friendships
            .Where(f => f.PairKey == pairKey && (f.Status == FriendshipStatus.Accepted || f.RequesterId == blockerId))
            .ExecuteDeleteAsync(cancellationToken);
        await db.Friendships
            .Where(f => f.PairKey == pairKey && f.Status == FriendshipStatus.Pending && f.RequesterId == blockedId && f.IgnoredAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(f => f.IgnoredAt, now), cancellationToken);
    }
}
