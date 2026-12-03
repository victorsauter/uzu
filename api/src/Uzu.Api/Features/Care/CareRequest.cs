using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NetTopologySuite.Geometries;

namespace Uzu.Api.Features.Care;

/// <summary>Life of a care request (V2 spec §2, §4.11).</summary>
public enum CareRequestStatus
{
    /// <summary>« Ouverte »: at creation; takes applications and can be edited.</summary>
    Open,

    /// <summary>« Confirmée »: an application was accepted and the care created.</summary>
    Confirmed,

    /// <summary>« Annulée »: cancelled by the creator or an owner of the dogs, by a removal, a suspension or an account deletion.</summary>
    Cancelled,

    /// <summary>« Expirée »: still open when its start passed (<see cref="CareJob.ExpireOpenRequestsAsync"/>).</summary>
    Expired,

    /// <summary>« Terminée »: its last care is completed and no occurrence follows (<see cref="CareCancellation.SettleLockedRequestsAsync"/>).</summary>
    Completed,
}

/// <summary>
/// A walk or care request between members (V2 spec §3.2, §4.11, ADR 0053): unpaid, for 1 to 5 dogs the creator owns,
/// targeted at one person and/or published to the members around the creator's cell. Who sees it is decided in one place,
/// <see cref="CareRules.VisibleTo"/>.
/// </summary>
public sealed class CareRequest : IHasCreatedAt
{
    public const int NoteMaxLength = 1000;
    public const int MinDogs = 1;
    public const int MaxDogs = 5;
    public const int AreaLabelMaxLength = User.HomeAreaLabelMaxLength;

    public Guid Id { get; init; } = Guid.CreateVersion7();

    /// <summary>The creator; null once their account is deleted (the request is kept, cancelled).</summary>
    public Guid? CreatedById { get; init; }

    public User? CreatedBy { get; init; }

    public CareKind Kind { get; init; }

    /// <summary><see cref="CarePlace.OwnerHome"/> for a walk (it starts from the owner's home).</summary>
    public CarePlace Place { get; set; }

    public DateTimeOffset StartsAt { get; set; }

    public DateTimeOffset EndsAt { get; set; }

    /// <summary>Weekly repetition: the next occurrence is created by <see cref="CareJob.CreateNextOccurrencesAsync"/>.</summary>
    public bool RepeatWeekly { get; set; }

    /// <summary>Last date of the series, after <see cref="StartsAt"/>; null for no end.</summary>
    public DateTimeOffset? RepeatUntil { get; set; }

    /// <summary>When the series was stopped (<c>POST /care-requests/{id}/stop-series</c>).</summary>
    public DateTimeOffset? SeriesStoppedAt { get; set; }

    /// <summary>1,000 characters at most, stored trimmed; empty by default. The reportable content of the request.</summary>
    public string Note { get; set; } = "";

    /// <summary>The person the request is addressed to; null if none, or once their account is deleted.</summary>
    public Guid? TargetUserId { get; init; }

    public User? Target { get; init; }

    /// <summary>Visible to every member (except hidden people), around <see cref="Area"/>.</summary>
    public bool IsPublished { get; set; }

    /// <summary>
    /// The creator's cell centre, copied when the request is published (never a precise position, spec §4.2); null while
    /// it is not published.
    /// </summary>
    public Point? Area { get; set; }

    /// <summary>The creator's commune, copied with <see cref="Area"/>.</summary>
    public string? AreaLabel { get; set; }

    public CareRequestStatus Status { get; set; } = CareRequestStatus.Open;

    public DateTimeOffset CreatedAt { get; set; }

    /// <summary>Removal by an administrator (spec §4.3): hidden from everyone at once; an open request is also cancelled.</summary>
    public DateTimeOffset? RemovedAt { get; set; }

    public List<CareRequestDog> Dogs { get; } = [];

    public List<CareApplication> Applications { get; } = [];

    public List<Care> Cares { get; } = [];
}

/// <summary>A dog of a care request. Deleted with the request or with the dog.</summary>
public sealed class CareRequestDog
{
    public Guid CareRequestId { get; init; }

    public CareRequest CareRequest { get; init; } = null!;

    public Guid DogId { get; init; }

    public Dog Dog { get; init; } = null!;
}

internal sealed class CareRequestConfiguration : IEntityTypeConfiguration<CareRequest>
{
    public void Configure(EntityTypeBuilder<CareRequest> builder)
    {
        builder.HasOne(r => r.CreatedBy).WithMany().HasForeignKey(r => r.CreatedById).OnDelete(DeleteBehavior.SetNull);
        builder.HasOne(r => r.Target).WithMany().HasForeignKey(r => r.TargetUserId).OnDelete(DeleteBehavior.SetNull);
        builder.Property(r => r.Note).HasMaxLength(CareRequest.NoteMaxLength);
        builder.Property(r => r.Area).HasColumnType("geography(Point, 4326)");
        builder.Property(r => r.AreaLabel).HasMaxLength(CareRequest.AreaLabelMaxLength);
        builder.ToTable(table => table.HasCheckConstraint("ck_care_requests_ends_after_start", "ends_at > starts_at"));

        // Published requests around a point, the creator's and the target's requests.
        builder.HasIndex(r => r.Area).HasMethod("gist");
        builder.HasIndex(r => new { r.Status, r.StartsAt });
        builder.HasIndex(r => r.CreatedById);
        builder.HasIndex(r => r.TargetUserId);
    }
}

internal sealed class CareRequestDogConfiguration : IEntityTypeConfiguration<CareRequestDog>
{
    public void Configure(EntityTypeBuilder<CareRequestDog> builder)
    {
        builder.HasKey(d => new { d.CareRequestId, d.DogId });
        builder.HasOne(d => d.CareRequest).WithMany(r => r.Dogs).HasForeignKey(d => d.CareRequestId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(d => d.Dog).WithMany().HasForeignKey(d => d.DogId).OnDelete(DeleteBehavior.Cascade);

        // A dog's requests (dog deletion locks them, the owners' Agenda).
        builder.HasIndex(d => d.DogId);
    }
}
