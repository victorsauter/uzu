using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Uzu.Api.Features.Care;

/// <summary>State of a confirmed care (V2 spec §2). « En cours » is computed: <see cref="Scheduled"/> and started.</summary>
public enum CareStatus
{
    /// <summary>« Prévue »: created when an application is accepted.</summary>
    Scheduled,

    /// <summary>« Terminée »: set by <see cref="CareJob"/> at its end.</summary>
    Completed,

    /// <summary>« Annulée ».</summary>
    Cancelled,
}

/// <summary>
/// A confirmed care, one row per occurrence (V2 spec §3.2, ADR 0053). Created by accepting an application, with the
/// request's dates; the next occurrences of a weekly request, the reminder and the end come from <see cref="CareJob"/>, the
/// cancellation by one party from <see cref="CareEndpoints"/>. Deleted with the request.
/// </summary>
public sealed class Care : IHasCreatedAt
{
    public const int CancelReasonMaxLength = 500;

    public Guid Id { get; init; } = Guid.CreateVersion7();

    public Guid CareRequestId { get; init; }

    public CareRequest CareRequest { get; init; } = null!;

    /// <summary>The accepted candidate; null once their account is deleted.</summary>
    public Guid? CarerId { get; init; }

    public User? Carer { get; init; }

    public DateTimeOffset StartsAt { get; init; }

    public DateTimeOffset EndsAt { get; init; }

    public CareStatus Status { get; set; } = CareStatus.Scheduled;

    /// <summary>Who cancelled it; null if not cancelled, or once their account is deleted.</summary>
    public Guid? CancelledById { get; set; }

    public User? CancelledBy { get; init; }

    /// <summary>500 characters at most, stored trimmed; null when none was given.</summary>
    public string? CancelReason { get; set; }

    /// <summary>Internal: when the reminder was reserved (<see cref="CareJob.SendRemindersAsync"/>), so that it goes out once.</summary>
    public DateTimeOffset? ReminderSentAt { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
}

internal sealed class CareConfiguration : IEntityTypeConfiguration<Care>
{
    public void Configure(EntityTypeBuilder<Care> builder)
    {
        builder.HasOne(c => c.CareRequest).WithMany(r => r.Cares).HasForeignKey(c => c.CareRequestId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(c => c.Carer).WithMany().HasForeignKey(c => c.CarerId).OnDelete(DeleteBehavior.SetNull);
        builder.HasOne(c => c.CancelledBy).WithMany().HasForeignKey(c => c.CancelledById).OnDelete(DeleteBehavior.SetNull);
        builder.Property(c => c.CancelReason).HasMaxLength(Care.CancelReasonMaxLength);
        builder.ToTable(table => table.HasCheckConstraint("ck_cares_ends_after_start", "ends_at > starts_at"));

        // The occurrences of a request, and a carer's cares.
        builder.HasIndex(c => new { c.CareRequestId, c.StartsAt });
        builder.HasIndex(c => new { c.CarerId, c.StartsAt });
        builder.HasIndex(c => c.CancelledById);
    }
}
