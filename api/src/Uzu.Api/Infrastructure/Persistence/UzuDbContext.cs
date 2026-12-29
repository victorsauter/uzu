using Uzu.Api.Common;
using Uzu.Api.Features.Auth;
using Uzu.Api.Features.Blocks;
using Uzu.Api.Features.Care;
using Uzu.Api.Features.Conversations;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Friends;
using Uzu.Api.Features.Messages;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Features.Organizations;
using Uzu.Api.Features.Photos;
using Uzu.Api.Features.Reports;
using Uzu.Api.Features.Souvenirs;
using Uzu.Api.Features.Users;
using Uzu.Api.Features.Walks;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Infrastructure.Persistence;

/// <summary>
/// Single EF Core context. Entities live in their feature folder together with their
/// <see cref="IEntityTypeConfiguration{TEntity}"/>, discovered by assembly scanning.
/// Pooled (<c>AddDbContextPool</c>, see <see cref="PersistenceSetup"/>): it must hold no state of its own and depend on
/// singletons only, since an instance is reused by other requests after <c>Dispose</c>.
/// </summary>
public sealed class UzuDbContext(DbContextOptions<UzuDbContext> options, TimeProvider timeProvider) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();

    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();

    public DbSet<IdentityHold> IdentityHolds => Set<IdentityHold>();

    public DbSet<Dog> Dogs => Set<Dog>();

    public DbSet<DogMember> DogMembers => Set<DogMember>();

    public DbSet<DogInvitation> DogInvitations => Set<DogInvitation>();

    public DbSet<Walk> Walks => Set<Walk>();

    public DbSet<Registration> Registrations => Set<Registration>();

    public DbSet<WalkSeries> WalkSeries => Set<WalkSeries>();

    public DbSet<Conversation> Conversations => Set<Conversation>();

    public DbSet<ConversationMember> ConversationMembers => Set<ConversationMember>();

    public DbSet<Message> Messages => Set<Message>();

    public DbSet<Device> Devices => Set<Device>();

    public DbSet<NotificationPreferences> NotificationPreferences => Set<NotificationPreferences>();

    public DbSet<Organization> Organizations => Set<Organization>();

    public DbSet<OrganizationChangeRequest> OrganizationChangeRequests => Set<OrganizationChangeRequest>();

    public DbSet<Membership> Memberships => Set<Membership>();

    public DbSet<Block> Blocks => Set<Block>();

    public DbSet<Report> Reports => Set<Report>();

    public DbSet<Photo> Photos => Set<Photo>();

    public DbSet<CoverFileErasure> CoverFileErasures => Set<CoverFileErasure>();

    public DbSet<CarerProfile> CarerProfiles => Set<CarerProfile>();

    public DbSet<Friendship> Friendships => Set<Friendship>();

    public DbSet<Souvenir> Souvenirs => Set<Souvenir>();

    public DbSet<SouvenirDog> SouvenirDogs => Set<SouvenirDog>();

    public DbSet<SouvenirReaction> SouvenirReactions => Set<SouvenirReaction>();

    public DbSet<Comment> Comments => Set<Comment>();

    public DbSet<CareRequest> CareRequests => Set<CareRequest>();

    public DbSet<CareRequestDog> CareRequestDogs => Set<CareRequestDog>();

    public DbSet<CareApplication> CareApplications => Set<CareApplication>();

    public DbSet<Care> Cares => Set<Care>();

    public DbSet<CareReview> CareReviews => Set<CareReview>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        // PostGIS stores the positions (walks, areas, organisations); the first migration enables it.
        modelBuilder.HasPostgresExtension("postgis");

        // Accent-insensitive search (ADR 0057): unaccent(text), always called unqualified.
        modelBuilder.HasPostgresExtension("unaccent");
        modelBuilder.ApplyConfigurationsFromAssembly(typeof(UzuDbContext).Assembly);
    }

    protected override void ConfigureConventions(ModelConfigurationBuilder configurationBuilder)
    {
        // Enums are stored as readable strings, like in the JSON contract.
        configurationBuilder.Properties<Enum>().HaveConversion<string>().HaveMaxLength(32);
    }

    public override int SaveChanges(bool acceptAllChangesOnSuccess)
    {
        StampCreatedAt();
        return base.SaveChanges(acceptAllChangesOnSuccess);
    }

    public override Task<int> SaveChangesAsync(bool acceptAllChangesOnSuccess, CancellationToken cancellationToken = default)
    {
        StampCreatedAt();
        return base.SaveChangesAsync(acceptAllChangesOnSuccess, cancellationToken);
    }

    private void StampCreatedAt()
    {
        // PostgreSQL stores microseconds: truncate so that the value returned right after
        // a save equals the value read back later (Linux clocks have 100 ns resolution).
        var now = timeProvider.GetUtcNowMicroseconds();
        foreach (var entry in ChangeTracker.Entries<IHasCreatedAt>().Where(e => e.State == EntityState.Added))
        {
            entry.Entity.CreatedAt = now;
        }
    }
}

/// <summary>Entities whose <c>CreatedAt</c> is set by the server when first saved.</summary>
public interface IHasCreatedAt
{
    DateTimeOffset CreatedAt { get; set; }
}
