using Uzu.Api.Features.Care;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Friends;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Features.Photos;
using Uzu.Api.Infrastructure.Auth;

namespace Uzu.Api.Features.Users;

/// <summary>The signed-in user's own profile (<c>GET /me</c>). The only place where the e-mail appears.</summary>
public sealed record MeResponse(
    Guid Id,
    string DisplayName,
    string Bio,
    string? PhotoUrl,
    string? CoverUrl,
    IReadOnlyList<InterestTag> InterestTags,
    bool ShowLastActive,
    HomeAreaResponse? HomeArea,
    string? Email,
    UserStatus Status,
    bool IsAdmin,
    DateTimeOffset CreatedAt,
    string? PhotoThumbnailUrl,
    string? PhotoPlaceholder,
    string? CoverThumbnailUrl,
    string? CoverPlaceholder)
{
    public static MeResponse From(User user, AdminOptions admin, HomeAreaGrid grid) => new(
        user.Id,
        user.DisplayName,
        user.Bio,
        PhotoUrls.For(user.PhotoFileName),
        PhotoUrls.For(user.CoverPhotoFileName),
        user.InterestTags,
        user.ShowLastActive,
        HomeAreaResponse.From(user, grid),
        user.Email,
        user.Status,
        // The full rule (ADR 0031): a suspended account, or a dev account outside Development
        // and Testing, is not shown as an administrator.
        admin.IsAdmin(user.Provider, user.Status, user.Email),
        user.CreatedAt,
        PhotoUrls.For(user.PhotoThumbnailFileName),
        user.PhotoPlaceholder,
        PhotoUrls.For(user.CoverThumbnailFileName),
        user.CoverPlaceholder);
}

/// <summary>
/// Public profile of a user with their dogs (<c>GET /users/{id}</c>, V2 spec §3.3, §4.5). Never contains the e-mail,
/// the point of the area (only its commune, <c>homeAreaLabel</c>, spec §4.2) nor the last active date (only the coarse
/// <c>activeRecently</c>), and the summary of the reviews received. <c>canMessage</c> (task 56) is added by its task.
/// </summary>
/// <param name="MemberSince">Date the account was created (Paris date).</param>
/// <param name="ActiveRecently">Active within the last 7 days, and the person lets it be seen.</param>
/// <param name="CarerProfile">Null when there is none, when it is not available, or while the account is suspended.</param>
/// <param name="Reviews">Count and average of the published reviews the person received, as the viewer may read them (removed ones and those whose author is suspended or hidden for the viewer excluded); always present, with <c>average</c> null and <c>count</c> 0 without review (spec §3.3).</param>
/// <param name="FriendCount">The person's friends, visible to every member; suspended accounts and people hidden for the viewer excluded.</param>
/// <param name="FriendshipState">The viewer's relation with the person; a request the viewer ignored counts as <c>None</c>.</param>
/// <param name="FriendshipId">The request or friendship behind <c>friendshipState</c>; null with <c>None</c>.</param>
/// <param name="SocialProof">Null on one's own profile.</param>
/// <param name="CanMessage">Whether the viewer can open a direct conversation with the person (<c>ContactRules</c>: friends, a shared walk or care request); false on one's own profile. The app shows « Écrire » when true, the friend button otherwise.</param>
public sealed record PublicUserResponse(
    Guid Id,
    string DisplayName,
    string Bio,
    string? PhotoUrl,
    string? CoverUrl,
    string? HomeAreaLabel,
    IReadOnlyList<InterestTag> InterestTags,
    DateOnly MemberSince,
    bool ActiveRecently,
    UserStatsResponse Stats,
    CarerProfileResponse? CarerProfile,
    IReadOnlyList<DogResponse> Dogs,
    ReviewSummaryResponse Reviews,
    int FriendCount,
    FriendshipState FriendshipState,
    Guid? FriendshipId,
    SocialProofResponse? SocialProof,
    bool CanMessage,
    string? PhotoThumbnailUrl,
    string? PhotoPlaceholder,
    string? CoverThumbnailUrl,
    string? CoverPlaceholder)
{
    /// <summary>
    /// The humans hidden for the viewer (<paramref name="hiddenUserIds"/>) disappear from the dogs' <c>members</c>; each
    /// dog's <c>myRole</c> is the viewer's. <paramref name="dogs"/> are the dogs the person owns (primary or co-owner),
    /// not those they look after (V2 spec §4.5, ADR 0050).
    /// </summary>
    public static PublicUserResponse From(
        User user,
        DateOnly today,
        UserStatsResponse stats,
        CarerProfile? carerProfile,
        IEnumerable<Dog> dogs,
        IReadOnlySet<Guid> hiddenUserIds,
        Guid viewerId,
        ReviewSummaryResponse reviews,
        int friendCount,
        FriendshipView friendship,
        SocialProofResponse? socialProof,
        bool canMessage) => new(
        user.Id,
        user.DisplayName,
        user.Bio,
        PhotoUrls.For(user.PhotoFileName),
        PhotoUrls.For(user.CoverPhotoFileName),
        user.HomeAreaLabel,
        user.InterestTags,
        ParisTime.DateOf(user.CreatedAt),
        UserActivity.IsActiveRecently(user, today),
        stats,
        carerProfile is { IsAvailable: true } && user.Status == UserStatus.Active ? CarerProfileResponse.From(carerProfile) : null,
        dogs.Select(d => DogResponse.From(d, hiddenUserIds, viewerId)).ToList(),
        reviews,
        friendCount,
        friendship.State,
        friendship.FriendshipId,
        socialProof,
        canMessage,
        PhotoUrls.For(user.PhotoThumbnailFileName),
        user.PhotoPlaceholder,
        PhotoUrls.For(user.CoverThumbnailFileName),
        user.CoverPlaceholder);
}

/// <summary>Walks done and walk buddies of a person (spec §4.5, <see cref="UserStats"/>).</summary>
public sealed record UserStatsResponse(int WalksDone, int WalkBuddies);

/// <summary>A user as shown next to a walk, a participant or (later) a message.</summary>
/// <param name="PhotoUrl">Their avatar, the cleaned original (relative path); null when they have none.</param>
/// <param name="PhotoThumbnailUrl">The small variant of the avatar (WebP, short side 256 px; relative path); null without avatar, or until produced for an older one.</param>
/// <param name="PhotoPlaceholder">ThumbHash of the avatar, standard Base64 (<c>expo-image</c>: <c>placeholder={{ thumbhash }}</c>); null when there is none.</param>
public sealed record UserSummaryResponse(Guid Id, string DisplayName, string? PhotoUrl, string? PhotoThumbnailUrl, string? PhotoPlaceholder)
{
    public static UserSummaryResponse From(User user) => new(
        user.Id, user.DisplayName, PhotoUrls.For(user.PhotoFileName), PhotoUrls.For(user.PhotoThumbnailFileName), user.PhotoPlaceholder);
}
