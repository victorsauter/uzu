using Uzu.Api.Common;
using Uzu.Api.Features.Photos;
using Uzu.Api.Infrastructure.Persistence;

namespace Uzu.Api.Features.Reports;

/// <summary>
/// Kinds of content a report can target (spec §2, §4.3). Each kind becomes reportable when a task registers its
/// <see cref="IReportableContent"/>; until then, reporting it answers 404 with its code, like unknown content.
/// </summary>
public enum ReportContentKind
{
    /// <summary>A message of a conversation: walk, direct or care. Tasks 36 and 56.</summary>
    Message,

    /// <summary>A souvenir, text and photos. Task 44.</summary>
    Souvenir,

    /// <summary>A photo of a souvenir (task 44) or of an organisation (task 58).</summary>
    Photo,

    /// <summary>A comment on a souvenir. Task 45.</summary>
    Comment,

    /// <summary>A care request, its note. Task 50.</summary>
    CareRequest,

    /// <summary>A published review. Task 52.</summary>
    Review,

    /// <summary>The message of a friend request. Task 67.</summary>
    FriendRequest,
}

/// <summary>
/// A piece of content as the administration sees it, whatever its visibility.
/// </summary>
/// <param name="AuthorId">Who published it; null once their account is deleted.</param>
/// <param name="Snapshot">The copy a report keeps: the text, and for a photo its file names (spec §4.3).</param>
/// <param name="CurrentText">The text today, for the administrator; null for content without text.</param>
/// <param name="Photos">The photos today; empty once their files are erased (<see cref="PurgedAt"/>).</param>
/// <param name="RemovedAt">Removal by an administrator.</param>
/// <param name="PurgedAt">When the files of the removed content were erased; restoring is then impossible.</param>
public sealed record ReportableItem(
    Guid? AuthorId,
    string Snapshot,
    string? CurrentText,
    IReadOnlyList<PhotoResponse> Photos,
    DateTimeOffset? RemovedAt,
    DateTimeOffset? PurgedAt = null);

/// <summary>
/// One reportable kind of content (spec §4.3, ADR 0049): who wrote it, its copy, whether a member can read it,
/// and how an administrator removes and restores it. Registered as a singleton in <c>Program.cs</c>; every method
/// receives the request's <see cref="UzuDbContext"/>. Published content without an implementation is not done.
/// </summary>
/// <remarks>
/// Adding a kind (tasks 44, 45, 50, 52, 58, 67): write a class implementing this interface next to the content,
/// register it with <c>AddSingleton&lt;IReportableContent, …&gt;()</c>, and test reporting, removal and restoration
/// through the API. The 404 code of each kind is already in <see cref="ReportableContentRegistry.NotFoundCode"/>.
/// </remarks>
public interface IReportableContent
{
    ReportContentKind Kind { get; }

    /// <summary>The content with these ids that still exist, removed included (the administrator's view).</summary>
    Task<IReadOnlyDictionary<Guid, ReportableItem>> FindAsync(UzuDbContext db, IReadOnlyCollection<Guid> ids, CancellationToken cancellationToken);

    /// <summary>
    /// Whether <paramref name="readerId"/> can read the content right now: it exists, is not removed, and is visible
    /// to them. What a member cannot read, they cannot report (404, like unknown content).
    /// </summary>
    Task<bool> CanReadAsync(UzuDbContext db, Guid id, Guid readerId, CancellationToken cancellationToken);

    /// <summary>Sets the removal date if the content is not removed yet; true only when this call removed it.</summary>
    Task<bool> RemoveAsync(UzuDbContext db, Guid id, DateTimeOffset now, CancellationToken cancellationToken);

    /// <summary>Clears the removal date if the content is removed and its files are not erased; true only when this call restored it.</summary>
    Task<bool> RestoreAsync(UzuDbContext db, Guid id, CancellationToken cancellationToken);
}

/// <summary>
/// The registered <see cref="IReportableContent"/>, by kind: the single path from a report to its content
/// (spec §6). A kind without an implementation cannot be reported, removed or restored.
/// </summary>
public sealed class ReportableContentRegistry
{
    private static readonly Dictionary<ReportContentKind, string> NotFoundCodes = new()
    {
        [ReportContentKind.Message] = ErrorCodes.ConversationNotFound,
        [ReportContentKind.Souvenir] = ErrorCodes.SouvenirNotFound,
        [ReportContentKind.Photo] = ErrorCodes.PhotoNotFound,
        [ReportContentKind.Comment] = ErrorCodes.CommentNotFound,
        [ReportContentKind.CareRequest] = ErrorCodes.CareNotFound,
        [ReportContentKind.Review] = ErrorCodes.ReviewNotFound,
        [ReportContentKind.FriendRequest] = ErrorCodes.FriendNotFound,
    };

    private readonly Dictionary<ReportContentKind, IReportableContent> kinds;

    public ReportableContentRegistry(IEnumerable<IReportableContent> contents)
    {
        kinds = [];
        foreach (var content in contents)
        {
            if (!kinds.TryAdd(content.Kind, content))
            {
                throw new InvalidOperationException($"Two reportable contents are registered for {content.Kind}.");
            }
        }
    }

    /// <summary>The kinds that can be reported today.</summary>
    public IReadOnlyCollection<ReportContentKind> Kinds => kinds.Keys;

    /// <summary>The implementation of <paramref name="kind"/>, or null when no task registered it yet.</summary>
    public IReportableContent? Find(ReportContentKind kind) => kinds.GetValueOrDefault(kind);

    /// <summary>The 404 code of a kind (spec §4.3): unknown or unreadable content of that kind.</summary>
    public static string NotFoundCode(ReportContentKind kind) => NotFoundCodes[kind];

    /// <summary>The content of one report, or null when its kind is not registered or the content no longer exists.</summary>
    public async Task<ReportableItem?> FindItemAsync(UzuDbContext db, ReportContentKind kind, Guid id, CancellationToken cancellationToken)
    {
        if (Find(kind) is not { } content)
        {
            return null;
        }

        var items = await content.FindAsync(db, [id], cancellationToken);
        return items.GetValueOrDefault(id);
    }

    /// <summary>The content of several reports, one query per kind; absent when deleted or of an unregistered kind.</summary>
    public async Task<Dictionary<(ReportContentKind Kind, Guid Id), ReportableItem>> FindItemsAsync(
        UzuDbContext db, IEnumerable<Report> reports, CancellationToken cancellationToken)
    {
        var result = new Dictionary<(ReportContentKind, Guid), ReportableItem>();
        var targets = reports
            .Where(r => r.ContentKind is not null && r.ContentId is not null)
            .GroupBy(r => r.ContentKind!.Value, r => r.ContentId!.Value);
        foreach (var group in targets)
        {
            if (Find(group.Key) is not { } content)
            {
                continue;
            }

            var items = await content.FindAsync(db, group.Distinct().ToList(), cancellationToken);
            foreach (var (id, item) in items)
            {
                result[(group.Key, id)] = item;
            }
        }

        return result;
    }

    /// <summary>A copy that fits <see cref="Report.ContentSnapshotMaxLength"/>.</summary>
    public static string Truncate(string snapshot)
    {
        if (snapshot.Length <= Report.ContentSnapshotMaxLength)
        {
            return snapshot;
        }

        // Never cut a character in two (a surrogate pair, such as an emoji).
        var length = char.IsHighSurrogate(snapshot[Report.ContentSnapshotMaxLength - 1])
            ? Report.ContentSnapshotMaxLength - 1
            : Report.ContentSnapshotMaxLength;
        return snapshot[..length];
    }
}
