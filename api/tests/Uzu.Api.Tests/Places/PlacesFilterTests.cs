using Uzu.Api.Features.Places;
using Uzu.Api.Tests.Infrastructure;

namespace Uzu.Api.Tests.Places;

/// <summary>
/// The optional <c>size</c> and <c>careKinds</c> filters of <c>GET /places</c> (V2 spec §4.14): they narrow carers and care
/// requests in the database query, and never touch organisations.
/// </summary>
public sealed class PlacesFilterTests(ApiFixture fixture) : PlacesTestBase(fixture)
{
    private static Dictionary<string, object?> CarerBodyFor(string[] sizes, string[] careKinds)
    {
        var body = CarerBody();
        body["acceptedSizes"] = sizes;
        body["careKinds"] = careKinds;
        return body;
    }

    [Fact]
    public async Task Size_keeps_the_carers_who_accept_it()
    {
        var viewer = await PersonAsync("Viewer");
        var smallOnly = await CarerAsync("SmallOnly");
        await PutCarerProfileAsync(smallOnly, CarerBodyFor(["Small"], ["DayCare"]));
        var anySize = await CarerAsync("AnySize");
        await PutCarerProfileAsync(anySize, CarerBodyFor(["Small", "Medium", "Large"], ["DayCare"]));

        Assert.Equal(2, (await PlacesOkAsync(viewer)).Count);
        Assert.Equal(
            new[] { smallOnly.Id, anySize.Id }.Order(),
            (await PlacesOkAsync(viewer, "size=Small")).Select(p => p.Id).Order());
        Assert.Equal([anySize.Id], (await PlacesOkAsync(viewer, "size=Large")).Select(p => p.Id));
    }

    [Fact]
    public async Task Size_leaves_organizations_and_care_requests_untouched()
    {
        var viewer = await PersonAsync("Viewer");
        var carer = await CarerAsync("Small only");
        await PutCarerProfileAsync(carer, CarerBodyFor(["Small"], ["DayCare"]));
        var owner = await PersonAsync("Owner");
        var kennel = await OrganizationAsync(owner, "Pension du Lac", "Kennel", KennelLatitude, KennelLongitude);
        var requester = await OwnerAsync("Requester");
        var request = await PublishedRequestAsync(requester);

        var places = await PlacesOkAsync(viewer, "size=Large");
        Assert.DoesNotContain(places, p => p.Id == carer.Id);
        Assert.Contains(places, p => p.Id == kennel);
        Assert.Contains(places, p => p.Id == request.Id);
    }

    [Fact]
    public async Task CareKinds_filter_carers_and_care_requests()
    {
        var viewer = await PersonAsync("Viewer");
        var walker = await CarerAsync("Walker");
        await PutCarerProfileAsync(walker, CarerBodyFor(["Small"], ["OneOffWalk"]));
        var sitter = await CarerAsync("Sitter");
        await PutCarerProfileAsync(sitter, CarerBodyFor(["Small"], ["OvernightCare", "DayCare"]));
        var owner = await PersonAsync("Owner");
        var kennel = await OrganizationAsync(owner, "Pension du Lac", "Kennel", KennelLatitude, KennelLongitude);
        var walkRequester = await OwnerAsync("WalkRequester");
        var walkRequest = await PublishedRequestAsync(walkRequester);
        var dayRequester = await OwnerAsync("DayRequester");
        var dayRequest = await CreateRequestOkAsync(
            dayRequester.Client, RequestBody([dayRequester.Dog.Id], ("kind", "DayCare"), ("place", "CarerHome")));

        Assert.Equal(5, (await PlacesOkAsync(viewer)).Count);

        var walks = (await PlacesOkAsync(viewer, "careKinds=OneOffWalk")).Select(p => p.Id).ToHashSet();
        Assert.Equal(new HashSet<Guid> { walker.Id, walkRequest.Id, kennel }, walks);

        // Repeated and comma-separated values, any casing: a carer or a request matching any of them stays.
        var several = new HashSet<Guid> { sitter.Id, dayRequest.Id, kennel };
        Assert.Equal(several, (await PlacesOkAsync(viewer, "careKinds=daycare")).Select(p => p.Id).ToHashSet());
        Assert.Equal(several, (await PlacesOkAsync(viewer, "careKinds=OvernightCare&careKinds=DayCare")).Select(p => p.Id).ToHashSet());
        Assert.Equal(several, (await PlacesOkAsync(viewer, "careKinds=OvernightCare,DayCare")).Select(p => p.Id).ToHashSet());
        Assert.Equal(5, (await PlacesOkAsync(viewer, "careKinds=")).Count);
    }

    [Fact]
    public async Task Size_and_care_kinds_combine()
    {
        var viewer = await PersonAsync("Viewer");
        var smallWalker = await CarerAsync("SmallWalker");
        await PutCarerProfileAsync(smallWalker, CarerBodyFor(["Small"], ["OneOffWalk"]));
        var largeWalker = await CarerAsync("LargeWalker");
        await PutCarerProfileAsync(largeWalker, CarerBodyFor(["Large"], ["OneOffWalk"]));
        var largeSitter = await CarerAsync("LargeSitter");
        await PutCarerProfileAsync(largeSitter, CarerBodyFor(["Large"], ["DayCare"]));

        Assert.Equal([largeWalker.Id], (await PlacesOkAsync(viewer, "size=Large&careKinds=OneOffWalk&kinds=Carer")).Select(p => p.Id));
        Assert.Equal([largeSitter.Id], (await PlacesOkAsync(viewer, "size=Large&careKinds=DayCare")).Select(p => p.Id));
        Assert.Empty(await PlacesOkAsync(viewer, "size=Small&careKinds=DayCare"));
    }

    [Fact]
    public async Task The_limit_applies_after_the_filters()
    {
        var viewer = await PersonAsync("Viewer");
        var near = await CarerAsync("Near", NearLatitude, NearLongitude);
        await PutCarerProfileAsync(near, CarerBodyFor(["Small"], ["DayCare"]));
        var further = await CarerAsync("Further");
        await PutCarerProfileAsync(further, CarerBodyFor(["Large"], ["DayCare"]));

        // The nearest carer does not match: the limit still returns the nearest matching one.
        var places = await PlacesOkAsync(viewer, $"size=Large&limit=1&lat={NearLatitude}&lng={NearLongitude}");
        Assert.Equal([further.Id], places.Select(p => p.Id));
    }

    [Fact]
    public async Task Invalid_values_are_rejected_like_an_invalid_kind()
    {
        var viewer = await PersonAsync("Viewer");
        await AssertValidationProblemAsync(await PlacesAsync(viewer, "careKinds=Boarding"), "careKinds");
        await AssertValidationProblemAsync(await PlacesAsync(viewer, "careKinds=DayCare,1"), "careKinds");
        await AssertValidationProblemAsync(await PlacesAsync(viewer, "size=7"), "size");
    }
}
