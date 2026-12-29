using System.Net.Http.Json;
using System.Text.Json;
using Uzu.Api.Features.DemoData;
using Uzu.Api.Features.Dogs;
using Uzu.Api.Features.Messages;
using Uzu.Api.Features.Organizations;
using Uzu.Api.Features.Reports;
using Uzu.Api.Features.Users;
using Uzu.Api.Features.Walks;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.DemoData;

/// <summary>The generated data set respects every business rule of the specification, as if created through the API.</summary>
public sealed class DemoDataInvariantTests(ApiFixture fixture) : DemoDataTestBase(fixture)
{
    private static readonly RegistrationStatus[] Active = [RegistrationStatus.Pending, RegistrationStatus.Accepted];

    [Fact]
    public async Task Walks_and_registrations_respect_sizes_capacity_and_access()
    {
        await GenerateAsync();
        var now = DateTimeOffset.UtcNow;
        var (walks, registrations, dogs, members) = await WithDbAsync(async db => (
            await db.Walks.AsNoTracking().ToListAsync(Ct),
            await db.Registrations.AsNoTracking().ToListAsync(Ct),
            (await db.Dogs.AsNoTracking().ToListAsync(Ct)).ToDictionary(d => d.Id),
            (await db.DogMembers.AsNoTracking().Where(m => m.Role == DogMemberRole.Owner).Select(m => new { m.DogId, m.UserId }).ToListAsync(Ct))
                .Select(m => (m.DogId, m.UserId)).ToHashSet()));

        foreach (var walk in walks)
        {
            var mine = registrations.Where(r => r.WalkId == walk.Id).ToList();
            var accepted = mine.Where(r => r.Status == RegistrationStatus.Accepted).ToList();

            // The human of a registration is an owner of the dog, not necessarily the first (ADR 0042).
            Assert.InRange(accepted.Count, 0, walk.MaxDogs);
            Assert.All(mine, r => Assert.Contains((r.DogId!.Value, r.UserId), members));
            Assert.All(mine.Where(r => Active.Contains(r.Status)), r => Assert.Contains(dogs[r.DogId!.Value].Size, walk.AllowedSizes));
            Assert.Equal(mine.Count(r => Active.Contains(r.Status)), mine.Where(r => Active.Contains(r.Status)).Select(r => r.DogId).Distinct().Count());

            // Open walks accept at once; pending requests only on upcoming walks with approval.
            Assert.All(mine.Where(r => r.Status == RegistrationStatus.Pending), _ =>
            {
                Assert.Equal(WalkAccess.Approval, walk.Access);
                Assert.True(walk.StartsAt > now);
            });

            // Field limits of the API (spec §3, WalkRequests).
            Assert.InRange(walk.Title.Length, Walk.TitleMinLength, Walk.TitleMaxLength);
            Assert.InRange(walk.Description.Length, 0, Walk.DescriptionMaxLength);
            Assert.InRange(walk.Rules.Length, 0, Walk.RulesMaxLength);
            Assert.InRange(walk.LocationLabel.Length, 1, Walk.LocationLabelMaxLength);
            Assert.InRange(walk.DurationMinutes, Walk.MinDurationMinutes, Walk.MaxDurationMinutes);
            Assert.InRange(walk.MaxDogs, Walk.MinDogs, Walk.MaxDogsLimit);
            Assert.NotEmpty(walk.AllowedSizes);
            Assert.Equal(walk.AllowedSizes.Distinct().Order(), walk.AllowedSizes);
            Assert.InRange(DistanceKm(walk.Location.Y, walk.Location.X), 0, 15);
            Assert.True(walk.CreatedAt <= now && walk.CreatedAt < walk.StartsAt);
            Assert.All(mine, r => Assert.True(r.CreatedAt >= walk.CreatedAt && r.CreatedAt <= now && r.CreatedAt <= walk.StartsAt));
        }

        var upcoming = walks.Where(w => w.StartsAt > now).ToList();
        var past = walks.Where(w => w.StartsAt <= now).ToList();
        Assert.All(upcoming, w => Assert.True(w.StartsAt <= now.AddDays(22)));
        Assert.All(past, w => Assert.True(w.StartsAt >= now.AddDays(-43)));
        Assert.Contains(upcoming, w => w.StartsAt < now.AddDays(1));
        Assert.Contains(upcoming, w => w.Status == WalkStatus.Scheduled && registrations.Count(r => r.WalkId == w.Id && r.Status == RegistrationStatus.Accepted) == w.MaxDogs);
        Assert.Single(upcoming, w => w.Status == WalkStatus.Cancelled);
        Assert.Contains(upcoming, w => w.AllowedSizes.SequenceEqual([DogSize.Small]));
        Assert.Contains(upcoming, w => w.AllowedSizes.SequenceEqual([DogSize.Large]));
        Assert.Contains(upcoming, w => registrations.Any(r => r.WalkId == w.Id && r.Status == RegistrationStatus.Pending));
        Assert.Contains(walks, w => w.Access == WalkAccess.Open && w.OrganizationId is null);
        Assert.Contains(walks, w => w.Access == WalkAccess.Approval && w.OrganizationId is null);
    }

    [Fact]
    public async Task Professional_walks_belong_to_approved_organisations_and_are_for_members_only()
    {
        await GenerateAsync();
        var (walks, registrations, organizations, memberships) = await WithDbAsync(async db => (
            await db.Walks.AsNoTracking().ToListAsync(Ct),
            await db.Registrations.AsNoTracking().ToListAsync(Ct),
            (await db.Organizations.AsNoTracking().ToListAsync(Ct)).ToDictionary(o => o.Id),
            await db.Memberships.AsNoTracking().ToListAsync(Ct)));

        bool IsAccepted(Guid organizationId, Guid userId, params MembershipRole[] roles) => memberships.Any(m =>
            m.OrganizationId == organizationId && m.UserId == userId && m.Status == MembershipStatus.Accepted && (roles.Length == 0 || roles.Contains(m.Role)));

        var professional = walks.Where(w => w.OrganizationId is not null).ToList();
        Assert.NotEmpty(professional);
        foreach (var walk in professional)
        {
            var organizationId = walk.OrganizationId!.Value;
            Assert.Equal(OrganizationStatus.Approved, organizations[organizationId].Status);
            Assert.True(IsAccepted(organizationId, walk.OrganizerId!.Value, MembershipRole.Owner, MembershipRole.Educator));
            Assert.All(registrations.Where(r => r.WalkId == walk.Id && r.UserId != walk.OrganizerId && Active.Contains(r.Status)),
                r => Assert.True(IsAccepted(organizationId, r.UserId)));
        }

        foreach (var organization in organizations.Values)
        {
            var members = memberships.Where(m => m.OrganizationId == organization.Id).ToList();
            var owner = Assert.Single(members, m => m.Role == MembershipRole.Owner);
            Assert.Equal((organization.CreatedById, MembershipStatus.Accepted), (owner.UserId, owner.Status));
            Assert.Equal(members.Count(m => m.Status != MembershipStatus.Declined), members.Where(m => m.Status != MembershipStatus.Declined).Select(m => m.UserId).Distinct().Count());
            Assert.All(members.Where(m => m.Status != MembershipStatus.Accepted), m => Assert.Equal(MembershipRole.Member, m.Role));
            Assert.InRange(organization.Name.Length, Organization.NameMinLength, Organization.NameMaxLength);

            // An approved one carries the date of its approval, which locks its name and kind (V2 spec §4.14).
            Assert.Equal(organization.Status == OrganizationStatus.Approved, organization.ApprovedAt is not null);
            Assert.Equal(organization.ApprovedAt, organization.LastApprovedAt);
            if (organization.Status == OrganizationStatus.Approved && walks.Any(w => w.OrganizationId == organization.Id))
            {
                Assert.InRange(members.Count(m => m.Status == MembershipStatus.Accepted && m.Role == MembershipRole.Member), 5, 20);
                Assert.InRange(members.Count(m => m.Status == MembershipStatus.Pending), 1, 3);
            }
            else if (organization.Status != OrganizationStatus.Approved)
            {
                Assert.DoesNotContain(walks, w => w.OrganizationId == organization.Id);
            }
        }

        // Four organisations with walks, a kennel and a grooming salon with a page and no member (V2).
        Assert.Equal(6, organizations.Values.Count(o => o.Status == OrganizationStatus.Approved));
        Assert.Equal(1, organizations.Values.Count(o => o.Status == OrganizationStatus.Pending));
        Assert.All(organizations.Values.GroupBy(o => o.CreatedById), g => Assert.True(g.Count(o => o.Status == OrganizationStatus.Pending) <= Organization.MaxPendingPerUser));
    }

    [Fact]
    public async Task Series_threads_blocks_and_reports_are_consistent()
    {
        await GenerateAsync();
        var now = DateTimeOffset.UtcNow;
        var (walks, registrations, messages, blocks, reports, series) = await WithDbAsync(async db => (
            await db.Walks.AsNoTracking().ToListAsync(Ct),
            await db.Registrations.AsNoTracking().ToListAsync(Ct),
            await db.Messages.AsNoTracking().Where(m => m.Conversation.Kind == Features.Conversations.ConversationKind.Walk).ToListAsync(Ct),
            await db.Blocks.AsNoTracking().ToListAsync(Ct),
            await db.Reports.AsNoTracking().Where(r => r.ContentKind == null).ToListAsync(Ct),
            await db.WalkSeries.AsNoTracking().ToListAsync(Ct)));

        // Never more than one upcoming walk per series (spec §4.5), all by the series' organizer.
        foreach (var one in series)
        {
            var occurrences = walks.Where(w => w.SeriesId == one.Id).ToList();
            Assert.Equal(3, occurrences.Count);
            Assert.Single(occurrences, w => w.StartsAt > now);
            Assert.All(occurrences, w => Assert.Equal(one.OrganizerId, w.OrganizerId));
            Assert.True(one.Active);
        }

        // Threads: only the organizer and owners of accepted dogs write (spec §4.4), before now.
        foreach (var thread in messages.GroupBy(m => m.ConversationId))
        {
            var walk = walks.Single(w => w.Id == thread.Key);
            var writers = registrations.Where(r => r.WalkId == walk.Id && r.Status == RegistrationStatus.Accepted).Select(r => r.UserId).Append(walk.OrganizerId!.Value).ToHashSet();
            Assert.InRange(thread.Count(), 3, 15);
            Assert.True(thread.Select(m => m.AuthorId).Distinct().Count() >= 2);
            Assert.All(thread, m =>
            {
                Assert.Contains(m.AuthorId!.Value, writers);
                Assert.InRange(m.Text.Length, 1, Message.TextMaxLength);
                Assert.DoesNotContain("{", m.Text, StringComparison.Ordinal);
                Assert.True(m.CreatedAt < now && m.CreatedAt > walk.CreatedAt);
            });
            Assert.Equal(thread.Count(), thread.Select(m => m.CreatedAt).Distinct().Count());
            Assert.NotEqual(WalkStatus.Cancelled, walk.Status);
        }

        Assert.Contains(messages, m => walks.Single(w => w.Id == m.ConversationId).StartsAt > now);
        Assert.Contains(messages, m => walks.Single(w => w.Id == m.ConversationId).StartsAt <= now && m.CreatedAt > walks.Single(w => w.Id == m.ConversationId).StartsAt);

        // Blocked people never registered to the blocker's walks (spec §4.7).
        Assert.All(blocks, b => Assert.NotEqual(b.BlockerId, b.BlockedId));
        foreach (var block in blocks)
        {
            Assert.DoesNotContain(registrations, r => r.UserId == block.BlockedId && walks.Single(w => w.Id == r.WalkId).OrganizerId == block.BlockerId);
        }

        // The blocker sees the warning somewhere: a blocked person is accepted on someone else's upcoming walk.
        Assert.Contains(registrations, r => r.Status == RegistrationStatus.Accepted
            && blocks.Any(b => b.BlockedId == r.UserId && walks.Single(w => w.Id == r.WalkId) is var walk && walk.StartsAt > now && walk.OrganizerId != b.BlockerId));

        // V1 reports: one target at least, never oneself, the four V1 types (the reports about content are checked in Covers_v2_content).
        ReportType[] v1Types = [ReportType.IncidentNoInjury, ReportType.Altercation, ReportType.BiteOrInjury, ReportType.HumanBehavior];
        Assert.Equal(v1Types.Order(), reports.Select(r => r.Type).Order());
        Assert.Equal(3, reports.Select(r => r.Status).Distinct().Count());
        Assert.All(reports, r =>
        {
            Assert.True(r.TargetUserId is not null || r.TargetDogId is not null || r.WalkId is not null);
            Assert.NotEqual(r.ReporterId, r.TargetUserId);
            Assert.InRange(r.Facts.Length, Report.FactsMinLength, Report.FactsMaxLength);
        });
    }

    [Fact]
    public async Task People_and_dogs_are_valid_profiles()
    {
        await GenerateAsync();
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        var (users, dogs, educators, links) = await WithDbAsync(async db => (
            await db.Users.AsNoTracking().ToListAsync(Ct),
            await db.Dogs.AsNoTracking().ToListAsync(Ct),
            await db.Memberships.Where(m => m.Status == MembershipStatus.Accepted && m.Role != MembershipRole.Member).Select(m => m.UserId).Distinct().ToListAsync(Ct),
            await db.DogMembers.AsNoTracking().ToListAsync(Ct)));

        // Every dog has exactly one primary owner (spec §4.9), co-owners are owners, carers are regular carers who are not primary.
        Assert.All(dogs, d => Assert.Single(links, m => m.DogId == d.Id && m.IsPrimary && m.Role == DogMemberRole.Owner));
        Assert.All(links.Where(m => m.Role == DogMemberRole.Carer), m => Assert.False(m.IsPrimary));
        Assert.Contains(links, m => m.Role == DogMemberRole.Carer);
        Assert.Contains(links, m => m.Role == DogMemberRole.Owner && !m.IsPrimary);

        Assert.Equal(users.Count, users.Select(u => u.ProviderSubject).Distinct().Count());
        Assert.All(users, u =>
        {
            Assert.Equal(IdentityProvider.Dev, u.Provider);
            Assert.InRange(u.DisplayName.Length, 1, User.DisplayNameMaxLength);
            Assert.InRange(u.Bio.Length, 0, User.BioMaxLength);
            Assert.Null(u.Email);
            Assert.Equal(UserStatus.Active, u.Status);
            var withoutDog = educators.Contains(u.Id) || DemoPeople.Members.Any(m => u.ProviderSubject == DemoDataBuilder.SubjectPrefix + m.Key);
            var count = links.Count(m => m.UserId == u.Id && m.Role == DogMemberRole.Owner);
            Assert.InRange(count, withoutDog ? 0 : 1, withoutDog ? 3 : 3);
        });
        Assert.True(users.Count(u => u.Bio.Length > 0) > users.Count / 2);

        Assert.All(dogs, d =>
        {
            Assert.InRange(d.Name.Length, 1, Dog.NameMaxLength);
            Assert.InRange(d.Breed!.Length, 1, Dog.BreedMaxLength);
            Assert.InRange(d.Description.Length, 0, Dog.DescriptionMaxLength);
            Assert.True(d.BirthDate < today && d.BirthDate > today.AddYears(-16));
        });

        // Realistic behaviour: most dogs easygoing and not reactive, a few strongly reactive.
        Assert.True(dogs.Count(d => d.Sociability == Sociability.Easygoing) > dogs.Count * 0.6);
        Assert.True(dogs.Count(d => d.Reactivity == Reactivity.None) > dogs.Count * 0.6);
        Assert.InRange(dogs.Count(d => d.Reactivity == Reactivity.Strong), 2, 6);
        Assert.All(Enum.GetValues<DogSize>(), size => Assert.True(dogs.Count(d => d.Size == size) >= 15));
        Assert.Contains(dogs, d => d.BirthDate > today.AddYears(-1));
        Assert.Contains(dogs, d => d.BirthDate < today.AddYears(-11));
    }

    [Fact]
    public async Task A_shared_dog_is_registered_by_its_other_owner_and_its_first_owner_sees_it()
    {
        await GenerateAsync();
        var now = DateTimeOffset.UtcNow;
        var (links, registrations) = await WithDbAsync(async db => (
            await db.DogMembers.AsNoTracking().ToListAsync(Ct),
            await db.Registrations.AsNoTracking().Include(r => r.Walk)
                .Where(r => r.Status == RegistrationStatus.Accepted || r.Status == RegistrationStatus.Pending).ToListAsync(Ct)));

        // A dog with two humans, registered to an upcoming walk by the one who joined second.
        var shared = links.GroupBy(m => m.DogId).Where(g => g.Count() == 2).ToList();
        Assert.NotEmpty(shared);
        var (registration, firstOwnerId) = shared
            .SelectMany(g => registrations
                .Where(r => r.DogId == g.Key && r.Walk.StartsAt > now && r.UserId == g.OrderBy(m => m.CreatedAt).Last().UserId)
                .Select(r => (Registration: r, FirstOwnerId: g.OrderBy(m => m.CreatedAt).First().UserId)))
            .First();

        // Signed in as the first owner, the walk shows the registration and who made it.
        var subject = await WithDbAsync(db => db.Users.Where(u => u.Id == firstOwnerId).Select(u => u.ProviderSubject).SingleAsync(Ct));
        var client = await SignInAsDemoAsync(subject);
        var walk = await client.GetFromJsonAsync<WalkDetailResponse>($"/api/v1/walks/{registration.WalkId}", Json, Ct);
        var seen = Assert.Single(walk!.MyDogsRegistrations, r => r.DogId == registration.DogId);
        Assert.Equal((registration.Id, registration.UserId), (seen.Id, seen.RegisteredBy.Id));
        Assert.DoesNotContain(walk.MyRegistrations, r => r.Id == registration.Id);
    }

    /// <summary>Great-circle distance from Seppois-le-Haut, in kilometres.</summary>
    private static double DistanceKm(double latitude, double longitude)
    {
        static double Rad(double degrees) => degrees * Math.PI / 180;
        var dLat = Rad(latitude - SeppoisLatitude);
        var dLng = Rad(longitude - SeppoisLongitude);
        var h = (Math.Sin(dLat / 2) * Math.Sin(dLat / 2))
            + (Math.Cos(Rad(SeppoisLatitude)) * Math.Cos(Rad(latitude)) * Math.Sin(dLng / 2) * Math.Sin(dLng / 2));
        return 2 * 6371 * Math.Asin(Math.Sqrt(h));
    }

    [Fact]
    public async Task Covers_v2_content()
    {
        await GenerateAsync();
        var now = DateTimeOffset.UtcNow;

        // The map of a newcomer (no area, default point) shows every kind of pin, within the radius it asks for.
        var newcomer = (await SignedInAsync("newcomer", "Nouveau")).Client;
        var places = (await newcomer.GetFromJsonAsync<List<JsonElement>>("/api/v1/places?radiusKm=30&limit=200", Json, Ct))!;
        Assert.Equal(
            Enum.GetNames<Features.Places.PlaceKind>().Order(),
            places.Select(p => p.GetProperty("kind").GetString()!).Distinct().Order());
        Assert.All(places.Where(p => p.GetProperty("kind").GetString() is "Carer" or "CareRequest"), p =>
        {
            Assert.True(p.GetProperty("approximate").GetBoolean());
            Assert.True(p.GetProperty("radiusMeters").GetInt32() > 0);
        });
        Assert.All(places.Where(p => p.GetProperty("kind").GetString() is "Club" or "Kennel" or "Professional"), p =>
            Assert.False(p.GetProperty("approximate").GetBoolean()));

        // Its feed: souvenirs and every automatic card.
        var kinds = new HashSet<string>();
        string? cursor = null;
        do
        {
            var page = await newcomer.GetFromJsonAsync<JsonElement>("/api/v1/feed?limit=50" + (cursor is null ? "" : "&before=" + Uri.EscapeDataString(cursor)), Json, Ct);
            kinds.UnionWith(page.GetProperty("items").EnumerateArray().Select(i => i.GetProperty("kind").GetString()!));
            cursor = page.GetProperty("next").GetString();
        }
        while (cursor is not null);
        Assert.Equal(Enum.GetNames<Features.Feed.FeedItemKind>().Order(), kinds.Order());

        // Marie Schmitt, the account to sign in with to see everything: conversations of every kind, some unread, friends,
        // requests received and sent, the two kinds of suggestion.
        var marie = await SignInAsDemoAsync("demo-marie-schmitt");
        var inbox = (await marie.GetFromJsonAsync<JsonElement>("/api/v1/me/conversations?limit=100", Json, Ct)).GetProperty("items");
        Assert.Equal(
            Enum.GetNames<Features.Conversations.ConversationKind>().Order(),
            inbox.EnumerateArray().Select(c => c.GetProperty("kind").GetString()!).Distinct().Order());
        Assert.Contains(inbox.EnumerateArray(), c => c.GetProperty("unreadCount").GetInt32() > 0);
        var unread = await marie.GetFromJsonAsync<JsonElement>("/api/v1/me/conversations/unread-count", Json, Ct);
        Assert.True(unread.GetProperty("walks").GetInt32() > 0 && unread.GetProperty("direct").GetInt32() > 0 && unread.GetProperty("care").GetInt32() > 0);
        Assert.True((await marie.GetFromJsonAsync<JsonElement>("/api/v1/me/friends?limit=50", Json, Ct)).GetProperty("items").GetArrayLength() >= 7);
        Assert.Equal(3, (await marie.GetFromJsonAsync<JsonElement>("/api/v1/me/friend-requests?direction=Received", Json, Ct)).GetProperty("items").GetArrayLength());
        Assert.Equal(2, (await marie.GetFromJsonAsync<JsonElement>("/api/v1/me/friend-requests?direction=Sent", Json, Ct)).GetProperty("items").GetArrayLength());
        var suggestions = await marie.GetFromJsonAsync<List<JsonElement>>("/api/v1/me/friend-suggestions?limit=50", Json, Ct);
        Assert.Equal(
            Enum.GetNames<Features.Friends.FriendSuggestionReason>().Order(),
            suggestions!.Select(s => s.GetProperty("reason").GetString()!).Distinct().Order());

        // The sender of the ignored request still sees it sent; the addressee does not see it.
        var kevin = await SignInAsDemoAsync("demo-kevin-ritter");
        Assert.Contains(
            (await kevin.GetFromJsonAsync<JsonElement>("/api/v1/me/friend-requests?direction=Sent", Json, Ct)).GetProperty("items").EnumerateArray(),
            r => r.GetProperty("user").GetProperty("displayName").GetString() == "Marie Schmitt");

        var (users, friendships, souvenirs, requests, applications, cares, reviews, reports, dogs, links, organizations, conversations) = await WithDbAsync(async db => (
            await db.Users.AsNoTracking().ToListAsync(Ct),
            await db.Friendships.AsNoTracking().ToListAsync(Ct),
            await db.Souvenirs.AsNoTracking().Include(s => s.Dogs).Include(s => s.Photos).ToListAsync(Ct),
            await db.CareRequests.AsNoTracking().ToListAsync(Ct),
            await db.CareApplications.AsNoTracking().ToListAsync(Ct),
            await db.Cares.AsNoTracking().ToListAsync(Ct),
            await db.CareReviews.AsNoTracking().ToListAsync(Ct),
            await db.Reports.AsNoTracking().ToListAsync(Ct),
            await db.Dogs.AsNoTracking().ToListAsync(Ct),
            await db.DogMembers.AsNoTracking().ToListAsync(Ct),
            await db.Organizations.AsNoTracking().Include(o => o.Photos).ToListAsync(Ct),
            await db.Conversations.AsNoTracking().ToListAsync(Ct)));

        // Friendships: friends, a request received, sent and ignored.
        Assert.Contains(friendships, f => f.Status == Features.Friends.FriendshipStatus.Accepted);
        Assert.Contains(friendships, f => f.Status == Features.Friends.FriendshipStatus.Pending && f.IgnoredAt is null);
        Assert.Contains(friendships, f => f.Status == Features.Friends.FriendshipStatus.Pending && f.IgnoredAt is not null);
        Assert.Contains(friendships, f => f.Message is not null);

        // Souvenirs: both audiences, linked to a walk and to a care, tagged, out of the feed, removed, erased.
        Assert.Equal(Enum.GetValues<Features.Souvenirs.SouvenirAudience>().Order(), souvenirs.Select(s => s.Audience).Distinct().Order());
        Assert.Contains(souvenirs, s => s.WalkId is not null);
        Assert.Contains(souvenirs, s => s.CareId is not null);
        Assert.Contains(souvenirs, s => s.Dogs.Count >= 2);
        Assert.Contains(souvenirs, s => !s.ShowInFeed);
        Assert.Contains(souvenirs, s => s.RemovedAt is not null && s.Photos.All(p => p.PurgedAt is null));
        Assert.Contains(souvenirs, s => s.RemovedAt is not null && s.Photos.All(p => p.PurgedAt is not null));
        Assert.True(await WithDbAsync(db => db.SouvenirReactions.AnyAsync(Ct)) && await WithDbAsync(db => db.Comments.AnyAsync(Ct)));

        // Care: every state of a request, of a care and of an application, a care in progress, a series, reviews in every state.
        Assert.Equal(Enum.GetValues<Features.Care.CareRequestStatus>().Order(), requests.Select(r => r.Status).Distinct().Order());
        Assert.Equal(Enum.GetValues<Features.Care.CareStatus>().Order(), cares.Select(c => c.Status).Distinct().Order());
        Assert.Equal(Enum.GetValues<Features.Care.CareApplicationStatus>().Order(), applications.Select(a => a.Status).Distinct().Order());
        Assert.Equal(Enum.GetValues<Features.Care.CareApplicationOrigin>().Order(), applications.Select(a => a.Origin).Distinct().Order());
        Assert.Equal(Enum.GetValues<Features.Users.CareKind>().Order(), requests.Select(r => r.Kind).Distinct().Order());
        Assert.Contains(cares, c => c.Status == Features.Care.CareStatus.Scheduled && c.StartsAt <= now && c.EndsAt > now);
        Assert.Contains(cares, c => c.Status == Features.Care.CareStatus.Scheduled && c.StartsAt > now);
        Assert.Contains(requests, r => r.RepeatWeekly && cares.Count(c => c.CareRequestId == r.Id && c.Status == Features.Care.CareStatus.Completed) >= 2);
        Assert.Contains(requests, r => r.IsPublished && r.Status == Features.Care.CareRequestStatus.Open && r.StartsAt > now);
        Assert.Contains(requests, r => !r.IsPublished && r.TargetUserId is not null && r.Status == Features.Care.CareRequestStatus.Open);
        Assert.Contains(requests, r => r.RemovedAt is not null);
        Assert.Contains(reviews, r => r.PublishedAt is not null);
        Assert.Contains(reviews, r => r.PublishedAt is null && reviews.Count(o => o.CareRequestId == r.CareRequestId) == 1);
        Assert.Contains(reviews, r => r.PublishedAt is not null && reviews.Count(o => o.CareRequestId == r.CareRequestId) == 2);

        // Conversations of every kind, a care conversation per application.
        Assert.Equal(Enum.GetValues<Features.Conversations.ConversationKind>().Order(), conversations.Select(c => c.Kind).Distinct().Order());
        Assert.Equal(applications.Count, conversations.Count(c => c.CareApplicationId is not null));

        // Reports about content: every kind, every type, every state.
        var contentReports = reports.Where(r => r.ContentKind is not null).ToList();
        Assert.Equal(Enum.GetValues<ReportContentKind>().Order(), contentReports.Select(r => r.ContentKind!.Value).Distinct().Order());
        Assert.Equal(Enum.GetValues<ReportType>().Order(), reports.Select(r => r.Type).Distinct().Order());
        Assert.Equal(Enum.GetValues<ReportStatus>().Order(), reports.Select(r => r.Status).Distinct().Order());
        Assert.All(contentReports, r => Assert.True(r.ContentId is not null && r.ContentSnapshot is { Length: > 0 }));

        // Profiles: interests, areas, several members without a dog, carers (on the map, hidden, unavailable).
        Assert.True(users.Count(u => u.InterestTags.Count > 0) >= 30);
        Assert.True(users.Count(u => u.HomeArea is not null) >= 40);
        Assert.Contains(users, u => u.HomeArea is null);
        Assert.Contains(users, u => !u.ShowLastActive);
        Assert.True(users.Count(u => !links.Any(m => m.UserId == u.Id && m.Role == DogMemberRole.Owner)) >= 10);
        var profiles = await WithDbAsync(db => db.CarerProfiles.AsNoTracking().ToListAsync(Ct));
        Assert.True(profiles.Count(p => p.IsAvailable && p.ShowOnMap) >= 8);
        Assert.Contains(profiles, p => p.IsAvailable && !p.ShowOnMap);
        Assert.Contains(profiles, p => !p.IsAvailable);
        Assert.Equal(Enum.GetValues<Features.Users.Housing>().Where(h => h != Features.Users.Housing.Other).Order(), profiles.Select(p => p.Housing!.Value).Where(h => h != Features.Users.Housing.Other).Distinct().Order());
        Assert.All(Enum.GetValues<DogSize>(), size => Assert.Contains(profiles, p => p.AcceptedSizes.Contains(size)));

        // Dogs: « Il adore », category 1 and 2, co-owners, a regular carer, a recent dog, a birthday today.
        Assert.True(dogs.Count(d => d.FavoriteToy is not null || d.FavoriteTreat is not null || d.FavoriteTerrain is not null) >= 20);
        Assert.Contains(dogs, d => d.LegalCategory == DogLegalCategory.Category1);
        Assert.Contains(dogs, d => d.LegalCategory == DogLegalCategory.Category2);
        Assert.Contains(dogs, d => d.CreatedAt > now.AddDays(-14));
        var parisToday = DateOnly.FromDateTime(TimeZoneInfo.ConvertTime(now, TimeZoneInfo.FindSystemTimeZoneById("Europe/Paris")).DateTime);
        Assert.Contains(dogs, d => d.BirthDate is { } b && b.Month == parisToday.Month && b.Day == parisToday.Day);

        // Organisations: one approved page of each kind, with an exact point, an address, contacts and photos.
        foreach (var kind in Enum.GetValues<OrganizationKind>())
        {
            Assert.Contains(organizations, o => o.Kind == kind && o.Status == OrganizationStatus.Approved
                && o.Location is not null && o.AddressLabel is not null && (o.Phone is not null || o.Website is not null || o.PublicEmail is not null) && o.Photos.Count > 0);
        }
    }

    [Fact]
    public async Task V2_data_follows_the_rules_of_the_api()
    {
        await GenerateAsync();
        var grid = new Features.Users.HomeAreaGrid(2);
        var (users, friendships, links, cares, requests, conversations, members, photos, souvenirs, careDogs, requestApplications) = await WithDbAsync(async db => (
            await db.Users.AsNoTracking().ToListAsync(Ct),
            await db.Friendships.AsNoTracking().ToListAsync(Ct),
            await db.DogMembers.AsNoTracking().ToListAsync(Ct),
            await db.Cares.AsNoTracking().ToListAsync(Ct),
            await db.CareRequests.AsNoTracking().ToListAsync(Ct),
            await db.Conversations.AsNoTracking().ToListAsync(Ct),
            await db.ConversationMembers.AsNoTracking().ToListAsync(Ct),
            await db.Photos.AsNoTracking().ToListAsync(Ct),
            await db.Souvenirs.AsNoTracking().Include(s => s.Dogs).ToListAsync(Ct),
            await db.CareRequestDogs.AsNoTracking().ToListAsync(Ct),
            await db.CareApplications.AsNoTracking().ToListAsync(Ct)));
        var now = DateTimeOffset.UtcNow;

        // An area is the centre of a grid cell, with a commune; the position of a commune never is one.
        foreach (var user in users.Where(u => u.HomeArea is not null))
        {
            var cell = grid.Snap(user.HomeArea!.Y, user.HomeArea.X);
            Assert.Equal((cell.Latitude, cell.Longitude), (user.HomeArea.Y, user.HomeArea.X));
            Assert.InRange(user.HomeAreaLabel!.Length, User.HomeAreaLabelMinLength, User.HomeAreaLabelMaxLength);
        }

        Assert.All(users, u => Assert.True(u.InterestTags.Count <= User.MaxInterestTags && u.InterestTags.Distinct().Count() == u.InterestTags.Count));

        // Friendships: one row per pair, with its key, the right status fields, nobody befriends themselves or someone they block.
        Assert.Equal(friendships.Count, friendships.Select(f => f.PairKey).Distinct().Count());
        Assert.All(friendships, f =>
        {
            Assert.Equal(Features.Friends.Friendship.PairKeyOf(f.RequesterId, f.AddresseeId), f.PairKey);
            Assert.NotEqual(f.RequesterId, f.AddresseeId);
            Assert.Equal(f.Status == Features.Friends.FriendshipStatus.Accepted, f.AcceptedAt is not null);
        });

        // Dogs: one primary owner each, carers are not owners of the dogs they look after.
        foreach (var group in links.GroupBy(m => m.DogId))
        {
            Assert.Single(group, m => m.IsPrimary);
            Assert.Equal(group.Count(), group.Select(m => m.UserId).Distinct().Count());
        }

        // Cares: a request has one upcoming occurrence at most, with the dates of a care ordered; a request is created by an owner of each dog.
        foreach (var request in requests)
        {
            var mine = cares.Where(c => c.CareRequestId == request.Id).OrderBy(c => c.StartsAt).ToList();
            Assert.True(mine.Count(c => c.Status == Features.Care.CareStatus.Scheduled && c.StartsAt > now) <= 1);
            Assert.All(mine, c => Assert.True(c.EndsAt > c.StartsAt));
            Assert.All(careDogs.Where(d => d.CareRequestId == request.Id), d =>
                Assert.Contains(links, m => m.DogId == d.DogId && m.UserId == request.CreatedById && m.Role == DogMemberRole.Owner));
            Assert.True(request.IsPublished || request.TargetUserId is not null);
            Assert.Equal(request.IsPublished, request.Area is not null);
            Assert.Equal(request.Status is Features.Care.CareRequestStatus.Confirmed or Features.Care.CareRequestStatus.Completed
                || (request.Status == Features.Care.CareRequestStatus.Cancelled && mine.Count > 0), mine.Count > 0);
        }

        // Conversations: a direct conversation has its pair key and its two members, a care conversation the creator and the candidate.
        foreach (var conversation in conversations.Where(c => c.Kind != Features.Conversations.ConversationKind.Walk))
        {
            var mine = members.Where(m => m.ConversationId == conversation.Id).Select(m => m.UserId).ToList();
            Assert.Equal(2, mine.Count);
            if (conversation.Kind == Features.Conversations.ConversationKind.Direct)
            {
                Assert.Equal(Features.Friends.Friendship.PairKeyOf(mine[0], mine[1]), conversation.DirectKey);
                Assert.Contains(friendships, f => f.PairKey == conversation.DirectKey && f.Status == Features.Friends.FriendshipStatus.Accepted);
            }
            else
            {
                var application = requestApplications.Single(a => a.Id == conversation.CareApplicationId);
                var request = requests.Single(r => r.Id == application.CareRequestId);
                Assert.Equal(new[] { request.CreatedById!.Value, application.CarerId }.Order(), mine.Order());
            }
        }

        // Photos: attached to a souvenir or an organisation page, in order, with their two files unless erased.
        Assert.All(photos, p =>
        {
            Assert.True(p.SouvenirId is not null ^ p.OrganizationId is not null);
            Assert.NotEmpty(p.FileName);
            Assert.NotEmpty(p.ThumbnailFileName);
            Assert.Equal(p.PurgedAt is null, File.Exists(Path.Combine(Factory.PhotoPath, p.FileName)) && File.Exists(Path.Combine(Factory.PhotoPath, p.ThumbnailFileName)));
        });
        Assert.All(souvenirs, s =>
        {
            Assert.InRange(photos.Count(p => p.SouvenirId == s.Id), Features.Souvenirs.Souvenir.MinPhotos, Features.Souvenirs.Souvenir.MaxPhotos);
            Assert.True(s.Dogs.Count <= Features.Souvenirs.Souvenir.MaxDogs);
            Assert.Equal(photos.Count(p => p.SouvenirId == s.Id), photos.Where(p => p.SouvenirId == s.Id).Select(p => p.Position).Distinct().Count());
        });
    }
}
