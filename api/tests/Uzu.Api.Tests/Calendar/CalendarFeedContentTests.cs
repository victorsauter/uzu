using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Calendar;
using Uzu.Api.Features.Walks;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Calendar;

/// <summary>What a calendar feed contains: exactly the owner's Agenda, and nothing about anyone else (V2 spec §4.18).</summary>
public sealed class CalendarFeedContentTests(ApiFixture fixture) : CalendarTestBase(fixture)
{
    private const string BobEmail = "bob.private@example.org";

    /// <summary>A person with an e-mail, one dog with a given name and the Seppois area.</summary>
    private async Task<Owner> MemberAsync(string name, string dogName, string? email = null)
    {
        var (client, session) = await SignedInAsync(name.ToLowerInvariant(), name, email);
        var person = new Person(client, session.User.Id, name);
        var dog = await CreateDogAsync(client, ValidDog(dogName));
        await SetAreaAsync(person, SeppoisLatitude, SeppoisLongitude);
        return new Owner(person, dog);
    }

    private static Task CancelWalkAsync(HttpClient client, Guid walkId) =>
        client.PostAsync($"/api/v1/walks/{walkId}/cancel", null, Ct);

    [Fact]
    public async Task The_feed_holds_the_walks_and_cares_of_the_agenda_with_their_details()
    {
        var alice = await MemberAsync("Alice", "Oslo");
        var bob = await MemberAsync("Bob", "Rex", BobEmail);
        var carol = await PersonAsync("Carol");
        var dave = await MemberAsync("Dave", "Luna");

        var organised = await CreateWalkAsync(alice.Client, ("title", "Tour du lac, côté nord; départ 9 h"), ("startsAt", Tomorrow.AddHours(1)), ("durationMinutes", 90));
        var joined = await CreateWalkAsync(bob.Client, ("title", "Forêt de Hardt"), ("startsAt", Tomorrow.AddHours(3)), ("durationMinutes", 60), ("locationLabel", "Parking de la forêt"));
        await RegisterOkAsync(alice.Client, joined.Id, alice.Dog.Id);
        var pending = await CreateWalkAsync(bob.Client, ("title", "Sortie sur invitation"), ("startsAt", Tomorrow.AddHours(5)), ("access", "Approval"));
        await RegisterOkAsync(alice.Client, pending.Id, alice.Dog.Id);
        var notMine = await CreateWalkAsync(bob.Client, ("title", "Balade de Bob"), ("startsAt", Tomorrow.AddHours(7)));

        var (ownerRequest, _) = await ConfirmedRequestAsync(alice, carol);
        var ownerCare = await CareOfAsync(ownerRequest.Id);
        var (carerRequest, _) = await ConfirmedRequestAsync(dave, alice.Person);
        var carerCare = await CareOfAsync(carerRequest.Id);

        var body = await FeedOfAsync(alice.Person);

        var expected = new[] { $"walk-{organised.Id}@uzu", $"walk-{joined.Id}@uzu", $"walk-{pending.Id}@uzu", $"care-{ownerCare.Id}@uzu", $"care-{carerCare.Id}@uzu" };
        Assert.Equal(expected.Order(StringComparer.Ordinal), Events(body).Select(e => e["UID"]).Order(StringComparer.Ordinal));
        Assert.DoesNotContain($"walk-{notMine.Id}@uzu", body, StringComparison.Ordinal);

        // An organised walk.
        var mine = EventWithUid(body, $"walk-{organised.Id}@uzu");
        Assert.Equal(Utc(organised.StartsAt), mine["DTSTART"]);
        Assert.Equal(Utc(organised.StartsAt.AddMinutes(90)), mine["DTEND"]);
        Assert.Equal(Utc(organised.CreatedAt), mine["DTSTAMP"]);
        Assert.Equal(@"Balade : Tour du lac\, côté nord\; départ 9 h", mine["SUMMARY"]);
        Assert.Equal("Parvis de Notre-Dame", mine["LOCATION"]);
        Assert.Equal("Tu organises cette balade.", mine["DESCRIPTION"]);
        Assert.Equal($"uzu://walks/{organised.Id}", mine["URL"]);
        Assert.Equal("DISPLAY", mine.Alarm["ACTION"]);
        Assert.Equal("-PT1H", mine.Alarm["TRIGGER"]);
        Assert.False(mine.Has("STATUS"));

        // A walk joined with an accepted registration.
        var theirs = EventWithUid(body, $"walk-{joined.Id}@uzu");
        Assert.Equal(Utc(joined.StartsAt), theirs["DTSTART"]);
        Assert.Equal(Utc(joined.StartsAt.AddMinutes(60)), theirs["DTEND"]);
        Assert.Equal("Balade : Forêt de Hardt", theirs["SUMMARY"]);
        Assert.Equal("Parking de la forêt", theirs["LOCATION"]);
        Assert.Equal("Tu y participes avec Oslo.", theirs["DESCRIPTION"]);
        Assert.Equal($"uzu://walks/{joined.Id}", theirs["URL"]);

        // A pending registration is in the Agenda, so it is in the feed, and says so.
        Assert.Equal("Inscription de Oslo en attente de validation.", EventWithUid(body, $"walk-{pending.Id}@uzu")["DESCRIPTION"]);

        // A care of my dog (owner side) and a care of someone else's dog (carer side).
        var asOwner = EventWithUid(body, $"care-{ownerCare.Id}@uzu");
        Assert.Equal(Utc(ownerCare.StartsAt), asOwner["DTSTART"]);
        Assert.Equal(Utc(ownerCare.EndsAt), asOwner["DTEND"]);
        Assert.Equal(Utc(ownerCare.CreatedAt), asOwner["DTSTAMP"]);
        Assert.Equal("Promenade de Oslo", asOwner["SUMMARY"]);
        Assert.Equal("Tes chiens sont gardés par un membre Uzu.", asOwner["DESCRIPTION"]);
        Assert.Equal($"uzu://cares/{ownerCare.Id}", asOwner["URL"]);
        Assert.False(asOwner.Has("LOCATION"));
        Assert.Equal("-PT1H", asOwner.Alarm["TRIGGER"]);

        var asCarer = EventWithUid(body, $"care-{carerCare.Id}@uzu");
        Assert.Equal("Promenade de Luna (en garde)", asCarer["SUMMARY"]);
        Assert.Equal("Tu gardes ces chiens.", asCarer["DESCRIPTION"]);
        Assert.Equal($"uzu://cares/{carerCare.Id}", asCarer["URL"]);
        Assert.False(asCarer.Has("LOCATION"));

        // Sorted by start; the same walk is not repeated.
        var starts = Events(body).Select(e => e["DTSTART"]).ToList();
        Assert.Equal(starts.Order(StringComparer.Ordinal), starts);
        Assert.Equal(starts.Count, Events(body).Select(e => e["UID"]).Distinct().Count());

        // Nothing about anyone else: no name, e-mail, position or area, and no coordinates.
        foreach (var forbidden in new[] { "Bob", "Carol", "Dave", BobEmail, "bob.private", "Seppois", "47.5", "7.18", "48.85", "2.349", "Rex" })
        {
            Assert.DoesNotContain(forbidden, body, StringComparison.Ordinal);
        }
    }

    [Fact]
    public async Task A_cancelled_walk_or_care_is_absent_not_marked_cancelled()
    {
        var alice = await MemberAsync("Alice", "Oslo");
        var bob = await MemberAsync("Bob", "Rex");
        var carol = await PersonAsync("Carol");
        var kept = await CreateWalkAsync(alice.Client, ("title", "Garde-moi"));
        var organisedThenCancelled = await CreateWalkAsync(alice.Client, ("title", "Annulée"));
        var joinedThenCancelled = await CreateWalkAsync(bob.Client, ("title", "Annulée par Bob"));
        await RegisterOkAsync(alice.Client, joinedThenCancelled.Id, alice.Dog.Id);
        var leftWalk = await CreateWalkAsync(bob.Client, ("title", "Quittée"));
        var registration = (await RegisterOkAsync(alice.Client, leftWalk.Id, alice.Dog.Id)).Single();
        var (request, _) = await ConfirmedRequestAsync(alice, carol);
        var care = await CareOfAsync(request.Id);
        var url = (await EnableFeedAsync(alice.Client)).Url!;
        var before = await FeedBodyAsync(url);
        Assert.Equal(5, Events(before).Count);

        await CancelWalkAsync(alice.Client, organisedThenCancelled.Id);
        await CancelWalkAsync(bob.Client, joinedThenCancelled.Id);
        Assert.Equal(HttpStatusCode.NoContent, (await CancelRegistrationAsync(alice.Client, leftWalk.Id, registration.Id)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await CancelCareAsync(alice.Client, care.Id)).StatusCode);

        var after = await FeedBodyAsync(url);
        var uids = Events(after).Select(e => e["UID"]).ToList();
        Assert.Equal([$"walk-{kept.Id}@uzu"], uids);
        Assert.DoesNotContain("CANCELLED", after, StringComparison.Ordinal);
        Assert.DoesNotContain("STATUS", after, StringComparison.Ordinal);
    }

    [Fact]
    public async Task A_block_hides_cares_like_the_agenda_and_leaves_walks_flagged_not_hidden()
    {
        var alice = await MemberAsync("Alice", "Oslo");
        var bob = await MemberAsync("Bob", "Rex");
        var carol = await PersonAsync("Carol");
        var walk = await CreateWalkAsync(bob.Client, ("title", "Balade de Bob"));
        await RegisterOkAsync(alice.Client, walk.Id, alice.Dog.Id);
        var (request, _) = await ConfirmedRequestAsync(alice, carol);
        var care = await CareOfAsync(request.Id);
        var url = (await EnableFeedAsync(alice.Client)).Url!;
        Assert.Equal(2, Events(await FeedBodyAsync(url)).Count);

        await BlockAsync(alice.Person, bob.Id);
        await BlockAsync(alice.Person, carol.Id);

        // The Agenda still lists the walk (flagged), and no longer the care of a blocked person: so does the feed.
        var agendaWalks = await OkAsync<List<MyWalkResponse>>(await alice.Client.GetAsync("/api/v1/me/walks?role=Participant", Ct));
        var agendaWalk = Assert.Single(agendaWalks);
        Assert.True(agendaWalk.HasBlockedParticipant);
        Assert.Empty(await MyCaresAsync(alice.Client, "Owner"));
        var uids = Events(await FeedBodyAsync(url)).Select(e => e["UID"]).ToList();
        Assert.Equal([$"walk-{walk.Id}@uzu"], uids);
        Assert.DoesNotContain($"care-{care.Id}@uzu", uids);
    }

    [Fact]
    public async Task The_feed_goes_back_thirty_days_and_forward_to_the_last_upcoming_event()
    {
        var alice = await MemberAsync("Alice", "Oslo");
        var tooOld = await CreateWalkAsync(alice.Client, ("title", "Trop vieille"));
        var recent = await CreateWalkAsync(alice.Client, ("title", "Récente"));
        var far = await CreateWalkAsync(alice.Client, ("title", "Dans un an"), ("startsAt", Tomorrow.AddDays(300)));
        await MoveWalkStartAsync(tooOld.Id, DateTimeOffset.UtcNow.AddDays(-31));
        await MoveWalkStartAsync(recent.Id, DateTimeOffset.UtcNow.AddDays(-29));

        var uids = Events(await FeedOfAsync(alice.Person)).Select(e => e["UID"]).ToList();

        Assert.Equal([$"walk-{recent.Id}@uzu", $"walk-{far.Id}@uzu"], uids);
    }

    [Fact]
    public async Task A_care_that_started_before_the_window_but_is_still_going_on_is_kept()
    {
        var alice = await MemberAsync("Alice", "Oslo");
        var carol = await PersonAsync("Carol");
        var (request, _) = await ConfirmedRequestAsync(alice, carol);
        var care = await CareOfAsync(request.Id);
        await MoveCareAsync(care.Id, DateTimeOffset.UtcNow.AddDays(-40), DateTimeOffset.UtcNow.AddDays(2));

        Assert.Equal([$"care-{care.Id}@uzu"], Events(await FeedOfAsync(alice.Person)).Select(e => e["UID"]).ToList());
    }

    [Fact]
    public async Task The_feed_is_capped_and_keeps_the_events_nearest_to_now()
    {
        var alice = await MemberAsync("Alice", "Oslo");
        var now = DateTimeOffset.UtcNow;
        var ids = await WithDbAsync(async db =>
        {
            var walks = Enumerable.Range(0, CalendarFeedBuilder.MaxEvents + 20).Select(i => new Walk
            {
                OrganizerId = alice.Id,
                Title = $"Walk {i:D3}",
                StartsAt = now.AddHours(1 + i),
                DurationMinutes = 60,
                Location = Walk.CreatePoint(48.85, 2.35),
                LocationLabel = "Parc",
                MaxDogs = 5,
                AllowedSizes = [Uzu.Api.Features.Dogs.DogSize.Medium],
            }).ToList();
            db.Walks.AddRange(walks);
            await db.SaveChangesAsync(Ct);
            return walks.Select(w => w.Id).ToList();
        });

        var uids = Events(await FeedOfAsync(alice.Person)).Select(e => e["UID"]).ToList();

        Assert.Equal(CalendarFeedBuilder.MaxEvents, uids.Count);
        Assert.Equal($"walk-{ids[0]}@uzu", uids[0]);
        Assert.Contains($"walk-{ids[CalendarFeedBuilder.MaxEvents - 1]}@uzu", uids);
        Assert.DoesNotContain($"walk-{ids[CalendarFeedBuilder.MaxEvents]}@uzu", uids);
    }

    [Fact]
    public async Task A_member_with_nothing_planned_gets_an_empty_but_valid_calendar()
    {
        var alice = await MemberAsync("Alice", "Oslo");

        var body = await FeedOfAsync(alice.Person);

        Assert.Empty(Events(body));
        Assert.DoesNotContain("BEGIN:VEVENT", body, StringComparison.Ordinal);
        Assert.Equal("BEGIN:VCALENDAR", Lines(body)[0]);
        Assert.Equal("END:VCALENDAR", Lines(body)[^1]);
    }

    [Fact]
    public async Task Two_members_never_see_each_others_feed()
    {
        var alice = await MemberAsync("Alice", "Oslo");
        var bob = await MemberAsync("Bob", "Rex");
        var mine = await CreateWalkAsync(alice.Client, ("title", "Chez Alice"));
        var theirs = await CreateWalkAsync(bob.Client, ("title", "Chez Bob"));

        var aliceBody = await FeedOfAsync(alice.Person);
        var bobBody = await FeedOfAsync(bob.Person);

        Assert.Contains($"walk-{mine.Id}@uzu", aliceBody, StringComparison.Ordinal);
        Assert.DoesNotContain($"walk-{theirs.Id}@uzu", aliceBody, StringComparison.Ordinal);
        Assert.Contains($"walk-{theirs.Id}@uzu", bobBody, StringComparison.Ordinal);
        Assert.DoesNotContain($"walk-{mine.Id}@uzu", bobBody, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Long_and_accented_titles_are_folded_without_cutting_a_character()
    {
        var alice = await MemberAsync("Alice", "Oslo");
        var walk = await CreateWalkAsync(alice.Client, ("title", "Promenade à l'étang des écureuils 🐕🐕🐕🐕🐕🐕🐕🐕 et plus"));

        var body = await FeedOfAsync(alice.Person);

        foreach (var line in body[..^2].Split("\r\n"))
        {
            Assert.True(System.Text.Encoding.UTF8.GetByteCount(line) <= 75, line);
        }

        Assert.Equal("Balade : " + walk.Title, EventWithUid(body, $"walk-{walk.Id}@uzu")["SUMMARY"]);
    }
}
