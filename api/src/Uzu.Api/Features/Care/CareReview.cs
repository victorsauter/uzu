using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Uzu.Api.Features.Care;

/// <summary>
/// A review after a care (V2 spec §3.2, §4.12, ADR 0053): the request's creator reviews its carer and the carer reviews
/// the creator, one review per author and per request (series included). <b>Double blind</b>: a review is invisible to
/// everyone but its author until it is published (<see cref="PublishedAt"/>), which happens when both parties have
/// written, or when the window closes (<see cref="CareReviews.Window"/> after the end of the last completed care, by
/// <see cref="CareJob"/>). Deleted with its request and with the reviewed person; its author's account deletion keeps it
/// without author; a suspended author's reviews are hidden while the suspension lasts (<see cref="CareReviews.VisibleTo"/>).
/// An administrator's removal only sets <see cref="RemovedAt"/> (spec §4.3).
/// </summary>
public sealed class CareReview : IHasCreatedAt
{
    public const int MinRating = 1;
    public const int MaxRating = 5;
    public const int TextMinLength = 10;
    public const int TextMaxLength = 500;

    public Guid Id { get; init; } = Guid.CreateVersion7();

    public Guid CareRequestId { get; init; }

    public CareRequest CareRequest { get; init; } = null!;

    /// <summary>The author; null once their account is deleted (the review stays).</summary>
    public Guid? AuthorId { get; init; }

    public User? Author { get; init; }

    /// <summary>The reviewed person: the carer when the creator writes, the creator when the carer writes.</summary>
    public Guid SubjectUserId { get; init; }

    public User Subject { get; init; } = null!;

    /// <summary>1 to 5.</summary>
    public int Rating { get; init; }

    /// <summary>10 to 500 characters, stored trimmed.</summary>
    public string Text { get; init; } = "";

    public DateTimeOffset CreatedAt { get; set; }

    /// <summary>When it became visible (both parties wrote, or the window closed); null while it is only its author's.</summary>
    public DateTimeOffset? PublishedAt { get; set; }

    /// <summary>Removal by an administrator (spec §4.3): hidden at once from every reader, and out of the summaries.</summary>
    public DateTimeOffset? RemovedAt { get; set; }
}

internal sealed class CareReviewConfiguration : IEntityTypeConfiguration<CareReview>
{
    public void Configure(EntityTypeBuilder<CareReview> builder)
    {
        builder.Property(r => r.Text).HasMaxLength(CareReview.TextMaxLength);
        builder.HasOne(r => r.CareRequest).WithMany().HasForeignKey(r => r.CareRequestId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(r => r.Author).WithMany().HasForeignKey(r => r.AuthorId).OnDelete(DeleteBehavior.SetNull);
        builder.HasOne(r => r.Subject).WithMany().HasForeignKey(r => r.SubjectUserId).OnDelete(DeleteBehavior.Cascade);
        builder.ToTable(table =>
        {
            table.HasCheckConstraint("ck_care_reviews_rating", $"rating BETWEEN {CareReview.MinRating} AND {CareReview.MaxRating}");
            table.HasCheckConstraint("ck_care_reviews_text_length", $"char_length(text) >= {CareReview.TextMinLength}");
        });

        // One review per author and per request (409 review.duplicate); SQL treats nulls as distinct, so reviews whose
        // author deleted their account never collide.
        builder.HasIndex(r => new { r.CareRequestId, r.AuthorId }).IsUnique();

        // The published reviews a person received, newest first (list and summary); the reviews of a person (account deletion).
        builder.HasIndex(r => new { r.SubjectUserId, r.PublishedAt, r.Id });
        builder.HasIndex(r => r.AuthorId);
    }
}

/// <summary>The rules of reviews that the endpoints, the job and the profile share (V2 spec §4.12).</summary>
public static class CareReviews
{
    /// <summary>How long after the end of the last completed care a review can be written, and a pending one stays private.</summary>
    public static readonly TimeSpan Window = TimeSpan.FromDays(14);

    /// <summary>The end of the window, from the end of the latest <c>Completed</c> care of the request.</summary>
    public static DateTimeOffset DeadlineOf(DateTimeOffset lastCompletedEndsAt) => lastCompletedEndsAt + Window;

    /// <summary>
    /// The reviews <paramref name="viewerId"/> may read, whoever they are about: published, not removed, and whose author
    /// is neither suspended nor hidden for them (a block in either direction); a review without author (deleted account)
    /// stays. This is the single path of every list, count, average and report of reviews, so that the double blind, the
    /// removal, the suspension and the blocks apply everywhere. The author's own unpublished review is read only through
    /// <c>myReview</c>.
    /// </summary>
    public static IQueryable<CareReview> VisibleTo(UzuDbContext db, Guid viewerId)
    {
        var hidden = BlockQueries.HiddenUserIds(db, viewerId);
        return db.CareReviews.Where(r => r.PublishedAt != null
            && r.RemovedAt == null
            && (r.AuthorId == null || (r.Author!.Status == UserStatus.Active && !hidden.Contains(r.AuthorId.Value))));
    }

    /// <summary>
    /// Count and average of the reviews each of <paramref name="userIds"/> received, as <paramref name="viewerId"/> may
    /// read them (<see cref="VisibleTo"/>), in one query whatever the number of people. Someone without any review is
    /// absent. The average is rounded to two decimals.
    /// </summary>
    public static async Task<Dictionary<Guid, ReviewSummaryResponse>> SummariesAsync(
        UzuDbContext db, IReadOnlyCollection<Guid> userIds, Guid viewerId, CancellationToken cancellationToken)
    {
        if (userIds.Count == 0)
        {
            return [];
        }

        var rows = await VisibleTo(db, viewerId)
            .Where(r => userIds.Contains(r.SubjectUserId))
            .GroupBy(r => r.SubjectUserId)
            .Select(g => new { UserId = g.Key, Count = g.Count(), Average = g.Average(r => (double)r.Rating) })
            .ToListAsync(cancellationToken);
        return rows.ToDictionary(r => r.UserId, r => new ReviewSummaryResponse(r.Count, Math.Round(r.Average, 2)));
    }

    /// <summary>The summary of one person: <c>{ count: 0, average: null }</c> when they have no review.</summary>
    public static async Task<ReviewSummaryResponse> SummaryAsync(
        UzuDbContext db, Guid userId, Guid viewerId, CancellationToken cancellationToken) =>
        (await SummariesAsync(db, [userId], viewerId, cancellationToken)).GetValueOrDefault(userId) ?? new ReviewSummaryResponse(0, null);

    /// <summary>
    /// Tells the reviewed people that reviews were published (<c>review_published</c>, preference <c>care</c>), after the
    /// publication committed. Nobody is told of a review they cannot read: an author hidden for them (a block in either
    /// direction) or suspended. The notification carries no author: the double blind ends with the review, not before.
    /// </summary>
    public static async Task NotifyPublishedAsync(
        UzuDbContext db, NotificationQueue notifications, IReadOnlyCollection<Guid> reviewIds, CancellationToken cancellationToken)
    {
        if (reviewIds.Count == 0)
        {
            return;
        }

        var subjects = await db.CareReviews.AsNoTracking()
            .Where(r => reviewIds.Contains(r.Id) && r.RemovedAt == null)
            .Where(r => r.AuthorId == null
                || (r.Author!.Status == UserStatus.Active
                    && !db.Blocks.Any(b => (b.BlockerId == r.AuthorId && b.BlockedId == r.SubjectUserId)
                        || (b.BlockerId == r.SubjectUserId && b.BlockedId == r.AuthorId))))
            .Select(r => r.SubjectUserId)
            .Distinct()
            .ToListAsync(cancellationToken);
        foreach (var subject in subjects)
        {
            notifications.Enqueue(new NotificationRequest(
                NotificationType.ReviewPublished, NotificationSubject.ForReviews(subject), null, [subject]));
        }
    }
}
