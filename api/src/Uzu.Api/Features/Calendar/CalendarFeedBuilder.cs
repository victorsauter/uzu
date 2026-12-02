using System.Linq.Expressions;
using System.Security.Cryptography;
using Uzu.Api.Features.Care;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Features.Users;
using Uzu.Api.Features.Walks;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Calendar;

/// <summary>An event of a calendar feed, before it is written.</summary>
/// <param name="Uid">Stable identifier, <c>walk-{id}@uzu</c> or <c>care-{id}@uzu</c>.</param>
/// <param name="Stamp">When the event was created: stable, so that the feed does not change when nothing else does.</param>
/// <param name="Location">Public meeting point label of a walk; null for a care.</param>
/// <param name="Url">Deep link of the app (<c>uzu://walks/{id}</c>, <c>uzu://cares/{id}</c>).</param>
public sealed record CalendarEvent(
    string Uid,
    DateTimeOffset Stamp,
    DateTimeOffset Start,
    DateTimeOffset End,
    string Summary,
    string? Location,
    string Description,
    string Url);

/// <summary>
/// Builds a member's calendar feed (V2 spec §4.18, ADR 0059): exactly their Agenda, that is the walks <c>GET /me/walks</c>
/// returns (organised, or registered with a pending or accepted registration) and the cares <c>GET /me/cares</c> returns
/// (owner side or carer, through <see cref="CareEndpoints.VisibleTo"/>), without the cancelled ones, from
/// <see cref="PastDays"/> days ago to the last upcoming one, <see cref="MaxEvents"/> at most (the nearest to now are kept).
/// Texts are French, like the notifications, and never name another member.
/// </summary>
public sealed class CalendarFeedBuilder(UzuDbContext db, TimeProvider timeProvider)
{
    public const int PastDays = 30;
    public const int MaxEvents = 500;

    /// <summary>Calendar name shown by the calendar apps.</summary>
    public const string CalendarName = "Uzu";

    public const string ProductId = "-//Uzu//Calendar feed//FR";

    /// <summary>How often a calendar app is asked to refresh (<c>REFRESH-INTERVAL</c>, <c>X-PUBLISHED-TTL</c>).</summary>
    public const string RefreshInterval = "PT1H";

    /// <summary>Alarm before each event.</summary>
    public const string AlarmTrigger = "-PT1H";

    /// <summary>The rendered feed (CRLF, folded) and its strong ETag.</summary>
    public async Task<(string Body, string ETag)> BuildAsync(Guid userId, CancellationToken cancellationToken)
    {
        var now = timeProvider.GetUtcNow();
        var events = await EventsAsync(userId, now, cancellationToken);
        var body = Render(events);
        var etag = "\"" + Convert.ToHexStringLower(SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(body)))[..32] + "\"";
        return (body, etag);
    }

    public async Task<IReadOnlyList<CalendarEvent>> EventsAsync(Guid userId, DateTimeOffset now, CancellationToken cancellationToken)
    {
        var from = now.AddDays(-PastDays);
        var candidates = new List<(CalendarEvent Event, long Distance)>();

        // Walks: the same inclusion rule as « my walks » (organiser, or a pending or accepted registration); a cancelled
        // walk is left out (the Agenda shows it as cancelled, the calendar just drops it). Blocks do not hide a walk in the
        // Agenda, they only flag it, so they do not here either.
        var walks = db.Walks.AsNoTracking()
            .Where(w => w.Status == WalkStatus.Scheduled && w.StartsAt >= from
                && (w.OrganizerId == userId
                    || w.Registrations.Any(r => r.UserId == userId
                        && (r.Status == RegistrationStatus.Pending || r.Status == RegistrationStatus.Accepted))));
        Expression<Func<Walk, WalkProjection>> projectWalk = w => new WalkProjection(
                w.Id,
                w.Title,
                w.StartsAt,
                w.DurationMinutes,
                w.LocationLabel,
                w.CreatedAt,
                w.OrganizerId == userId,
                w.Registrations
                    .Where(r => r.UserId == userId && r.Status == RegistrationStatus.Accepted && r.Dog != null)
                    .OrderBy(r => r.CreatedAt).ThenBy(r => r.Id)
                    .Select(r => r.Dog!.Name).ToList(),
                w.Registrations
                    .Where(r => r.UserId == userId && r.Status == RegistrationStatus.Pending && r.Dog != null)
                    .OrderBy(r => r.CreatedAt).ThenBy(r => r.Id)
                    .Select(r => r.Dog!.Name).ToList());
        var upcomingWalks = await walks.Where(w => w.StartsAt >= now).OrderBy(w => w.StartsAt).ThenBy(w => w.Id)
            .Take(MaxEvents).Select(projectWalk).ToListAsync(cancellationToken);
        var pastWalks = await walks.Where(w => w.StartsAt < now).OrderByDescending(w => w.StartsAt).ThenBy(w => w.Id)
            .Take(MaxEvents).Select(projectWalk).ToListAsync(cancellationToken);
        foreach (var walk in upcomingWalks.Concat(pastWalks))
        {
            var end = walk.StartsAt.AddMinutes(walk.DurationMinutes);
            candidates.Add((WalkEvent(walk, end), Distance(now, walk.StartsAt, end)));
        }

        // Cares: the visible ones (blocks hide the counterpart), on either side, not cancelled; one that is still going
        // on is kept even if it started before the window.
        var cares = db.Cares.AsNoTracking().VisibleTo(db, userId)
            .Where(c => c.Status != CareStatus.Cancelled && c.EndsAt >= from
                && (c.CarerId == userId
                    || (c.CareRequest.CreatedById == userId
                        && c.CareRequest.Dogs.All(d => d.Dog.Members.Any(m => m.UserId == userId && m.Role == DogMemberRole.Owner)))
                    || c.CareRequest.Dogs.Any(d => d.Dog.Members.Any(m => m.UserId == userId && m.Role == DogMemberRole.Owner))));
        Expression<Func<Care.Care, CareProjection>> projectCare = c => new CareProjection(
                c.Id,
                c.CareRequest.Kind,
                c.StartsAt,
                c.EndsAt,
                c.CreatedAt,
                c.CarerId == userId,
                c.CareRequest.Dogs.Select(d => d.Dog.Name).OrderBy(n => n).ToList());
        var upcomingCares = await cares.Where(c => c.EndsAt >= now).OrderBy(c => c.StartsAt).ThenBy(c => c.Id)
            .Take(MaxEvents).Select(projectCare).ToListAsync(cancellationToken);
        var pastCares = await cares.Where(c => c.EndsAt < now).OrderByDescending(c => c.EndsAt).ThenBy(c => c.Id)
            .Take(MaxEvents).Select(projectCare).ToListAsync(cancellationToken);
        foreach (var care in upcomingCares.Concat(pastCares))
        {
            candidates.Add((CareEvent(care), Distance(now, care.StartsAt, care.EndsAt)));
        }

        return candidates
            .OrderBy(c => c.Distance).ThenBy(c => c.Event.Uid, StringComparer.Ordinal)
            .Take(MaxEvents)
            .Select(c => c.Event)
            .OrderBy(e => e.Start).ThenBy(e => e.Uid, StringComparer.Ordinal)
            .ToList();
    }

    public static string Render(IEnumerable<CalendarEvent> events)
    {
        var writer = new IcsWriter()
            .Begin("VCALENDAR")
            .Raw("VERSION", "2.0")
            .Raw("PRODID", ProductId)
            .Raw("CALSCALE", "GREGORIAN")
            .Raw("METHOD", "PUBLISH")
            .Text("X-WR-CALNAME", CalendarName)
            .Raw("REFRESH-INTERVAL;VALUE=DURATION", RefreshInterval)
            .Raw("X-PUBLISHED-TTL", RefreshInterval);
        foreach (var e in events)
        {
            writer.Begin("VEVENT")
                .Raw("UID", e.Uid)
                .DateTimeUtc("DTSTAMP", e.Stamp)
                .DateTimeUtc("DTSTART", e.Start)
                .DateTimeUtc("DTEND", e.End)
                .Text("SUMMARY", e.Summary);
            if (e.Location is { Length: > 0 } location)
            {
                writer.Text("LOCATION", location);
            }

            writer.Text("DESCRIPTION", e.Description)
                .Raw("URL", e.Url)
                .Begin("VALARM")
                .Raw("ACTION", "DISPLAY")
                .Text("DESCRIPTION", e.Summary)
                .Raw("TRIGGER", AlarmTrigger)
                .End("VALARM")
                .End("VEVENT");
        }

        return writer.End("VCALENDAR").ToString();
    }

    private static CalendarEvent WalkEvent(WalkProjection walk, DateTimeOffset end)
    {
        var description = walk.IsOrganizer
            ? "Tu organises cette balade."
            : walk.AcceptedDogs.Count > 0
                ? $"Tu y participes avec {JoinNames(walk.AcceptedDogs)}."
                : $"Inscription de {JoinNames(walk.PendingDogs)} en attente de validation.";
        return new CalendarEvent(
            $"walk-{walk.Id}@uzu",
            walk.CreatedAt,
            walk.StartsAt,
            end,
            $"Balade : {walk.Title}",
            walk.LocationLabel,
            description,
            $"{NotificationService.DeepLinkPrefix}walks/{walk.Id}");
    }

    private static CalendarEvent CareEvent(CareProjection care)
    {
        var kind = NotificationTexts.CareRequestPlaceTitle(care.Kind);
        var dogs = care.Dogs.Count > 0 ? $" de {JoinNames(care.Dogs)}" : "";
        return new CalendarEvent(
            $"care-{care.Id}@uzu",
            care.CreatedAt,
            care.StartsAt,
            care.EndsAt,
            care.IsCarer ? $"{kind}{dogs} (en garde)" : $"{kind}{dogs}",
            null,
            care.IsCarer ? "Tu gardes ces chiens." : "Tes chiens sont gardés par un membre Uzu.",
            $"{NotificationService.DeepLinkPrefix}cares/{care.Id}");
    }

    /// <summary>« Rex », « Rex et Oslo », « Rex, Oslo et Luna ».</summary>
    internal static string JoinNames(IReadOnlyList<string> names) => names.Count switch
    {
        0 => "",
        1 => names[0],
        _ => string.Join(", ", names.Take(names.Count - 1)) + " et " + names[^1],
    };

    /// <summary>Ticks between <paramref name="now"/> and the closest instant of the event; 0 while it is going on.</summary>
    private static long Distance(DateTimeOffset now, DateTimeOffset start, DateTimeOffset end) =>
        start > now ? (start - now).Ticks : end < now ? (now - end).Ticks : 0;

    private sealed record WalkProjection(
        Guid Id,
        string Title,
        DateTimeOffset StartsAt,
        int DurationMinutes,
        string LocationLabel,
        DateTimeOffset CreatedAt,
        bool IsOrganizer,
        List<string> AcceptedDogs,
        List<string> PendingDogs);

    private sealed record CareProjection(
        Guid Id,
        CareKind Kind,
        DateTimeOffset StartsAt,
        DateTimeOffset EndsAt,
        DateTimeOffset CreatedAt,
        bool IsCarer,
        List<string> Dogs);
}
