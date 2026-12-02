using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Uzu.Api.Features.Souvenirs;

/// <summary>
/// A comment on a souvenir (V2 spec §3.2, §4.7, ADR 0051). It follows the visibility of its souvenir and is deleted
/// with it. Its author's account deletion keeps it, without author; a suspended author's comments are hidden while the
/// suspension lasts (<see cref="SouvenirQueries.VisibleComments"/>). Deleting a comment erases it; an administrator's
/// removal only sets <see cref="RemovedAt"/> (spec §4.3).
/// </summary>
public sealed class Comment : IHasCreatedAt
{
    public const int TextMaxLength = 500;

    public Guid Id { get; init; } = Guid.CreateVersion7();

    public Guid SouvenirId { get; init; }

    public Souvenir Souvenir { get; init; } = null!;

    /// <summary>The author; null once their account is deleted (the comment stays).</summary>
    public Guid? AuthorId { get; init; }

    public User? Author { get; init; }

    /// <summary>1 to 500 characters, stored trimmed.</summary>
    public string Text { get; init; } = "";

    public DateTimeOffset CreatedAt { get; set; }

    /// <summary>Removal by an administrator (spec §4.3): hidden at once from every reader.</summary>
    public DateTimeOffset? RemovedAt { get; set; }
}

internal sealed class CommentConfiguration : IEntityTypeConfiguration<Comment>
{
    public void Configure(EntityTypeBuilder<Comment> builder)
    {
        builder.Property(c => c.Text).HasMaxLength(Comment.TextMaxLength);
        builder.HasOne(c => c.Souvenir).WithMany().HasForeignKey(c => c.SouvenirId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(c => c.Author).WithMany().HasForeignKey(c => c.AuthorId).OnDelete(DeleteBehavior.SetNull);

        // A souvenir's comments, in order; the comments of a person (account deletion).
        builder.HasIndex(c => new { c.SouvenirId, c.CreatedAt });
        builder.HasIndex(c => c.AuthorId);
    }
}
