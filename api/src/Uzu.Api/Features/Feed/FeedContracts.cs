using System.ComponentModel.DataAnnotations;
using Uzu.Api.Features.Care;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Souvenirs;
using Uzu.Api.Features.Walks;

namespace Uzu.Api.Features.Feed;

/// <summary>The feed chips (V2 spec §2, §4.8).</summary>
public enum FeedFilter
{
    /// <summary>« Tout »: local souvenirs, walk buddies' and friends' souvenirs, and the automatic cards. The default.</summary>
    All,

    /// <summary>« Autour de moi »: souvenirs whose area is within the radius, and the automatic cards.</summary>
    Nearby,

    /// <summary>« Mes amis »: friends' souvenirs at any distance, without automatic cards.</summary>
    Friends,
}

/// <summary>
/// What a feed item is (V2 spec §2). The values are explicit: they also order the items that share the same instant,
/// and a cursor stores them.
/// </summary>
public enum FeedItemKind
{
    /// <summary>« Souvenir »: <see cref="FeedItemResponse.Souvenir"/> is set.</summary>
    Souvenir = 0,

    /// <summary>« Nouvelle balade »: <see cref="FeedItemResponse.Walk"/> is set.</summary>
    NewWalk = 1,

    /// <summary>« Nouveau chien »: <see cref="FeedItemResponse.Dog"/> and <see cref="FeedItemResponse.AreaLabel"/> are set.</summary>
    NewDog = 2,

    /// <summary>« Anniversaire »: <see cref="FeedItemResponse.Dog"/> is set.</summary>
    DogBirthday = 3,

    /// <summary>« Demande de garde »: <see cref="FeedItemResponse.CareRequest"/> is set.</summary>
    CareRequest = 4,
}

/// <summary>
/// One feed item (V2 spec §3.3). Only the field of the <c>kind</c> is set: <c>souvenir</c> for <c>Souvenir</c>,
/// <c>walk</c> (same shape as an item of <c>GET /walks</c>, distance from the reader's point) for <c>NewWalk</c>,
/// <c>dog</c> and <c>areaLabel</c> (the commune of one of its humans, never a point) for <c>NewDog</c>, <c>dog</c> for
/// <c>DogBirthday</c>, <c>careRequest</c> (its <c>areaLabel</c> is the creator's commune, never a point) for
/// <c>CareRequest</c>. <c>occurredAt</c> is the creation instant, or midnight Paris time for a birthday.
/// </summary>
public sealed record FeedItemResponse(
    FeedItemKind Kind,
    DateTimeOffset OccurredAt,
    SouvenirResponse? Souvenir,
    WalkSearchResult? Walk,
    DogSummaryResponse? Dog,
    string? AreaLabel,
    CareRequestSummaryResponse? CareRequest);

/// <summary>A page of the feed, newest first; <c>next</c> is null on the last page (send it back as <c>before</c>).</summary>
public sealed record FeedPageResponse(IReadOnlyList<FeedItemResponse> Items, string? Next);

/// <summary>
/// Body of <c>POST /feed/visit</c>: the reader's point, with the same meaning as the <c>lat</c> and <c>lng</c> of
/// <c>GET /feed</c> (both or neither; without them, the centre of the reader's area, otherwise the default point). The
/// point is used for this request only, never stored.
/// </summary>
public sealed record FeedVisitRequest
{
    [Range(-90d, 90d, ErrorMessage = "The latitude must be between -90 and 90.")]
    public double? Lat { get; init; }

    [Range(-180d, 180d, ErrorMessage = "The longitude must be between -180 and 180.")]
    public double? Lng { get; init; }
}

/// <summary>
/// Answer of <c>POST /feed/visit</c>: the number of <c>Souvenir</c> and <c>NewWalk</c> cards that appeared in the
/// reader's feed since their previous visit, their own items left out. Above <c>Feed:NewCountCap</c> (20),
/// <c>newCount</c> is the cap and <c>capped</c> is true. On the first visit, <c>newCount</c> is 0.
/// </summary>
public sealed record FeedVisitResponse(int NewCount, bool Capped);
