using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Tests.Infrastructure;
using Uzu.Api.Tests.Photos;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;

namespace Uzu.Api.Tests.Dogs;

/// <summary>
/// The primary owner of a dog (V2 spec §4.9, §4.15, §4.16; ADR 0050): who it is, what only they may do, how the role
/// passes on, and that it holds under concurrency.
/// </summary>
public sealed class PrimaryOwnerTests(ApiFixture fixture) : SharedDogTestBase(fixture)
{
    private const string BeforeDogCarerRole = "20261202015222_AddFeedIndexes";

    private static readonly object AllOff = new { registrations = false, walkChanges = false, messages = false, reminders = false, social = false, care = false };

    private Task<int> PrimaryCountAsync(Guid dogId) =>
        WithDbAsync(db => db.DogMembers.CountAsync(m => m.DogId == dogId && m.IsPrimary, Ct));

    [Fact]
    public async Task Creator_is_primary()
    {
        var (victor, victorId, dog) = await DogOwnerAsync("victor");
        Assert.Equal((victorId, true), (Assert.Single(dog.Members).User.Id, dog.Members[0].IsPrimary));
        Assert.Equal(DogMyRole.PrimaryOwner, dog.MyRole);
        var (camille, camilleSession) = await SignedInAsync("camille", "Camille");
        var shared = await ShareAsync(victor, dog.Id, camille);
        Assert.Equal([(victorId, true), (camilleSession.User.Id, false)], shared.Members.Select(m => (m.User.Id, m.IsPrimary)));

        // The migration marks the oldest Owner link of each dog, and its rollback removes the carer links.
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
        await migrator.MigrateAsync(BeforeDogCarerRole, Ct);

        var (alice, bob, zoe) = (Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid());
        var (rex, max) = (Guid.NewGuid(), Guid.NewGuid());
        var t0 = new DateTimeOffset(2026, 11, 1, 10, 0, 0, TimeSpan.Zero);
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO users (id, provider, provider_subject, display_name, bio, status, created_at, show_last_active)
            VALUES ({alice}, 'Dev', 'alice', 'Alice', '', 'Active', {t0}, true),
                   ({bob}, 'Dev', 'bob', 'Bob', '', 'Active', {t0}, true),
                   ({zoe}, 'Dev', 'zoe', 'Zoe', '', 'Active', {t0}, true);
            INSERT INTO dogs (id, name, size, sociability, reactivity, leash_habit, description, created_at)
            VALUES ({rex}, 'Rex', 'Medium', 'Easygoing', 'None', 'OnLeash', '', {t0}),
                   ({max}, 'Max', 'Small', 'Easygoing', 'None', 'OnLeash', '', {t0});
            INSERT INTO dog_members (dog_id, user_id, role, created_at)
            VALUES ({rex}, {bob}, 'Owner', {t0.AddDays(2)}), ({rex}, {alice}, 'Owner', {t0.AddDays(1)}), ({max}, {zoe}, 'Owner', {t0.AddDays(3)});
            INSERT INTO notification_preferences (user_id, registrations, walk_changes, messages, reminders, social)
            VALUES ({alice}, false, false, false, false, false);
            """,
            Ct);

        await migrator.MigrateAsync(cancellationToken: Ct);

        var links = await db.DogMembers.AsNoTracking().OrderBy(m => m.CreatedAt).Select(m => new { m.DogId, m.UserId, m.IsPrimary }).ToListAsync(Ct);
        Assert.Equal(
            [(rex, alice, true), (rex, bob, false), (max, zoe, true)],
            links.Select(l => (l.DogId, l.UserId, l.IsPrimary)));
        Assert.True(await db.NotificationPreferences.AsNoTracking().Where(p => p.UserId == alice).Select(p => p.Care).SingleAsync(Ct));

        // Rolling back: carer links and carer invitations go, owners stay.
        await db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO dog_members (dog_id, user_id, role, is_primary, created_at) VALUES ({max}, {alice}, 'Carer', false, {t0.AddDays(4)});
            INSERT INTO dog_invitations (id, dog_id, role, token_hash, expires_at, created_at)
            VALUES ({Guid.NewGuid()}, {max}, 'Carer', {new string('a', 64)}, {t0.AddDays(10)}, {t0.AddDays(4)});
            """,
            Ct);
        await migrator.MigrateAsync(BeforeDogCarerRole, Ct);
        Assert.Equal(3, await db.Database.SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM dog_members WHERE role = 'Owner'").SingleAsync(Ct));
        Assert.Equal(0, await db.Database.SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM dog_members WHERE role <> 'Owner'").SingleAsync(Ct));
        Assert.Equal(0, await db.Database.SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM dog_invitations").SingleAsync(Ct));
        Assert.Equal(0, await db.Database
            .SqlQuery<int>($"SELECT count(*)::int AS \"Value\" FROM information_schema.columns WHERE (table_name = 'dog_members' AND column_name = 'is_primary') OR (table_name = 'registrations' AND column_name = 'brought_as') OR (table_name = 'notification_preferences' AND column_name = 'care')")
            .SingleAsync(Ct));

        await db.Database.EnsureDeletedAsync(Ct);
    }

    [Fact]
    public async Task Single_primary_per_dog()
    {
        var family = await FamilyAsync();

        // The database refuses a second primary owner.
        var refused = await Assert.ThrowsAsync<PostgresException>(() => WithDbAsync(db =>
            db.DogMembers.Where(m => m.DogId == family.Dog.Id && m.UserId == family.CoOwner.Id)
                .ExecuteUpdateAsync(s => s.SetProperty(m => m.IsPrimary, true), Ct)));
        Assert.Equal((PostgresErrorCodes.UniqueViolation, DogMember.PrimaryIndexName), (refused.SqlState, refused.ConstraintName));

        Assert.Equal(1, await PrimaryCountAsync(family.Dog.Id));
        Assert.Single((await GetDogAsync(family.Carer.Client, family.Dog.Id)).Members, m => m.IsPrimary);
    }

    [Fact]
    public async Task Coowner_cannot_invite_owner()
    {
        var family = await FamilyAsync();

        await AssertProblemAsync(await InviteAsync(family.CoOwner.Client, family.Dog.Id, "Owner"), HttpStatusCode.Forbidden, "dog.not_primary_owner");

        Assert.Equal(DogMemberRole.Carer, (await InviteOkAsync(family.CoOwner.Client, family.Dog.Id, "Carer")).Role);
        Assert.Equal(DogMemberRole.Owner, (await InviteOkAsync(family.Primary.Client, family.Dog.Id)).Role);
    }

    [Fact]
    public async Task Coowner_cannot_remove_owner()
    {
        var family = await FamilyAsync();
        var (bob, bobSession) = await SignedInAsync("bob", "Bob");
        await ShareAsync(family.Primary.Client, family.Dog.Id, bob);

        await AssertProblemAsync(await RemoveMemberAsync(family.CoOwner.Client, family.Dog.Id, bobSession.User.Id), HttpStatusCode.Forbidden, "dog.not_primary_owner");
        await AssertProblemAsync(await RemoveMemberAsync(family.CoOwner.Client, family.Dog.Id, family.Primary.Id), HttpStatusCode.Forbidden, "dog.not_primary_owner");

        Assert.Equal(4, (await GetDogAsync(family.Primary.Client, family.Dog.Id)).Members.Count);
    }

    [Fact]
    public async Task Coowner_cannot_delete_dog()
    {
        var family = await FamilyAsync();

        await AssertProblemAsync(await DeleteDogAsync(family.CoOwner.Client, family.Dog.Id), HttpStatusCode.Forbidden, "dog.not_primary_owner");

        Assert.Equal(3, (await GetDogAsync(family.CoOwner.Client, family.Dog.Id)).Members.Count);
    }

    [Fact]
    public async Task Coowner_cannot_hand_over()
    {
        var family = await FamilyAsync();
        var (bob, bobSession) = await SignedInAsync("bob", "Bob");
        await ShareAsync(family.Primary.Client, family.Dog.Id, bob);

        await AssertProblemAsync(await HandOverAsync(family.CoOwner.Client, family.Dog.Id, bobSession.User.Id), HttpStatusCode.Forbidden, "dog.not_primary_owner");
        await AssertProblemAsync(await HandOverAsync(family.CoOwner.Client, family.Dog.Id, family.CoOwner.Id), HttpStatusCode.Forbidden, "dog.not_primary_owner");

        Assert.Equal(family.Primary.Id, Assert.Single((await GetDogAsync(bob, family.Dog.Id)).Members, m => m.IsPrimary).User.Id);
    }

    [Fact]
    public async Task Primary_removes_coowner()
    {
        var family = await FamilyAsync();
        var (organizer, _) = await SignedInAsync("organizer", "Organizer");
        var walk = await CreateWalkAsync(organizer);
        var byCoOwner = Assert.Single(await RegisterOkAsync(family.CoOwner.Client, walk.Id, family.Dog.Id));

        await AssertProblemAsync(await RemoveMemberAsync(family.Primary.Client, family.Dog.Id, family.Primary.Id), HttpStatusCode.Conflict, "dog.cannot_remove_primary");
        Assert.Equal(HttpStatusCode.NoContent, (await RemoveMemberAsync(family.Primary.Client, family.Dog.Id, family.CoOwner.Id)).StatusCode);

        Assert.Equal([family.Primary.Id, family.Carer.Id], (await GetDogAsync(family.Primary.Client, family.Dog.Id)).Members.Select(m => m.User.Id));
        Assert.Empty(await MyDogsAsync(family.CoOwner.Client));

        // Registrations already made are kept (V2 spec §4.9).
        var stored = await WithDbAsync(db => db.Registrations.AsNoTracking().SingleAsync(r => r.Id == byCoOwner.Id, Ct));
        Assert.Equal((RegistrationStatus.Accepted, family.CoOwner.Id), (stored.Status, stored.UserId));
    }

    [Fact]
    public async Task Primary_deletes_dog_and_others_are_told()
    {
        var family = await FamilyAsync();
        var dog = family.Dog;
        await RegisterDeviceAsync(family.Primary.Client, "victor");
        await RegisterDeviceAsync(family.CoOwner.Client, "camille");
        await RegisterDeviceAsync(family.Carer.Client, "thomas");
        var (organizer, _) = await SignedInAsync("organizer", "Organizer");
        var walk = await CreateWalkAsync(organizer);
        var byCoOwner = Assert.Single(await RegisterOkAsync(family.CoOwner.Client, walk.Id, dog.Id));

        // The carer tags the dog in a souvenir (V2 spec §4.9: carers tag too).
        var draft = await PhotoDraftTests.UploadDraftAsync(family.Carer.Client);
        var souvenir = await family.Carer.Client.PostAsJsonAsync("/api/v1/souvenirs", new { photoIds = new[] { draft.Id }, dogIds = new[] { dog.Id } }, Ct);
        Assert.Equal(HttpStatusCode.Created, souvenir.StatusCode);
        await InviteOkAsync(family.Primary.Client, dog.Id, "Carer");
        var before = (await SentPushesAsync()).Count;

        Assert.Equal(HttpStatusCode.NoContent, (await DeleteDogAsync(family.Primary.Client, dog.Id)).StatusCode);

        var pushes = (await SentPushesAsync()).Skip(before).ToList();
        Assert.Equal([family.CoOwner.Id, family.Carer.Id], pushes.Select(p => p.UserId).Order());
        Assert.All(pushes, p =>
        {
            Assert.Equal("dog_deleted", p.Data["type"]);
            Assert.Equal("Chien supprimé", p.Title);
            Assert.Equal($"victor a supprimé la fiche de {dog.Name}.", p.Body);
            Assert.False(p.Data.ContainsKey("url"));
        });
        var (registration, tags, souvenirs, invitations, links) = await WithDbAsync(async db => (
            await db.Registrations.AsNoTracking().SingleAsync(r => r.Id == byCoOwner.Id, Ct),
            await db.SouvenirDogs.CountAsync(Ct),
            await db.Souvenirs.CountAsync(Ct),
            await db.DogInvitations.CountAsync(Ct),
            await db.DogMembers.CountAsync(m => m.DogId == dog.Id, Ct)));
        Assert.Equal(RegistrationStatus.Cancelled, registration.Status);
        Assert.Equal((0, 1, 0, 0), (tags, souvenirs, invitations, links));
        Assert.Empty(await MyDogsAsync(family.Carer.Client));
    }

    [Fact]
    public async Task Hand_over_swaps_roles()
    {
        var family = await FamilyAsync();
        var dogId = family.Dog.Id;
        await RegisterDeviceAsync(family.CoOwner.Client, "camille");
        var (stranger, strangerSession) = await SignedInAsync("stranger", "Stranger");

        await AssertProblemAsync(await HandOverAsync(family.Primary.Client, dogId, family.Carer.Id), HttpStatusCode.Conflict, "dog.target_not_owner");
        await AssertProblemAsync(await HandOverAsync(family.Primary.Client, dogId, strangerSession.User.Id), HttpStatusCode.Conflict, "dog.target_not_owner");
        await AssertProblemAsync(await HandOverAsync(family.Primary.Client, dogId, family.Primary.Id), HttpStatusCode.Conflict, "dog.target_not_owner");
        Assert.Empty(await SentPushesAsync());

        var response = await HandOverAsync(family.Primary.Client, dogId, family.CoOwner.Id);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var dog = (await response.Content.ReadFromJsonAsync<DogResponse>(Json, Ct))!;
        Assert.Equal(DogMyRole.CoOwner, dog.MyRole);
        Assert.Equal(
            [(family.Primary.Id, DogMemberRole.Owner, false), (family.CoOwner.Id, DogMemberRole.Owner, true), (family.Carer.Id, DogMemberRole.Carer, false)],
            dog.Members.Select(m => (m.User.Id, m.Role, m.IsPrimary)));
        Assert.Equal(DogMyRole.PrimaryOwner, (await GetDogAsync(family.CoOwner.Client, dogId)).MyRole);
        var push = Assert.Single(await SentPushesAsync());
        Assert.Equal((family.CoOwner.Id, "dog_primary_changed"), (push.UserId, push.Data["type"]));
        Assert.Equal($"Tu es propriétaire de {family.Dog.Name}", push.Title);
        Assert.Equal($"Tu es maintenant le propriétaire principal de {family.Dog.Name}.", push.Body);
        Assert.Equal($"uzu://dogs/{dogId}", push.Data["url"]);

        // The former primary owner is now a co-owner: the reserved actions are no longer theirs.
        await AssertProblemAsync(await DeleteDogAsync(family.Primary.Client, dogId), HttpStatusCode.Forbidden, "dog.not_primary_owner");
        Assert.Equal(1, await PrimaryCountAsync(dogId));
    }

    [Fact]
    public async Task Primary_leaving_passes_role_on()
    {
        var family = await FamilyAsync();
        var dogId = family.Dog.Id;
        var (bob, bobSession) = await SignedInAsync("bob", "Bob");
        await ShareAsync(family.Primary.Client, dogId, bob);
        await RegisterDeviceAsync(family.CoOwner.Client, "camille");
        await RegisterDeviceAsync(bob, "bob");

        Assert.Equal(HttpStatusCode.NoContent, (await LeaveAsync(family.Primary.Client, dogId)).StatusCode);

        // The oldest co-owner takes the role and is told; the newer one stays a co-owner.
        var dog = await GetDogAsync(bob, dogId);
        Assert.Equal(
            [(family.CoOwner.Id, true), (family.Carer.Id, false), (bobSession.User.Id, false)],
            dog.Members.Select(m => (m.User.Id, m.IsPrimary)));
        var push = Assert.Single(await SentPushesAsync());
        Assert.Equal((family.CoOwner.Id, "dog_primary_changed", $"uzu://dogs/{dogId}"), (push.UserId, push.Data["type"], push.Data["url"]));

        // The new primary owner leaves too: Bob takes over. Then Bob is the only owner: he cannot leave, even with a carer.
        Assert.Equal(HttpStatusCode.NoContent, (await LeaveAsync(family.CoOwner.Client, dogId)).StatusCode);
        Assert.Equal(DogMyRole.PrimaryOwner, (await GetDogAsync(bob, dogId)).MyRole);
        await AssertProblemAsync(await LeaveAsync(bob, dogId), HttpStatusCode.Conflict, "dog.last_owner");
        Assert.Equal(2, (await GetDogAsync(bob, dogId)).Members.Count);
    }

    [Fact]
    public async Task Account_deletion_passes_role_or_deletes_dog()
    {
        var family = await FamilyAsync();
        var shared = family.Dog;
        var (bob, bobSession) = await SignedInAsync("bob", "Bob");
        await ShareAsync(family.Primary.Client, shared.Id, bob);

        // A dog of Victor's looked after by Thomas only, and a dog of Camille's that Victor co-owns.
        var alone = await CreateDogOfSizeAsync(family.Primary.Client, "Seul", "Small");
        await AddCarerAsync(family.Primary.Client, alone.Id, family.Carer.Client);
        var camilles = await CreateDogOfSizeAsync(family.CoOwner.Client, "Pistache", "Small");
        await ShareAsync(family.CoOwner.Client, camilles.Id, family.Primary.Client);
        await RegisterDeviceAsync(family.CoOwner.Client, "camille");
        await RegisterDeviceAsync(family.Carer.Client, "thomas");
        await RegisterDeviceAsync(bob, "bob");

        Assert.Equal(HttpStatusCode.NoContent, (await family.Primary.Client.DeleteAsync("/api/v1/me", Ct)).StatusCode);

        // The shared dog passes to its oldest co-owner, who is told.
        Assert.Equal(
            [(family.CoOwner.Id, true), (family.Carer.Id, false), (bobSession.User.Id, false)],
            (await GetDogAsync(bob, shared.Id)).Members.Select(m => (m.User.Id, m.IsPrimary)));

        // The dog without co-owner is deleted with its carer link; its carer is told.
        Assert.Equal(HttpStatusCode.NotFound, (await family.Carer.Client.GetAsync($"/api/v1/dogs/{alone.Id}", Ct)).StatusCode);
        Assert.Equal([shared.Id], (await MyDogsAsync(family.Carer.Client)).Select(d => d.Id));

        // Victor's co-owner link goes; Camille's dog stays hers.
        Assert.Equal([(family.CoOwner.Id, true)], (await GetDogAsync(bob, camilles.Id)).Members.Select(m => (m.User.Id, m.IsPrimary)));

        var pushes = await SentPushesAsync();
        Assert.Equal(2, pushes.Count);
        var primaryChanged = Assert.Single(pushes, p => p.Data["type"] == "dog_primary_changed");
        Assert.Equal((family.CoOwner.Id, $"uzu://dogs/{shared.Id}"), (primaryChanged.UserId, primaryChanged.Data["url"]));
        var deleted = Assert.Single(pushes, p => p.Data["type"] == "dog_deleted");
        Assert.Equal((family.Carer.Id, "Quelqu'un a supprimé la fiche de Seul."), (deleted.UserId, deleted.Body));
    }

    [Fact]
    public async Task Suspended_primary_keeps_role()
    {
        var family = await FamilyAsync();
        var dogId = family.Dog.Id;
        var (bob, bobSession) = await SignedInAsync("bob", "Bob");
        await ShareAsync(family.Primary.Client, dogId, bob);
        var (admin, _) = await AdminAsync();

        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsync($"/api/v1/admin/users/{family.Primary.Id}/suspend", null, Ct)).StatusCode);

        // Nothing is handed over.
        var dog = await GetDogAsync(family.CoOwner.Client, dogId);
        Assert.Equal(family.Primary.Id, Assert.Single(dog.Members, m => m.IsPrimary).User.Id);
        Assert.Equal(DogMyRole.PrimaryOwner, (await GetDogAsync(family.Primary.Client, dogId)).MyRole);

        // The actions reserved to the primary owner are frozen during the suspension.
        var primary = family.Primary.Client;
        await AssertProblemAsync(await DeleteDogAsync(primary, dogId), HttpStatusCode.Forbidden, "account.suspended");
        await AssertProblemAsync(await InviteAsync(primary, dogId, "Owner"), HttpStatusCode.Forbidden, "account.suspended");
        await AssertProblemAsync(await RemoveMemberAsync(primary, dogId, bobSession.User.Id), HttpStatusCode.Forbidden, "account.suspended");
        await AssertProblemAsync(await HandOverAsync(primary, dogId, family.CoOwner.Id), HttpStatusCode.Forbidden, "account.suspended");
        await AssertProblemAsync(await LeaveAsync(primary, dogId), HttpStatusCode.Forbidden, "account.suspended");

        // Nobody else takes them meanwhile; the co-owners keep their own rights.
        var coOwner = family.CoOwner.Client;
        await AssertProblemAsync(await DeleteDogAsync(coOwner, dogId), HttpStatusCode.Forbidden, "dog.not_primary_owner");
        await AssertProblemAsync(await InviteAsync(coOwner, dogId, "Owner"), HttpStatusCode.Forbidden, "dog.not_primary_owner");
        Assert.Equal(HttpStatusCode.OK, (await coOwner.PatchAsJsonAsync($"/api/v1/dogs/{dogId}", new { favoriteTreat = "Fromage" }, Ct)).StatusCode);
        await InviteOkAsync(coOwner, dogId, "Carer");
        Assert.Equal(HttpStatusCode.NoContent, (await RemoveMemberAsync(coOwner, dogId, family.Carer.Id)).StatusCode);
        var (organizer, _) = await SignedInAsync("organizer", "Organizer");
        var walk = await CreateWalkAsync(organizer);
        await RegisterOkAsync(coOwner, walk.Id, dogId);
        Assert.Equal(1, await PrimaryCountAsync(dogId));
    }

    [Fact]
    public async Task Concurrent_operations_keep_one_primary()
    {
        for (var round = 0; round < 4; round++)
        {
            // Two hand-overs to different co-owners; the primary leaving while a co-owner leaves; a removal and a
            // hand-over of the same co-owner.
            var family = await FamilyAsync($"r{round}");
            var (bob, bobSession) = await SignedInAsync($"r{round}bob", "Bob");
            await ShareAsync(family.Primary.Client, family.Dog.Id, bob);
            var bobId = bobSession.User.Id;

            var scenarios = new Func<Task<HttpResponseMessage>>[][]
            {
                [() => HandOverAsync(family.Primary.Client, family.Dog.Id, family.CoOwner.Id), () => HandOverAsync(family.Primary.Client, family.Dog.Id, bobId)],
                [() => LeaveAsync(family.Primary.Client, family.Dog.Id), () => LeaveAsync(family.CoOwner.Client, family.Dog.Id)],
                [() => RemoveMemberAsync(family.Primary.Client, family.Dog.Id, bobId), () => HandOverAsync(family.Primary.Client, family.Dog.Id, bobId)],
            };
            var scenario = scenarios[round % scenarios.Length];

            using var start = new SemaphoreSlim(0);
            var requests = scenario.Select(send => Task.Run(async () => { await start.WaitAsync(Ct); return await send(); }, Ct)).ToList();
            start.Release(requests.Count);
            var responses = await Task.WhenAll(requests);

            Assert.All(responses, r => Assert.True((int)r.StatusCode < 500, r.StatusCode.ToString()));
            var (primaries, owners) = await WithDbAsync(async db => (
                await db.DogMembers.CountAsync(m => m.DogId == family.Dog.Id && m.IsPrimary && m.Role == DogMemberRole.Owner, Ct),
                await db.DogMembers.CountAsync(m => m.DogId == family.Dog.Id && m.Role == DogMemberRole.Owner, Ct)));
            Assert.Equal(1, primaries);
            Assert.True(owners >= 1);
            Assert.Contains(responses, r => r.IsSuccessStatusCode);
        }
    }

    [Fact]
    public async Task Dog_notifications_are_always_sent()
    {
        var (victor, victorId, camille, camilleId, dog) = await CoupleAsync();
        await RegisterDeviceAsync(victor, "victor");
        await RegisterDeviceAsync(camille, "camille");
        Assert.Equal(HttpStatusCode.OK, (await victor.PutAsJsonAsync("/api/v1/me/notification-preferences", AllOff, Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await camille.PutAsJsonAsync("/api/v1/me/notification-preferences", AllOff, Ct)).StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await HandOverAsync(victor, dog.Id, camilleId)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await DeleteDogAsync(camille, dog.Id)).StatusCode);

        Assert.Equal(
            [(camilleId, "dog_primary_changed"), (victorId, "dog_deleted")],
            (await SentPushesAsync()).Select(p => (p.UserId, p.Data["type"])));
    }
}
