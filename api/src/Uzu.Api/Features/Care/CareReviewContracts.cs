using System.ComponentModel.DataAnnotations;
using Uzu.Api.Common;
using Uzu.Api.Features.Users;

namespace Uzu.Api.Features.Care;

/// <summary>A review after a care (V2 spec §4.12): 1 to 5 stars and a text of 10 to 500 characters, stored trimmed.</summary>
public sealed record CreateCareReviewRequest
{
    [Range(CareReview.MinRating, CareReview.MaxRating)]
    public required int Rating { get; init; }

    [Required]
    [TrimmedLength(CareReview.TextMinLength, CareReview.TextMaxLength)]
    public required string Text { get; init; }
}

/// <summary>Count and average of the published reviews a person received (V2 spec §3.3); <c>average</c> is null without reviews.</summary>
public sealed record ReviewSummaryResponse(int Count, double? Average);

/// <summary>
/// A review (V2 spec §3.3). <c>author</c> is null once their account is deleted. <c>publishedAt</c> is null on the author's
/// own unpublished review (<c>myReview</c>, the answer to their <c>POST</c>): only the author ever sees such a review.
/// </summary>
public sealed record CareReviewResponse(
    Guid Id,
    Guid CareRequestId,
    UserSummaryResponse? Author,
    UserSummaryResponse Subject,
    int Rating,
    string Text,
    DateTimeOffset CreatedAt,
    DateTimeOffset? PublishedAt)
{
    public static CareReviewResponse From(CareReview review) => new(
        review.Id,
        review.CareRequestId,
        review.Author is { } author ? UserSummaryResponse.From(author) : null,
        UserSummaryResponse.From(review.Subject),
        review.Rating,
        review.Text,
        review.CreatedAt,
        review.PublishedAt);
}

/// <summary>A page of published reviews, newest first; <c>next</c> is the opaque cursor of the following page, null at the end.</summary>
public sealed record CareReviewPageResponse(IReadOnlyList<CareReviewResponse> Items, string? Next);
