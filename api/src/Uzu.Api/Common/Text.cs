namespace Uzu.Api.Common;

/// <summary>Small helpers for the free text people send, shared by every feature that stores an optional one.</summary>
internal static class Text
{
    /// <summary>The text without leading and trailing white space; null when it is null, empty or only white space.</summary>
    public static string? NullIfBlank(this string? value) => string.IsNullOrWhiteSpace(value) ? null : value.Trim();
}
