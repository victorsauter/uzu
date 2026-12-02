using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Uzu.Api.Features.Souvenirs;

/// <summary>
/// A paw (« patte ») a person put on a souvenir (V2 spec §3.2, §4.7, ADR 0051): one per person and per souvenir (the
/// composite key). Deleted with the souvenir or with the person's account. While the person is suspended the paw is
/// kept but excluded from the list and the count (<see cref="SouvenirQueries.VisiblePaws"/>).
/// </summary>
public sealed class SouvenirReaction : IHasCreatedAt
{
    public Guid SouvenirId { get; init; }

    public Souvenir Souvenir { get; init; } = null!;

    public Guid UserId { get; init; }

    public User User { get; init; } = null!;

    public DateTimeOffset CreatedAt { get; set; }
}

internal sealed class SouvenirReactionConfiguration : IEntityTypeConfiguration<SouvenirReaction>
{
    public void Configure(EntityTypeBuilder<SouvenirReaction> builder)
    {
        builder.HasKey(r => new { r.SouvenirId, r.UserId });
        builder.HasOne(r => r.Souvenir).WithMany().HasForeignKey(r => r.SouvenirId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(r => r.User).WithMany().HasForeignKey(r => r.UserId).OnDelete(DeleteBehavior.Cascade);

        // The paws of a person (account deletion); the souvenir side is served by the primary key.
        builder.HasIndex(r => r.UserId);
    }
}
