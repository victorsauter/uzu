using System.Text.RegularExpressions;
using Uzu.Api.Features.DemoData;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Organizations;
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
    internal static IEnumerable<DateTimeOffset> GenerationTimes() =>
        from day in Enumerable.Range(0, 7)
        from hour in Hours
        select WeeklyRecurrence.ToInstant(new DateOnly(2026, 11, 30).AddDays(day).ToDateTime(hour), Zone);

    private static DemoDataSet Build(DateTimeOffset now) => DemoDataBuilder.Build(now, new HomeAreaGrid(2));

    private static DateTime Local(DateTimeOffset instant) => TimeZoneInfo.ConvertTime(instant, Zone).DateTime;

    /// <summary>A weekday named in a text, in the singular or the plural.</summary>
    [GeneratedRegex(@"(?<habit>\b(?:le|les|chaque|tous les)\s+)?\b(?<day>lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche)s?\b", RegexOptions.IgnoreCase)]
    private static partial Regex Weekday();

    /// <summary>V2 spec §4.14: the approval of a demo organisation comes before what it allows, joining and walks.</summary>
    [Fact]
    public void An_approved_organisation_was_approved_before_anyone_joined_it_and_the_others_never_were()
    {
        foreach (var now in GenerationTimes())
        {
            var set = Build(now);
            Assert.Contains(set.Organizations, o => o.Status == OrganizationStatus.Approved);
            Assert.Contains(set.Organizations, o => o.Status != OrganizationStatus.Approved);
            foreach (var organization in set.Organizations)
            {
                if (organization.Status != OrganizationStatus.Approved)
                {
                    Assert.Null(organization.ApprovedAt);
                    continue;
                }

                var approvedAt = Assert.NotNull(organization.ApprovedAt);
                Assert.InRange(approvedAt, set.CreatedAt[organization], now);
                Assert.All(
                    set.Memberships.Where(m => m.OrganizationId == organization.Id && m.Role != MembershipRole.Owner),
                    m => Assert.True(approvedAt < set.CreatedAt[m]));
                Assert.All(
                    set.Walks.Where(w => w.OrganizationId == organization.Id),
                    w => Assert.True(approvedAt < set.CreatedAt[w]));
            }
        }
    }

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
    public void The_set_has_at_least_35_visible_souvenirs()
    {
        var set = Build(GenerationTimes().First());

        Assert.True(set.Souvenirs.Count(s => s.RemovedAt is null) >= 35);
    }

    [Fact]
    public void Twenty_two_people_have_a_drawn_avatar_and_fifty_expect_a_photo()
    {
        var people = Build(GenerationTimes().First()).Users.Select(u => u.ProviderSubject[DemoDataBuilder.SubjectPrefix.Length..]).ToList();

        Assert.Equal(22, DemoPeople.DrawnAvatars.Count);
        Assert.All(DemoPeople.DrawnAvatars.Keys, key => Assert.Contains(key, people));
        Assert.Equal(50, people.Count(key => !DemoPeople.DrawnAvatars.ContainsKey(key)));
    }

    /// <summary>A real face is never attached to a character who plays a bad role: they all have a drawn avatar.</summary>
    [Fact]
    public void Whoever_plays_a_bad_role_has_a_drawn_avatar()
    {
        var set = Build(GenerationTimes().First());

        var bad = set.Reports.Select(r => r.TargetUserId)
            // The humans of a reported dog.
            .Concat(set.Reports.Where(r => r.TargetDogId is not null)
                .SelectMany(r => set.DogMembers.Where(m => m.DogId == r.TargetDogId).Select(m => (Guid?)m.UserId)))
            .Concat(set.Blocks.Select(b => (Guid?)b.BlockedId))
            .Concat(set.Users.Where(u => u.Status != UserStatus.Active).Select(u => (Guid?)u.Id))
            // Authors of removed content (a reported comment, spam included, makes its author a report target).
            .Concat(set.Souvenirs.Where(s => s.RemovedAt is not null).Select(s => (Guid?)s.AuthorId))
            .Concat(set.Comments.Where(c => c.RemovedAt is not null).Select(c => c.AuthorId))
            .Concat(set.CareRequests.Where(r => r.RemovedAt is not null).Select(r => r.CreatedById))
            .Concat(set.Comments.Where(c => c.Text.Contains("croquettes gratuites", StringComparison.Ordinal)).Select(c => c.AuthorId))
            .OfType<Guid>()
            .Distinct()
            .Select(id => set.Users.Single(u => u.Id == id).ProviderSubject[DemoDataBuilder.SubjectPrefix.Length..])
            .ToList();

        Assert.Contains("kevin-ritter", bad);
        Assert.Contains("dylan-pfister", bad);
        Assert.All(bad, key => Assert.True(DemoPeople.DrawnAvatars.ContainsKey(key), key));
    }

    [Fact]
    public void A_drawn_avatar_uses_its_own_seed_when_it_has_one_and_the_subject_otherwise()
    {
        var set = Build(GenerationTimes().First());

        Assert.All(set.Users, user =>
        {
            var key = user.ProviderSubject[DemoDataBuilder.SubjectPrefix.Length..];
            var picture = set.Pictures.Single(p => p.Target == user && p.Kind == DemoImageKind.Avatar);
            Assert.Equal(DemoPeople.DrawnAvatars.GetValueOrDefault(key) ?? user.ProviderSubject, picture.AvatarSeed);
        });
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
