using System.Text.RegularExpressions;
using Uzu.Api.Features.DemoData;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Users;
using Uzu.Api.Features.Walks;

namespace Uzu.Api.Tests.DemoData;

/// <summary>
/// The texts and dates of the generated set, whatever the day and hour of the generation: the set is built in memory
/// (no database) for seven consecutive days at several hours.
/// </summary>
public sealed partial class DemoDataContentTests
{
    private static readonly TimeZoneInfo Zone = TimeZoneInfo.FindSystemTimeZoneById(WalkSeries.DefaultTimeZone);

    private static readonly Dictionary<string, DayOfWeek> Weekdays = new(StringComparer.OrdinalIgnoreCase)
    {
        ["lundi"] = DayOfWeek.Monday, ["mardi"] = DayOfWeek.Tuesday, ["mercredi"] = DayOfWeek.Wednesday, ["jeudi"] = DayOfWeek.Thursday,
        ["vendredi"] = DayOfWeek.Friday, ["samedi"] = DayOfWeek.Saturday, ["dimanche"] = DayOfWeek.Sunday,
    };

    private static readonly TimeOnly[] Hours = [new(0, 5), new(7, 0), new(10, 30), new(11, 45), new(13, 0), new(16, 45), new(21, 0), new(23, 50)];

    /// <summary>Seven consecutive days (a whole week), at several local hours.</summary>
    private static IEnumerable<DateTimeOffset> GenerationTimes() =>
        from day in Enumerable.Range(0, 7)
        from hour in Hours
        select WeeklyRecurrence.ToInstant(new DateOnly(2026, 11, 30).AddDays(day).ToDateTime(hour), Zone);

    private static DemoDataSet Build(DateTimeOffset now) => DemoDataBuilder.Build(now, new HomeAreaGrid(2));

    private static DateTime Local(DateTimeOffset instant) => TimeZoneInfo.ConvertTime(instant, Zone).DateTime;

    /// <summary>A weekday named in a text, in the singular or the plural.</summary>
    [GeneratedRegex(@"(?<habit>\b(?:le|les|chaque|tous les)\s+)?\b(?<day>lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)s?\b", RegexOptions.IgnoreCase)]
    private static partial Regex Weekday();

    [Fact]
    public void A_walk_that_names_a_weekday_takes_place_on_it_whatever_the_generation_date()
    {
        foreach (var now in GenerationTimes())
        {
            var set = Build(now);
            foreach (var walk in set.Walks)
            {
                foreach (Match match in Weekday().Matches($"{walk.Title}\n{walk.Description}\n{walk.Rules}"))
                {
                    Assert.True(Weekdays[match.Groups["day"].Value] == Local(walk.StartsAt).DayOfWeek,
                        $"« {walk.Title} » names {match.Value} and starts on {Local(walk.StartsAt):dddd d MMMM HH:mm} (generated {Local(now):s}).");
                }
            }

            var sunday = Assert.Single(set.Walks, w => w.Title.StartsWith("Balade du dimanche", StringComparison.Ordinal));
            Assert.Equal((DayOfWeek.Sunday, new TimeOnly(10, 0)), (Local(sunday.StartsAt).DayOfWeek, TimeOnly.FromDateTime(Local(sunday.StartsAt))));
            Assert.InRange(sunday.StartsAt, now.AddHours(1), now.AddDays(8));
        }
    }

    /// <summary>
    /// A message, a souvenir or a comment is dated from the generation: it may only name a weekday as a habit (« le samedi »),
    /// never a given day.
    /// </summary>
    [Fact]
    public void Dated_texts_never_point_at_a_given_weekday_or_day_of_the_month()
    {
        var set = Build(GenerationTimes().First());
        var texts = set.Souvenirs.Select(s => s.Text)
            .Concat(set.Comments.Select(c => c.Text))
            .Concat(set.Messages.Select(m => m.Text))
            .Concat(set.CareRequests.Select(r => r.Note))
            .Concat(set.CareApplications.Select(a => a.Message))
            .Concat(set.CareReviews.Select(r => r.Text))
            .Concat(set.Friendships.Select(f => f.Message ?? ""))
            .Concat(set.Reports.Select(r => r.Facts))
            .ToList();

        Assert.All(texts, text =>
        {
            Assert.All(Weekday().Matches(text), m => Assert.True(m.Groups["habit"].Success, text));
            Assert.DoesNotMatch(@"\bdu \d{1,2} au \d{1,2}\b", text);
        });
    }

    [Fact]
    public void Upcoming_walks_start_later_than_an_hour_and_lunch_walks_stay_at_lunch()
    {
        foreach (var now in GenerationTimes())
        {
            var set = Build(now);
            var upcoming = set.Walks.Where(w => w.StartsAt > now).ToList();
            Assert.Equal(25, upcoming.Count);
            Assert.All(upcoming, w => Assert.InRange(w.StartsAt, now.AddHours(1), now.AddDays(22)));
            Assert.Contains(upcoming, w => w.StartsAt < now.AddDays(1));

            var lunches = set.Walks.Where(w => w.Title.Contains("midi", StringComparison.OrdinalIgnoreCase)).ToList();
            Assert.Equal(2, lunches.Count);
            Assert.All(lunches, w => Assert.InRange(TimeOnly.FromDateTime(Local(w.StartsAt)), new TimeOnly(11, 0), new TimeOnly(14, 0)));

            // Today when there is still an hour to get there, tomorrow otherwise.
            var next = lunches.Single(w => w.StartsAt > now);
            var today = DateOnly.FromDateTime(Local(now));
            var expected = TimeOnly.FromDateTime(Local(now)) <= new TimeOnly(11, 15) ? today : today.AddDays(1);
            Assert.Equal(expected, DateOnly.FromDateTime(Local(next.StartsAt)));

            // The walk named after Sunday stays full, as its thread says.
            var sunday = set.Walks.Single(w => w.Title.StartsWith("Balade du dimanche", StringComparison.Ordinal));
            Assert.Equal(sunday.MaxDogs, set.Registrations.Count(r => r.WalkId == sunday.Id && r.Status == RegistrationStatus.Accepted));
        }
    }

    [Fact]
    public void Every_member_has_a_bio_and_every_dog_a_description()
    {
        var set = Build(GenerationTimes().First());

        Assert.All(set.Users, u =>
        {
            Assert.False(string.IsNullOrWhiteSpace(u.Bio), u.DisplayName);
            Assert.InRange(u.Bio.Length, 1, User.BioMaxLength);
        });
        Assert.All(set.Dogs, d =>
        {
            Assert.False(string.IsNullOrWhiteSpace(d.Description), d.Name);
            Assert.InRange(d.Description.Length, 1, Dog.DescriptionMaxLength);
        });
    }

    [Fact]
    public void The_set_has_at_least_35_visible_souvenirs_and_40_covers()
    {
        var set = Build(GenerationTimes().First());

        Assert.True(set.Souvenirs.Count(s => s.RemovedAt is null) >= 35);
        Assert.Equal(40, DemoPeople.Covers.Count);
        Assert.All(DemoPeople.Covers, key => Assert.Contains(set.Users, u => u.ProviderSubject == DemoDataBuilder.SubjectPrefix + key));
    }

    [Fact]
    public void The_spam_comment_sits_under_an_older_souvenir_and_stays_reported()
    {
        foreach (var now in GenerationTimes())
        {
            var set = Build(now);
            var spam = Assert.Single(set.Comments, c => c.Text.Contains("croquettes gratuites", StringComparison.Ordinal));
            var souvenir = set.Souvenirs.Single(s => s.Id == spam.SouvenirId);
            var newer = set.Souvenirs.Count(s => s.RemovedAt is null && s.ShowInFeed && set.CreatedAt[s] > set.CreatedAt[souvenir]);

            Assert.True(newer >= 15, $"Only {newer} souvenirs are newer than the one with the spam comment.");
            Assert.Single(set.Reports, r => r.ContentId == spam.Id);
        }
    }
}
