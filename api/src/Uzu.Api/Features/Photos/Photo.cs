using Uzu.Api.Features.Organizations;
using Uzu.Api.Features.Souvenirs;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Uzu.Api.Features.Photos;

/// <summary>
/// A souvenir or organisation photo with its thumbnail (spec §3.2, ADR 0046). Without an attachment it is a
/// <b>draft</b>: uploaded ahead of the content it will belong to, visible and deletable by its uploader only, and
/// purged after <see cref="PhotoProcessingOptions.DraftLifetime"/> by <see cref="DraftPhotoPurgeJob"/>. The avatar,
/// the cover and a dog's photo are not <see cref="Photo"/> rows: they stay file names on their own row.
/// </summary>
/// <remarks>
/// The attachments (<see cref="SouvenirId"/>, task 44; <see cref="OrganizationId"/>, task 58; at most one of the two) each
/// have their condition in <see cref="PhotoQueries.Drafts"/>. A draft is attached
/// only after its row is locked (<c>FOR UPDATE</c>) and read again through <see cref="PhotoQueries.Drafts"/>: the purge
/// and the deletion of a draft lock it the same way, so a photo is never purged or deleted while being attached.
/// </remarks>
public sealed class Photo : IHasCreatedAt
{
    public const int FileNameMaxLength = 64;

    public Guid Id { get; init; } = Guid.CreateVersion7();

    /// <summary>Who uploaded it; null once their account is deleted (a draft is deleted with the account).</summary>
    public Guid? UploaderId { get; set; }

    public User? Uploader { get; set; }

    /// <summary>The cleaned original, in <see cref="Infrastructure.Storage.IPhotoStorage"/>; exposed as <c>url</c>.</summary>
    public required string FileName { get; set; }

    /// <summary>The thumbnail, same format as the original; exposed as <c>thumbnailUrl</c>.</summary>
    public required string ThumbnailFileName { get; set; }

    /// <summary>
    /// The small thumbnail for grids (<see cref="PhotoVariants"/>, WebP); exposed as <c>smallThumbnailUrl</c>. Null until produced
    /// for a photo uploaded before it existed.
    /// </summary>
    public string? SmallThumbnailFileName { get; set; }

    /// <summary>ThumbHash of the photo, Base64; exposed as <c>placeholder</c>.</summary>
    public string? Placeholder { get; set; }

    /// <summary>Dimensions of the original after cleaning.</summary>
    public int Width { get; set; }

    public int Height { get; set; }

    /// <summary>Order within its souvenir or organisation, from 0 (its index in <c>photoIds</c>); 0 for a draft.</summary>
    public int Position { get; set; }

    /// <summary>The souvenir it belongs to (task 44); deleted with it, files erased after the commit.</summary>
    public Guid? SouvenirId { get; set; }

    public Souvenir? Souvenir { get; set; }

    /// <summary>The organisation whose showcase page it belongs to (task 58); deleted with it, files erased after the commit.</summary>
    public Guid? OrganizationId { get; set; }

    public Organization? Organization { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    /// <summary>Removal by an administrator (spec §4.3, task 36 and later).</summary>
    public DateTimeOffset? RemovedAt { get; set; }

    /// <summary>Internal: when the files of a removed photo, or of the souvenir it belongs to, were erased (<see cref="RemovedContentPurgeJob"/>, spec §4.3).</summary>
    public DateTimeOffset? PurgedAt { get; set; }

    /// <summary>Every file of the photo (original, thumbnail, small thumbnail when there is one), to erase after the commit that drops it.</summary>
    public IEnumerable<string> FileNames() => new[] { FileName, ThumbnailFileName, SmallThumbnailFileName }.OfType<string>();
}

public static class PhotoQueries
{
    /// <summary>
    /// The photos that are drafts: attached neither to a souvenir nor to an organisation. The filter of the partial index
    /// <see cref="PhotoConfiguration.DraftsByCreationIndex"/> follows it. Every draft rule (limit, deletion, purge,
    /// account deletion, attachment) goes through this filter.
    /// </summary>
    public static IQueryable<Photo> Drafts(this IQueryable<Photo> photos) =>
        photos.Where(p => p.SouvenirId == null && p.OrganizationId == null);

    /// <summary>
    /// The names of every file of these photos (original, thumbnail and small thumbnail), read in one query, to erase once
    /// the change that drops them is committed. A name may appear twice (see <see cref="PhotoVariants"/>): erasing twice is harmless.
    /// </summary>
    public static async Task<List<string>> FileNamesAsync(this IQueryable<Photo> photos, CancellationToken cancellationToken) =>
        (await photos.Select(p => new { p.FileName, p.ThumbnailFileName, p.SmallThumbnailFileName }).ToListAsync(cancellationToken))
            .SelectMany(p => new[] { p.FileName, p.ThumbnailFileName, p.SmallThumbnailFileName })
            .OfType<string>()
            .ToList();

    /// <summary>
    /// Locks the rows of these photos (<c>FOR UPDATE</c>, by id) until the current transaction ends, and returns the names of
    /// their files as they are once locked. For a path that reads the names and then deletes the rows: the variant backfill
    /// (<see cref="PhotoVariantBackfillJob"/>) writes a variant with a conditional update of the row, which either commits
    /// before the lock (its variant is read here, so erased with the others) or waits for the deletion and then changes
    /// nothing (the backfill erases the file it stored). Without the lock, a variant committed between the read and the
    /// deletion would never be erased. Must run inside a transaction.
    /// </summary>
    public static async Task<List<string>> LockFileNamesAsync(
        this IQueryable<Photo> photos, UzuDbContext db, CancellationToken cancellationToken)
    {
        if (db.Database.CurrentTransaction is null)
        {
            throw new InvalidOperationException("The photo rows can only be locked inside a transaction.");
        }

        var ids = await photos.Select(p => p.Id).ToArrayAsync(cancellationToken);
        if (ids.Length == 0)
        {
            return [];
        }

        // The locking read returns the rows as they are after any transaction it waited for.
        return await db.Photos.FromSql($"SELECT * FROM photos WHERE id = ANY({ids}) ORDER BY id FOR UPDATE")
            .AsNoTracking()
            .FileNamesAsync(cancellationToken);
    }
}

internal sealed class PhotoConfiguration : IEntityTypeConfiguration<Photo>
{
    /// <summary>The drafts by creation date, for the purge; its filter must follow <see cref="PhotoQueries.Drafts"/>.</summary>
    public const string DraftsByCreationIndex = "ix_photos_created_at_drafts";

    /// <summary>A photo belongs to a souvenir or to an organisation, not both (spec §3.2).</summary>
    public const string SingleAttachmentConstraint = "ck_photos_single_attachment";

    public void Configure(EntityTypeBuilder<Photo> builder)
    {
        builder.Property(p => p.FileName).HasMaxLength(Photo.FileNameMaxLength);
        builder.Property(p => p.ThumbnailFileName).HasMaxLength(Photo.FileNameMaxLength);
        builder.Property(p => p.SmallThumbnailFileName).HasMaxLength(Photo.FileNameMaxLength);
        builder.Property(p => p.Placeholder).HasMaxLength(PhotoVariants.PlaceholderMaxLength);
        builder.HasOne(p => p.Uploader).WithMany().HasForeignKey(p => p.UploaderId).OnDelete(DeleteBehavior.SetNull);

        builder.HasOne(p => p.Souvenir).WithMany(s => s.Photos).HasForeignKey(p => p.SouvenirId).OnDelete(DeleteBehavior.Cascade);

        builder.HasOne(p => p.Organization).WithMany(o => o.Photos).HasForeignKey(p => p.OrganizationId).OnDelete(DeleteBehavior.Cascade);
        builder.ToTable(t => t.HasCheckConstraint(SingleAttachmentConstraint, "souvenir_id IS NULL OR organization_id IS NULL"));

        // Drafts of a human (limit, account deletion).
        builder.HasIndex(p => new { p.UploaderId, p.CreatedAt });

        // The purge reads drafts by creation date; attached photos, far more numerous, stay out of this index.
        builder.HasIndex(p => p.CreatedAt).HasDatabaseName(DraftsByCreationIndex).HasFilter("souvenir_id IS NULL AND organization_id IS NULL");

        // The photos of a souvenir, in order.
        builder.HasIndex(p => new { p.SouvenirId, p.Position });

        // The photos of an organisation page, in order.
        builder.HasIndex(p => new { p.OrganizationId, p.Position });

        // The purge of the files of removed content (RemovedContentPurgeJob) reads the removed photos whose files remain.
        builder.HasIndex(p => p.RemovedAt).HasFilter("removed_at IS NOT NULL AND purged_at IS NULL");
    }
}
