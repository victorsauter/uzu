using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Uzu.Api.Features.DemoData;
using Uzu.Api.Tests.Infrastructure;

namespace Uzu.Api.Tests.DemoData;

/// <summary>The demo accounts listed first to show the app, and what their tag claims about the generated set.</summary>
public sealed class DemoShowcaseAccountTests(ApiFixture fixture) : DemoDataTestBase(fixture)
{
    private static readonly (string Subject, string Tag)[] Expected =
    [
        ("demo-marie-schmitt", "Démo complète : discussions, amis, garde"),
        ("demo-julie-bernard", "Nouvelle venue : balades et souvenirs"),
        ("demo-leonie-muller", "Garde confiée, avec son journal"),
        ("demo-camille-aubry", "Gardienne sans chien"),
        ("demo-manon-wagner", "Pro : cani-rando et photos"),
    ];

    [Fact]
    public async Task The_showcase_accounts_come_first_with_their_tag_then_the_others_by_name()
    {
        await GenerateAsync();

        var accounts = (await StatusAsync()).Accounts;

        Assert.Equal(Expected, accounts.Take(Expected.Length).Select(a => (a.Subject, a.ShowcaseTag!)));
        var others = accounts.Skip(Expected.Length).ToList();
        Assert.Equal(TablePeopleCount - Expected.Length, others.Count);
        Assert.All(others, a => Assert.Null(a.ShowcaseTag));
        // The order of the database: sorted by name, as before the showcase accounts.
        var byName = await WithDbAsync(db => db.Users.OrderBy(u => u.DisplayName).Select(u => u.ProviderSubject).ToListAsync(Ct));
        Assert.Equal(byName.Except(Expected.Select(e => e.Subject)), others.Select(a => a.Subject));
    }

    [Fact]
    public async Task Marie_has_discussions_friends_and_a_care()
    {
        await GenerateAsync();
        var marie = await SignInAsDemoAsync("demo-marie-schmitt");

        var inbox = await ItemsAsync(marie, "/api/v1/me/conversations?limit=100");
        Assert.Equal(
            Enum.GetNames<Features.Conversations.ConversationKind>().Order(),
            inbox.Select(c => c.GetProperty("kind").GetString()!).Distinct().Order());
        Assert.NotEmpty(await ItemsAsync(marie, "/api/v1/me/friends?limit=50"));
        Assert.NotEmpty(await ListAsync(marie, "/api/v1/me/cares?role=Owner&when=Upcoming"));
    }

    [Fact]
    public async Task Julie_has_walks_and_souvenirs()
    {
        await GenerateAsync();
        var julie = await SignInAsDemoAsync("demo-julie-bernard");

        Assert.NotEmpty(await ListAsync(julie, "/api/v1/me/walks?role=Organizer&when=Upcoming"));
        Assert.NotEmpty(await ListAsync(julie, "/api/v1/me/walks?role=Organizer&when=Past"));
        Assert.NotEmpty(await SouvenirsAsync(julie));
    }

    [Fact]
    public async Task Leonie_entrusted_her_dog_and_the_care_has_its_journal()
    {
        await GenerateAsync();
        var leonie = await SignInAsDemoAsync("demo-leonie-muller");

        var care = Assert.Single(await ListAsync(leonie, "/api/v1/me/cares?role=Owner&when=Past"));
        Assert.NotEmpty(await ItemsAsync(leonie, $"/api/v1/cares/{care.GetProperty("id").GetGuid()}/journal"));
    }

    [Fact]
    public async Task Camille_has_no_dog_and_looks_after_the_dogs_of_others()
    {
        await GenerateAsync();
        Assert.Empty((await StatusAsync()).Accounts.Single(a => a.Subject == "demo-camille-aubry").DogNames);
        var camille = await SignInAsDemoAsync("demo-camille-aubry");

        var profile = await camille.GetFromJsonAsync<JsonElement>("/api/v1/me/carer-profile", Json, Ct);
        Assert.True(profile.GetProperty("isAvailable").GetBoolean());
        Assert.NotEmpty(await ListAsync(camille, "/api/v1/me/cares?role=Carer&when=Upcoming"));
    }

    [Fact]
    public async Task Manon_runs_a_professional_page_with_photos_and_leads_canirando_walks()
    {
        await GenerateAsync();
        var account = (await StatusAsync()).Accounts.Single(a => a.Subject == "demo-manon-wagner");
        Assert.Equal(DemoAccountKind.Educator, account.Kind);
        var manon = await SignInAsDemoAsync(account.Subject);

        var mine = Assert.Single(await ListAsync(manon, "/api/v1/me/organizations"));
        var page = await GetOrganizationAsync(manon, mine.GetProperty("organization").GetProperty("id").GetGuid());
        Assert.NotEmpty(page.Photos);
        Assert.Contains(page.UpcomingWalks, w => w.Title.Contains("Cani-rando", StringComparison.OrdinalIgnoreCase));
        Assert.NotEmpty(await SouvenirsAsync(manon));
    }

    private async Task<List<JsonElement>> ListAsync(HttpClient client, string url) =>
        (await client.GetFromJsonAsync<List<JsonElement>>(url, Json, Ct))!;

    private async Task<List<JsonElement>> ItemsAsync(HttpClient client, string url) =>
        [.. (await client.GetFromJsonAsync<JsonElement>(url, Json, Ct)).GetProperty("items").EnumerateArray()];

    private async Task<List<JsonElement>> SouvenirsAsync(HttpClient client)
    {
        var me = await client.GetFromJsonAsync<JsonElement>("/api/v1/me", Json, Ct);
        var souvenirs = await ItemsAsync(client, $"/api/v1/users/{me.GetProperty("id").GetGuid()}/souvenirs");
        Assert.All(souvenirs, s => Assert.NotEqual(0, s.GetProperty("photos").GetArrayLength()));
        return souvenirs;
    }
}
