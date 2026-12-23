using System.Linq.Expressions;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Uzu.Api.Features.Walks;

public enum RegistrationStatus
{
    Pending,
    Accepted,
    Declined,
    Cancelled,
}

/// <summary>
/// In which capacity the human of a registration brings the dog (V2 spec §2, §4.10): as one of its owners, as its
/// regular carer, or as its one-off carer during a care. Shown « En garde » for both carers.
/// </summary>
public enum BroughtAs
{
    Owner,
    RegularCarer,
    OneOffCarer,
}

/// <summary>Registration of one dog to one walk (spec §4.3).</summary>
public sealed class Registration : IHasCreatedAt
{
    /// <summary>Name of the partial unique index enforcing one active registration per dog and walk.</summary>
    public const string ActiveDogIndexName = "ix_registrations_walk_id_dog_id_active";

    public Guid Id { get; init; } = Guid.CreateVersion7();

    public Guid WalkId { get; init; }

    public Walk Walk { get; init; } = null!;

    /// <summary>
    /// Null once the dog has been deleted: its upcoming registrations are cancelled first
    /// (spec §4.1) and past ones are kept as history.
    /// </summary>
    public Guid? DogId { get; init; }

    public Dog? Dog { get; init; }

    /// <summary>The human who registered the dog and comes with it: an owner or a carer of the dog (V2 spec §4.10).</summary>
    public Guid UserId { get; init; }

    public User User { get; init; } = null!;

    public RegistrationStatus Status { get; set; }

    /// <summary>The right <see cref="UserId"/> used to register the dog (<c>DogAccess.RegistrableAmongAsync</c>); <c>Owner</c> for V1 rows.</summary>
    public BroughtAs BroughtAs { get; init; }

    public DateTimeOffset CreatedAt { get; set; }

    /// <summary><c>Pending</c> and <c>Accepted</c> registrations block registering the same dog again.</summary>
    public bool IsActive => Status is RegistrationStatus.Pending or RegistrationStatus.Accepted;

    /// <summary>
    /// <see cref="IsActive"/> for the database: the single definition shared by the queries on registrations. On a query of
    /// registrations, use <see cref="RegistrationQueries.Active"/>; inside a navigation,
    /// <c>w.Registrations.AsQueryable().Any(Registration.ActiveExpression)</c>.
    /// </summary>
    public static readonly Expression<Func<Registration, bool>> ActiveExpression =
        r => r.Status == RegistrationStatus.Pending || r.Status == RegistrationStatus.Accepted;
}

internal static class RegistrationQueries
{
    /// <summary>The registrations that are active (<see cref="Registration.ActiveExpression"/>): <c>Pending</c> or <c>Accepted</c>.</summary>
    public static IQueryable<Registration> Active(this IQueryable<Registration> registrations) =>
        registrations.Where(Registration.ActiveExpression);
}

internal sealed class RegistrationConfiguration : IEntityTypeConfiguration<Registration>
{
    public void Configure(EntityTypeBuilder<Registration> builder)
    {
        builder.Ignore(r => r.IsActive);

        // Database guarantee against two active registrations of the same dog, even under
        // concurrent requests (the walk row lock already serialises them).
        builder.HasIndex(r => new { r.WalkId, r.DogId })
            .IsUnique()
            .HasFilter("status IN ('Pending', 'Accepted')")
            .HasDatabaseName(Registration.ActiveDogIndexName);
        builder.HasIndex(r => new { r.WalkId, r.Status });
        builder.HasIndex(r => r.DogId);
        builder.HasIndex(r => r.UserId);

        builder.HasOne(r => r.Walk).WithMany(w => w.Registrations).HasForeignKey(r => r.WalkId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(r => r.Dog).WithMany().HasForeignKey(r => r.DogId).OnDelete(DeleteBehavior.SetNull);
        builder.HasOne(r => r.User).WithMany().HasForeignKey(r => r.UserId).OnDelete(DeleteBehavior.Cascade);
    }
}
