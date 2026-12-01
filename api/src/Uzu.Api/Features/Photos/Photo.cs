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
/// The attachments (<c>SouvenirId</c>, task 44; <c>OrganizationId</c>, task 58; at most one of the two) are added by
/// the tasks that need them, together with their condition in <see cref="PhotoQueries.Drafts"/>.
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

    /// <summary>Dimensions of the original after cleaning.</summary>
    public int Width { get; set; }

    public int Height { get; set; }

    /// <summary>Order within its souvenir or organisation, from 0; 0 for a draft.</summary>
    public int Position { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    /// <summary>Removal by an administrator (spec §4.3, task 36 and later).</summary>
    public DateTimeOffset? RemovedAt { get; set; }

    /// <summary>Internal: when the files of a removed photo were erased (purge of task 62).</summary>
    public DateTimeOffset? PurgedAt { get; set; }
}

public static class PhotoQueries
{
    /// <summary>
    /// The photos that are drafts: no attachment. Lot 1 has no attachment yet, so every photo is a draft; task 44
    /// adds <c>p.SouvenirId == null</c> here and task 58 <c>p.OrganizationId == null</c>. Every draft rule (limit,
    /// deletion, purge, account deletion) goes through this filter.
    /// </summary>
    public static IQueryable<Photo> Drafts(this IQueryable<Photo> photos) => photos;
}

internal sealed class PhotoConfiguration : IEntityTypeConfiguration<Photo>
{
    public void Configure(EntityTypeBuilder<Photo> builder)
    {
        builder.Property(p => p.FileName).HasMaxLength(Photo.FileNameMaxLength);
        builder.Property(p => p.ThumbnailFileName).HasMaxLength(Photo.FileNameMaxLength);
        builder.HasOne(p => p.Uploader).WithMany().HasForeignKey(p => p.UploaderId).OnDelete(DeleteBehavior.SetNull);

        // Drafts of a human (limit, account deletion) and, by creation date, the purge.
        builder.HasIndex(p => new { p.UploaderId, p.CreatedAt });
    }
}
