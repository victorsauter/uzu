using Uzu.Api.Features.Care;
using Uzu.Api.Features.Friends;
using Uzu.Api.Features.Users;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Uzu.Api.Features.Conversations;

/// <summary>The three kinds of conversation (V2 spec §2, §4.13, ADR 0052).</summary>
public enum ConversationKind
{
    /// <summary>« Balade »: the discussion of a walk; access follows the V1 rule (organizer and accepted owners).</summary>
    Walk,

    /// <summary>« Privée »: one per pair of people, open by <see cref="ContactRules"/>.</summary>
    Direct,

    /// <summary>« Garde »: one per care application, between the request's creator and that candidate.</summary>
    Care,
}

/// <summary>The inbox filters (V2 spec §2): « Toutes », « Balades », « Privées », « Gardes ».</summary>
public enum ConversationFilter
{
    All,
    Walks,
    Direct,
    Care,
}

/// <summary>
/// A conversation (V2 spec §3.2, ADR 0052): the single container of messages. A <see cref="ConversationKind.Walk"/>
/// conversation has the <b>same id as its walk</b>, so that a client that only knows the walk (the V1 discussion screen)
/// can address it; it is created with the first message, when the inbox first shows it, or on its first read. Direct
/// and care conversations name their two members in <see cref="Members"/>.
/// </summary>
public sealed class Conversation : IHasCreatedAt
{
    public Guid Id { get; init; } = Guid.CreateVersion7();

    public ConversationKind Kind { get; init; }

    /// <summary>Set if and only if <see cref="ConversationKind.Walk"/>; unique. Deleted with the walk.</summary>
    public Guid? WalkId { get; init; }

    public Walk? Walk { get; init; }

    /// <summary><see cref="ConversationKind.Care"/> only; unique. Null once the application is deleted: the conversation stays.</summary>
    public Guid? CareApplicationId { get; init; }

    public CareApplication? CareApplication { get; init; }

    /// <summary><see cref="ConversationKind.Direct"/> only: the sorted pair (<see cref="Friendship.PairKeyOf"/>); unique.</summary>
    public string? DirectKey { get; init; }

    public DateTimeOffset CreatedAt { get; set; }

    /// <summary>Instant of the most recent message; the inbox sorts on it (then on <see cref="CreatedAt"/>).</summary>
    public DateTimeOffset? LastMessageAt { get; set; }

    /// <summary>
    /// Direct and care: the two people of the conversation (fewer once an account is deleted). Walk: read markers only,
    /// access follows the V1 rule.
    /// </summary>
    public List<ConversationMember> Members { get; } = [];

    /// <summary>A care conversation between the creator of the request (if any) and the candidate.</summary>
    public static Conversation ForCare(Guid? creatorId, Guid carerId)
    {
        var conversation = new Conversation { Kind = ConversationKind.Care };
        if (creatorId is { } creator)
        {
            conversation.Members.Add(new ConversationMember { ConversationId = conversation.Id, UserId = creator });
        }

        conversation.Members.Add(new ConversationMember { ConversationId = conversation.Id, UserId = carerId });
        return conversation;
    }

    /// <summary>The conversation of a walk, with the walk's id.</summary>
    public static Conversation ForWalk(Guid walkId) => new() { Id = walkId, Kind = ConversationKind.Walk, WalkId = walkId };
}

/// <summary>
/// A member of a conversation and their read marker (V2 spec §3.2). Deleted with the conversation or with the person.
/// </summary>
public sealed class ConversationMember
{
    public Guid ConversationId { get; init; }

    public Conversation Conversation { get; init; } = null!;

    public Guid UserId { get; init; }

    public User User { get; init; } = null!;

    /// <summary>Messages created after this instant are unread (mine, hidden and removed ones excepted).</summary>
    public DateTimeOffset? LastReadAt { get; set; }
}

internal sealed class ConversationConfiguration : IEntityTypeConfiguration<Conversation>
{
    public void Configure(EntityTypeBuilder<Conversation> builder)
    {
        builder.Property(c => c.DirectKey).HasMaxLength(Friendship.PairKeyMaxLength);
        builder.HasIndex(c => c.WalkId).IsUnique();
        builder.HasIndex(c => c.CareApplicationId).IsUnique();
        builder.HasIndex(c => c.DirectKey).IsUnique();
        builder.HasIndex(c => c.LastMessageAt);

        builder.HasOne(c => c.Walk).WithMany().HasForeignKey(c => c.WalkId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(c => c.CareApplication).WithOne(a => a.Conversation)
            .HasForeignKey<Conversation>(c => c.CareApplicationId)
            .OnDelete(DeleteBehavior.SetNull);
        builder.ToTable(table =>
        {
            table.HasCheckConstraint("ck_conversations_walk", "(kind = 'Walk') = (walk_id IS NOT NULL)");
            table.HasCheckConstraint("ck_conversations_direct", "(kind = 'Direct') = (direct_key IS NOT NULL)");
            table.HasCheckConstraint("ck_conversations_care", "care_application_id IS NULL OR kind = 'Care'");
        });
    }
}

internal sealed class ConversationMemberConfiguration : IEntityTypeConfiguration<ConversationMember>
{
    public void Configure(EntityTypeBuilder<ConversationMember> builder)
    {
        builder.HasKey(m => new { m.ConversationId, m.UserId });
        builder.HasIndex(m => m.UserId);
        builder.HasOne(m => m.Conversation).WithMany(c => c.Members).HasForeignKey(m => m.ConversationId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(m => m.User).WithMany().HasForeignKey(m => m.UserId).OnDelete(DeleteBehavior.Cascade);
    }
}
