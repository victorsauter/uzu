using Uzu.Api.Features.Conversations;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Uzu.Api.Features.Care;

/// <summary>How an application came about (V2 spec §2).</summary>
public enum CareApplicationOrigin
{
    /// <summary>« Invitation »: created for the target of a targeted request; the target accepts or declines.</summary>
    Invited,

    /// <summary>« Candidature »: a member applied to a published request; the creator accepts or declines.</summary>
    Applied,
}

/// <summary>State of an application (V2 spec §2).</summary>
public enum CareApplicationStatus
{
    Pending,
    Accepted,
    Declined,
    Withdrawn,
}

/// <summary>
/// One person's application to a care request (V2 spec §3.2, §4.11): one per person and per request. Deleted with the
/// request or with the candidate's account. Each application opens one care conversation (<see cref="Conversation"/>), created with it.
/// </summary>
public sealed class CareApplication : IHasCreatedAt
{
    public const int MessageMaxLength = 500;

    public Guid Id { get; init; } = Guid.CreateVersion7();

    public Guid CareRequestId { get; init; }

    public CareRequest CareRequest { get; init; } = null!;

    /// <summary>The candidate (the target, for an <see cref="CareApplicationOrigin.Invited"/> application).</summary>
    public Guid CarerId { get; init; }

    public User Carer { get; init; } = null!;

    public CareApplicationOrigin Origin { get; init; }

    /// <summary>500 characters at most, stored trimmed; empty by default (always empty for an invitation).</summary>
    public string Message { get; init; } = "";

    public CareApplicationStatus Status { get; set; } = CareApplicationStatus.Pending;

    public DateTimeOffset CreatedAt { get; set; }

    /// <summary>The care conversation opened with the application (task 56), between the creator and the candidate.</summary>
    public Conversation? Conversation { get; set; }
}

internal sealed class CareApplicationConfiguration : IEntityTypeConfiguration<CareApplication>
{
    public void Configure(EntityTypeBuilder<CareApplication> builder)
    {
        builder.HasOne(a => a.CareRequest).WithMany(r => r.Applications).HasForeignKey(a => a.CareRequestId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(a => a.Carer).WithMany().HasForeignKey(a => a.CarerId).OnDelete(DeleteBehavior.Cascade);
        builder.Property(a => a.Message).HasMaxLength(CareApplication.MessageMaxLength);

        // One application per person and per request (409 care.already_applied); a person's applications.
        builder.HasIndex(a => new { a.CareRequestId, a.CarerId }).IsUnique();
        builder.HasIndex(a => a.CarerId);
    }
}
