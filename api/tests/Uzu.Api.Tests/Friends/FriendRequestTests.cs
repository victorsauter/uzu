using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Friends;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;

namespace Uzu.Api.Tests.Friends;

/// <summary>V2 spec §4.6, ADR 0056: sending, crossing, accepting, ignoring, listing and capping friend requests.</summary>
public sealed class FriendRequestTests(ApiFixture fixture) : FriendTestBase(fixture)
{
    [Fact]
    public async Task One_request_per_pair()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var carol = await PersonAsync("Carol");

        var sent = await SendOkAsync(alice, bob, "Salut !");
        Assert.Equal(FriendshipState.RequestSent, sent.State);
        await AssertProblemAsync(await SendAsync(alice, bob.Id), HttpStatusCode.Conflict, "friend.already_requested");

        // Ignored included: the sender cannot tell, and cannot ask again.
        Assert.Equal(HttpStatusCode.NoContent, (await IgnoreAsync(bob, sent.FriendshipId)).StatusCode);
        await AssertProblemAsync(await SendAsync(alice, bob.Id), HttpStatusCode.Conflict, "friend.already_requested");

        // Friends: asking again in either direction.
        await MakeFriendsAsync(alice, carol);
        await AssertProblemAsync(await SendAsync(alice, carol.Id), HttpStatusCode.Conflict, "friend.already_friends");
        await AssertProblemAsync(await SendAsync(carol, alice.Id), HttpStatusCode.Conflict, "friend.already_friends");

        Assert.Equal(2, await WithDbAsync(db => db.Friendships.CountAsync(Ct)));
    }

    [Fact]
    public async Task Crossing_requests_make_friends()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        await RegisterDeviceAsync(alice.Client, "alice");
        await RegisterDeviceAsync(bob.Client, "bob");

        var first = await SendOkAsync(alice, bob, "On se balade ?");
        var crossing = await SendOkAsync(bob, alice, "Oui !");

        // The same row, now a friendship; the first person is told.
        Assert.Equal(new FriendRequestResultResponse(first.FriendshipId, FriendshipState.Friend), crossing);
        var row = await WithDbAsync(db => db.Friendships.AsNoTracking().SingleAsync(Ct));
        Assert.Equal((FriendshipStatus.Accepted, alice.Id, "On se balade ?"), (row.Status, row.RequesterId, row.Message));
        Assert.NotNull(row.AcceptedAt);
        var accepted = Assert.Single(await PushesOfAsync("friend_accepted"));
        Assert.Equal(alice.Id, accepted.UserId);
        Assert.Equal($"uzu://users/{bob.Id}", accepted.Data["url"]);
        Assert.Equal(FriendshipState.Friend, (await ProfileAsync(alice, bob.Id)).FriendshipState);
        Assert.Equal(FriendshipState.Friend, (await ProfileAsync(bob, alice.Id)).FriendshipState);
    }

    [Fact]
    public async Task Crossing_requests_sent_at_once_make_one_friendship()
    {
        for (var round = 0; round < 5; round++)
        {
            var a = await PersonAsync($"A{round}");
            var b = await PersonAsync($"B{round}");
            using var start = new SemaphoreSlim(0);
            var both = new[] { (From: a, To: b), (From: b, To: a) }.Select(async pair =>
            {
                await start.WaitAsync(Ct);
                return await SendAsync(pair.From, pair.To.Id);
            }).ToList();
            start.Release(2);
            var responses = await Task.WhenAll(both);
            var results = new List<FriendRequestResultResponse>();
            foreach (var response in responses)
            {
                results.Add(await OkAsync<FriendRequestResultResponse>(response));
            }

            // One row for the pair: one request sent, then the crossing one makes the friendship.
            Assert.Equal([FriendshipState.Friend, FriendshipState.RequestSent], results.Select(r => r.State).OrderDescending());
            Assert.Single(results.Select(r => r.FriendshipId).Distinct());
            var pairKey = Friendship.PairKeyOf(a.Id, b.Id);
            var row = await WithDbAsync(db => db.Friendships.AsNoTracking().SingleAsync(f => f.PairKey == pairKey, Ct));
            Assert.Equal(FriendshipStatus.Accepted, row.Status);
        }
    }

    [Fact]
    public async Task Cannot_request_self()
    {
        var alice = await PersonAsync("Alice");

        await AssertProblemAsync(await SendAsync(alice, alice.Id), HttpStatusCode.Conflict, "friend.self");
        Assert.Equal(0, await WithDbAsync(db => db.Friendships.CountAsync(Ct)));
    }

    [Fact]
    public async Task Message_is_optional_and_bounded()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var carol = await PersonAsync("Carol");
        var dave = await PersonAsync("Dave");

        // No message, a blank one (stored as none), exactly 300 characters.
        await SendOkAsync(alice, bob);
        await SendOkAsync(carol, bob, "   ");
        var full = new string('a', Friendship.MessageMaxLength);
        await SendOkAsync(dave, bob, full);
        var received = (await RequestsAsync(bob, FriendRequestDirection.Received)).Items;
        Assert.Equal([full, null, null], received.Select(r => r.Message));

        // 301 characters.
        await AssertValidationProblemAsync(await SendAsync(alice, carol.Id, new string('a', Friendship.MessageMaxLength + 1)), "message");

        // Unknown or deleted addressee.
        await AssertProblemAsync(await SendAsync(alice, Guid.NewGuid()), HttpStatusCode.NotFound, "user.not_found");
        Assert.Equal(HttpStatusCode.NoContent, (await dave.Client.DeleteAsync("/api/v1/me", Ct)).StatusCode);
        await AssertProblemAsync(await SendAsync(alice, dave.Id), HttpStatusCode.NotFound, "user.not_found");

        // A hidden addressee is not an error (spec §4.6, "Block"): FriendBlockTests.
        await BlockAsync(carol, alice.Id);
        Assert.Equal(FriendshipState.RequestSent, (await SendOkAsync(alice, carol)).State);
    }

    [Fact]
    public async Task Only_addressee_accepts()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var carol = await PersonAsync("Carol");
        var sent = await SendOkAsync(alice, bob);

        // The sender, a third person, an unknown id.
        await AssertProblemAsync(await AcceptAsync(alice, sent.FriendshipId), HttpStatusCode.NotFound, "friend.not_found");
        await AssertProblemAsync(await AcceptAsync(carol, sent.FriendshipId), HttpStatusCode.NotFound, "friend.not_found");
        await AssertProblemAsync(await AcceptAsync(bob, Guid.NewGuid()), HttpStatusCode.NotFound, "friend.not_found");
        await AssertProblemAsync(await IgnoreAsync(alice, sent.FriendshipId), HttpStatusCode.NotFound, "friend.not_found");
        await AssertProblemAsync(await IgnoreAsync(carol, sent.FriendshipId), HttpStatusCode.NotFound, "friend.not_found");

        var accepted = await OkAsync<FriendRequestResultResponse>(await AcceptAsync(bob, sent.FriendshipId));
        Assert.Equal(new FriendRequestResultResponse(sent.FriendshipId, FriendshipState.Friend), accepted);
        Assert.Equal(alice.Id, Assert.Single((await MyFriendsAsync(bob)).Items).User.Id);
        Assert.Equal(bob.Id, Assert.Single((await MyFriendsAsync(alice)).Items).User.Id);

        // Already accepted: no longer a request.
        await AssertProblemAsync(await AcceptAsync(bob, sent.FriendshipId), HttpStatusCode.NotFound, "friend.not_found");
        await AssertProblemAsync(await IgnoreAsync(bob, sent.FriendshipId), HttpStatusCode.NotFound, "friend.not_found");
        await AssertProblemAsync(await CancelAsync(alice, sent.FriendshipId), HttpStatusCode.NotFound, "friend.not_found");
    }

    [Fact]
    public async Task Ignore_is_silent_for_sender()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        await RegisterDeviceAsync(alice.Client, "alice");
        var sent = await SendOkAsync(alice, bob, "Coucou");
        var sentBefore = Assert.Single((await RequestsAsync(alice, FriendRequestDirection.Sent)).Items);
        var profileBefore = await ProfileAsync(alice, bob.Id);

        Assert.Equal(HttpStatusCode.NoContent, (await IgnoreAsync(bob, sent.FriendshipId)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await IgnoreAsync(bob, sent.FriendshipId)).StatusCode);

        // Nobody told; the sender's view is unchanged, field by field.
        Assert.Empty(await SentPushesAsync());
        Assert.Equal(sentBefore, Assert.Single((await RequestsAsync(alice, FriendRequestDirection.Sent)).Items));
        var profileAfter = await ProfileAsync(alice, bob.Id);
        Assert.Equal(
            (FriendshipState.RequestSent, (Guid?)sent.FriendshipId, profileBefore.FriendCount),
            (profileAfter.FriendshipState, profileAfter.FriendshipId, profileAfter.FriendCount));

        // The addressee no longer sees it: neither in received requests nor on the profile.
        Assert.Empty((await RequestsAsync(bob, FriendRequestDirection.Received)).Items);
        var bobsView = await ProfileAsync(bob, alice.Id);
        Assert.Equal((FriendshipState.None, (Guid?)null), (bobsView.FriendshipState, bobsView.FriendshipId));

        // Idempotent: the first date is kept.
        var ignoredAt = await WithDbAsync(db => db.Friendships.Select(f => f.IgnoredAt).SingleAsync(Ct));
        Assert.Equal(HttpStatusCode.NoContent, (await IgnoreAsync(bob, sent.FriendshipId)).StatusCode);
        Assert.Equal(ignoredAt, await WithDbAsync(db => db.Friendships.Select(f => f.IgnoredAt).SingleAsync(Ct)));
    }

    [Fact]
    public async Task Ignored_cannot_be_resent_but_addressee_can_accept()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var carol = await PersonAsync("Carol");

        // Accepting an ignored request directly.
        var toBob = await SendOkAsync(alice, bob);
        await IgnoreAsync(bob, toBob.FriendshipId);
        await AssertProblemAsync(await SendAsync(alice, bob.Id), HttpStatusCode.Conflict, "friend.already_requested");
        Assert.Equal(FriendshipState.Friend, (await OkAsync<FriendRequestResultResponse>(await AcceptAsync(bob, toBob.FriendshipId))).State);

        // Or by asking in turn: a crossing request.
        var toCarol = await SendOkAsync(alice, carol);
        await IgnoreAsync(carol, toCarol.FriendshipId);
        Assert.Equal(new FriendRequestResultResponse(toCarol.FriendshipId, FriendshipState.Friend), await SendOkAsync(carol, alice));

        Assert.Equal([carol.Id, bob.Id], (await MyFriendsAsync(alice)).Items.Select(f => f.User.Id));
    }

    [Fact]
    public async Task Directions_and_ignored_visibility()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var carol = await PersonAsync("Carol");
        var dave = await PersonAsync("Dave");

        var fromBob = await SendOkAsync(bob, alice, "Bonjour");
        var fromCarol = await SendOkAsync(carol, alice);
        var toDave = await SendOkAsync(alice, dave, "Balade ?");
        await IgnoreAsync(alice, fromCarol.FriendshipId);
        await IgnoreAsync(dave, toDave.FriendshipId);

        // Received: the ignored request is gone. Sent: the request Dave ignored is still there.
        var received = Assert.Single((await RequestsAsync(alice, FriendRequestDirection.Received)).Items);
        Assert.Equal((fromBob.FriendshipId, FriendRequestDirection.Received, bob.Id, "Bonjour"), (received.Id, received.Direction, received.User.Id, received.Message));
        var sent = Assert.Single((await RequestsAsync(alice, FriendRequestDirection.Sent)).Items);
        Assert.Equal((toDave.FriendshipId, FriendRequestDirection.Sent, dave.Id, "Balade ?"), (sent.Id, sent.Direction, sent.User.Id, sent.Message));

        // The direction is required and named.
        Assert.Equal(HttpStatusCode.BadRequest, (await alice.Client.GetAsync("/api/v1/me/friend-requests", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await alice.Client.GetAsync("/api/v1/me/friend-requests?direction=Both", Ct)).StatusCode);
    }

    [Fact]
    public async Task Request_lists_are_paged_with_an_opaque_cursor()
    {
        var alice = await PersonAsync("Alice");
        var people = new List<Person>();
        for (var i = 0; i < 5; i++)
        {
            var person = await PersonAsync($"P{i}");
            people.Add(person);
            await SendOkAsync(person, alice);
            await SendOkAsync(alice, await PersonAsync($"Q{i}"));
        }

        // Most recent first, two by two, with no overlap.
        var first = await RequestsAsync(alice, FriendRequestDirection.Received, "&limit=2");
        Assert.NotNull(first.Next);
        var second = await RequestsAsync(alice, FriendRequestDirection.Received, $"&limit=2&before={Uri.EscapeDataString(first.Next)}");
        var third = await RequestsAsync(alice, FriendRequestDirection.Received, $"&limit=2&before={Uri.EscapeDataString(second.Next!)}");
        Assert.Null(third.Next);
        Assert.Equal(
            people.Select(p => p.Id).Reverse(),
            first.Items.Concat(second.Items).Concat(third.Items).Select(r => r.User.Id));

        // A malformed cursor, and one from another list.
        await AssertProblemAsync(await alice.Client.GetAsync("/api/v1/me/friend-requests?direction=Received&before=nope", Ct), HttpStatusCode.BadRequest, "request.invalid");
        await AssertProblemAsync(
            await alice.Client.GetAsync($"/api/v1/me/friend-requests?direction=Sent&before={Uri.EscapeDataString(first.Next)}", Ct),
            HttpStatusCode.BadRequest,
            "request.invalid");
        await AssertProblemAsync(await alice.Client.GetAsync($"/api/v1/me/friends?before={Uri.EscapeDataString(first.Next)}", Ct), HttpStatusCode.BadRequest, "request.invalid");
        await AssertValidationProblemAsync(await alice.Client.GetAsync("/api/v1/me/friend-requests?direction=Sent&limit=101", Ct), "limit");

        // Friends: same paging, by most recent friendship.
        foreach (var person in people)
        {
            var request = Assert.Single((await RequestsAsync(person, FriendRequestDirection.Sent)).Items);
            await AcceptAsync(alice, request.Id);
        }

        var friendsFirst = await MyFriendsAsync(alice, "?limit=3");
        var friendsRest = await MyFriendsAsync(alice, $"?limit=3&before={Uri.EscapeDataString(friendsFirst.Next!)}");
        Assert.Null(friendsRest.Next);
        Assert.Equal(people.Select(p => p.Id).Reverse(), friendsFirst.Items.Concat(friendsRest.Items).Select(f => f.User.Id));
    }

    [Fact]
    public async Task Pending_sent_cap()
    {
        var alice = await PersonAsync("Alice");
        var others = await BulkUsersAsync(30);
        var eve = await PersonAsync("Eve");
        var ignorer = await PersonAsync("Ignorer");

        // 28 plain requests, one to Eve and one that gets ignored: 30, the cap.
        foreach (var id in others.Take(28))
        {
            Assert.Equal(HttpStatusCode.OK, (await SendAsync(alice, id)).StatusCode);
        }

        var toEve = await SendOkAsync(alice, eve);
        var ignored = await SendOkAsync(alice, ignorer);
        await IgnoreAsync(ignorer, ignored.FriendshipId);
        await AssertProblemAsync(await SendAsync(alice, others[28]), HttpStatusCode.Conflict, "friend.pending_limit");

        // Requests sent to me do not count, and a crossing request is always possible.
        var bob = await PersonAsync("Bob");
        var fromBob = await SendOkAsync(bob, alice);
        Assert.Equal(new FriendRequestResultResponse(fromBob.FriendshipId, FriendshipState.Friend), await SendOkAsync(alice, bob));

        // Cancelling frees one place.
        Assert.Equal(HttpStatusCode.NoContent, (await CancelAsync(alice, ignored.FriendshipId)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await SendAsync(alice, others[28])).StatusCode);
        await AssertProblemAsync(await SendAsync(alice, others[29]), HttpStatusCode.Conflict, "friend.pending_limit");

        // So does an acceptance.
        Assert.Equal(HttpStatusCode.OK, (await AcceptAsync(eve, toEve.FriendshipId)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await SendAsync(alice, others[29])).StatusCode);
        Assert.Equal(30, await WithDbAsync(db => db.Friendships.CountAsync(f => f.RequesterId == alice.Id && f.Status == FriendshipStatus.Pending, Ct)));
    }

    [Fact]
    public async Task Pending_cap_holds_under_concurrent_sends()
    {
        var alice = await PersonAsync("Alice");
        var others = await BulkUsersAsync(40);
        foreach (var id in others.Take(25))
        {
            Assert.Equal(HttpStatusCode.OK, (await SendAsync(alice, id)).StatusCode);
        }

        // 15 requests at once with 5 places left.
        using var start = new SemaphoreSlim(0);
        var requests = others.Skip(25).Select(async id =>
        {
            await start.WaitAsync(Ct);
            return await SendAsync(alice, id);
        }).ToList();
        start.Release(requests.Count);
        var responses = await Task.WhenAll(requests);

        Assert.Equal(5, responses.Count(r => r.StatusCode == HttpStatusCode.OK));
        foreach (var refused in responses.Where(r => r.StatusCode != HttpStatusCode.OK))
        {
            await AssertProblemAsync(refused, HttpStatusCode.Conflict, "friend.pending_limit");
        }

        Assert.Equal(30, await WithDbAsync(db => db.Friendships.CountAsync(f => f.RequesterId == alice.Id, Ct)));
    }

    [Fact]
    public async Task Accept_cancel_and_ignore_racing_leave_a_consistent_state()
    {
        for (var round = 0; round < 5; round++)
        {
            var a = await PersonAsync($"A{round}");
            var b = await PersonAsync($"B{round}");
            var sent = await SendOkAsync(a, b);
            using var start = new SemaphoreSlim(0);
            var calls = new Func<Task<HttpResponseMessage>>[]
            {
                () => AcceptAsync(b, sent.FriendshipId),
                () => CancelAsync(a, sent.FriendshipId),
                () => IgnoreAsync(b, sent.FriendshipId),
            }.Select(async call =>
            {
                await start.WaitAsync(Ct);
                return await call();
            }).ToList();
            start.Release(calls.Count);
            var responses = await Task.WhenAll(calls);
            var (accept, cancel, ignore) = (responses[0].StatusCode, responses[1].StatusCode, responses[2].StatusCode);

            // Exactly one of "accepted" and "cancelled" won; the database agrees with the answers.
            Assert.True(accept == HttpStatusCode.OK ^ cancel == HttpStatusCode.NoContent, $"accept {accept}, cancel {cancel}");
            var row = await WithDbAsync(db => db.Friendships.AsNoTracking().SingleOrDefaultAsync(f => f.Id == sent.FriendshipId, Ct));
            if (accept == HttpStatusCode.OK)
            {
                Assert.Equal(FriendshipStatus.Accepted, row!.Status);
                Assert.Equal(HttpStatusCode.NotFound, cancel);
            }
            else
            {
                Assert.Null(row);
                Assert.Equal(HttpStatusCode.NotFound, accept);
            }

            Assert.Contains(ignore, new[] { HttpStatusCode.NoContent, HttpStatusCode.NotFound });
        }
    }

    [Fact]
    public async Task Request_message_is_reportable_and_removable()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var carol = await PersonAsync("Carol");
        var (admin, _) = await AdminAsync();
        var sent = await SendOkAsync(alice, bob, "Message déplacé");

        // Only its addressee can report it; not the sender, not a third person.
        await AssertProblemAsync(await ReportAsync(alice, sent.FriendshipId), HttpStatusCode.NotFound, "friend.not_found");
        await AssertProblemAsync(await ReportAsync(carol, sent.FriendshipId), HttpStatusCode.NotFound, "friend.not_found");
        await AssertProblemAsync(await ReportAsync(bob, Guid.NewGuid()), HttpStatusCode.NotFound, "friend.not_found");
        var reportResponse = await ReportAsync(bob, sent.FriendshipId);
        Assert.True(reportResponse.StatusCode == HttpStatusCode.Created, await reportResponse.Content.ReadAsStringAsync(Ct));
        var reportId = (await ReadJsonAsync(reportResponse)).GetProperty("id").GetGuid();

        // The administrator sees the copy, author the requester; removal keeps the request without its message.
        var report = await ReadJsonAsync(await admin.GetAsync($"/api/v1/admin/reports/{reportId}", Ct));
        Assert.Equal("Message déplacé", report.GetProperty("contentSnapshot").GetString());
        Assert.Equal("FriendRequest", report.GetProperty("contentKind").GetString());
        var removed = await admin.PostAsJsonAsync($"/api/v1/admin/reports/{reportId}/remove-content", new { reason = "Propos déplacés" }, Ct);
        Assert.Equal(HttpStatusCode.OK, removed.StatusCode);
        var received = Assert.Single((await RequestsAsync(bob, FriendRequestDirection.Received)).Items);
        Assert.Equal((sent.FriendshipId, (string?)null), (received.Id, received.Message));
        Assert.Null(Assert.Single((await RequestsAsync(alice, FriendRequestDirection.Sent)).Items).Message);
        Assert.NotNull(await WithDbAsync(db => db.Friendships.Select(f => f.MessageRemovedAt).SingleAsync(Ct)));

        // A removed message can no longer be reported. Restoring it while the request is pending brings it back.
        await AssertProblemAsync(await ReportAsync(bob, sent.FriendshipId), HttpStatusCode.NotFound, "friend.not_found");
        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsync($"/api/v1/admin/reports/{reportId}/restore-content", null, Ct)).StatusCode);
        Assert.Null(await WithDbAsync(db => db.Friendships.Select(f => f.MessageRemovedAt).SingleAsync(Ct)));

        // Removed again, the request can still be accepted, and the message is not copied into the conversation; once
        // accepted, the request is no longer content of the FriendRequest kind: restoring it answers report.no_content.
        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsJsonAsync($"/api/v1/admin/reports/{reportId}/remove-content", new { reason = "Propos déplacés" }, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await AcceptAsync(bob, sent.FriendshipId)).StatusCode);
        Assert.False(await WithDbAsync(db => db.Messages.AnyAsync(m => m.Text == "Message déplacé", Ct)));
        await AssertProblemAsync(await admin.PostAsync($"/api/v1/admin/reports/{reportId}/restore-content", null, Ct), HttpStatusCode.Conflict, "report.no_content");

        // A request without message has nothing to report.
        var bare = await SendOkAsync(carol, bob);
        await AssertProblemAsync(await ReportAsync(bob, bare.FriendshipId), HttpStatusCode.NotFound, "friend.not_found");
    }

    [Fact]
    public async Task Accepted_request_message_is_reported_as_a_message()
    {
        var alice = await PersonAsync("Alice");
        var bob = await PersonAsync("Bob");
        var (admin, _) = await AdminAsync();
        var sent = await SendOkAsync(alice, bob, "Message accepté puis signalé");
        var reportResponse = await ReportAsync(bob, sent.FriendshipId);
        Assert.Equal(HttpStatusCode.Created, reportResponse.StatusCode);
        var reportId = (await ReadJsonAsync(reportResponse)).GetProperty("id").GetGuid();

        // Accepted: the message now lives in the direct conversation.
        Assert.Equal(HttpStatusCode.OK, (await AcceptAsync(bob, sent.FriendshipId)).StatusCode);
        var messageId = await WithDbAsync(db => db.Messages.Where(m => m.Text == "Message accepté puis signalé").Select(m => m.Id).SingleAsync(Ct));

        // Removing it through the friend request would leave the copy readable: refused, nobody notified.
        Factory.PushSender.Clear();
        await AssertProblemAsync(
            await admin.PostAsJsonAsync($"/api/v1/admin/reports/{reportId}/remove-content", new { reason = "Propos déplacés" }, Ct),
            HttpStatusCode.Conflict,
            "report.no_content");
        Assert.Null(await WithDbAsync(db => db.Friendships.Where(f => f.Id == sent.FriendshipId).Select(f => f.MessageRemovedAt).SingleAsync(Ct)));
        await AssertProblemAsync(await ReportAsync(bob, sent.FriendshipId), HttpStatusCode.NotFound, "friend.not_found");

        // It is reported as a message of the conversation instead.
        var asMessage = await bob.Client.PostAsJsonAsync(
            "/api/v1/reports",
            new { type = "Harassment", facts = "Ce message est insultant envers moi.", contentKind = "Message", contentId = messageId },
            Ct);
        Assert.True(asMessage.StatusCode == HttpStatusCode.Created, await asMessage.Content.ReadAsStringAsync(Ct));
    }

    [Fact]
    public async Task Migration_adds_and_removes_friendships()
    {
        const string BeforeFriendships = "20261202001759_AddDogFavorites";
        var database = $"migration_{Guid.NewGuid():N}";
        await using (var connection = new NpgsqlConnection(Fixture.ConnectionString))
        {
            await connection.OpenAsync(Ct);
            await using var create = new NpgsqlCommand($"CREATE DATABASE {database}", connection);
            await create.ExecuteNonQueryAsync(Ct);
        }

        var connectionString = new NpgsqlConnectionStringBuilder(Fixture.ConnectionString) { Database = database, Pooling = false }.ConnectionString;
        var options = new DbContextOptionsBuilder<UzuDbContext>()
            .UseNpgsql(connectionString, npgsql => npgsql.UseNetTopologySuite())
            .UseSnakeCaseNamingConvention()
            .Options;
        await using var db = new UzuDbContext(options, TimeProvider.System);
        var migrator = db.GetService<IMigrator>();

        // Existing preference rows get social on.
        await migrator.MigrateAsync(BeforeFriendships, Ct);
        var userId = Guid.NewGuid();
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO users (id, provider, provider_subject, display_name, bio, status, created_at, show_last_active)
            VALUES ({userId}, 'Dev', 'old', 'Old', '', 'Active', now(), true);
            INSERT INTO notification_preferences (user_id, registrations, walk_changes, messages, reminders)
            VALUES ({userId}, false, true, true, true);
            """,
            Ct);
        await migrator.MigrateAsync(cancellationToken: Ct);
        Assert.True(await db.NotificationPreferences.Where(p => p.UserId == userId).Select(p => p.Social).SingleAsync(Ct));
        Assert.Equal(0, await db.Friendships.CountAsync(Ct));

        // Rolling back drops the table and the column, and keeps the preferences.
        await migrator.MigrateAsync(BeforeFriendships, Ct);
        Assert.Equal(0, await db.Database
            .SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM information_schema.tables WHERE table_name = 'friendships'")
            .SingleAsync(Ct));
        Assert.Equal(0, await db.Database
            .SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM information_schema.columns WHERE table_name = 'notification_preferences' AND column_name = 'social'")
            .SingleAsync(Ct));
        Assert.Equal(1, await db.Database.SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM notification_preferences").SingleAsync(Ct));

        await db.Database.EnsureDeletedAsync(Ct);
    }

    private static Task<HttpResponseMessage> ReportAsync(Person reporter, Guid friendshipId) =>
        reporter.Client.PostAsJsonAsync(
            "/api/v1/reports",
            new { type = "Harassment", facts = "Ce message est insultant envers moi.", contentKind = "FriendRequest", contentId = friendshipId },
            Ct);

    /// <summary>Accounts written straight to the database: addressees that never sign in.</summary>
    private async Task<List<Guid>> BulkUsersAsync(int count) =>
        await WithDbAsync(async db =>
        {
            var users = Enumerable.Range(0, count)
                .Select(i => new User { Provider = IdentityProvider.Dev, ProviderSubject = $"bulk{i}", DisplayName = $"Bulk {i:D3}" })
                .ToList();
            db.Users.AddRange(users);
            await db.SaveChangesAsync(Ct);
            return users.Select(u => u.Id).ToList();
        });
}
