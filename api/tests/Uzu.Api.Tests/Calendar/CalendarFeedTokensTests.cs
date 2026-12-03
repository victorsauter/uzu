using Uzu.Api.Features.Calendar;

namespace Uzu.Api.Tests.Calendar;

/// <summary>The secret of a feed address (ADR 0059): shape, randomness, and what a key change or a forgery does.</summary>
public sealed class CalendarFeedTokensTests
{
    private const string Key = "test-signing-key-0123456789-abcdefghij";

    [Fact]
    public void A_token_is_44_url_safe_characters_that_round_trip()
    {
        var tokens = new CalendarFeedTokens(Key);
        var id = CalendarFeedTokens.NewFeedId();

        var token = tokens.Create(id);

        Assert.Equal(CalendarFeedTokens.TokenLength, token.Length);
        Assert.Matches("^[A-Za-z0-9_-]{44}$", token);
        Assert.True(CalendarFeedTokens.TrySplit(token, out var parsedId, out var mac));
        Assert.Equal(id, parsedId);
        Assert.True(tokens.IsAuthentic(parsedId, mac));
    }

    [Fact]
    public void The_same_key_and_identifier_always_give_the_same_token_and_another_key_does_not()
    {
        var id = CalendarFeedTokens.NewFeedId();

        Assert.Equal(new CalendarFeedTokens(Key).Create(id), new CalendarFeedTokens(Key).Create(id));
        Assert.NotEqual(new CalendarFeedTokens(Key).Create(id), new CalendarFeedTokens(Key + "!").Create(id));
    }

    [Fact]
    public void A_mac_made_with_another_key_or_for_another_identifier_is_refused()
    {
        var tokens = new CalendarFeedTokens(Key);
        var id = CalendarFeedTokens.NewFeedId();

        Assert.True(CalendarFeedTokens.TrySplit(new CalendarFeedTokens(Key + "!").Create(id), out _, out var foreignMac));
        Assert.False(tokens.IsAuthentic(id, foreignMac));

        Assert.True(CalendarFeedTokens.TrySplit(tokens.Create(id), out _, out var mac));
        Assert.False(tokens.IsAuthentic(CalendarFeedTokens.NewFeedId(), mac));
        Assert.False(tokens.IsAuthentic(id, new byte[16]));
        Assert.False(tokens.IsAuthentic(id, mac[..8]));
    }

    [Fact]
    public void The_feed_key_is_derived_for_its_own_purpose_and_not_the_signing_key_itself()
    {
        // The token is a MAC of the identifier: if the key were the signing key itself, the MAC below would equal it.
        var id = CalendarFeedTokens.NewFeedId();
        var token = new CalendarFeedTokens(Key).Create(id);
        var rawKeyMac = System.Security.Cryptography.HMACSHA256.HashData(
            System.Text.Encoding.UTF8.GetBytes(Key), (byte[])[.. "calendar-feed"u8, .. id.ToByteArray(bigEndian: true)])[..16];

        Assert.DoesNotContain(Convert.ToBase64String(rawKeyMac).TrimEnd('=').Replace('+', '-').Replace('/', '_'), token, StringComparison.Ordinal);
        Assert.Equal("uzu/calendar-feed/v1", CalendarFeedTokens.KeyPurpose);
    }

    [Fact]
    public void Identifiers_are_random()
    {
        var ids = Enumerable.Range(0, 1000).Select(_ => CalendarFeedTokens.NewFeedId()).ToHashSet();

        Assert.Equal(1000, ids.Count);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("short")]
    [InlineData("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")] // 44 characters, but a 22-character part is only 16 bytes when valid: still parsed
    [InlineData("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")] // 45
    [InlineData("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA!")]
    [InlineData("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")]
    [InlineData("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA+")]
    [InlineData("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA/")]
    [InlineData("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAé")]
    public void Anything_that_is_not_two_base64url_parts_is_refused_or_never_authentic(string? token)
    {
        var tokens = new CalendarFeedTokens(Key);

        if (CalendarFeedTokens.TrySplit(token, out var id, out var mac))
        {
            // Well formed, but of course not a MAC this server made.
            Assert.False(tokens.IsAuthentic(id, mac));
        }
    }

    [Theory]
    [InlineData("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")]
    [InlineData("short")]
    [InlineData("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA!")]
    [InlineData("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")]
    [InlineData("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAé")]
    public void A_wrong_shape_is_not_split(string token) =>
        Assert.False(CalendarFeedTokens.TrySplit(token, out _, out _));
}
