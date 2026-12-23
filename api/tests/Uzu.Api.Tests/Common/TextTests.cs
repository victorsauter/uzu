using Uzu.Api.Common;

namespace Uzu.Api.Tests.Common;

/// <summary>The optional free text people send (no database).</summary>
public sealed class TextTests
{
    [Theory]
    [InlineData(null, null)]
    [InlineData("", null)]
    [InlineData(" \t\n", null)]
    [InlineData("Border collie", "Border collie")]
    [InlineData("  Border  collie \n", "Border  collie")]
    public void Blank_text_becomes_null_and_other_text_is_trimmed(string? value, string? expected)
    {
        Assert.Equal(expected, value.NullIfBlank());
    }
}
