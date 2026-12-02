using Uzu.Api.Features.Dogs;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Uzu.Api.Features.Users;

/// <summary>Kind of care a member offers or asks for (V2 spec §2). Shared with care requests (task 50).</summary>
public enum CareKind
{
    OneOffWalk,
    DayCare,
    OvernightCare,
}

/// <summary>Where a care takes place (V2 spec §2). Shared with care requests (task 50).</summary>
public enum CarePlace
{
    CarerHome,
    OwnerHome,
}

/// <summary>Housing of a carer (V2 spec §2).</summary>
public enum Housing
{
    House,
    Apartment,
    Other,
}

/// <summary>
/// The « Je peux garder des chiens » block of a human (V2 spec §3.2, §4.5, ADR 0053). One row per human at most,
/// deleted with them. Shown on the public profile only when it exists, <see cref="IsAvailable"/> is true and the account
/// is active; shown on the map (task 59) only when <see cref="ShowOnMap"/> is also true and the person has an area.
/// </summary>
public sealed class CarerProfile
{
    public const int OtherAnimalsMaxLength = 200;
    public const int NoteMaxLength = 500;

    public Guid UserId { get; init; }

    public User User { get; init; } = null!;

    public bool IsAvailable { get; set; }

    /// <summary>
    /// Opt-in presence on the map, off by default (ADR 0054). Requires an area (409 <c>carer.home_area_required</c>);
    /// clearing the area turns it back off (spec §4.2).
    /// </summary>
    public bool ShowOnMap { get; set; }

    /// <summary>At least one value when available; distinct, kept in enum order.</summary>
    public List<CareKind> CareKinds { get; set; } = [];

    /// <summary>Optional; distinct, kept in enum order.</summary>
    public List<CarePlace> Places { get; set; } = [];

    /// <summary>At least one value when available; distinct, kept in enum order.</summary>
    public List<DogSize> AcceptedSizes { get; set; } = [];

    public Housing? Housing { get; set; }

    public bool HasEnclosedGarden { get; set; }

    public string OtherAnimals { get; set; } = "";

    /// <summary>Distinct, kept in week order from Monday.</summary>
    public List<DayOfWeek> UsualDays { get; set; } = [];

    public string Note { get; set; } = "";

    public DateTimeOffset UpdatedAt { get; set; }
}

internal sealed class CarerProfileConfiguration : IEntityTypeConfiguration<CarerProfile>
{
    public void Configure(EntityTypeBuilder<CarerProfile> builder)
    {
        builder.HasKey(p => p.UserId);
        builder.HasOne(p => p.User).WithOne().HasForeignKey<CarerProfile>(p => p.UserId).OnDelete(DeleteBehavior.Cascade);

        // Stored as text[] of enum names, like Walk.AllowedSizes.
        builder.PrimitiveCollection(p => p.CareKinds).ElementType(e => e.HasConversion<string>());
        builder.PrimitiveCollection(p => p.Places).ElementType(e => e.HasConversion<string>());
        builder.PrimitiveCollection(p => p.AcceptedSizes).ElementType(e => e.HasConversion<string>());
        builder.PrimitiveCollection(p => p.UsualDays).ElementType(e => e.HasConversion<string>());

        builder.Property(p => p.OtherAnimals).HasMaxLength(CarerProfile.OtherAnimalsMaxLength);
        builder.Property(p => p.Note).HasMaxLength(CarerProfile.NoteMaxLength);
    }
}
