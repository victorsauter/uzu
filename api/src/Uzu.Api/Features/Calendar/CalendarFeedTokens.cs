using System.Buffers.Text;
using System.Security.Cryptography;
using System.Text;
using Uzu.Api.Infrastructure.Auth;
using Microsoft.Extensions.Options;

namespace Uzu.Api.Features.Calendar;

/// <summary>
/// The secret of a calendar feed URL (ADR 0059). The token is <c>base64url(feedId) + base64url(mac)</c>, 44 characters:
/// <c>feedId</c> is the 128 random bits stored on the member (<c>users.calendar_feed_id</c>), <c>mac</c> is the first 128
/// bits of <c>HMAC-SHA256(feedKey, "calendar-feed" || feedId)</c>. <c>feedKey</c> is derived (HKDF-SHA256, purpose label
/// <see cref="KeyPurpose"/>) from the signing key of the access tokens, so no new configuration value is needed and a
/// leak of the database alone does not give any feed URL: the MAC cannot be computed without the key, and guessing it is
/// a 128-bit search. The identifier is only used to find the member; the MAC is checked in constant time.
/// </summary>
public sealed class CalendarFeedTokens
{
    /// <summary>HKDF <c>info</c> of the feed key: changing it invalidates every feed URL.</summary>
    public const string KeyPurpose = "uzu/calendar-feed/v1";

    private const int IdBytes = 16;
    private const int MacBytes = 16;
    private const int EncodedPartLength = 22;

    /// <summary>Length of a token: two base64url parts of 22 characters.</summary>
    public const int TokenLength = 2 * EncodedPartLength;

    private static readonly byte[] MacContext = "calendar-feed"u8.ToArray();

    private readonly byte[] _key;

    public CalendarFeedTokens(IOptions<JwtOptions> jwt)
        : this(jwt.Value.SigningKey ?? "")
    {
    }

    /// <summary>For tests: a token factory for an explicit signing key.</summary>
    public CalendarFeedTokens(string signingKey)
    {
        _key = HKDF.DeriveKey(
            HashAlgorithmName.SHA256, Encoding.UTF8.GetBytes(signingKey), 32, salt: [], info: Encoding.ASCII.GetBytes(KeyPurpose));
    }

    /// <summary>A new random identifier (128 bits).</summary>
    public static Guid NewFeedId() => new(RandomNumberGenerator.GetBytes(IdBytes), bigEndian: true);

    /// <summary>The token of <paramref name="feedId"/>.</summary>
    public string Create(Guid feedId)
    {
        var id = IdOf(feedId);
        return Base64Url.EncodeToString(id) + Base64Url.EncodeToString(Mac(id));
    }

    /// <summary>
    /// Splits a token into its identifier and MAC. False for anything that is not exactly 44 base64url characters. Does
    /// not say whether the MAC is right: see <see cref="IsAuthentic"/>.
    /// </summary>
    public static bool TrySplit(string? token, out Guid feedId, out byte[] mac)
    {
        feedId = Guid.Empty;
        mac = [];
        if (token is not { Length: TokenLength })
        {
            return false;
        }

        try
        {
            var id = Base64Url.DecodeFromChars(token.AsSpan(0, EncodedPartLength));
            var received = Base64Url.DecodeFromChars(token.AsSpan(EncodedPartLength));
            if (id.Length != IdBytes || received.Length != MacBytes)
            {
                return false;
            }

            feedId = new Guid(id, bigEndian: true);
            mac = received;
            return true;
        }
        catch (FormatException)
        {
            return false;
        }
    }

    /// <summary>Whether <paramref name="mac"/> is the right one for <paramref name="feedId"/>; constant time.</summary>
    public bool IsAuthentic(Guid feedId, byte[] mac) =>
        CryptographicOperations.FixedTimeEquals(Mac(IdOf(feedId)), mac);

    private static byte[] IdOf(Guid feedId)
    {
        var id = new byte[IdBytes];
        feedId.TryWriteBytes(id, bigEndian: true, out _);
        return id;
    }

    private byte[] Mac(byte[] id)
    {
        var message = new byte[MacContext.Length + id.Length];
        MacContext.CopyTo(message, 0);
        id.CopyTo(message, MacContext.Length);
        return HMACSHA256.HashData(_key, message)[..MacBytes];
    }
}
