using System.ComponentModel.DataAnnotations;
using Uzu.Api.Common;
using Uzu.Api.Features.Messages;
using Uzu.Api.Features.Users;

namespace Uzu.Api.Features.Conversations;

/// <summary>Open (or resume) the direct conversation with a person, with a first message of 1 to 1,000 characters.</summary>
public sealed record StartDirectConversationRequest
{
    [Required]
    public required Guid UserId { get; init; }

    /// <summary>1 to 1000 characters once leading and trailing white space is removed.</summary>
    [Required]
    [TrimmedLength(1, Message.TextMaxLength)]
    public required string Text { get; init; }
}

/// <summary>
/// The last message of a conversation, as the reader sees it: <c>text</c> is empty and <c>authorName</c> null when the
/// message is removed or its author is hidden for the reader; <c>authorName</c> is also null once the author's account
/// is deleted.
/// </summary>
public sealed record LastMessageResponse(string Text, string? AuthorName, DateTimeOffset CreatedAt);

/// <summary>
/// One conversation of the inbox (V2 spec §3.3). <c>title</c>: the walk's title, the other person's name (direct), or
/// the care kind and the other person's name (care). <c>avatars</c>: the walk's organizer, or the other person.
/// <c>unreadCount</c>: messages after the reader's last read, theirs, hidden and removed ones excepted. <c>walkId</c> is
/// set for a walk conversation (its id is the walk's id), <c>careRequestId</c> for a care conversation whose application
/// still exists.
/// </summary>
public sealed record ConversationSummaryResponse(
    Guid Id,
    ConversationKind Kind,
    string Title,
    IReadOnlyList<UserSummaryResponse> Avatars,
    LastMessageResponse? LastMessage,
    int UnreadCount,
    Guid? WalkId,
    Guid? CareRequestId);

/// <summary>
/// A conversation (V2 spec §3.3): the summary, its members and whether the reader can write. <c>members</c>: the two
/// people of a direct or care conversation still on Uzu, or the walk's organizer and accepted owners. <c>canSend</c> is
/// false when the contact is lost (no friendship, shared walk or care request any more; the other account deleted) or
/// the walk is cancelled; the conversation stays readable.
/// </summary>
public sealed record ConversationResponse(
    Guid Id,
    ConversationKind Kind,
    string Title,
    IReadOnlyList<UserSummaryResponse> Avatars,
    LastMessageResponse? LastMessage,
    int UnreadCount,
    Guid? WalkId,
    Guid? CareRequestId,
    IReadOnlyList<UserSummaryResponse> Members,
    bool CanSend)
{
    internal static ConversationResponse From(ConversationSummaryResponse summary, IReadOnlyList<UserSummaryResponse> members, bool canSend) => new(
        summary.Id,
        summary.Kind,
        summary.Title,
        summary.Avatars,
        summary.LastMessage,
        summary.UnreadCount,
        summary.WalkId,
        summary.CareRequestId,
        members,
        canSend);
}

/// <summary>A page of the inbox, most recent activity first; <c>next</c> is sent back as <c>before</c>, null at the end.</summary>
public sealed record ConversationPageResponse(IReadOnlyList<ConversationSummaryResponse> Items, string? Next);

/// <summary>Unread messages in the inbox: the total and the total per filter.</summary>
public sealed record UnreadCountResponse(int Total, int Walks, int Direct, int Care);
