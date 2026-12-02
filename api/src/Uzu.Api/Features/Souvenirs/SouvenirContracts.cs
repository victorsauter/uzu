using System.ComponentModel.DataAnnotations;
using Uzu.Api.Common;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Users;

namespace Uzu.Api.Features.Souvenirs;

/// <summary>
/// Publishes a souvenir (V2 spec §4.7). <c>careId</c> arrives with task 51: until then a souvenir can only be linked to
/// a walk.
/// </summary>
public sealed record CreateSouvenirRequest
{
    /// <summary>Optional text, 1,000 characters at most (stored trimmed).</summary>
    [StringLength(Souvenir.TextMaxLength)]
    public string? Text { get; init; }

    /// <summary>1 to 6 of your photo drafts (<c>POST /photos</c>), without duplicates; their order is the display order.</summary>
    [Required]
    [MinLength(Souvenir.MinPhotos)]
    [MaxLength(Souvenir.MaxPhotos)]
    [DistinctItems]
    public required List<Guid> PhotoIds { get; init; }

    /// <summary>0 to 10 dogs you may tag (your dogs), without duplicates.</summary>
    [MaxLength(Souvenir.MaxDogs)]
    [DistinctItems]
    public List<Guid>? DogIds { get; init; }

    /// <summary>A walk you attended (organizer or accepted human) that has started and was not cancelled.</summary>
    public Guid? WalkId { get; init; }

    /// <summary>« Afficher dans le fil »; true when omitted.</summary>
    public bool ShowInFeed { get; init; } = true;

    /// <summary>« Tous les membres » (<c>Members</c>, when omitted) or « Amis seulement » (<c>Friends</c>).</summary>
    public SouvenirAudience Audience { get; init; } = SouvenirAudience.Members;
}

/// <summary>
/// Edits one's souvenir: an omitted or null property is left unchanged; an empty <c>text</c> clears the text.
/// Changing the text sets <c>editedAt</c>; the audience applies at once.
/// </summary>
public sealed record UpdateSouvenirRequest
{
    [StringLength(Souvenir.TextMaxLength)]
    public string? Text { get; init; }

    public bool? ShowInFeed { get; init; }

    public SouvenirAudience? Audience { get; init; }
}

/// <summary>The walk a souvenir is linked to.</summary>
public sealed record SouvenirWalkResponse(Guid Id, string Title, DateTimeOffset StartsAt);

/// <summary>
/// A souvenir as its reader sees it (spec §3.3): photos in order (without those removed by an administrator), tagged
/// dogs (without a dog all of whose humans are hidden for the reader). <c>careId</c> is null until task 51;
/// <c>pawCount</c>, <c>pawedByMe</c> and <c>commentCount</c> arrive with task 45.
/// </summary>
public sealed record SouvenirResponse(
    Guid Id,
    UserSummaryResponse Author,
    string Text,
    IReadOnlyList<PhotoResponse> Photos,
    IReadOnlyList<DogSummaryResponse> Dogs,
    SouvenirWalkResponse? Walk,
    Guid? CareId,
    DateTimeOffset CreatedAt,
    DateTimeOffset? EditedAt,
    bool ShowInFeed,
    SouvenirAudience Audience);

/// <summary>A page of souvenirs, newest first; <c>next</c> is null on the last page.</summary>
public sealed record SouvenirPageResponse(IReadOnlyList<SouvenirResponse> Items, string? Next);

/// <summary>A photo of a derived gallery (spec §4.1), with the souvenir it belongs to.</summary>
public sealed record GalleryPhotoResponse(PhotoResponse Photo, Guid SouvenirId);

/// <summary>
/// A page of a derived gallery: newest souvenir first, each souvenir's photos in their order; <c>next</c> is null on
/// the last page.
/// </summary>
public sealed record GalleryPageResponse(IReadOnlyList<GalleryPhotoResponse> Items, string? Next);
