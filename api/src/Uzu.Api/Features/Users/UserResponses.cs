using Uzu.Api.Features.Dogs;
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
        HomeAreaResponse.From(user, grid),
        user.Email,
        user.Status,
        // The full rule (ADR 0031): a suspended account, or a dev account outside Development
        // and Testing, is not shown as an administrator.
        admin.IsAdmin(user.Provider, user.Status, user.Email),
        user.CreatedAt);
}

/// <summary>
/// Public profile of a user with their dogs (<c>GET /users/{id}</c>). Never contains the e-mail, nor the point of the
/// area: only its commune (<c>homeAreaLabel</c>, spec §4.2).
/// </summary>
public sealed record PublicUserResponse(
    Guid Id,
    string DisplayName,
    string Bio,
    string? PhotoUrl,
    string? CoverUrl,
    string? HomeAreaLabel,
    IReadOnlyList<DogResponse> Dogs)
{
    /// <summary>The humans hidden for the viewer (<paramref name="hiddenUserIds"/>) disappear from the dogs' <c>members</c>.</summary>
    public static PublicUserResponse From(User user, IEnumerable<Dog> dogs, IReadOnlySet<Guid> hiddenUserIds) => new(
        user.Id,
        user.DisplayName,
        user.Bio,
        PhotoUrls.For(user.PhotoFileName),
        PhotoUrls.For(user.CoverPhotoFileName),
        user.HomeAreaLabel,
        dogs.Select(d => DogResponse.From(d, hiddenUserIds)).ToList());
}

/// <summary>A user as shown next to a walk, a participant or (later) a message.</summary>
public sealed record UserSummaryResponse(Guid Id, string DisplayName, string? PhotoUrl)
{
    public static UserSummaryResponse From(User user) => new(user.Id, user.DisplayName, PhotoUrls.For(user.PhotoFileName));
}
