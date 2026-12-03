using System.ComponentModel.DataAnnotations;
using Uzu.Api.Common;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Users;

namespace Uzu.Api.Features.Souvenirs;

/// <summary>
/// Publishes a souvenir (V2 spec §4.7), optionally linked to a walk or to a care (its journal), not both.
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

    /// <summary>
    /// A care you are a party to (its carer, or an owner of one of its dogs), whatever its status: the souvenir joins its
    /// journal. Not together with <c>walkId</c> (400 <c>validation.failed</c>).
    /// </summary>
    public Guid? CareId { get; init; }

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
/// dogs (without a dog all of whose humans are hidden for the reader). <c>careId</c> is the care whose journal it belongs to, or null.
/// <c>pawCount</c> and <c>commentCount</c> are what the reader sees: the paws and comments of hidden (a block in either
/// direction) or suspended people, and removed comments, are not counted; <c>pawedByMe</c> is the reader's own paw.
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
    SouvenirAudience Audience,
    int PawCount,
    bool PawedByMe,
    int CommentCount);

/// <summary>A page of souvenirs, newest first; <c>next</c> is null on the last page.</summary>
public sealed record SouvenirPageResponse(IReadOnlyList<SouvenirResponse> Items, string? Next);

/// <summary>A photo of a derived gallery (spec §4.1), with the souvenir it belongs to.</summary>
public sealed record GalleryPhotoResponse(PhotoResponse Photo, Guid SouvenirId);

/// <summary>
/// A page of a derived gallery: newest souvenir first, each souvenir's photos in their order; <c>next</c> is null on
/// the last page.
/// </summary>
public sealed record GalleryPageResponse(IReadOnlyList<GalleryPhotoResponse> Items, string? Next);

/// <summary>A comment as its reader sees it: <c>author</c> is null when the account no longer exists.</summary>
public sealed record CommentResponse(Guid Id, UserSummaryResponse? Author, string Text, DateTimeOffset CreatedAt, bool IsMine)
{
    internal static CommentResponse From(Comment comment, Guid viewerId) => new(
        comment.Id,
        comment.Author is { } author ? UserSummaryResponse.From(author) : null,
        comment.Text,
        comment.CreatedAt,
        comment.AuthorId == viewerId);
}

/// <summary>Writes a comment: 1 to 500 characters once leading and trailing white space is removed.</summary>
public sealed record CreateCommentRequest
{
    [Required]
    [TrimmedLength(1, Comment.TextMaxLength)]
    public required string Text { get; init; }
}

/// <summary>
/// A page of comments: the most recent ones are loaded first and returned oldest first. <c>next</c> continues with the
/// comments older than the first item (send it back as <c>before</c>); null when there is nothing older.
/// </summary>
public sealed record CommentPageResponse(IReadOnlyList<CommentResponse> Items, string? Next);
