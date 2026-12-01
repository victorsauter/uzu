using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Users;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Uzu.Api.Features.Reports;

public enum ReportType
{
    IncidentNoInjury,
    Altercation,
    BiteOrInjury,
    HumanBehavior,

    // V2 (spec §2): accepted with every target, like the V1 values.
    InappropriateContent,
    Spam,
    Harassment,
    PrivacyViolation,
}

public enum ReportStatus
{
    Open,
    Reviewed,
    Closed,
}

/// <summary>
/// A report about a person, a dog or a walk (V1 spec §4.7), or about a piece of content (V2 spec §4.3), readable by
/// administrators only. Every reference is cleared rather than the report deleted when what it points to disappears.
/// </summary>
public sealed class Report : IHasCreatedAt
{
    public const int FactsMinLength = 10;
    public const int FactsMaxLength = 4000;
    public const int AdminNoteMaxLength = 2000;
    public const int ContentSnapshotMaxLength = 2000;

    public Guid Id { get; init; } = Guid.CreateVersion7();

    /// <summary>Null once the reporter's account has been deleted (spec §4.8).</summary>
    public Guid? ReporterId { get; init; }

    public User? Reporter { get; init; }

    public Guid? TargetUserId { get; init; }

    public User? TargetUser { get; init; }

    public Guid? TargetDogId { get; init; }

    public Dog? TargetDog { get; init; }

    public Guid? WalkId { get; init; }

    public Walk? Walk { get; init; }

    /// <summary>
    /// The kind of the reported content (V2 spec §4.3); null for a V1 report. Set together with
    /// <see cref="ContentId"/>, exclusive of <see cref="TargetDogId"/> and <see cref="WalkId"/>.
    /// </summary>
    public ReportContentKind? ContentKind { get; init; }

    /// <summary>The reported content, of <see cref="ContentKind"/>. No foreign key: the target is polymorphic.</summary>
    public Guid? ContentId { get; init; }

    /// <summary>
    /// Copy of the content taken when the report was created (the text, and for a photo its file names), truncated
    /// to <see cref="ContentSnapshotMaxLength"/>. Never changes afterwards, even if the content is edited or deleted.
    /// </summary>
    public string? ContentSnapshot { get; init; }

    public ReportType Type { get; init; }

    public required string Facts { get; init; }

    public ReportStatus Status { get; set; } = ReportStatus.Open;

    public string? AdminNote { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
}

internal sealed class ReportConfiguration : IEntityTypeConfiguration<Report>
{
    public void Configure(EntityTypeBuilder<Report> builder)
    {
        builder.Property(r => r.Facts).HasMaxLength(Report.FactsMaxLength);
        builder.Property(r => r.AdminNote).HasMaxLength(Report.AdminNoteMaxLength);
        builder.HasIndex(r => new { r.Status, r.CreatedAt });
        builder.HasIndex(r => r.ReporterId);
        builder.HasIndex(r => r.TargetUserId);
        builder.HasIndex(r => r.TargetDogId);
        builder.HasIndex(r => r.WalkId);
        builder.Property(r => r.ContentSnapshot).HasMaxLength(Report.ContentSnapshotMaxLength);

        // Reports on one piece of content: the duplicate rule and the administrator's view.
        builder.HasIndex(r => new { r.ContentKind, r.ContentId });

        builder.HasOne(r => r.Reporter).WithMany().HasForeignKey(r => r.ReporterId).OnDelete(DeleteBehavior.SetNull);
        builder.HasOne(r => r.TargetUser).WithMany().HasForeignKey(r => r.TargetUserId).OnDelete(DeleteBehavior.SetNull);
        builder.HasOne(r => r.TargetDog).WithMany().HasForeignKey(r => r.TargetDogId).OnDelete(DeleteBehavior.SetNull);
        builder.HasOne(r => r.Walk).WithMany().HasForeignKey(r => r.WalkId).OnDelete(DeleteBehavior.SetNull);
    }
}
