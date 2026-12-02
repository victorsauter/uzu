using Uzu.Api.Features.Conversations;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace Uzu.Api.Features.Messages;

/// <summary>
/// A message of a conversation (V2 spec §4.13, ADR 0052): a walk discussion, a direct or a care conversation. Reportable
/// as <c>Message</c> (V2 spec §4.3).
/// </summary>
public sealed class Message : IHasCreatedAt
{
    public const int TextMaxLength = 1000;

    public Guid Id { get; init; } = Guid.CreateVersion7();

    /// <summary>The conversation; the message is deleted with it (a walk conversation goes with its walk).</summary>
    public Guid ConversationId { get; init; }

    public Conversation Conversation { get; init; } = null!;

    /// <summary>Null once the author's account has been deleted: messages are kept (spec §4.8).</summary>
    public Guid? AuthorId { get; init; }

    public User? Author { get; init; }

    public required string Text { get; init; }

    /// <summary>
    /// Removal by an administrator (V2 spec §4.3): the message stays in the thread, shown as removed without its
    /// text or author to everyone; the administrator still reads it through the report.
    /// </summary>
    public DateTimeOffset? RemovedAt { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
}

internal sealed class MessageConfiguration : IEntityTypeConfiguration<Message>
{
    public void Configure(EntityTypeBuilder<Message> builder)
    {
        builder.Property(m => m.Text).HasMaxLength(Message.TextMaxLength);

        // Conversation pages are read newest first by (created_at, id); unread counts use the same index.
        builder.HasIndex(m => new { m.ConversationId, m.CreatedAt, m.Id });
        builder.HasIndex(m => m.AuthorId);

        builder.HasOne(m => m.Conversation).WithMany().HasForeignKey(m => m.ConversationId).OnDelete(DeleteBehavior.Cascade);
        builder.HasOne(m => m.Author).WithMany().HasForeignKey(m => m.AuthorId).OnDelete(DeleteBehavior.SetNull);
    }
}
