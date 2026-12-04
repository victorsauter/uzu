using Uzu.Api.Features.Dogs;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NetTopologySuite.Geometries;

namespace Uzu.Api.Features.Users;

public enum IdentityProvider
{
    Apple,
    Google,
    Dev,
}

public enum UserStatus
{
    Active,
    Suspended,
}

public sealed class User : IHasCreatedAt
{
    public const int DisplayNameMaxLength = 50;
    public const int BioMaxLength = 1000;
    public const int MaxInterestTags = 8;
    public const int HomeAreaLabelMinLength = 2;
    public const int HomeAreaLabelMaxLength = 80;

    public Guid Id { get; init; } = Guid.CreateVersion7();

    public IdentityProvider Provider { get; init; }

    public required string ProviderSubject { get; init; }

    /// <summary>Private; only exposed by <c>GET /me</c>. Stored only when verified by the provider.</summary>
    public string? Email { get; set; }

    public required string DisplayName { get; set; }

    public string Bio { get; set; } = "";

    /// <summary>File name in <see cref="Infrastructure.Storage.IPhotoStorage"/>; exposed as <c>photoUrl</c>.</summary>
    public string? PhotoFileName { get; set; }

    /// <summary>Cover photo, file name in <see cref="Infrastructure.Storage.IPhotoStorage"/>; exposed as <c>coverUrl</c> (ADR 0046).</summary>
    public string? CoverPhotoFileName { get; set; }

    /// <summary>Small variant of the avatar (<see cref="Photos.PhotoVariants"/>); exposed as <c>photoThumbnailUrl</c>. Null until produced.</summary>
    public string? PhotoThumbnailFileName { get; set; }

    /// <summary>ThumbHash of the avatar, Base64; exposed as <c>photoPlaceholder</c>.</summary>
    public string? PhotoPlaceholder { get; set; }

    /// <summary>Small variant of the cover (<see cref="Photos.PhotoVariants"/>); exposed as <c>coverThumbnailUrl</c>. Null until produced.</summary>
    public string? CoverThumbnailFileName { get; set; }

    /// <summary>ThumbHash of the cover, Base64; exposed as <c>coverPlaceholder</c>.</summary>
    public string? CoverPlaceholder { get; set; }

    /// <summary>Every photo file of the account (avatar, cover and their variants), to erase after the commit that drops them.</summary>
    public IEnumerable<string> PhotoFileNames() =>
        new[] { PhotoFileName, PhotoThumbnailFileName, CoverPhotoFileName, CoverThumbnailFileName }.OfType<string>();

    /// <summary>
    /// Centre of the grid cell of the person's area (X = longitude, Y = latitude), <c>geography(Point, 4326)</c>; never
    /// the point sent by the phone (spec §4.2, ADR 0047, <see cref="HomeAreaGrid"/>). Set if and only if
    /// <see cref="HomeAreaLabel"/> is (database check).
    /// </summary>
    public Point? HomeArea { get; set; }

    /// <summary>Commune of the area, the only part of it shown to others (<c>homeAreaLabel</c>).</summary>
    public string? HomeAreaLabel { get; set; }

    /// <summary>At most <see cref="MaxInterestTags"/>, without duplicates, in the order the person chose (spec §4.5).</summary>
    public List<InterestTag> InterestTags { get; set; } = [];

    /// <summary>
    /// Day of the last authenticated request (Paris date), written at most once a day by
    /// <see cref="Infrastructure.Auth.AccountStatusMiddleware"/>. Never exposed: the public profile only shows the coarse
    /// <c>activeRecently</c> (spec §4.5, <see cref="UserActivity"/>).
    /// </summary>
    public DateOnly? LastActiveOn { get; set; }

    /// <summary>Whether others may see <c>activeRecently</c>; true by default (spec §4.5, question 16).</summary>
    public bool ShowLastActive { get; set; } = true;

    /// <summary>
    /// Random identifier of the member's calendar feed, null while the feed is off (ADR 0059). Not secret on its own: the
    /// URL also carries a MAC of it made with a key the database does not hold (<c>CalendarFeedTokens</c>). Replaced on
    /// reset, cleared on disable.
    /// </summary>
    public Guid? CalendarFeedId { get; set; }

    /// <summary>When <see cref="CalendarFeedId"/> was set (enable or reset); null while the feed is off.</summary>
    public DateTimeOffset? CalendarFeedCreatedAt { get; set; }

    /// <summary>
    /// The member's last visit to the feed (<c>POST /feed/visit</c>), null before the first one: the feed greeting counts
    /// what appeared since then. Kept on the account, so the count is the same on every device.
    /// </summary>
    public DateTimeOffset? FeedSeenAt { get; set; }

    public UserStatus Status { get; set; } = UserStatus.Active;

    public DateTimeOffset CreatedAt { get; set; }

    /// <summary>Links to the dogs this user is one of the humans of (ADR 0042).</summary>
    public List<DogMember> DogLinks { get; } = [];
}

internal sealed class UserConfiguration : IEntityTypeConfiguration<User>
{
    public void Configure(EntityTypeBuilder<User> builder)
    {
        builder.Property(u => u.ProviderSubject).HasMaxLength(255);
        builder.Property(u => u.Email).HasMaxLength(320);
        builder.Property(u => u.DisplayName).HasMaxLength(User.DisplayNameMaxLength);
        builder.Property(u => u.Bio).HasMaxLength(User.BioMaxLength);
        builder.Property(u => u.PhotoFileName).HasMaxLength(64);
        builder.Property(u => u.CoverPhotoFileName).HasMaxLength(64);
        builder.Property(u => u.PhotoThumbnailFileName).HasMaxLength(64);
        builder.Property(u => u.PhotoPlaceholder).HasMaxLength(Photos.PhotoVariants.PlaceholderMaxLength);
        builder.Property(u => u.CoverThumbnailFileName).HasMaxLength(64);
        builder.Property(u => u.CoverPlaceholder).HasMaxLength(Photos.PhotoVariants.PlaceholderMaxLength);
        builder.Property(u => u.HomeArea).HasColumnType("geography(Point, 4326)");
        builder.Property(u => u.HomeAreaLabel).HasMaxLength(User.HomeAreaLabelMaxLength);
        builder.PrimitiveCollection(u => u.InterestTags).ElementType(e => e.HasConversion<string>());
        builder.ToTable(table => table.HasCheckConstraint(
            "ck_users_home_area_label_with_point", "(home_area IS NULL) = (home_area_label IS NULL)"));
        builder.HasIndex(u => new { u.Provider, u.ProviderSubject }).IsUnique();

        // The anonymous calendar feed finds its member by this identifier (ADR 0059).
        builder.HasIndex(u => u.CalendarFeedId).IsUnique().HasFilter("calendar_feed_id IS NOT NULL");
        builder.ToTable(table => table.HasCheckConstraint(
            "ck_users_calendar_feed_with_creation", "(calendar_feed_id IS NULL) = (calendar_feed_created_at IS NULL)"));

        // The map (carers around a point, task 59) and the feed (dogs and humans around a point) search the areas: a seek on
        // the cell centres instead of a pass over every carer profile (400,000 accounts: 445 ms to 75 ms per read).
        builder.HasIndex(u => u.HomeArea).HasMethod("gist");
    }
}
