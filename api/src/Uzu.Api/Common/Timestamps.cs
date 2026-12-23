namespace Uzu.Api.Common;

/// <summary>
/// Instants as PostgreSQL stores them. It keeps microseconds while .NET has a resolution of 100 ns: an instant truncated
/// before it is written equals the one read back later. Shared by every feature that writes an instant or returns it.
/// </summary>
internal static class Timestamps
{
    /// <summary>The instant in UTC, without the part of a microsecond that PostgreSQL would lose.</summary>
    public static DateTimeOffset TruncateToMicroseconds(this DateTimeOffset value) =>
        value.AddTicks(-(value.Ticks % TimeSpan.TicksPerMicrosecond)).ToUniversalTime();

    /// <summary>The current instant, truncated like <see cref="TruncateToMicroseconds"/>.</summary>
    public static DateTimeOffset GetUtcNowMicroseconds(this TimeProvider timeProvider) =>
        timeProvider.GetUtcNow().TruncateToMicroseconds();
}
