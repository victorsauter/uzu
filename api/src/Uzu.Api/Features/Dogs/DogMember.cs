using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Uzu.Api.Features.Dogs;

/// <summary>
/// Link between a human and a dog, with the human's role (V2 spec §3, §4.9, ADR 0042, 0050). Deleted with the
/// dog or with the user. What each level may do is decided by <see cref="DogAccess"/> only.
/// </summary>
public sealed class DogMember : IHasCreatedAt
{
    /// <summary>Name of the partial unique index that keeps one primary owner per dog.</summary>
    public const string PrimaryIndexName = "ix_dog_members_dog_id_primary";

    public Guid DogId { get; init; }

    public Dog Dog { get; init; } = null!;

    public Guid UserId { get; init; }

    public User User { get; init; } = null!;

    public DogMemberRole Role { get; init; }

    /// <summary>
    /// Whether this <see cref="DogMemberRole.Owner"/> link is the primary owner: the dog's creator, until the role is
    /// handed over (V2 spec §4.9). One per dog (partial unique index); never set on a <c>Carer</c> link.
    /// </summary>
    public bool IsPrimary { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
}

internal sealed class DogMemberConfiguration : IEntityTypeConfiguration<DogMember>
{
    public void Configure(EntityTypeBuilder<DogMember> builder)
    {
        builder.HasKey(m => new { m.DogId, m.UserId });
        builder.HasIndex(m => m.UserId);

        // One primary owner per dog (V2 spec §3.1), even under concurrent hand-overs: the database is the last guard.
        builder.HasIndex(m => m.DogId).IsUnique().HasFilter("is_primary").HasDatabaseName(DogMember.PrimaryIndexName);
        builder.HasOne(m => m.Dog).WithMany(d => d.Members).HasForeignKey(m => m.DogId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(m => m.User).WithMany(u => u.DogLinks).HasForeignKey(m => m.UserId).OnDelete(DeleteBehavior.Cascade);
    }
}
