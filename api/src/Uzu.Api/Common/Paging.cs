namespace Uzu.Api.Common;

/// <summary>
/// The bounds of the <c>limit</c> query parameter shared by the lists. A list with other bounds (feed, map, search, dog and
/// walk buddies) declares its own next to its endpoint.
/// </summary>
internal static class Paging
{
    public const int DefaultLimit = 50;
    public const int MaxLimit = 100;
}
