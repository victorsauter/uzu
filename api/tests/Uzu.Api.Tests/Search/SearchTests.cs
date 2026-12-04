using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Uzu.Api.Features.Organizations;
using Uzu.Api.Features.Search;
using Uzu.Api.Tests.Infrastructure;
using Uzu.Api.Tests.Places;

namespace Uzu.Api.Tests.Search;

/// <summary>
/// <c>GET /search</c> (V2 spec §4.17, ADR 0057): which organisations and members a text finds, how they are ordered and
/// limited, and what the answer never contains.
/// </summary>
public sealed class SearchTests(ApiFixture fixture) : PlacesTestBase(fixture)
{
    private static Task<HttpResponseMessage> SearchAsync(Person viewer, string query) =>
        viewer.Client.GetAsync($"/api/v1/search?{query}", Ct);

    private static async Task<SearchResponse> SearchOkAsync(Person viewer, string query) =>
        await OkAsync<SearchResponse>(await SearchAsync(viewer, query));

    private static async Task<List<Guid>> MemberIdsAsync(Person viewer, string text) =>
        (await SearchOkAsync(viewer, $"q={Uri.EscapeDataString(text)}")).Members.Select(m => m.Id).ToList();

    private static async Task<List<Guid>> OrganizationIdsAsync(Person viewer, string text) =>
        (await SearchOkAsync(viewer, $"q={Uri.EscapeDataString(text)}")).Organizations.Select(o => o.Id).ToList();

    [Fact]
    public async Task The_text_is_validated()
    {
        var viewer = await PersonAsync("Viewer");

        await AssertValidationProblemAsync(await SearchAsync(viewer, ""), "q");
        await AssertValidationProblemAsync(await SearchAsync(viewer, "q="), "q");
        await AssertValidationProblemAsync(await SearchAsync(viewer, "q=a"), "q");
        await AssertValidationProblemAsync(await SearchAsync(viewer, "q=%20a%20"), "q");
        await AssertValidationProblemAsync(await SearchAsync(viewer, $"q={new string('a', 51)}"), "q");
        Assert.Equal(HttpStatusCode.OK, (await SearchAsync(viewer, $"q={new string('a', 50)}")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await SearchAsync(viewer, "q=%20ab%20")).StatusCode);

        // Position: both or neither, within range; limit within 1 to 20.
        await AssertValidationProblemAsync(await SearchAsync(viewer, "q=ab&lat=47.5"), "lng");
        await AssertValidationProblemAsync(await SearchAsync(viewer, "q=ab&lng=7.1"), "lat");
        await AssertValidationProblemAsync(await SearchAsync(viewer, "q=ab&lat=91&lng=7.1"), "lat");
        await AssertValidationProblemAsync(await SearchAsync(viewer, "q=ab&lat=47.5&lng=181"), "lng");
        await AssertValidationProblemAsync(await SearchAsync(viewer, "q=ab&limit=0"), "limit");
        await AssertValidationProblemAsync(await SearchAsync(viewer, "q=ab&limit=21"), "limit");
        Assert.Equal(HttpStatusCode.OK, (await SearchAsync(viewer, "q=ab&limit=20&lat=47.5&lng=7.1")).StatusCode);
    }

    [Fact]
    public async Task Authentication_is_required()
    {
        Assert.Equal(HttpStatusCode.Unauthorized, (await CreateClient().GetAsync("/api/v1/search?q=ab", Ct)).StatusCode);
    }

    [Fact]
    public async Task An_organization_is_found_ignoring_case_and_accents()
    {
        var viewer = await PersonAsync("Viewer");
        var owner = await PersonAsync("Owner");
        var id = await OrganizationAsync(owner, "Éducation canine du Sundgau", "Educator", KennelLatitude, KennelLongitude, city: "Sélestat");
        await OrganizationAsync(owner, "Pension du Lac", "Kennel", ClubLatitude, ClubLongitude);

        foreach (var text in new[] { "education", "EDUCATION", "éDUCATION", "canine du sund", "selestat", "SÉLESTAT" })
        {
            Assert.Equal([id], await OrganizationIdsAsync(viewer, text));
        }

        // Without position: no distance; the exact public point and the item fields are given.
        var found = Assert.Single((await SearchOkAsync(viewer, "q=education")).Organizations);
        Assert.Equal(("Éducation canine du Sundgau", OrganizationKind.Educator, "Sélestat"), (found.Name, found.Kind, found.City));
        Assert.Equal((KennelLatitude, KennelLongitude), (found.Latitude!.Value, found.Longitude!.Value), new PointComparer());
        Assert.Null(found.DistanceMeters);
        Assert.Null(found.PhotoUrl);
        Assert.Empty(await OrganizationIdsAsync(viewer, "xyz"));
    }

    [Fact]
    public async Task An_organization_carries_the_thumbnail_of_its_first_photo()
    {
        var viewer = await PersonAsync("Viewer");
        var owner = await PersonAsync("Owner");
        var id = await OrganizationAsync(owner, "Club canin", "Club", KennelLatitude, KennelLongitude);
        var first = await AddPhotoAsync(owner, id);
        await AddPhotoAsync(owner, id);

        var found = Assert.Single((await SearchOkAsync(viewer, "q=club")).Organizations);
        Assert.Equal(first.ThumbnailUrl, found.PhotoUrl);
        Assert.Equal((first.SmallThumbnailUrl, first.Placeholder), (found.PhotoThumbnailUrl, found.PhotoPlaceholder));
        Assert.NotNull(found.PhotoThumbnailUrl);
        Assert.NotNull(found.PhotoPlaceholder);
    }

    [Fact]
    public async Task An_organization_that_is_not_approved_is_not_found()
    {
        var viewer = await PersonAsync("Viewer");
        var owner = await PersonAsync("Owner");
        var pending = await OrganizationAsync(owner, "Club en attente", "Club", null, null, approve: false);
        var approved = await OrganizationAsync(owner, "Club approuvé", "Club", null, null);

        // Not even for its own owner or for an administrator: the list is the one every member sees.
        Assert.Equal([approved], await OrganizationIdsAsync(viewer, "club"));
        Assert.Equal([approved], await OrganizationIdsAsync(owner, "club"));
        var (admin, session) = await AdminAsync();
        var adminResult = await OkAsync<SearchResponse>(await admin.GetAsync("/api/v1/search?q=club", Ct));
        Assert.Equal([approved], adminResult.Organizations.Select(o => o.Id));
        Assert.DoesNotContain(pending, adminResult.Organizations.Select(o => o.Id));
        Assert.NotEqual(Guid.Empty, session.User.Id);

        // An organisation without a point is still found, without coordinates.
        var found = Assert.Single((await SearchOkAsync(viewer, "q=approuv%C3%A9&lat=47.5&lng=7.1")).Organizations);
        Assert.Equal((null, null, null), (found.Latitude, found.Longitude, found.DistanceMeters));
    }

    [Fact]
    public async Task Organizations_are_ordered_by_distance_with_a_position_and_by_name_without()
    {
        var viewer = await PersonAsync("Viewer");
        var owner = await PersonAsync("Owner");
        var near = await OrganizationAsync(owner, "Club Proche", "Club", KennelLatitude, KennelLongitude);
        var far = await OrganizationAsync(owner, "Club Lointain", "Club", ClubLatitude, ClubLongitude);
        var noPoint = await OrganizationAsync(owner, "Club Sans point", "Club", null, null);

        Assert.Equal([far, near, noPoint], await OrganizationIdsAsync(viewer, "club"));

        var around = await SearchOkAsync(viewer, $"q=club&lat={SeppoisLatitude}&lng={SeppoisLongitude}");
        Assert.Equal([near, far, noPoint], around.Organizations.Select(o => o.Id));
        Assert.InRange(around.Organizations[0].DistanceMeters!.Value, 6_000, 8_000);
        Assert.InRange(around.Organizations[1].DistanceMeters!.Value, 17_000, 20_000);
        Assert.Null(around.Organizations[2].DistanceMeters);
    }

    [Fact]
    public async Task A_member_is_found_by_display_name_and_by_the_name_of_a_dog_they_own()
    {
        var viewer = await PersonAsync("Viewer");
        var alice = await PersonAsync("Élodie Durand");
        await CreateDogAsync(alice.Client, ValidDog("Nala"));
        var matching = await CreateDogAsync(alice.Client, ValidDog("Éclair"));
        await CreateDogAsync(alice.Client, ValidDog("Zoé"));
        var bob = await PersonAsync("Bob");
        await CreateDogAsync(bob.Client, ValidDog("Rex"));

        // By display name, with accents and case ignored; her dogs are given (up to three), oldest first.
        var byName = Assert.Single((await SearchOkAsync(viewer, "q=elodie")).Members);
        Assert.Equal((alice.Id, "Élodie Durand", false, 0), (byName.Id, byName.DisplayName, byName.IsFriend, byName.MutualFriendsCount));
        Assert.Equal(["Nala", "Éclair", "Zoé"], byName.Dogs.Select(d => d.Name));

        // By a dog's name: the member is found and the dog that matches comes first.
        var byDog = Assert.Single((await SearchOkAsync(viewer, "q=ECLAIR")).Members);
        Assert.Equal(alice.Id, byDog.Id);
        Assert.Equal(matching.Id, byDog.Dogs[0].Id);
        Assert.Equal(["Éclair", "Nala", "Zoé"], byDog.Dogs.Select(d => d.Name));
        Assert.Equal([bob.Id], await MemberIdsAsync(viewer, "rex"));
    }

    [Fact]
    public async Task A_co_owner_is_found_through_the_dog_but_a_carer_is_not()
    {
        var viewer = await PersonAsync("Viewer");
        var owner = await PersonAsync("Owner");
        var coOwner = await PersonAsync("Co");
        var carer = await PersonAsync("Carer");
        var dog = await CreateDogAsync(owner.Client, ValidDog("Rocky"));
        await ShareDogAsync(owner.Client, dog.Id, coOwner, "Owner");
        await ShareDogAsync(owner.Client, dog.Id, carer, "Carer");

        Assert.Equal(new[] { owner.Id, coOwner.Id }.Order(), (await MemberIdsAsync(viewer, "rocky")).Order());
        Assert.DoesNotContain(carer.Id, await MemberIdsAsync(viewer, "rocky"));
    }

    [Fact]
    public async Task Up_to_three_dogs_are_shown_matching_ones_first()
    {
        var viewer = await PersonAsync("Viewer");
        var owner = await PersonAsync("Owner");
        foreach (var name in new[] { "Aaa", "Bbb", "Ccc", "Ddd Rex" })
        {
            await CreateDogAsync(owner.Client, ValidDog(name));
        }

        var member = Assert.Single((await SearchOkAsync(viewer, "q=rex")).Members);
        Assert.Equal(["Ddd Rex", "Aaa", "Bbb"], member.Dogs.Select(d => d.Name));
    }

    [Fact]
    public async Task The_viewer_is_not_in_the_results()
    {
        var viewer = await PersonAsync("Viewer Martin");
        var other = await PersonAsync("Other Martin");
        await CreateDogAsync(viewer.Client, ValidDog("Martino"));

        Assert.Equal([other.Id], await MemberIdsAsync(viewer, "martin"));
    }

    [Fact]
    public async Task A_blocked_member_is_not_found_in_either_direction()
    {
        var viewer = await PersonAsync("Viewer");
        var blockedByViewer = await PersonAsync("Dupont Blocked");
        var blocker = await PersonAsync("Dupont Blocker");
        var visible = await PersonAsync("Dupont Visible");
        await CreateDogAsync(blocker.Client, ValidDog("Dupontino"));
        await BlockAsync(viewer, blockedByViewer.Id);
        await BlockAsync(blocker, viewer.Id);

        Assert.Equal([visible.Id], await MemberIdsAsync(viewer, "dupont"));

        // Same answer as for a member that does not exist: nothing, and nothing of a dog either.
        Assert.Empty(await MemberIdsAsync(viewer, "dupontino"));

        // The block is lifted: found again.
        await UnblockAsync(viewer, blockedByViewer.Id);
        Assert.Equal(new[] { blockedByViewer.Id, visible.Id }.Order(), (await MemberIdsAsync(viewer, "dupont")).Order());
    }

    [Fact]
    public async Task A_deleted_or_suspended_account_is_not_found()
    {
        var viewer = await PersonAsync("Viewer");
        var deleted = await PersonAsync("Moreau Deleted");
        var suspended = await PersonAsync("Moreau Suspended");
        var active = await PersonAsync("Moreau Active");
        await CreateDogAsync(deleted.Client, ValidDog("Moreauchien"));
        Assert.Equal(HttpStatusCode.NoContent, (await deleted.Client.DeleteAsync("/api/v1/me", Ct)).StatusCode);
        await SuspendAsync(suspended.Id);

        Assert.Equal([active.Id], await MemberIdsAsync(viewer, "moreau"));
        Assert.Empty(await MemberIdsAsync(viewer, "moreauchien"));

        await SuspendAsync(suspended.Id, suspended: false);
        Assert.Equal(new[] { suspended.Id, active.Id }.Order(), (await MemberIdsAsync(viewer, "moreau")).Order());
    }

    [Fact]
    public async Task Friends_come_first_then_mutual_friends_then_name()
    {
        var viewer = await PersonAsync("Viewer");
        var mutual1 = await PersonAsync("Common One");
        var mutual2 = await PersonAsync("Common Two");
        await MakeFriendsAsync(viewer, mutual1);
        await MakeFriendsAsync(viewer, mutual2);

        var friend = await PersonAsync("Zed Martin");
        await MakeFriendsAsync(viewer, friend);
        var twoMutual = await PersonAsync("Cleo Martin");
        await MakeFriendsAsync(twoMutual, mutual1);
        await MakeFriendsAsync(twoMutual, mutual2);
        var oneMutual = await PersonAsync("Bea Martin");
        await MakeFriendsAsync(oneMutual, mutual1);
        var noneB = await PersonAsync("Dan Martin");
        var noneA = await PersonAsync("Ana Martin");

        var members = (await SearchOkAsync(viewer, "q=martin")).Members;
        Assert.Equal([friend.Id, twoMutual.Id, oneMutual.Id, noneA.Id, noneB.Id], members.Select(m => m.Id));
        Assert.Equal([true, false, false, false, false], members.Select(m => m.IsFriend));
        Assert.Equal([0, 2, 1, 0, 0], members.Select(m => m.MutualFriendsCount));
    }

    [Fact]
    public async Task A_member_carries_no_position_whatsoever()
    {
        var viewer = await PersonAsync("Viewer");
        var carer = await CarerAsync("Julie Carer");
        await CreateDogAsync(carer.Client, ValidDog("Julo"));
        var neighbour = await PersonAsync("Julie Neighbour");
        await SetAreaAsync(neighbour, SeppoisLatitude, SeppoisLongitude);

        // Whatever the position sent along: the member is the same.
        using var body = JsonDocument.Parse(
            await (await SearchAsync(viewer, $"q=julie&lat={SeppoisLatitude}&lng={SeppoisLongitude}")).Content.ReadAsStringAsync(Ct));
        var members = body.RootElement.GetProperty("members").EnumerateArray().ToList();
        Assert.Equal(2, members.Count);
        foreach (var member in members)
        {
            Assert.Equal(
                new[] { "displayName", "dogs", "id", "isFriend", "mutualFriendsCount", "photoPlaceholder", "photoThumbnailUrl", "photoUrl" }.Order(),
                member.EnumerateObject().Select(p => p.Name).Order());
            foreach (var dog in member.GetProperty("dogs").EnumerateArray())
            {
                Assert.Equal(["id", "name"], dog.EnumerateObject().Select(p => p.Name).Order());
            }
        }

        Assert.Equal(["members", "organizations"], body.RootElement.EnumerateObject().Select(p => p.Name).Order());
    }

    [Fact]
    public async Task Wildcards_of_the_text_are_matched_literally()
    {
        var viewer = await PersonAsync("Viewer");
        var underscore = await PersonAsync("Rate_Max");
        await PersonAsync("RateXMax");
        var percent = await PersonAsync("Fifty%Off");
        await PersonAsync("FiftyZZOff");
        var backslash = await PersonAsync("Back\\slash");
        await PersonAsync("Backslash");
        var owner = await PersonAsync("Owner");
        var org = await OrganizationAsync(owner, "Club 100% chien", "Club", null, null);
        await OrganizationAsync(owner, "Club 100 chiens", "Club", null, null);

        Assert.Equal([underscore.Id], await MemberIdsAsync(viewer, "e_M"));
        Assert.Equal([percent.Id], await MemberIdsAsync(viewer, "y%O"));
        Assert.Equal([backslash.Id], await MemberIdsAsync(viewer, "k\\s"));
        Assert.Equal([org], await OrganizationIdsAsync(viewer, "100%"));
        Assert.Empty(await MemberIdsAsync(viewer, "%%"));
        Assert.Empty(await OrganizationIdsAsync(viewer, "__"));
    }

    [Fact]
    public async Task The_limit_applies_to_each_section()
    {
        var viewer = await PersonAsync("Viewer");
        var owner = await PersonAsync("Owner");
        foreach (var name in new[] { "Club A", "Club B", "Club C" })
        {
            await OrganizationAsync(owner, name, "Club", null, null);
        }

        foreach (var name in new[] { "Club Ami A", "Club Ami B", "Club Ami C" })
        {
            await PersonAsync(name);
        }

        var all = await SearchOkAsync(viewer, "q=club");
        Assert.Equal((3, 3), (all.Organizations.Count, all.Members.Count));
        var limited = await SearchOkAsync(viewer, "q=club&limit=2");
        Assert.Equal((2, 2), (limited.Organizations.Count, limited.Members.Count));
        Assert.Equal(["Club A", "Club B"], limited.Organizations.Select(o => o.Name));
        Assert.Equal(["Club Ami A", "Club Ami B"], limited.Members.Select(m => m.DisplayName));
    }

    /// <summary>Coordinates stored as a point round-trip within a metre: compared with a tolerance.</summary>
    private sealed class PointComparer : IEqualityComparer<(double, double)>
    {
        public bool Equals((double, double) x, (double, double) y) => Math.Abs(x.Item1 - y.Item1) < 1e-6 && Math.Abs(x.Item2 - y.Item2) < 1e-6;

        public int GetHashCode((double, double) obj) => 0;
    }
}
