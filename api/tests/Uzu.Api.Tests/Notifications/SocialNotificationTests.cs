using System.Net.Http.Json;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Infrastructure.Push;
using Uzu.Api.Tests.Infrastructure;
using Uzu.Api.Tests.Souvenirs;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Notifications;

/// <summary>
/// V2 spec §4.15: <c>souvenir_pawed</c> (grouped by the hour), <c>souvenir_commented</c> and <c>dog_tagged</c>, all under
/// the <c>social</c> preference, never to the person who acted.
/// </summary>
public sealed class SocialNotificationTests(ApiFixture fixture) : SouvenirTestBase(fixture)
{
    private async Task<Person> WithDeviceAsync(string name)
    {
        var person = await PersonAsync(name);
        await RegisterDeviceAsync(person.Client, name);
        return person;
    }

    private async Task<List<PushMessage>> PawPushesAsync() => await PushesOfAsync("souvenir_pawed");

    private Task SetPawNotifiedAtAsync(Guid souvenirId, DateTimeOffset? at) =>
        WithDbAsync(db => db.Souvenirs.Where(s => s.Id == souvenirId).ExecuteUpdateAsync(s => s.SetProperty(x => x.PawNotifiedAt, at), Ct));

    [Fact]
    public async Task Paws_are_grouped_hourly()
    {
        var alice = await WithDeviceAsync("Alice");
        var bob = await WithDeviceAsync("Bob");
        var carol = await WithDeviceAsync("Carol");
        var dave = await WithDeviceAsync("Dave");
        var eve = await WithDeviceAsync("Eve");
        var souvenir = await SouvenirAsync(alice);

        // The first paw notifies, with the link to the souvenir.
        await PawOkAsync(bob, souvenir.Id);
        var first = Assert.Single(await PawPushesAsync());
        Assert.Equal(
            (alice.Id, "Nouvelle patte", "Bob a mis une patte à ton souvenir.", $"uzu://souvenirs/{souvenir.Id}", souvenir.Id.ToString()),
            (first.UserId, first.Title, first.Body, first.Data["url"], first.Data["souvenirId"]));
        Assert.NotNull(await WithDbAsync(db => db.Souvenirs.Where(s => s.Id == souvenir.Id).Select(s => s.PawNotifiedAt).SingleAsync(Ct)));

        // Within the hour: nothing, whoever pawed, and a repeated or a taken back and given again paw changes nothing.
        await PawOkAsync(bob, souvenir.Id);
        await PawOkAsync(carol, souvenir.Id);
        await UnpawAsync(bob, souvenir.Id);
        await PawOkAsync(bob, souvenir.Id);
        await PawOkAsync(dave, souvenir.Id);
        Assert.Single(await PawPushesAsync());

        // An hour later, the next paw notifies and counts the people who pawed meanwhile (Bob's was before the last notification
        // date: he pawed again within the hour, so he counts; Carol and Dave too).
        await SetPawNotifiedAtAsync(souvenir.Id, DateTimeOffset.UtcNow.AddMinutes(-61));
        await PawOkAsync(eve, souvenir.Id);
        var pushes = await PawPushesAsync();
        Assert.Equal(2, pushes.Count);
        Assert.Equal("Eve et 3 autres ont mis une patte à ton souvenir.", pushes[1].Body);

        // Just under the hour: still nothing.
        await SetPawNotifiedAtAsync(souvenir.Id, DateTimeOffset.UtcNow.AddMinutes(-59));
        await UnpawAsync(eve, souvenir.Id);
        await PawOkAsync(eve, souvenir.Id);
        Assert.Equal(2, (await PawPushesAsync()).Count);

        // A single other person: « et 1 autre ».
        var second = await SouvenirAsync(alice);
        await PawOkAsync(bob, second.Id);
        await PawOkAsync(carol, second.Id);
        await SetPawNotifiedAtAsync(second.Id, DateTimeOffset.UtcNow.AddHours(-2));
        await PawOkAsync(dave, second.Id);
        Assert.Equal("Dave et 2 autres ont mis une patte à ton souvenir.", (await PawPushesAsync()).Last().Body);
        await SetPawNotifiedAtAsync(second.Id, DateTimeOffset.UtcNow.AddHours(-2));
        await UnpawAsync(bob, second.Id);
        await UnpawAsync(carol, second.Id);
        await PawOkAsync(eve, second.Id);
        Assert.Equal("Eve et 1 autre ont mis une patte à ton souvenir.", (await PawPushesAsync()).Last().Body);
    }

    [Fact]
    public async Task No_self_notification()
    {
        var alice = await WithDeviceAsync("Alice");
        var bob = await WithDeviceAsync("Bob");
        var dog = await DogOfAsync(alice, "Oslo");
        var souvenir = await SouvenirAsync(alice, dogIds: [dog]);

        // The author's own paw and comment, and the dog's own human tagging it: nobody is told.
        await PawOkAsync(alice, souvenir.Id);
        await CommentOkAsync(alice, souvenir.Id);
        Assert.Empty(await SentPushesAsync());
        Assert.Null(await WithDbAsync(db => db.Souvenirs.Where(s => s.Id == souvenir.Id).Select(s => s.PawNotifiedAt).SingleAsync(Ct)));

        // Someone else's paw still notifies her, and his own comment does not tell him.
        await PawOkAsync(bob, souvenir.Id);
        await CommentOkAsync(bob, souvenir.Id, "Joli");
        Assert.All(await SentPushesAsync(), p => Assert.Equal(alice.Id, p.UserId));
        Assert.Equal(2, (await SentPushesAsync()).Count);
    }

    [Fact]
    public async Task Comment_notifies_the_author_under_the_social_preference()
    {
        var alice = await WithDeviceAsync("Alice");
        var bob = await WithDeviceAsync("Bob");
        var souvenir = await SouvenirAsync(alice);

        await CommentOkAsync(bob, souvenir.Id, "Quelle belle balade");
        var push = Assert.Single(await PushesOfAsync("souvenir_commented"));
        Assert.Equal(
            (alice.Id, "Nouveau commentaire", "Bob : Quelle belle balade", $"uzu://souvenirs/{souvenir.Id}"),
            (push.UserId, push.Title, push.Body, push.Data["url"]));

        // The social preference turns paws and comments off.
        var response = await alice.Client.PutAsJsonAsync(
            "/api/v1/me/notification-preferences",
            new { registrations = true, walkChanges = true, messages = true, reminders = true, social = false },
            Ct);
        Assert.True(response.IsSuccessStatusCode);
        await CommentOkAsync(bob, souvenir.Id, "Et encore");
        await PawOkAsync(bob, souvenir.Id);
        Assert.Single(await SentPushesAsync());
    }

    [Fact]
    public async Task Tag_notifies_dog_humans()
    {
        var alice = await WithDeviceAsync("Alice");
        var bob = await WithDeviceAsync("Bob");
        var carol = await WithDeviceAsync("Carol");
        var dave = await WithDeviceAsync("Dave");
        var eve = await WithDeviceAsync("Eve");
        var oslo = await DogOfAsync(alice, "Oslo");
        var nala = await DogOfAsync(alice, "Nala");
        var ulysse = await DogOfAsync(alice, "Ulysse");
        await ShareDogAsync(alice, oslo, bob);
        await ShareDogAsync(alice, nala, bob);
        await ShareDogAsync(alice, nala, carol);
        await ShareDogAsync(alice, oslo, dave);
        await ShareDogAsync(alice, oslo, eve);
        await ShareDogAsync(alice, ulysse, carol);

        // Dave blocked Alice, Eve turned the social preference off; Ulysse is not tagged.
        await BlockAsync(dave, alice.Id);
        var off = await eve.Client.PutAsJsonAsync(
            "/api/v1/me/notification-preferences",
            new { registrations = true, walkChanges = true, messages = true, reminders = true, social = false },
            Ct);
        Assert.True(off.IsSuccessStatusCode);

        var souvenir = await SouvenirAsync(alice, dogIds: [oslo, nala]);

        // Once per human, whatever the number of their dogs tagged, never the author, a hidden person nor a refusal.
        var pushes = await PushesOfAsync("dog_tagged");
        Assert.Equal(
            new[]
            {
                (bob.Id, "Nouveau souvenir", "Alice a identifié Oslo et Nala dans un souvenir."),
                (carol.Id, "Nouveau souvenir", "Alice a identifié Nala dans un souvenir."),
            }.OrderBy(p => p.Item1),
            pushes.Select(p => (p.UserId, p.Title, p.Body)).OrderBy(p => p.UserId));
        Assert.All(pushes, p => Assert.Equal($"uzu://souvenirs/{souvenir.Id}", p.Data["url"]));

        // Without a tag, nothing is sent.
        var before = (await SentPushesAsync()).Count;
        await SouvenirAsync(alice);
        Assert.Equal(before, (await SentPushesAsync()).Count);

        // The tagged humans read the souvenir even when it is « Amis seulement ».
        var friends = await SouvenirAsync(alice, dogIds: [nala], audience: "Friends");
        Assert.Equal(friends.Id, (await GetOkAsync(carol, friends.Id)).Id);
        Assert.Equal(2, (await PushesOfAsync("dog_tagged")).Count(p => p.Data["souvenirId"] == friends.Id.ToString()));
    }
}
