using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Users;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NetTopologySuite.Geometries;

namespace Uzu.Api.Features.Souvenirs;

/// <summary>Who may see a souvenir besides the rules every souvenir follows (V2 spec §2, §4.7, ADR 0051).</summary>
public enum SouvenirAudience
{
    /// <summary>« Tous les membres »: every member it is not hidden from. The default.</summary>
    Members,

    /// <summary>« Amis seulement »: the author, their friends and the humans of the tagged dogs.</summary>
    Friends,
}

/// <summary>
/// The single content object of V2 (spec §3.2, §4.7, ADR 0051): a text, 1 to 6 photos (<see cref="Photo.SouvenirId"/>)
/// and 0 to 10 tagged dogs. It serves the author's profile, the page of each tagged dog, the feed (task 46) and the
/// care journal (task 51). Who sees it is decided in one place, <see cref="SouvenirQueries.VisibleTo"/>.
/// </summary>
public sealed class Souvenir : IHasCreatedAt
{
    public const int TextMaxLength = 1000;
    public const int MinPhotos = 1;
    public const int MaxPhotos = 6;
    public const int MaxDogs = 10;

    public Guid Id { get; init; } = Guid.CreateVersion7();

    /// <summary>The author; the souvenir is deleted with their account.</summary>
    public Guid AuthorId { get; init; }

    public User Author { get; init; } = null!;

    /// <summary>Optional text, 1,000 characters at most, stored trimmed; empty when there is none.</summary>
    public string Text { get; set; } = "";

    /// <summary>The walk the author attended and links the souvenir to; null if none (or if the walk is gone).</summary>
    public Guid? WalkId { get; init; }

    public Walk? Walk { get; init; }

    /// <summary>
    /// The care whose journal the souvenir belongs to (spec §4.7, §4.11), linked by its carer or an owner of one of its
    /// dogs; null if none (or if the care is gone with its request). At most one of <see cref="WalkId"/> and this.
    /// </summary>
    public Guid? CareId { get; init; }

    public Uzu.Api.Features.Care.Care? Care { get; init; }

    /// <summary>« Afficher dans le fil »: when false, the souvenir stays on the profile and the dog pages only.</summary>
    public bool ShowInFeed { get; set; } = true;

    public SouvenirAudience Audience { get; set; } = SouvenirAudience.Members;

    /// <summary>
    /// A cell centre (spec §4.7): the cell of the linked walk's meeting point, otherwise the author's area at
    /// publication, otherwise null. Never a precise position. Used by the feed radius (task 46).
    /// </summary>
    public Point? Area { get; init; }

    public DateTimeOffset CreatedAt { get; set; }

    /// <summary>Set when the text changes.</summary>
    public DateTimeOffset? EditedAt { get; set; }

    /// <summary>Removal by an administrator (spec §4.3): hidden at once from every reader.</summary>
    public DateTimeOffset? RemovedAt { get; set; }

    /// <summary>Internal: when the last paw notification was sent (grouped hourly, task 45).</summary>
    public DateTimeOffset? PawNotifiedAt { get; set; }

    public List<Photo> Photos { get; } = [];

    public List<SouvenirDog> Dogs { get; } = [];
}

/// <summary>A dog tagged in a souvenir. Deleted with the souvenir or with the dog.</summary>
public sealed class SouvenirDog : IHasCreatedAt
{
    public Guid SouvenirId { get; init; }

    public Souvenir Souvenir { get; init; } = null!;

    public Guid DogId { get; init; }

    public Dog Dog { get; init; } = null!;

    /// <summary>Who tagged the dog; null once their account is deleted (the tag stays).</summary>
    public Guid? TaggedById { get; init; }

    public User? TaggedBy { get; init; }

    public DateTimeOffset CreatedAt { get; set; }
}

internal sealed class SouvenirConfiguration : IEntityTypeConfiguration<Souvenir>
{
    public void Configure(EntityTypeBuilder<Souvenir> builder)
    {
        builder.Property(s => s.Text).HasMaxLength(Souvenir.TextMaxLength);
        builder.HasOne(s => s.Author).WithMany().HasForeignKey(s => s.AuthorId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(s => s.Walk).WithMany().HasForeignKey(s => s.WalkId).OnDelete(DeleteBehavior.SetNull);
        builder.HasOne(s => s.Care).WithMany().HasForeignKey(s => s.CareId).OnDelete(DeleteBehavior.SetNull);
        builder.Property(s => s.Area).HasColumnType("geography(Point, 4326)");
        builder.ToTable(table => table.HasCheckConstraint("ck_souvenirs_walk_or_care", "walk_id IS NULL OR care_id IS NULL"));

        // Feed radius (task 46), newest first everywhere, and a person's souvenirs.
        builder.HasIndex(s => s.Area).HasMethod("gist");
        builder.HasIndex(s => s.CreatedAt);
        builder.HasIndex(s => new { s.AuthorId, s.CreatedAt });
        builder.HasIndex(s => s.WalkId);

        // A care's journal.
        builder.HasIndex(s => new { s.CareId, s.CreatedAt });

        // The purge of the files of removed content (RemovedContentPurgeJob) reads the removed souvenirs only: a handful among millions.
        builder.HasIndex(s => s.RemovedAt).HasFilter("removed_at IS NOT NULL");
    }
}

internal sealed class SouvenirDogConfiguration : IEntityTypeConfiguration<SouvenirDog>
{
    public void Configure(EntityTypeBuilder<SouvenirDog> builder)
    {
        builder.HasKey(d => new { d.SouvenirId, d.DogId });
        builder.HasOne(d => d.Souvenir).WithMany(s => s.Dogs).HasForeignKey(d => d.SouvenirId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(d => d.Dog).WithMany().HasForeignKey(d => d.DogId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(d => d.TaggedBy).WithMany().HasForeignKey(d => d.TaggedById).OnDelete(DeleteBehavior.SetNull);

        // A dog's souvenirs and gallery.
        builder.HasIndex(d => d.DogId);
    }
}
