using Uzu.Api.Common;

namespace Uzu.Api.Tests.Common;

/// <summary>The instants written to PostgreSQL, which keeps microseconds.</summary>
public sealed class TimestampsTests
{
    [Fact]
    public void An_instant_loses_what_is_below_the_microsecond()
    {
        var value = new DateTimeOffset(2026, 7, 1, 12, 30, 15, TimeSpan.Zero).AddTicks(1_234_567);

        Assert.Equal(value.AddTicks(-7), value.TruncateToMicroseconds());
    }

    [Fact]
    public void An_instant_with_whole_microseconds_is_unchanged()
    {
        var value = new DateTimeOffset(2026, 7, 1, 12, 30, 15, TimeSpan.Zero).AddTicks(1_234_560);

        Assert.Equal(value, value.TruncateToMicroseconds());
    }

    [Fact]
    public void An_instant_with_an_offset_becomes_the_same_instant_in_UTC()
    {
        var value = new DateTimeOffset(2026, 7, 1, 14, 30, 15, TimeSpan.FromHours(2));

        var truncated = value.TruncateToMicroseconds();

        Assert.Equal(TimeSpan.Zero, truncated.Offset);
        Assert.Equal(value.UtcDateTime, truncated.UtcDateTime);
    }
}
