using System.ComponentModel.DataAnnotations;
using Uzu.Api.Features.Users;

namespace Uzu.Api.Features.Friends;

/// <summary>A friend request (spec §4.6). The only request between members: there is no separate message request.</summary>
public sealed record SendFriendRequestRequest
{
    /// <summary>The person to ask; not yourself.</summary>
    public required Guid UserId { get; init; }

    /// <summary>Optional short message, at most 300 characters; blank means none.</summary>
    [StringLength(Friendship.MessageMaxLength)]
    public string? Message { get; init; }
}

/// <summary>
/// Outcome of a friend request or of an acceptance: <c>RequestSent</c>, or <c>Friend</c> when the request crossed one
/// received from the same person, or was accepted.
/// </summary>
public sealed record FriendRequestResultResponse(Guid FriendshipId, FriendshipState State);

/// <summary>A friend, and since when (the acceptance).</summary>
public sealed record FriendResponse(Guid FriendshipId, UserSummaryResponse User, DateTimeOffset FriendsSince);

/// <summary>A page of friends, most recent friendship first; <c>next</c> is null on the last page.</summary>
public sealed record FriendPageResponse(IReadOnlyList<FriendResponse> Items, string? Next);

/// <summary>
/// A pending friend request. <c>user</c> is the other person; <c>message</c> is null when there is none or when an
/// administrator removed it.
/// </summary>
public sealed record FriendRequestResponse(
    Guid Id,
    FriendRequestDirection Direction,
    UserSummaryResponse User,
    string? Message,
    DateTimeOffset CreatedAt);

/// <summary>A page of friend requests, most recent first; <c>next</c> is null on the last page.</summary>
public sealed record FriendRequestPageResponse(IReadOnlyList<FriendRequestResponse> Items, string? Next);

/// <summary>A suggested person, why, and what we share.</summary>
public sealed record FriendSuggestionResponse(
    UserSummaryResponse User,
    FriendSuggestionReason Reason,
    int WalksTogether,
    int MutualFriendCount);

/// <summary>
/// Why the viewer may trust a person (spec §3.3, §4.6), on another member's profile only. Never a full list: at most
/// three names, and counts.
/// </summary>
/// <param name="MutualFriends">At most three of the friends in common.</param>
/// <param name="WalksTogether">Walks done (started, not cancelled) where both were present.</param>
public sealed record SocialProofResponse(
    int MutualFriendCount,
    IReadOnlyList<UserSummaryResponse> MutualFriends,
    int WalksTogether,
    FriendsWhoWalkedWithResponse FriendsWhoWalkedWith);

/// <summary>The viewer's friends who did at least one walk done with the person: their number and at most three of them.</summary>
public sealed record FriendsWhoWalkedWithResponse(int Count, IReadOnlyList<UserSummaryResponse> Friends);
