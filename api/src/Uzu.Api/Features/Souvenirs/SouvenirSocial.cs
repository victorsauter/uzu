using Uzu.Api.Common;
using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Souvenirs;

/// <summary>
/// What paws and comments share (V2 spec §4.7, §4.15, ADR 0051): the locks of a write, and the three notifications of
/// the social preference that hang off a souvenir (<c>souvenir_pawed</c>, <c>souvenir_commented</c>, <c>dog_tagged</c>).
/// </summary>
internal static class SouvenirSocial
{
    /// <summary>The paw notifications of one souvenir are at least this far apart (spec §4.15).</summary>
    public static readonly TimeSpan PawNotificationInterval = TimeSpan.FromHours(1);

    /// <summary>The caller and the author of the souvenir they may write on, or the problem to answer.</summary>
    internal readonly record struct WriteTarget(User? User, Guid SouvenirAuthorId, ProblemHttpResult? Problem);

    /// <summary>
    /// Locks, in a transaction, what a paw or a comment writes against, then checks the souvenir is readable by the caller
    /// (404 <c>souvenir.not_found</c> otherwise, like an unknown one). Lock order: the account row first
    /// (<c>FOR NO KEY UPDATE</c>: it serialises this person's writes and waits for their account deletion, after which the
    /// account is gone: 401), then the souvenir row (<c>FOR KEY SHARE</c>: it waits for a deletion of the souvenir in
    /// progress, and still lets the souvenir's paw notification date change). The foreign keys of the new row then cannot
    /// fail.
    /// </summary>
    public static async Task<WriteTarget> LockAsync(UzuDbContext db, Guid userId, Guid souvenirId, CancellationToken cancellationToken)
    {
        var user = (await db.Users.FromSql($"SELECT * FROM users WHERE id = {userId} FOR NO KEY UPDATE").ToListAsync(cancellationToken))
            .SingleOrDefault();
        if (user is null)
        {
            return new WriteTarget(null, default, Problems.Unauthorized(ErrorCodes.Unauthenticated, "The account no longer exists."));
        }

        await db.Database.SqlQuery<Guid>($"SELECT id AS \"Value\" FROM souvenirs WHERE id = {souvenirId} FOR KEY SHARE").ToListAsync(cancellationToken);
        var authorId = await SouvenirQueries.VisibleTo(db, userId)
            .Where(s => s.Id == souvenirId)
            .Select(s => (Guid?)s.AuthorId)
            .SingleOrDefaultAsync(cancellationToken);
        return authorId is { } id
            ? new WriteTarget(user, id, null)
            : new WriteTarget(user, default, SouvenirEndpoints.SouvenirNotFound());
    }

    /// <summary>
    /// <c>souvenir_pawed</c> after a new paw, to the author, unless the paw is theirs or a notification was sent for this
    /// souvenir less than an hour ago (<see cref="Souvenir.PawNotifiedAt"/>): the paws of that hour are counted in the
    /// next notification (« {nom} et {n} autres »). The date is claimed with a conditional update, so that two paws at the
    /// same time notify once. Call it after the paw is committed.
    /// </summary>
    public static async Task NotifyPawAsync(
        UzuDbContext db, NotificationQueue notifications, Guid souvenirId, Guid pawerId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var souvenir = await db.Souvenirs.AsNoTracking()
            .Where(s => s.Id == souvenirId)
            .Select(s => new { s.AuthorId, s.PawNotifiedAt })
            .SingleOrDefaultAsync(cancellationToken);
        if (souvenir is null || souvenir.AuthorId == pawerId)
        {
            return;
        }

        var previous = souvenir.PawNotifiedAt;
        if (previous is { } last && now - last < PawNotificationInterval)
        {
            return;
        }

        var claimed = await db.Souvenirs
            .Where(s => s.Id == souvenirId && s.PawNotifiedAt == previous)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.PawNotifiedAt, now), cancellationToken) == 1;
        if (!claimed)
        {
            return;
        }

        // The other people, visible to the author, who put a paw since the previous notification.
        var others = await SouvenirQueries.VisiblePaws(db, souvenir.AuthorId)
            .Where(r => r.SouvenirId == souvenirId && r.UserId != pawerId && r.UserId != souvenir.AuthorId
                && (previous == null || r.CreatedAt > previous))
            .CountAsync(cancellationToken);
        notifications.Enqueue(new NotificationRequest(
            NotificationType.SouvenirPawed,
            NotificationSubject.ForSouvenir(souvenirId),
            pawerId,
            [souvenir.AuthorId],
            others > 0 ? others.ToString(System.Globalization.CultureInfo.InvariantCulture) : null));
    }

    /// <summary><c>souvenir_commented</c>: the comment goes to the author of the souvenir (never to the commenter).</summary>
    public static void NotifyComment(NotificationQueue notifications, Guid souvenirId, Guid commenterId, Guid souvenirAuthorId, string text) =>
        notifications.Enqueue(new NotificationRequest(
            NotificationType.SouvenirCommented, NotificationSubject.ForSouvenir(souvenirId), commenterId, [souvenirAuthorId], text));

    /// <summary>
    /// <c>dog_tagged</c> after a souvenir is published: the humans, whatever their role, of each tagged dog, except the
    /// author, those hidden for the author (a block in either direction) and suspended accounts. One notification per
    /// person even if several of their dogs are tagged: its text names all of them. Call it after the commit.
    /// </summary>
    public static async Task NotifyTaggedAsync(
        UzuDbContext db, NotificationQueue notifications, Guid souvenirId, Guid authorId, IReadOnlyList<Guid> dogIds, CancellationToken cancellationToken)
    {
        if (dogIds.Count == 0)
        {
            return;
        }

        var hidden = await BlockQueries.HiddenUserIdSetAsync(db, authorId, cancellationToken);
        var position = dogIds.Select((id, index) => (id, index)).ToDictionary(x => x.id, x => x.index);
        var links = await db.DogMembers.AsNoTracking()
            .Where(m => dogIds.Contains(m.DogId) && m.UserId != authorId && m.User.Status == UserStatus.Active)
            .Select(m => new { m.UserId, m.DogId, DogName = m.Dog.Name })
            .ToListAsync(cancellationToken);

        // People with the same tagged dogs share one request (one text); dogs in the order the author listed them.
        var groups = links
            .Where(l => !hidden.Contains(l.UserId))
            .GroupBy(l => l.UserId)
            .Select(g => new
            {
                UserId = g.Key,
                Names = g.OrderBy(l => position[l.DogId]).Select(l => l.DogName).ToList(),
            })
            .GroupBy(p => string.Join('\u001f', p.Names));
        foreach (var group in groups)
        {
            notifications.Enqueue(new NotificationRequest(
                NotificationType.DogTagged,
                NotificationSubject.ForSouvenir(souvenirId),
                authorId,
                group.Select(p => p.UserId).ToList(),
                JoinNames(group.First().Names)));
        }
    }

    /// <summary>« Rex », « Rex et Nala », « Rex, Nala et Fido ».</summary>
    private static string JoinNames(IReadOnlyList<string> names) =>
        names.Count == 1 ? names[0] : $"{string.Join(", ", names.Take(names.Count - 1))} et {names[^1]}";
}
