using System.ComponentModel.DataAnnotations;
using Uzu.Api.Common;

namespace Uzu.Api.Features.Users;

/// <summary>Partial update of the profile: an omitted or null property is left unchanged.</summary>
public sealed record UpdateMeRequest
{
    [NotBlank]
    [StringLength(User.DisplayNameMaxLength, MinimumLength = 1)]
    public string? DisplayName { get; init; }

    /// <summary>« À propos », 1,000 characters at most. Send an empty string to clear it.</summary>
    [StringLength(User.BioMaxLength)]
    public string? Bio { get; init; }

    /// <summary>Replaces the interests: at most 8, without duplicates, kept in the order sent. Send an empty list to clear them.</summary>
    [MaxLength(User.MaxInterestTags)]
    [DistinctItems]
    public List<InterestTag>? InterestTags { get; init; }

    /// <summary>Whether others may see « Actif récemment » (true by default).</summary>
    public bool? ShowLastActive { get; init; }
}
