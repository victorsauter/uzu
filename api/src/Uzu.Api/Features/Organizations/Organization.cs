using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NetTopologySuite.Geometries;

namespace Uzu.Api.Features.Organizations;

public enum OrganizationStatus
{
    Pending,
    Approved,
    Rejected,
    Closed,
}

/// <summary>
/// What an organisation is (V2 spec §2, §4.14, ADR 0054). Chosen at creation. Existing organisations became
/// <see cref="Club"/>. The map shows <see cref="Club"/> and <see cref="Educator"/> as clubs, <see cref="Kennel"/> as
/// kennels and <see cref="OtherProfessional"/> as professionals.
/// </summary>
public enum OrganizationKind
{
    Club,
    Educator,
    Kennel,
    OtherProfessional,
}

/// <summary>
/// A club, educator, kennel or other professional with its showcase page (spec §4.6, V2 spec §4.14). Created <c>Pending</c>; only an <c>Approved</c>
/// organisation is visible to everyone and can carry professional walks. <c>Closed</c> is final
/// (its only owner deleted their account, spec §4.8).
/// </summary>
public sealed class Organization : IHasCreatedAt
{
    public const int NameMinLength = 3;
    public const int NameMaxLength = 80;
    public const int DescriptionMaxLength = 2000;
    public const int CityMaxLength = 80;
    public const int AddressLabelMaxLength = 160;
    public const int PhoneMaxLength = 30;
    public const int WebsiteMaxLength = 200;
    public const int PublicEmailMaxLength = 320;

    /// <summary>How many photos a showcase page holds (V2 spec §4.1, §4.14).</summary>
    public const int MaxPhotos = 10;

    /// <summary>How many organisations awaiting approval one user may have requested at a time.</summary>
    public const int MaxPendingPerUser = 3;

    public Guid Id { get; init; } = Guid.CreateVersion7();

    public required string Name { get; set; }

    public string Description { get; set; } = "";

    /// <summary>Optional; null when not given.</summary>
    public string? City { get; set; }

    public OrganizationStatus Status { get; set; } = OrganizationStatus.Pending;

    /// <summary>
    /// When it was approved for the first time; null if it never was. Nothing clears it, a withdrawal of the approval
    /// included: once set, the owner no longer changes the name nor the kind directly (V2 spec §4.14, ADR 0078). For an
    /// organisation approved before this field existed, its creation date: the real one is not known.
    /// </summary>
    public DateTimeOffset? ApprovedAt { get; set; }

    /// <summary>Required at creation; <see cref="OrganizationKind.Club"/> for the organisations that existed before V2.</summary>
    public required OrganizationKind Kind { get; set; }

    /// <summary>
    /// The exact point entered by the manager (WGS 84), public once the organisation is <c>Approved</c> (ADR 0054). Null when
    /// not given. Not an individual's position: an organisation is a business or a club, never a home pin.
    /// </summary>
    public Point? Location { get; set; }

    /// <summary>The address displayed on the page; null when not given.</summary>
    public string? AddressLabel { get; set; }

    public string? Phone { get; set; }

    /// <summary><c>https</c> only; null when not given.</summary>
    public string? Website { get; set; }

    public string? PublicEmail { get; set; }

    /// <summary>Who requested the creation; null once their account has been deleted.</summary>
    public Guid? CreatedById { get; init; }

    public User? CreatedBy { get; init; }

    public DateTimeOffset CreatedAt { get; set; }

    public List<Membership> Memberships { get; } = [];

    /// <summary>The page photos (at most <see cref="MaxPhotos"/>), deleted with the organisation; files erased after the commit.</summary>
    public List<Photo> Photos { get; } = [];

    /// <summary>
    /// Whether these are its current name and kind, the two values an approval covers (V2 spec §4.14). Spaces around
    /// a name do not count.
    /// </summary>
    public bool HasNameAndKind(string name, OrganizationKind kind) => Name.Trim() == name.Trim() && Kind == kind;

    /// <summary>
    /// Whether the owner can no longer change the name nor the kind directly (V2 spec §4.14). An <c>Approved</c> status is
    /// enough: a row whose status was written without <see cref="ApprovedAt"/> (a script, the code of before the field put
    /// back by a rollback) must not be open to a rename.
    /// </summary>
    public bool IsNameAndKindLocked => ApprovedAt is not null || Status == OrganizationStatus.Approved;

    /// <summary>
    /// Dates an <c>Approved</c> organisation that has no <see cref="ApprovedAt"/>, so that the lock survives a withdrawal.
    /// Its creation date stands for the real one, which is not known.
    /// </summary>
    public void DateUndatedApproval()
    {
        if (Status == OrganizationStatus.Approved)
        {
            ApprovedAt ??= CreatedAt;
        }
    }
}

internal sealed class OrganizationConfiguration : IEntityTypeConfiguration<Organization>
{
    public void Configure(EntityTypeBuilder<Organization> builder)
    {
        builder.Ignore(o => o.IsNameAndKindLocked);
        builder.Property(o => o.Name).HasMaxLength(Organization.NameMaxLength);
        builder.Property(o => o.Description).HasMaxLength(Organization.DescriptionMaxLength);
        builder.Property(o => o.City).HasMaxLength(Organization.CityMaxLength);
        builder.Property(o => o.AddressLabel).HasMaxLength(Organization.AddressLabelMaxLength);
        builder.Property(o => o.Phone).HasMaxLength(Organization.PhoneMaxLength);
        builder.Property(o => o.Website).HasMaxLength(Organization.WebsiteMaxLength);
        builder.Property(o => o.PublicEmail).HasMaxLength(Organization.PublicEmailMaxLength);
        builder.Property(o => o.Location).HasColumnType("geography(Point, 4326)");

        // The map searches the organisations that have a point around a position.
        builder.HasIndex(o => o.Location).HasMethod("gist");
        builder.HasIndex(o => o.Status);
        builder.HasIndex(o => new { o.CreatedById, o.Status });
        builder.HasOne(o => o.CreatedBy).WithMany().HasForeignKey(o => o.CreatedById).OnDelete(DeleteBehavior.SetNull);
    }
}
