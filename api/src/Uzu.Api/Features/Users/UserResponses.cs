using Uzu.Api.Features.Dogs;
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
    DateTimeOffset CreatedAt)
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
        user.CreatedAt);
}

/// <summary>
/// Public profile of a user with their dogs (<c>GET /users/{id}</c>, V2 spec §3.3, §4.5). Never contains the e-mail,
/// the point of the area (only its commune, <c>homeAreaLabel</c>, spec §4.2) nor the last active date (only the coarse
/// <c>activeRecently</c>). Reviews (task 52), friends and social proof (task 67) and <c>canMessage</c> (task 56) are
/// added by their tasks.
/// </summary>
/// <param name="MemberSince">Date the account was created (Paris date).</param>
/// <param name="ActiveRecently">Active within the last 7 days, and the person lets it be seen.</param>
/// <param name="CarerProfile">Null when there is none, when it is not available, or while the account is suspended.</param>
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
    IReadOnlyList<DogResponse> Dogs)
{
    /// <summary>The humans hidden for the viewer (<paramref name="hiddenUserIds"/>) disappear from the dogs' <c>members</c>.</summary>
    public static PublicUserResponse From(
        User user,
        DateOnly today,
        UserStatsResponse stats,
        CarerProfile? carerProfile,
        IEnumerable<Dog> dogs,
        IReadOnlySet<Guid> hiddenUserIds) => new(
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
        dogs.Select(d => DogResponse.From(d, hiddenUserIds)).ToList());
}

/// <summary>Walks done and walk buddies of a person (spec §4.5, <see cref="UserStats"/>).</summary>
public sealed record UserStatsResponse(int WalksDone, int WalkBuddies);

/// <summary>A user as shown next to a walk, a participant or (later) a message.</summary>
public sealed record UserSummaryResponse(Guid Id, string DisplayName, string? PhotoUrl)
{
    public static UserSummaryResponse From(User user) => new(user.Id, user.DisplayName, PhotoUrls.For(user.PhotoFileName));
}
