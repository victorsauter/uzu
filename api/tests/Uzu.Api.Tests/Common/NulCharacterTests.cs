using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Uzu.Api.Common;
using Uzu.Api.Tests.Infrastructure;
using Uzu.Api.Tests.Walks;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Common;

/// <summary>
/// PostgreSQL refuses U+0000 in <c>text</c>: the API refuses it first, in any string of a body or a query string, with a
/// 400 naming the field instead of a 500.
/// </summary>
public sealed class NulCharacterTests(ApiFixture fixture) : WalkTestBase(fixture)
{
    [Fact]
    public async Task A_message_cannot_hold_a_nul_character()
    {
        var (organizer, _) = await SignedInAsync();
        var walk = await CreateWalkAsync(organizer);

        var response = await organizer.PostAsJsonAsync($"/api/v1/walks/{walk.Id}/messages", new { text = "Bonjour\0 !" }, Ct);

        await AssertValidationProblemAsync(response, "text");
    }

    [Fact]
    public async Task A_display_name_cannot_hold_a_nul_character()
    {
        var (client, _) = await SignedInAsync();

        var response = await client.PatchAsJsonAsync("/api/v1/me", new { displayName = "Ali\0ce" }, Ct);

        await AssertValidationProblemAsync(response, "displayName");
        Assert.Equal("Alice", await WithDbAsync(db => db.Users.Select(u => u.DisplayName).SingleAsync(Ct)));
    }

    [Fact]
    public async Task A_search_cannot_hold_a_nul_character()
    {
        var (client, _) = await SignedInAsync();

        var response = await client.GetAsync("/api/v1/search?q=al%00ice", Ct);

        await AssertValidationProblemAsync(response, "q");
    }

    [Fact]
    public async Task The_text_of_an_escape_sequence_is_not_a_nul_character()
    {
        var (client, _) = await SignedInAsync();

        // Six ordinary characters, sent as "\\u0000": only the decoded character is refused.
        var response = await client.PatchAsJsonAsync("/api/v1/me", new { displayName = @"A\u0000" }, Ct);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(@"A\u0000", (await ReadJsonAsync(response)).GetProperty("displayName").GetString());
    }

    [Theory]
    [InlineData("""{"a":["b\u0000"]}""")]
    [InlineData("""{"a\u0000":["b"]}""")]
    public void Items_and_keys_are_checked_too(string json)
    {
        var options = new JsonSerializerOptions(JsonSerializerDefaults.Web) { Converters = { new NoNulStringConverter() } };

        Assert.Throws<JsonException>(() => JsonSerializer.Deserialize<Dictionary<string, List<string>>>(json, options));
        var valid = JsonSerializer.Deserialize<Dictionary<string, List<string?>>>("""{"a":["b",null]}""", options)!;
        Assert.Equal("""{"a":["b",null]}""", JsonSerializer.Serialize(valid, options));
    }
}
