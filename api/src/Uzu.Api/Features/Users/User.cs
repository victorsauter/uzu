using Uzu.Api.Features.Dogs;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using NetTopologySuite.Geometries;

namespace Uzu.Api.Features.Users;

public enum IdentityProvider
{
    Apple,
    Google,
    Dev,
}

public enum UserStatus
{
    Active,
    Suspended,
}

public sealed class User : IHasCreatedAt
{
    public const int DisplayNameMaxLength = 50;
    public const int BioMaxLength = 500;
    public const int HomeAreaLabelMinLength = 2;
    public const int HomeAreaLabelMaxLength = 80;

    public Guid Id { get; init; } = Guid.CreateVersion7();

    public IdentityProvider Provider { get; init; }

    public required string ProviderSubject { get; init; }

    /// <summary>Private; only exposed by <c>GET /me</c>. Stored only when verified by the provider.</summary>
    public string? Email { get; set; }

    public required string DisplayName { get; set; }

    public string Bio { get; set; } = "";

    /// <summary>File name in <see cref="Infrastructure.Storage.IPhotoStorage"/>; exposed as <c>photoUrl</c>.</summary>
    public string? PhotoFileName { get; set; }

    /// <summary>Cover photo, file name in <see cref="Infrastructure.Storage.IPhotoStorage"/>; exposed as <c>coverUrl</c> (ADR 0046).</summary>
    public string? CoverPhotoFileName { get; set; }

    /// <summary>
    /// Centre of the grid cell of the person's area (X = longitude, Y = latitude), <c>geography(Point, 4326)</c>; never
    /// the point sent by the phone (spec §4.2, ADR 0047, <see cref="HomeAreaGrid"/>). Set if and only if
    /// <see cref="HomeAreaLabel"/> is (database check).
    /// </summary>
    public Point? HomeArea { get; set; }

    /// <summary>Commune of the area, the only part of it shown to others (<c>homeAreaLabel</c>).</summary>
    public string? HomeAreaLabel { get; set; }

    public UserStatus Status { get; set; } = UserStatus.Active;

    public DateTimeOffset CreatedAt { get; set; }

    /// <summary>Links to the dogs this user is one of the humans of (ADR 0042).</summary>
    public List<DogMember> DogLinks { get; } = [];
}

internal sealed class UserConfiguration : IEntityTypeConfiguration<User>
{
    public void Configure(EntityTypeBuilder<User> builder)
    {
        builder.Property(u => u.ProviderSubject).HasMaxLength(255);
        builder.Property(u => u.Email).HasMaxLength(320);
        builder.Property(u => u.DisplayName).HasMaxLength(User.DisplayNameMaxLength);
        builder.Property(u => u.Bio).HasMaxLength(User.BioMaxLength);
        builder.Property(u => u.PhotoFileName).HasMaxLength(64);
        builder.Property(u => u.CoverPhotoFileName).HasMaxLength(64);
        builder.Property(u => u.HomeArea).HasColumnType("geography(Point, 4326)");
        builder.Property(u => u.HomeAreaLabel).HasMaxLength(User.HomeAreaLabelMaxLength);
        builder.ToTable(table => table.HasCheckConstraint(
            "ck_users_home_area_label_with_point", "(home_area IS NULL) = (home_area_label IS NULL)"));
        builder.HasIndex(u => new { u.Provider, u.ProviderSubject }).IsUnique();
    }
}
