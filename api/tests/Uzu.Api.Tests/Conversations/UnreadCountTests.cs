using System.Net;
using Uzu.Api.Features.Conversations;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Conversations;

/// <summary>Unread messages per conversation and in total, read markers (V2 spec §4.13, ADR 0052 point 11).</summary>
public sealed class UnreadCountTests(ApiFixture fixture) : ConversationTestBase(fixture)
{
    [Fact]
    public async Task Unread_rules()
    {
        var (anna, ben, organizer) = (await PersonAsync("Anna"), await PersonAsync("Ben"), await PersonAsync("Olga"));
        await MakeFriendsAsync(anna, ben);
        var direct = (await StartDirectOkAsync(anna, ben, "Mine, never unread for me")).Id;
        var walkId = await UpcomingWalkAsync(organizer, anna);
        var owner = await OwnerAsync("Victor");
        var care = (await ApplyOkAsync(anna.Client, (await PublishedRequestAsync(owner)).Id)).ConversationId!.Value;
        Assert.Equal(new UnreadCountResponse(0, 0, 0, 0), await UnreadAsync(anna));

        // Messages of others, after the marker (no marker yet: all of them); mine never count.
        await PostOkAsync(ben, direct, "Un");
        var second = await PostOkAsync(ben, direct, "Deux");
        await PostOkAsync(anna, direct, "Réponse");
        await PostWalkMessageOkAsync(organizer, walkId, "Bienvenue");
        await PostOkAsync(owner.Person, care, "Merci pour ta candidature");
        Assert.Equal(new UnreadCountResponse(4, 1, 2, 1), await UnreadAsync(anna));
        var counts = (await InboxAsync(anna)).Items.ToDictionary(i => i.Id, i => i.UnreadCount);
        Assert.Equal((2, 1, 1), (counts[direct], counts[walkId], counts[care]));
        Assert.Equal(2, (await UnreadAsync(ben)).Direct);

        // Marking as read: up to now, idempotent; later messages count again.
        Assert.Equal(HttpStatusCode.NoContent, (await MarkReadAsync(anna, direct)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await MarkReadAsync(anna, direct)).StatusCode);
        Assert.Equal(new UnreadCountResponse(2, 1, 0, 1), await UnreadAsync(anna));
        await PostOkAsync(ben, direct, "Trois");
        Assert.Equal(1, (await UnreadAsync(anna)).Direct);
        Assert.Equal(1, await WithDbAsync(db => db.ConversationMembers.CountAsync(m => m.ConversationId == direct && m.UserId == anna.Id, Ct)));

        // A walk member's marker is created on the first read.
        Assert.Equal(HttpStatusCode.NoContent, (await MarkReadAsync(anna, walkId)).StatusCode);
        Assert.Equal(0, (await UnreadAsync(anna)).Walks);
        await PostWalkMessageOkAsync(organizer, walkId, "Rendez-vous à 10 h");
        Assert.Equal(1, (await UnreadAsync(anna)).Walks);

        // Removed messages and those of a hidden author do not count.
        var removed = await PostOkAsync(owner.Person, care, "Mon adresse : …");
        Assert.Equal(2, (await UnreadAsync(anna)).Care);
        await WithDbAsync(db => db.Messages.Where(m => m.Id == removed.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(m => m.RemovedAt, DateTimeOffset.UtcNow), Ct));
        Assert.Equal(1, (await UnreadAsync(anna)).Care);
        await BlockAsync(anna, organizer.Id);
        Assert.Equal(new UnreadCountResponse(2, 0, 1, 1), await UnreadAsync(anna));
        Assert.Equal(0, (await InboxAsync(anna, "?filter=Walks")).Items.Single().UnreadCount);
        Assert.Equal("Deux", second.Text);
    }
}
