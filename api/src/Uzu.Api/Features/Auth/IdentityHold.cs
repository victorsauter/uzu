using Uzu.Api.Features.Users;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Uzu.Api.Features.Auth;

public enum IdentityHoldKind
{
    /// <summary>The deleted account was suspended: signing in with the same identity is refused.</summary>
    Suspension,

    /// <summary>The deleted account was blocked by <see cref="IdentityHold.BlockerId"/>: the block comes back with a new account.</summary>
    Block,
}

/// <summary>
/// What is kept of a deleted account that was suspended or blocked (ADR 0075): a keyed hash of its sign-in identity and an
/// expiry date, and for a block the person who had blocked it. Nothing else may be added here: no name, no e-mail, no former
/// identifier. Written and read through <see cref="IdentityHolds"/> only.
/// </summary>
public sealed class IdentityHold
{
    public Guid Id { get; init; } = Guid.CreateVersion7();

    public IdentityHoldKind Kind { get; init; }

    /// <summary>Lowercase hex HMAC-SHA256 of the provider and its subject (<see cref="IdentityHolds.Hash"/>). Never logged.</summary>
    public required string IdentityHash { get; init; }

    /// <summary>Set if and only if <see cref="Kind"/> is <see cref="IdentityHoldKind.Block"/>; the hold goes with the blocker's account.</summary>
    public Guid? BlockerId { get; init; }

    /// <summary>From this instant the hold no longer applies; <see cref="IdentityHoldPurgeJob"/> then deletes it.</summary>
    public DateTimeOffset ExpiresAt { get; init; }
}

internal sealed class IdentityHoldConfiguration : IEntityTypeConfiguration<IdentityHold>
{
    public void Configure(EntityTypeBuilder<IdentityHold> builder)
    {
        builder.Property(h => h.IdentityHash).HasMaxLength(64);
        builder.HasIndex(h => h.IdentityHash);
        builder.HasIndex(h => h.ExpiresAt);
        builder.HasOne<User>().WithMany().HasForeignKey(h => h.BlockerId).OnDelete(DeleteBehavior.Cascade);
        builder.ToTable(table => table.HasCheckConstraint(
            "ck_identity_holds_blocker_with_block", "(kind = 'Block') = (blocker_id IS NOT NULL)"));
    }
}
