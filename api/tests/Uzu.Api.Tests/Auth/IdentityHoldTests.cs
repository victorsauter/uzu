using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using Uzu.Api.Features.Auth;
using Uzu.Api.Features.Users;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Time.Testing;

namespace Uzu.Api.Tests.Auth;

/// <summary>
/// ADR 0075, V2 spec §4.16: a suspension or a block survives the deletion of the account, through a keyed hash of its sign-in
/// identity kept for a limited time; every other deleted account leaves nothing and starts afresh.
/// </summary>
public sealed class IdentityHoldTests(ApiFixture fixture) : ApiTestBase(fixture)
{
    private async Task SuspendAsync(Guid userId)
    {
        var (admin, _) = await AdminAsync();
        var response = await admin.PostAsync($"/api/v1/admin/users/{userId}/suspend", null, Ct);
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
    }

    private static async Task BlockAsync(HttpClient client, Guid userId)
    {
        var response = await client.PostAsJsonAsync("/api/v1/blocks", new { userId }, Ct);
        Assert.True(response.StatusCode == HttpStatusCode.OK, await response.Content.ReadAsStringAsync(Ct));
    }

    private static async Task DeleteMeAsync(HttpClient client)
    {
        var response = await client.DeleteAsync("/api/v1/me", Ct);
        Assert.True(response.StatusCode == HttpStatusCode.NoContent, await response.Content.ReadAsStringAsync(Ct));
    }

    private Task<HttpResponseMessage> TrySignInDevAsync(string subject) =>
        CreateClient().PostAsJsonAsync("/api/v1/auth/dev", new { subject, displayName = subject }, Ct);

    private Task<List<IdentityHold>> HoldsAsync() => WithDbAsync(db => db.IdentityHolds.AsNoTracking().ToListAsync(Ct));

    private Task<List<Guid>> BlockersOfAsync(Guid userId) =>
        WithDbAsync(db => db.Blocks.Where(b => b.BlockedId == userId).Select(b => b.BlockerId).ToListAsync(Ct));

    /// <summary>Moves every hold as if its retention had just ended.</summary>
    private Task ExpireHoldsAsync() =>
        WithDbAsync(db => db.IdentityHolds.ExecuteUpdateAsync(s => s.SetProperty(h => h.ExpiresAt, DateTimeOffset.UtcNow.AddSeconds(-1)), Ct));

    private static async Task AssertHiddenAsync(HttpClient viewer, Guid userId) =>
        await AssertProblemAsync(await viewer.GetAsync($"/api/v1/users/{userId}", Ct), HttpStatusCode.NotFound, "user.not_found");

    [Theory]
    [InlineData("apple")]
    [InlineData("google")]
    [InlineData("dev")]
    public async Task A_suspended_person_who_deletes_their_account_cannot_sign_in_again(string provider)
    {
        object body = provider switch
        {
            "apple" => new { identityToken = FakeIdentityTokenValidator.Token("mallory", "mallory@example.org") },
            "google" => new { idToken = FakeIdentityTokenValidator.Token("mallory", "mallory@example.org", "Mallory") },
            _ => new { subject = "mallory", displayName = "Mallory" },
        };
        var signIn = await CreateClient().PostAsJsonAsync($"/api/v1/auth/{provider}", body, Ct);
        var session = (await signIn.Content.ReadFromJsonAsync<SessionResponse>(Json, Ct))!;
        await SuspendAsync(session.User.Id);
        await DeleteMeAsync(CreateClient(session.AccessToken));

        // Refused as a suspended account is, every time, and no account is created.
        for (var attempt = 0; attempt < 2; attempt++)
        {
            await AssertProblemAsync(
                await CreateClient().PostAsJsonAsync($"/api/v1/auth/{provider}", body, Ct), HttpStatusCode.Forbidden, "account.suspended");
        }

        Assert.False(await WithDbAsync(db => db.Users.AnyAsync(u => u.ProviderSubject == "mallory", Ct)));

        // The same subject at another provider is another identity, as everywhere else.
        var other = provider == "google"
            ? await CreateClient().PostAsJsonAsync("/api/v1/auth/apple", new { identityToken = FakeIdentityTokenValidator.Token("mallory") }, Ct)
            : await CreateClient().PostAsJsonAsync("/api/v1/auth/google", new { idToken = FakeIdentityTokenValidator.Token("mallory") }, Ct);
        Assert.Equal(HttpStatusCode.OK, other.StatusCode);
    }

    [Fact]
    public async Task A_blocked_person_who_deletes_their_account_is_hidden_again_from_everyone_who_had_blocked_them()
    {
        var (alice, aliceSession) = await SignedInAsync("alice", "Alice");
        var (bob, bobSession) = await SignedInAsync("bob", "Bob");
        var (carol, _) = await SignedInAsync("carol", "Carol");
        var (mallory, mallorySession) = await SignedInAsync("mallory", "Mallory");
        await BlockAsync(alice, mallorySession.User.Id);
        await BlockAsync(bob, mallorySession.User.Id);
        await DeleteMeAsync(mallory);
        Assert.Equal(2, (await HoldsAsync()).Count);

        var (newMallory, newSession) = await SignedInAsync("mallory", "Someone else");

        // From the first request, both ways; Carol, who had blocked nobody, sees the new account.
        Assert.NotEqual(mallorySession.User.Id, newSession.User.Id);
        await AssertHiddenAsync(newMallory, aliceSession.User.Id);
        await AssertHiddenAsync(newMallory, bobSession.User.Id);
        await AssertHiddenAsync(alice, newSession.User.Id);
        await AssertHiddenAsync(bob, newSession.User.Id);
        Assert.Equal(HttpStatusCode.OK, (await carol.GetAsync($"/api/v1/users/{newSession.User.Id}", Ct)).StatusCode);

        // Consumed: nothing is held while the account exists. The block is an ordinary one, which its author can lift.
        Assert.Empty(await HoldsAsync());
        Assert.Equal(HttpStatusCode.NoContent, (await alice.DeleteAsync($"/api/v1/blocks/{newSession.User.Id}", Ct)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await newMallory.GetAsync($"/api/v1/users/{aliceSession.User.Id}", Ct)).StatusCode);
    }

    [Fact]
    public async Task Deleting_the_new_account_too_changes_nothing_for_the_person_who_blocked()
    {
        var (_, aliceId) = await BlockedAndDeletedAsync();
        var (mallory, _) = await SignedInAsync("mallory", "Mallory");
        await DeleteMeAsync(mallory);
        Assert.Equal(aliceId, Assert.Single(await HoldsAsync()).BlockerId);

        var (_, third) = await SignedInAsync("mallory", "Mallory");

        Assert.Equal([aliceId], await BlockersOfAsync(third.User.Id));
    }

    [Fact]
    public async Task A_block_lifted_before_the_deletion_is_not_held()
    {
        var (alice, _) = await SignedInAsync("alice", "Alice");
        var (mallory, session) = await SignedInAsync("mallory", "Mallory");
        await BlockAsync(alice, session.User.Id);
        await alice.DeleteAsync($"/api/v1/blocks/{session.User.Id}", Ct);

        await DeleteMeAsync(mallory);

        Assert.Empty(await HoldsAsync());
    }

    [Fact]
    public async Task A_person_who_blocked_and_then_deleted_their_account_leaves_no_hold()
    {
        var (alice, _) = await BlockedAndDeletedAsync();
        var (bob, bobSession) = await SignedInAsync("bob", "Bob");
        await WithDbAsync(db =>
        {
            var hash = db.IdentityHolds.Select(h => h.IdentityHash).Single();
            db.IdentityHolds.Add(new IdentityHold
            {
                Kind = IdentityHoldKind.Block, IdentityHash = hash, BlockerId = bobSession.User.Id, ExpiresAt = DateTimeOffset.UtcNow.AddDays(1),
            });
            return db.SaveChangesAsync(Ct);
        });

        await DeleteMeAsync(alice);

        Assert.Equal(bobSession.User.Id, Assert.Single(await HoldsAsync()).BlockerId);
        var (_, session) = await SignedInAsync("mallory", "Mallory");
        Assert.Equal([bobSession.User.Id], await BlockersOfAsync(session.User.Id));
        await AssertHiddenAsync(bob, session.User.Id);
    }

    [Fact]
    public async Task A_person_both_suspended_and_blocked_stays_out_and_the_block_waits_for_them()
    {
        var (alice, aliceSession) = await SignedInAsync("alice", "Alice");
        var (mallory, session) = await SignedInAsync("mallory", "Mallory");
        await BlockAsync(alice, session.User.Id);
        await SuspendAsync(session.User.Id);
        await DeleteMeAsync(mallory);
        Assert.Equivalent(new[] { IdentityHoldKind.Suspension, IdentityHoldKind.Block }, (await HoldsAsync()).Select(h => h.Kind));

        await AssertProblemAsync(await TrySignInDevAsync("mallory"), HttpStatusCode.Forbidden, "account.suspended");

        // A refusal consumes nothing: the block still applies once the suspension no longer does.
        Assert.Equal(2, (await HoldsAsync()).Count);
        await WithDbAsync(db => db.IdentityHolds.Where(h => h.Kind == IdentityHoldKind.Suspension)
            .ExecuteUpdateAsync(s => s.SetProperty(h => h.ExpiresAt, DateTimeOffset.UtcNow.AddSeconds(-1)), Ct));
        var (_, again) = await SignedInAsync("mallory", "Mallory");
        Assert.Equal([aliceSession.User.Id], await BlockersOfAsync(again.User.Id));
    }

    [Fact]
    public async Task An_ordinary_deleted_account_leaves_nothing_and_starts_afresh()
    {
        // Blocking someone, or having been suspended and reinstated, is not being blocked or suspended.
        var (alice, aliceSession) = await SignedInAsync("alice", "Alice");
        var (_, bobSession) = await SignedInAsync("bob", "Bob");
        await BlockAsync(alice, bobSession.User.Id);
        await SuspendAsync(aliceSession.User.Id);
        var (admin, _) = await AdminAsync();
        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsync($"/api/v1/admin/users/{aliceSession.User.Id}/unsuspend", null, Ct)).StatusCode);

        await DeleteMeAsync(alice);

        Assert.Empty(await HoldsAsync());
        var (again, session) = await SignedInAsync("alice", "Alice");
        Assert.NotEqual(aliceSession.User.Id, session.User.Id);
        Assert.Empty(await BlockersOfAsync(session.User.Id));
        Assert.Equal(HttpStatusCode.OK, (await again.GetAsync($"/api/v1/users/{bobSession.User.Id}", Ct)).StatusCode);
    }

    [Fact]
    public async Task What_is_stored_holds_no_personal_data_and_expires_after_the_retention()
    {
        var token = FakeIdentityTokenValidator.Token("mallory-subject", "mallory@example.org", "Mallory Martin");
        var signIn = await CreateClient().PostAsJsonAsync("/api/v1/auth/google", new { idToken = token }, Ct);
        var session = (await signIn.Content.ReadFromJsonAsync<SessionResponse>(Json, Ct))!;
        var (alice, aliceSession) = await SignedInAsync("alice", "Alice");
        await BlockAsync(alice, session.User.Id);
        await SuspendAsync(session.User.Id);
        var before = DateTimeOffset.UtcNow;

        await DeleteMeAsync(CreateClient(session.AccessToken));

        var rows = await WithDbAsync(db => db.Database.SqlQuery<string>($"SELECT row_to_json(h)::text AS \"Value\" FROM identity_holds h").ToListAsync(Ct));
        Assert.Equal(2, rows.Count);
        foreach (var row in rows)
        {
            Assert.Equal(
                ["blocker_id", "expires_at", "id", "identity_hash", "kind"],
                JsonDocument.Parse(row).RootElement.EnumerateObject().Select(p => p.Name).Order(StringComparer.Ordinal));
            foreach (var personal in new[] { "mallory", "example.org", "Martin", "Google", session.User.Id.ToString() })
            {
                Assert.DoesNotContain(personal, row, StringComparison.OrdinalIgnoreCase);
            }
        }

        var holds = await HoldsAsync();
        Assert.All(holds, h => Assert.Equal(IdentityHolds.Hash(UzuApiFactory.IdentityHoldKey, IdentityProvider.Google, "mallory-subject"), h.IdentityHash));
        Assert.All(holds, h => Assert.InRange(h.ExpiresAt, before.AddDays(365).AddSeconds(-1), DateTimeOffset.UtcNow.AddDays(365)));
        Assert.Null(holds.Single(h => h.Kind == IdentityHoldKind.Suspension).BlockerId);
        Assert.Equal(aliceSession.User.Id, holds.Single(h => h.Kind == IdentityHoldKind.Block).BlockerId);
    }

    [Fact]
    public async Task An_expired_hold_no_longer_applies_even_before_the_purge()
    {
        await BlockedAndDeletedAsync();
        var (mallory, session) = await SignedInAsync("suspended", "Suspended");
        await SuspendAsync(session.User.Id);
        await DeleteMeAsync(mallory);
        await ExpireHoldsAsync();

        var (_, blocked) = await SignedInAsync("mallory", "Mallory");

        Assert.Empty(await BlockersOfAsync(blocked.User.Id));
        Assert.Equal(HttpStatusCode.OK, (await TrySignInDevAsync("suspended")).StatusCode);
    }

    [Fact]
    public async Task The_purge_deletes_only_the_expired_holds()
    {
        var now = DateTimeOffset.UtcNow;
        await WithDbAsync(async db =>
        {
            // More than one batch, to go through the loop.
            db.IdentityHolds.AddRange(Enumerable.Range(0, IdentityHoldPurgeJob.BatchSize + 5).Select(i => Hold($"{i:x64}", now.AddDays(-1))));
            db.IdentityHolds.Add(Hold(new string('a', 64), now.AddMinutes(1)));
            await db.SaveChangesAsync(Ct);
        });

        Assert.Equal(IdentityHoldPurgeJob.BatchSize + 5, await RunPurgeAsync(now));
        Assert.Equal(new string('a', 64), Assert.Single(await HoldsAsync()).IdentityHash);

        // Gone at its expiry instant, the one from which it no longer applies.
        Assert.Equal(1, await RunPurgeAsync(now.AddMinutes(1).AddSeconds(1)));
        Assert.Empty(await HoldsAsync());

        static IdentityHold Hold(string hash, DateTimeOffset expiresAt) =>
            new() { Kind = IdentityHoldKind.Suspension, IdentityHash = hash, ExpiresAt = expiresAt };
    }

    [Fact]
    public async Task Two_first_sign_ins_at_once_restore_each_block_once()
    {
        var (_, aliceId) = await BlockedAndDeletedAsync();

        var responses = await Task.WhenAll(Enumerable.Range(0, 4).Select(_ => TrySignInDevAsync("mallory")));

        Assert.All(responses, r => Assert.Equal(HttpStatusCode.OK, r.StatusCode));
        var userId = await WithDbAsync(db => db.Users.Where(u => u.ProviderSubject == "mallory").Select(u => u.Id).SingleAsync(Ct));
        Assert.Equal([aliceId], await BlockersOfAsync(userId));
        Assert.Empty(await HoldsAsync());
    }

    [Fact]
    public async Task Two_people_who_blocked_each_other_can_delete_their_accounts_at_the_same_time()
    {
        for (var round = 0; round < 5; round++)
        {
            var (alice, aliceSession) = await SignedInAsync($"alice{round}", "Alice");
            var (mallory, mallorySession) = await SignedInAsync($"mallory{round}", "Mallory");
            await BlockAsync(alice, mallorySession.User.Id);
            await BlockAsync(mallory, aliceSession.User.Id);

            await Task.WhenAll(DeleteMeAsync(alice), DeleteMeAsync(mallory));
        }

        // Whoever goes last takes with them the hold kept for them; theirs has no blocker left to refer to.
        Assert.Empty(await HoldsAsync());
    }

    [Theory]
    [InlineData("Development")]
    [InlineData("Testing")]
    [InlineData("Demo")]
    public async Task Without_a_key_the_api_starts_and_a_deleted_account_starts_afresh(string environment)
    {
        await using var host = new UzuApiFactory(
            Fixture.ConnectionString, new Dictionary<string, string?> { ["Auth:IdentityHold:Key"] = "" }, environment);
        var (alice, _) = await SignedInAsync("alice", "Alice");
        var (_, session) = await SignedInAsync("mallory", "Mallory");
        await BlockAsync(alice, session.User.Id);
        await SuspendAsync(session.User.Id);
        var client = host.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", session.AccessToken);

        await DeleteMeAsync(client);

        Assert.Empty(await HoldsAsync());
        var again = await host.CreateClient().PostAsJsonAsync("/api/v1/auth/dev", new { subject = "mallory", displayName = "Mallory" }, Ct);
        Assert.Equal(HttpStatusCode.OK, again.StatusCode);
        Assert.Equal(0, await WithDbAsync(db => db.Blocks.CountAsync(Ct)));
    }

    /// <summary>Alice blocks Mallory (dev subject <c>mallory</c>), who then deletes their account: one block is held.</summary>
    private async Task<(HttpClient Alice, Guid AliceId)> BlockedAndDeletedAsync()
    {
        var (alice, aliceSession) = await SignedInAsync("alice", "Alice");
        var (mallory, session) = await SignedInAsync("mallory", "Mallory");
        await BlockAsync(alice, session.User.Id);
        await DeleteMeAsync(mallory);
        return (alice, aliceSession.User.Id);
    }

    private async Task<int> RunPurgeAsync(DateTimeOffset now)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var job = ActivatorUtilities.CreateInstance<IdentityHoldPurgeJob>(scope.ServiceProvider, new FakeTimeProvider(now));
        return await job.RunAsync(Ct);
    }
}
