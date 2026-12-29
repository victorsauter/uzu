using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Uzu.Api.Features.Organizations;

/// <summary>State of a change request (V2 spec §2).</summary>
public enum OrganizationChangeRequestStatus
{
    /// <summary>Waits for an administrator.</summary>
    Pending,

    Accepted,

    Declined,

    /// <summary>Taken back by the owner before an answer.</summary>
    Withdrawn,

    /// <summary>The organisation closed before an answer.</summary>
    Cancelled,
}

/// <summary>
/// A request of the owner to change the name or kind of an organisation approved once (V2 spec §3.2, §4.14, ADR 0078).
/// The values never change once sent: an administrator decides on exactly what this row says. Another change is another
/// row. Every write that depends on the status holds the lock of the organisation row. Deleted with the organisation.
/// </summary>
public sealed class OrganizationChangeRequest : IHasCreatedAt
{
    public const int DecisionReasonMinLength = 3;
    public const int DecisionReasonMaxLength = 500;

    /// <summary>How long a declined request stays shown to the owner, unless they send another one (V2 spec §4.14).</summary>
    public static readonly TimeSpan DeclinedShownFor = TimeSpan.FromDays(30);

    /// <summary>Name of the partial unique index allowing one waiting request per organisation.</summary>
    public const string PendingIndexName = "ix_organization_change_requests_organization_id_pending";

    public Guid Id { get; init; } = Guid.CreateVersion7();

    public required Guid OrganizationId { get; init; }

    public Organization Organization { get; init; } = null!;

    /// <summary>The name in force when the request was sent.</summary>
    public required string PreviousName { get; init; }

    /// <summary>The kind in force when the request was sent.</summary>
    public required OrganizationKind PreviousKind { get; init; }

    /// <summary>Always set: the current name when only the kind changes.</summary>
    public required string RequestedName { get; init; }

    /// <summary>Always set: the current kind when only the name changes.</summary>
    public required OrganizationKind RequestedKind { get; init; }

    public OrganizationChangeRequestStatus Status { get; set; } = OrganizationChangeRequestStatus.Pending;

    /// <summary>Why an administrator declined it; null otherwise.</summary>
    public string? DecisionReason { get; set; }

    /// <summary>The owner who sent it; null once their account has been deleted.</summary>
    public Guid? RequestedById { get; init; }

    public User? RequestedBy { get; init; }

    /// <summary>The administrator who accepted or declined it; null before that, and once their account has been deleted.</summary>
    public Guid? DecidedById { get; set; }

    public User? DecidedBy { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    /// <summary>When an administrator accepted or declined it; null for a request withdrawn or cancelled.</summary>
    public DateTimeOffset? DecidedAt { get; set; }
}

internal sealed class OrganizationChangeRequestConfiguration : IEntityTypeConfiguration<OrganizationChangeRequest>
{
    public void Configure(EntityTypeBuilder<OrganizationChangeRequest> builder)
    {
        builder.Property(r => r.PreviousName).HasMaxLength(Organization.NameMaxLength);
        builder.Property(r => r.RequestedName).HasMaxLength(Organization.NameMaxLength);
        builder.Property(r => r.DecisionReason).HasMaxLength(OrganizationChangeRequest.DecisionReasonMaxLength);

        // Database guarantee against two waiting requests; the plain index serves the answered ones and the cascade.
        builder.HasIndex(r => r.OrganizationId, OrganizationChangeRequest.PendingIndexName)
            .IsUnique()
            .HasFilter("status = 'Pending'")
            .HasDatabaseName(OrganizationChangeRequest.PendingIndexName);
        builder.HasIndex(r => r.OrganizationId);

        // The administrator's list, oldest first.
        builder.HasIndex(r => new { r.Status, r.CreatedAt });

        builder.HasOne(r => r.Organization).WithMany().HasForeignKey(r => r.OrganizationId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(r => r.RequestedBy).WithMany().HasForeignKey(r => r.RequestedById).OnDelete(DeleteBehavior.SetNull);
        builder.HasOne(r => r.DecidedBy).WithMany().HasForeignKey(r => r.DecidedById).OnDelete(DeleteBehavior.SetNull);
    }
}
