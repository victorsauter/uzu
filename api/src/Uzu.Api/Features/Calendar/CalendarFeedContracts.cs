namespace Uzu.Api.Features.Calendar;

/// <summary>
/// The signed-in member's calendar feed (V2 spec §4.18). <c>url</c> and <c>webcalUrl</c> carry the secret of the feed:
/// they are shown to their owner only, and <c>null</c> while the feed is off.
/// </summary>
/// <param name="Enabled">Whether the feed is on.</param>
/// <param name="Url">Absolute address of the feed (<c>https://…/api/v1/calendar/{token}.ics</c>); null while off.</param>
/// <param name="WebcalUrl">Same address with the <c>webcal://</c> scheme, which opens the subscription in the phone's calendar; null while off.</param>
/// <param name="CreatedAt">When the current address was created (enabling or last reset); null while off.</param>
public sealed record CalendarFeedResponse(bool Enabled, string? Url, string? WebcalUrl, DateTimeOffset? CreatedAt);
