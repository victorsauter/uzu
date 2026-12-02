using System.ComponentModel.DataAnnotations;
using System.Net.Mail;
using Uzu.Api.Common;

namespace Uzu.Api.Features.Organizations;

/// <summary>
/// Format checks of the showcase contacts (V2 spec §4.14). A null or blank value is valid: the field is optional, and a
/// blank one clears it on update. The checks are deliberately simple; they refuse what is clearly not a phone number, a
/// web address or an e-mail address.
/// </summary>
internal static class ShowcaseFormats
{
    /// <summary>Digits an international number can have (E.164): the lower bound refuses a stray number.</summary>
    private const int MinPhoneDigits = 6;

    private const int MaxPhoneDigits = 15;

    /// <summary>Digits, spaces, dots, hyphens and parentheses, with an optional leading <c>+</c>; 6 to 15 digits.</summary>
    public static bool IsPhone(string value)
    {
        var digits = 0;
        for (var i = 0; i < value.Length; i++)
        {
            var c = value[i];
            if (char.IsAsciiDigit(c))
            {
                digits++;
            }
            else if (!(c == '+' && i == 0) && c is not (' ' or '.' or '-' or '(' or ')'))
            {
                return false;
            }
        }

        return digits is >= MinPhoneDigits and <= MaxPhoneDigits;
    }

    /// <summary>An absolute <c>https</c> address with a host, without credentials or white space.</summary>
    public static bool IsHttpsUrl(string value) =>
        value.StartsWith("https://", StringComparison.OrdinalIgnoreCase)
        && !value.Any(char.IsWhiteSpace)
        && Uri.TryCreate(value, UriKind.Absolute, out var uri)
        && uri.Scheme == Uri.UriSchemeHttps
        && uri.Host.Length > 0
        && uri.UserInfo.Length == 0;

    /// <summary>A plain address (<c>name@domain.tld</c>): no display name, no white space, a dot in the domain.</summary>
    public static bool IsEmail(string value)
    {
        if (value.Any(char.IsWhiteSpace) || !MailAddress.TryCreate(value, out var address) || address.Address != value)
        {
            return false;
        }

        var host = address.Host;
        return host.Contains('.') && !host.StartsWith('.') && !host.EndsWith('.') && address.User.Length <= 64;
    }
}

/// <summary>A phone number: digits, spaces, dots, hyphens, parentheses, optional leading <c>+</c>, 6 to 15 digits. Null or blank is valid.</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Parameter)]
public sealed class ContactPhoneAttribute : ValidationAttribute
{
    public ContactPhoneAttribute()
        : base("The phone number is not valid.")
    {
    }

    public override bool IsValid(object? value) =>
        value is not string text || string.IsNullOrWhiteSpace(text) || ShowcaseFormats.IsPhone(text.Trim());
}

/// <summary>An absolute <c>https</c> web address. Null or blank is valid.</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Parameter)]
public sealed class HttpsWebsiteAttribute : ValidationAttribute
{
    public HttpsWebsiteAttribute()
        : base("The website must be an https address.")
    {
    }

    public override bool IsValid(object? value) =>
        value is not string text || string.IsNullOrWhiteSpace(text) || ShowcaseFormats.IsHttpsUrl(text.Trim());
}

/// <summary>A plain e-mail address. Null or blank is valid.</summary>
[AttributeUsage(AttributeTargets.Property | AttributeTargets.Parameter)]
public sealed class ContactEmailAttribute : ValidationAttribute
{
    public ContactEmailAttribute()
        : base("The e-mail address is not valid.")
    {
    }

    public override bool IsValid(object? value) =>
        value is not string text || string.IsNullOrWhiteSpace(text) || ShowcaseFormats.IsEmail(text.Trim());
}
