using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.RegularExpressions;
using Uzu.Api.Features.Auth;
using Uzu.Api.Features.Users;
using Uzu.Api.Infrastructure.Auth;
using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Hybrid;
using Microsoft.Extensions.DependencyInjection;

namespace Uzu.Api.Tests.Common;

/// <summary>
/// The account check of every authenticated request reads the status from a 60-second memory cache. It costs no database
/// command once warm, and every suspension, reinstatement or deletion removes the entry at once. Commands are counted with
/// the request timing (<c>Server-Timing</c>), on a request that matches no endpoint: the only commands it executes are the
/// ones of the account check.
/// </summary>
public sealed partial class AccountStatusCacheTests(ApiFixture fixture) : ApiTestBase(fixture)
{
    // Not an endpoint: the request goes through authentication and the account check, then answers 404.
    private const string NoEndpoint = "/api/v1/no-such-route";

    [GeneratedRegex("""desc="(?<queries>\d+) queries"$""")]
    private static partial Regex QueriesFormat();

    private async Task<(UzuApiFactory Host, HttpClient Client, Guid UserId)> UserAsync(string subject, UzuApiFactory? host = null)
    {
        host ??= new UzuApiFactory(
            Fixture.ConnectionString,
            new Dictionary<string, string?> { ["Diagnostics:RequestTiming:Enabled"] = "true" });
        var response = await host.CreateClient().PostAsJsonAsync("/api/v1/auth/dev", new { subject, displayName = subject }, Ct);
        var session = (await response.Content.ReadFromJsonAsync<SessionResponse>(Json, Ct))!;
        var client = host.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", session.AccessToken);
        return (host, client, session.User.Id);
    }

    private static int Commands(HttpResponseMessage response) =>
        int.Parse(
            QueriesFormat().Match(Assert.Single(response.Headers.GetValues("Server-Timing"))).Groups["queries"].Value,
            CultureInfo.InvariantCulture);

    private static async Task<int> AccountCommandsAsync(HttpClient client, HttpStatusCode expected = HttpStatusCode.NotFound)
    {
        var response = await client.GetAsync(NoEndpoint, Ct);
        Assert.Equal(expected, response.StatusCode);
        return Commands(response);
    }

    private static async Task<HttpClient> AdminClientAsync(UzuApiFactory host)
    {
        var response = await host.CreateClient().PostAsJsonAsync(
            "/api/v1/auth/dev", new { subject = "admin", displayName = "Admin", email = UzuApiFactory.AdminEmail }, Ct);
        var session = (await response.Content.ReadFromJsonAsync<SessionResponse>(Json, Ct))!;
        var client = host.CreateClient();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", session.AccessToken);
        return client;
    }

    private Task<DateOnly?> LastActiveOnAsync(Guid userId) =>
        WithDbAsync(db => db.Users.Where(u => u.Id == userId).Select(u => u.LastActiveOn).SingleAsync(Ct));

    private Task<string> RowVersionAsync(Guid userId) =>
        WithDbAsync(db => db.Database.SqlQuery<string>($"SELECT xmin::text AS \"Value\" FROM users WHERE id = {userId}").SingleAsync(Ct));

    private static Task<HttpResponseMessage> WriteAsync(HttpClient client) =>
        client.PatchAsJsonAsync("/api/v1/me", new { bio = "Hello" }, Ct);

    [Fact]
    public async Task Once_warm_the_account_check_executes_no_database_command()
    {
        var (host, client, _) = await UserAsync("alice");
        await using var disposable = host;

        // The first request reads the account and writes the day of last activity.
        Assert.Equal(2, await AccountCommandsAsync(client));
        Assert.Equal(0, await AccountCommandsAsync(client));
        Assert.Equal(0, await AccountCommandsAsync(client));

        // A real endpoint costs only its own commands: the same ones on every call.
        var first = Commands(await client.GetAsync("/api/v1/me", Ct));
        var second = Commands(await client.GetAsync("/api/v1/me", Ct));
        Assert.Equal(first, second);
    }

    [Fact]
    public async Task A_suspension_refuses_the_very_next_write_despite_a_warm_cache_and_the_reinstatement_lifts_it()
    {
        var (host, alice, aliceId) = await UserAsync("alice");
        await using var disposable = host;
        var admin = await AdminClientAsync(host);
        Assert.Equal(HttpStatusCode.OK, (await WriteAsync(alice)).StatusCode);
        Assert.Equal(0, await AccountCommandsAsync(alice));

        var suspend = await admin.PostAsync($"/api/v1/admin/users/{aliceId}/suspend", null, Ct);
        Assert.Equal(HttpStatusCode.OK, suspend.StatusCode);

        await AssertProblemAsync(await WriteAsync(alice), HttpStatusCode.Forbidden, "account.suspended");
        // Reads stay possible.
        Assert.Equal(HttpStatusCode.OK, (await alice.GetAsync("/api/v1/me", Ct)).StatusCode);

        var unsuspend = await admin.PostAsync($"/api/v1/admin/users/{aliceId}/unsuspend", null, Ct);
        Assert.Equal(HttpStatusCode.OK, unsuspend.StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await WriteAsync(alice)).StatusCode);
    }

    [Fact]
    public async Task Deleting_the_account_refuses_the_very_next_request_despite_a_warm_cache()
    {
        var (host, alice, _) = await UserAsync("alice");
        await using var disposable = host;
        Assert.Equal(HttpStatusCode.OK, (await alice.GetAsync("/api/v1/me", Ct)).StatusCode);
        Assert.Equal(0, await AccountCommandsAsync(alice));

        Assert.Equal(HttpStatusCode.NoContent, (await alice.DeleteAsync("/api/v1/me", Ct)).StatusCode);

        await AssertProblemAsync(await alice.GetAsync("/api/v1/me", Ct), HttpStatusCode.Unauthorized, "auth.invalid_token");
        await AssertProblemAsync(await alice.GetAsync(NoEndpoint, Ct), HttpStatusCode.Unauthorized, "auth.invalid_token");
    }

    [Fact]
    public async Task A_suspended_account_can_still_delete_itself_through_a_warm_cache()
    {
        var (host, alice, aliceId) = await UserAsync("alice");
        await using var disposable = host;
        var admin = await AdminClientAsync(host);
        Assert.Equal(2, await AccountCommandsAsync(alice));
        await admin.PostAsync($"/api/v1/admin/users/{aliceId}/suspend", null, Ct);

        Assert.Equal(HttpStatusCode.NoContent, (await alice.DeleteAsync("/api/v1/me", Ct)).StatusCode);

        await AssertProblemAsync(await alice.GetAsync("/api/v1/me", Ct), HttpStatusCode.Unauthorized, "auth.invalid_token");
    }

    [Fact]
    public async Task A_deleted_account_is_not_remembered_as_missing()
    {
        // Demo accounts are removed and generated again, and a token may outlive its account for a moment: what is missing
        // is read again each time, so it can come back without waiting for the end of a lifetime.
        var (host, alice, aliceId) = await UserAsync("alice");
        await using var disposable = host;
        await alice.DeleteAsync("/api/v1/me", Ct);
        Assert.Equal(1, await AccountCommandsAsync(alice, HttpStatusCode.Unauthorized));
        Assert.Equal(1, await AccountCommandsAsync(alice, HttpStatusCode.Unauthorized));
        Assert.Equal(0, await WithDbAsync(db => db.Users.Where(u => u.Id == aliceId).CountAsync(Ct)));
    }

    [Fact]
    public async Task The_day_of_last_activity_is_written_once_and_not_again_when_the_entry_is_read_again()
    {
        var (host, alice, aliceId) = await UserAsync("alice");
        await using var disposable = host;
        Assert.Null(await LastActiveOnAsync(aliceId));

        Assert.Equal(2, await AccountCommandsAsync(alice));
        Assert.Equal(UserActivity.Today(TimeProvider.System), await LastActiveOnAsync(aliceId));
        var version = await RowVersionAsync(aliceId);

        // Entry gone (expired, or the instance restarted): one read, no write, the day is already there.
        await ForgetAccountsOnAsync(host);
        Assert.Equal(1, await AccountCommandsAsync(alice));
        Assert.Equal(0, await AccountCommandsAsync(alice));
        Assert.Equal(version, await RowVersionAsync(aliceId));

        // Next day: the next read writes it once.
        await WithDbAsync(db => db.Users.Where(u => u.Id == aliceId)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.LastActiveOn, UserActivity.Today(TimeProvider.System).AddDays(-1)), Ct));
        await ForgetAccountsOnAsync(host);
        Assert.Equal(2, await AccountCommandsAsync(alice));
        Assert.Equal(UserActivity.Today(TimeProvider.System), await LastActiveOnAsync(aliceId));
        Assert.Equal(0, await AccountCommandsAsync(alice));
    }

    [Fact]
    public async Task Entries_are_per_user()
    {
        var (host, alice, aliceId) = await UserAsync("alice");
        await using var disposable = host;
        var (_, bob, _) = await UserAsync("bob", host);
        var admin = await AdminClientAsync(host);
        Assert.Equal(2, await AccountCommandsAsync(alice));

        // Alice being warm says nothing about Bob: his first request reads his own account.
        Assert.Equal(2, await AccountCommandsAsync(bob));
        Assert.Equal(0, await AccountCommandsAsync(alice));
        Assert.Equal(0, await AccountCommandsAsync(bob));

        // Suspending Alice forgets Alice only.
        await admin.PostAsync($"/api/v1/admin/users/{aliceId}/suspend", null, Ct);
        Assert.Equal(0, await AccountCommandsAsync(bob));
        Assert.Equal(HttpStatusCode.OK, (await WriteAsync(bob)).StatusCode);
        await AssertProblemAsync(await WriteAsync(alice), HttpStatusCode.Forbidden, "account.suspended");
    }

    [Fact]
    public async Task A_load_shared_by_two_callers_survives_the_abort_of_the_one_that_started_it()
    {
        // The cache runs one load per user for all concurrent callers, under a token of its own. The load must own its
        // scope and context: the caller that started it may be aborted (its request scope disposed, its pooled context
        // returned to the pool) while the others still wait for the result.
        var (host, _, aliceId) = await UserAsync("alice");
        await using var disposable = host;
        await SetLastActiveOnAsync(aliceId, UserActivity.Today(TimeProvider.System).AddDays(-1));
        await ForgetAccountsOnAsync(host);
        var accounts = host.Services.GetRequiredService<AccountStatusCache>();

        // A transaction holds the row: the load's write of the day of last activity waits for it.
        await using var lockScope = host.Services.CreateAsyncScope();
        var lockDb = lockScope.ServiceProvider.GetRequiredService<UzuDbContext>();
        await using var transaction = await lockDb.Database.BeginTransactionAsync(Ct);
        await lockDb.Database.ExecuteSqlAsync($"SELECT 1 FROM users WHERE id = {aliceId} FOR UPDATE", Ct);

        // The first caller runs in a request scope of its own, which it disposes when aborted, as a request does.
        using var aborted = new CancellationTokenSource();
        var requestScope = host.Services.CreateAsyncScope();
        _ = requestScope.ServiceProvider.GetRequiredService<UzuDbContext>();
        var first = accounts.GetAsync(aliceId, null, aborted.Token).AsTask();
        await WaitForLockWaitAsync();
        var second = accounts.GetAsync(aliceId, null, Ct).AsTask();

        await aborted.CancelAsync();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => first);
        await requestScope.DisposeAsync();
        await transaction.CommitAsync(Ct);

        Assert.Equal(new AccountState(true, UserStatus.Active), await second);
        Assert.Equal(UserActivity.Today(TimeProvider.System), await LastActiveOnAsync(aliceId));
    }

    [Fact]
    public async Task A_load_that_waited_for_a_suspension_keeps_the_suspended_status()
    {
        var (host, alice, aliceId) = await UserAsync("alice");
        await using var disposable = host;
        await SetLastActiveOnAsync(aliceId, UserActivity.Today(TimeProvider.System).AddDays(-1));
        await ForgetAccountsOnAsync(host);

        // A suspension in progress: its transaction holds the row, and the load reads "active" before it commits, then
        // waits for it to write the day of last activity.
        await using var lockScope = host.Services.CreateAsyncScope();
        var lockDb = lockScope.ServiceProvider.GetRequiredService<UzuDbContext>();
        await using var transaction = await lockDb.Database.BeginTransactionAsync(Ct);
        await lockDb.Users.Where(u => u.Id == aliceId)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.Status, UserStatus.Suspended), Ct);

        var pending = alice.GetAsync(NoEndpoint, Ct);
        await WaitForLockWaitAsync();
        await transaction.CommitAsync(Ct);
        Assert.Equal(HttpStatusCode.NotFound, (await pending).StatusCode);

        // The removal the suspension makes after its commit can come before or after the load stores its entry: it is left
        // out, so that what is checked is the entry the load stored. It must be the status after the suspension.
        await AssertProblemAsync(await WriteAsync(alice), HttpStatusCode.Forbidden, "account.suspended");
    }

    private Task SetLastActiveOnAsync(Guid userId, DateOnly day) =>
        WithDbAsync(db => db.Users.Where(u => u.Id == userId)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.LastActiveOn, day), Ct));

    // Waits until a command of the account load waits for a row lock.
    private async Task WaitForLockWaitAsync()
    {
        for (var attempt = 0; attempt < 200; attempt++)
        {
            var waiting = await WithDbAsync(db => db.Database.SqlQuery<int>($"""
                SELECT count(*)::int AS "Value" FROM pg_stat_activity
                WHERE wait_event_type = 'Lock' AND query LIKE '%last_active_on%'
                """).SingleAsync(Ct));
            if (waiting > 0)
            {
                return;
            }

            await Task.Delay(25, Ct);
        }

        Assert.Fail("The account load never waited for the row lock.");
    }

    private static async Task ForgetAccountsOnAsync(UzuApiFactory host) =>
        await host.Services.GetRequiredService<HybridCache>().RemoveByTagAsync("*", Ct);
}
