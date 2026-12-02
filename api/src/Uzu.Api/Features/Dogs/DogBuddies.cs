using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Users;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Dogs;

/// <summary>A buddy of a dog (<c>GET /dogs/{id}/buddies</c>) and the number of walks done they shared.</summary>
public sealed record DogBuddyResponse(DogSummaryResponse Dog, int SharedWalks);

/// <summary>
/// The buddies of a dog (V2 spec §4.9): the other dogs with an <c>Accepted</c> registration on a walk done where this
/// dog also had one, with no date limit. « Walk done » is the single definition of <see cref="UserStats.WhereDone"/>.
/// </summary>
public static class DogBuddies
{
    public const int DefaultLimit = 6;
    public const int MaxLimit = 20;

    /// <summary>
    /// Buddies of <paramref name="dogId"/>, most shared walks first, then the most recent shared walk, for
    /// <paramref name="viewerId"/>: a dog all of whose humans are hidden for the viewer (a block in either direction,
    /// ADR 0048) does not appear. A dog with one visible human appears, as in <c>GET /dogs/{id}</c>.
    /// </summary>
    public static async Task<List<DogBuddyResponse>> ListAsync(
        UzuDbContext db, Guid dogId, Guid viewerId, DateTimeOffset now, int limit, CancellationToken cancellationToken)
    {
        var walksDone = db.Walks.WhereDone(now).Select(w => w.Id);
        var walksOfThisDog = db.Registrations
            .Where(r => r.DogId == dogId && r.Status == RegistrationStatus.Accepted && walksDone.Contains(r.WalkId))
            .Select(r => r.WalkId);

        // One active registration per dog and walk (partial unique index): counting rows counts walks.
        var buddies = db.Registrations
            .Where(r => r.Status == RegistrationStatus.Accepted
                && r.DogId != null && r.DogId != dogId
                && walksOfThisDog.Contains(r.WalkId))
            .GroupBy(r => r.DogId!.Value)
            .Select(g => new { DogId = g.Key, SharedWalks = g.Count(), LastSharedWalk = g.Max(r => r.Walk.StartsAt) });

        var hidden = BlockQueries.HiddenUserIds(db, viewerId);
        var rows = await buddies
            .Join(db.Dogs, b => b.DogId, d => d.Id, (b, d) => new { b.SharedWalks, b.LastSharedWalk, Dog = d })
            .Where(x => x.Dog.Members.Any(m => !hidden.Contains(m.UserId)))
            .OrderByDescending(x => x.SharedWalks)
            .ThenByDescending(x => x.LastSharedWalk)
            .ThenBy(x => x.Dog.Id)
            .Take(limit)
            .ToListAsync(cancellationToken);
        return rows.Select(x => new DogBuddyResponse(DogSummaryResponse.From(x.Dog), x.SharedWalks)).ToList();
    }
}
