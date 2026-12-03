using System.ComponentModel.DataAnnotations;
using Uzu.Api.Common;
using Uzu.Api.Features.Users;

namespace Uzu.Api.Features.Messages;

public sealed record CreateMessageRequest
{
    /// <summary>1 to 1000 characters once leading and trailing white space is removed.</summary>
    [Required]
    [TrimmedLength(1, Message.TextMaxLength)]
    public required string Text { get; init; }
}

/// <summary>
/// A message of a walk's thread. <c>author</c> is null when the account no longer exists. A message removed by an
/// administrator has <c>removed</c> true, an empty <c>text</c> and a null <c>author</c>, for everyone. A message whose
/// author is hidden for the reader (a block in either direction, V2 spec §4.4) has <c>hidden</c> true, with the same
/// empty <c>text</c> and null <c>author</c>: it stays in its place in the thread.
/// </summary>
public sealed record MessageResponse(
    Guid Id, string Text, DateTimeOffset CreatedAt, UserSummaryResponse? Author, bool IsMine, bool Removed, bool Hidden)
{
    /// <summary>
    /// Requires <see cref="Message.Author"/> to be loaded. <paramref name="hiddenUserIds"/> are the people hidden for
    /// <paramref name="viewerId"/> (<c>BlockQueries.HiddenUserIdSetAsync</c>).
    /// </summary>
    internal static MessageResponse From(Message message, Guid viewerId, IReadOnlySet<Guid> hiddenUserIds)
    {
        var removed = message.RemovedAt is not null;
        var hidden = message.AuthorId is { } authorId && hiddenUserIds.Contains(authorId);
        var masked = removed || hidden;
        return new(
            message.Id,
            masked ? "" : message.Text,
            message.CreatedAt,
            masked || message.Author is null ? null : UserSummaryResponse.From(message.Author),
            message.AuthorId == viewerId,
            removed,
            hidden);
    }
}

/// <summary>
/// A page of a walk's thread, oldest first. <c>hasMore</c> is true when older messages exist:
/// pass the id of the first item as <c>before</c> to load them.
/// </summary>
public sealed record MessagePageResponse(IReadOnlyList<MessageResponse> Items, bool HasMore);
