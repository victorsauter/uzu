using System.Net;
using System.Net.Http.Json;
using Uzu.Api.Features.Organizations;
using Uzu.Api.Infrastructure.Persistence;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Uzu.Api.Tests.Organizations;

/// <summary>
/// V2 spec §4.14, ADR 0078: an organisation approved once no longer changes its name nor its kind directly, even after a
/// withdrawal of the approval, and an approval covers the name and kind the administrator read. The random race between a
/// rename and an approval is in <c>WriteRaceTests</c>.
/// </summary>
public sealed class OrganizationApprovalTests(ApiFixture fixture) : OrganizationTestBase(fixture)
{
    private Task<Organization> StoredAsync(Guid id) =>
        WithDbAsync(db => db.Organizations.AsNoTracking().SingleAsync(o => o.Id == id, Ct));

    /// <summary>The body the app versions already installed send on every save: every text, the name and the kind included, changed or not.</summary>
    private static object AppBody(string name, string kind, string description) => new
    {
        name,
        description,
        city = "Lyon",
        kind,
        latitude = 45.76,
        longitude = 4.83,
        addressLabel = "3 quai du Rhône, Lyon",
        phone = "04 50 11 22 33",
        website = "https://www.example.org",
        publicEmail = "contact@example.org",
    };

    [Theory]
    [InlineData("Grande pension connue", null)]
    [InlineData(null, "Kennel")]
    [InlineData("Grande pension connue", "Kennel")]
    [InlineData("club canin du lac", "Club")]
    public async Task Once_approved_a_different_name_or_kind_is_refused_and_nothing_is_saved(string? name, string? kind)
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);

        var response = await UpdateOrganizationAsync(owner, organization.Id, new { name, kind, description = "Autre texte.", phone = "04 50 11 22 33" });

        await AssertProblemAsync(response, HttpStatusCode.Conflict, "organization.review_required");
        var page = await GetOrganizationAsync(owner, organization.Id);
        Assert.Equal(
            (organization.Name, organization.Kind, organization.Description, (string?)null),
            (page.Name, page.Kind, page.Description, page.Phone));
    }

    [Theory]
    [InlineData("Club canin du lac")]
    [InlineData("  Club canin du lac ")]
    public async Task Once_approved_the_other_fields_are_saved_when_the_name_and_kind_are_sent_unchanged(string name)
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);

        var response = await UpdateOrganizationAsync(owner, organization.Id, AppBody(name, "Club", "Nouvelle description."));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var page = await GetOrganizationAsync(owner, organization.Id);
        Assert.Equal(("Club canin du lac", OrganizationKind.Club, OrganizationStatus.Approved), (page.Name, page.Kind, page.Status));
        Assert.Equal(("Nouvelle description.", "Lyon", "3 quai du Rhône, Lyon"), (page.Description, page.City, page.AddressLabel));
        Assert.Equal((45.76, 4.83), (page.Latitude, page.Longitude));
        Assert.Equal(("04 50 11 22 33", "https://www.example.org", "contact@example.org"), (page.Phone, page.Website, page.PublicEmail));
    }

    [Fact]
    public async Task Once_approved_the_name_and_kind_may_be_left_out_of_an_update()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);

        var response = await UpdateOrganizationAsync(owner, organization.Id, new { description = "Nouvelle description." });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var page = await GetOrganizationAsync(owner, organization.Id);
        Assert.Equal(
            ("Club canin du lac", OrganizationKind.Club, "Nouvelle description."),
            (page.Name, page.Kind, page.Description));
    }

    [Fact]
    public async Task After_a_withdrawal_the_name_and_kind_stay_locked_and_the_public_walk_keeps_the_reviewed_name()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var walk = await CreateWalkAsync(owner, ("organizationId", organization.Id));
        var approvedAt = (await StoredAsync(organization.Id)).ApprovedAt;
        var (admin, _) = await AdminAsync();
        await RejectAsync(admin, organization.Id);

        await AssertProblemAsync(
            await UpdateOrganizationAsync(owner, organization.Id, new { name = "Grande pension connue" }), HttpStatusCode.Conflict, "organization.review_required");
        await AssertProblemAsync(
            await UpdateOrganizationAsync(owner, organization.Id, new { kind = "Kennel" }), HttpStatusCode.Conflict, "organization.review_required");

        // The rest of the page stays editable, from the app too.
        var saved = await UpdateOrganizationAsync(owner, organization.Id, AppBody(organization.Name, "Club", "Texte corrigé."));
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
        var (stranger, _) = await SignedInAsync("stranger", "Stranger");
        Assert.Equal("Club canin du lac", (await GetWalkAsync(stranger, walk.Id)).Organization!.Name);
        var stored = await StoredAsync(organization.Id);
        Assert.Equal((OrganizationStatus.Rejected, "Texte corrigé.", approvedAt), (stored.Status, stored.Description, stored.ApprovedAt));
    }

    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task An_organisation_never_approved_stays_freely_editable(bool rejected)
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await CreateOrganizationOkAsync(owner);
        if (rejected)
        {
            var (admin, _) = await AdminAsync();
            await RejectAsync(admin, organization.Id);
        }

        var response = await UpdateOrganizationAsync(owner, organization.Id, new { name = "Pension du lac", kind = "Kennel" });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var stored = await StoredAsync(organization.Id);
        Assert.Equal(("Pension du lac", OrganizationKind.Kennel), (stored.Name, stored.Kind));
        Assert.Equal((rejected ? OrganizationStatus.Rejected : OrganizationStatus.Pending, (DateTimeOffset?)null), (stored.Status, stored.ApprovedAt));
    }

    [Fact]
    public async Task The_first_approval_is_dated_and_neither_a_repeat_a_withdrawal_nor_a_new_approval_changes_the_date()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await CreateOrganizationOkAsync(owner);
        Assert.Null((await StoredAsync(organization.Id)).ApprovedAt);
        var (admin, _) = await AdminAsync();
        var before = DateTimeOffset.UtcNow.AddSeconds(-1);

        await ApproveAsync(organization.Id);

        var approvedAt = Assert.NotNull((await StoredAsync(organization.Id)).ApprovedAt);
        Assert.InRange(approvedAt, before, DateTimeOffset.UtcNow.AddSeconds(1));
        await ApproveAsync(organization.Id);
        Assert.Equal(approvedAt, (await StoredAsync(organization.Id)).ApprovedAt);
        await RejectAsync(admin, organization.Id);
        Assert.Equal(approvedAt, (await StoredAsync(organization.Id)).ApprovedAt);
        await ApproveAsync(organization.Id);
        var stored = await StoredAsync(organization.Id);
        Assert.Equal((OrganizationStatus.Approved, approvedAt), (stored.Status, stored.ApprovedAt));
    }

    /// <summary>A status written without the date: by a script, or by the previous code during a rollback.</summary>
    [Theory]
    [InlineData(false)]
    [InlineData(true)]
    public async Task An_approved_organisation_without_a_date_is_locked_and_the_next_decision_dates_it(bool withdrawn)
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        await RegisterDeviceAsync(owner, "owner");
        var organization = await CreateOrganizationOkAsync(owner);
        await WithDbAsync(db => db.Organizations.Where(o => o.Id == organization.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(o => o.Status, OrganizationStatus.Approved), Ct));

        await AssertProblemAsync(
            await UpdateOrganizationAsync(owner, organization.Id, new { name = "Grande pension connue" }), HttpStatusCode.Conflict, "organization.review_required");
        await AssertProblemAsync(
            await UpdateOrganizationAsync(owner, organization.Id, new { kind = "Kennel" }), HttpStatusCode.Conflict, "organization.review_required");
        Assert.Null((await StoredAsync(organization.Id)).ApprovedAt);

        if (withdrawn)
        {
            var (admin, _) = await AdminAsync();
            await RejectAsync(admin, organization.Id);
        }
        else
        {
            await ApproveAsync(organization.Id);
        }

        // The real date is not known: the creation date stands for it. Repeating an approval still notifies nobody.
        var stored = await StoredAsync(organization.Id);
        Assert.Equal(
            (withdrawn ? OrganizationStatus.Rejected : OrganizationStatus.Approved, (DateTimeOffset?)stored.CreatedAt),
            (stored.Status, stored.ApprovedAt));
        Assert.Empty(await SentPushesAsync());
        await AssertProblemAsync(
            await UpdateOrganizationAsync(owner, organization.Id, new { name = "Grande pension connue" }), HttpStatusCode.Conflict, "organization.review_required");
    }

    [Fact]
    public async Task Approving_a_name_or_kind_that_changed_since_it_was_read_is_refused()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        await RegisterDeviceAsync(owner, "owner");
        var read = await CreateOrganizationOkAsync(owner);
        var (admin, _) = await AdminAsync();
        await UpdateOrganizationAsync(owner, read.Id, new { name = "Grande pension connue" });

        await AssertProblemAsync(
            await ApproveOrganizationAsync(admin, read.Id, read.Name, "Club"), HttpStatusCode.Conflict, "organization.changed_since_review");
        await AssertProblemAsync(
            await ApproveOrganizationAsync(admin, read.Id, "Grande pension connue", "Kennel"), HttpStatusCode.Conflict, "organization.changed_since_review");

        var stored = await StoredAsync(read.Id);
        Assert.Equal((OrganizationStatus.Pending, (DateTimeOffset?)null), (stored.Status, stored.ApprovedAt));
        Assert.Empty(await SentPushesAsync());

        // With what is there now, it is approved; the spaces around the name do not count. The outdated values stay refused.
        Assert.Equal(HttpStatusCode.OK, (await ApproveOrganizationAsync(admin, read.Id, " Grande pension connue ", "Club")).StatusCode);
        await AssertProblemAsync(
            await ApproveOrganizationAsync(admin, read.Id, read.Name, "Club"), HttpStatusCode.Conflict, "organization.changed_since_review");
        Assert.Single(await SentPushesAsync());
    }

    [Fact]
    public async Task Approving_requires_the_name_and_kind_read()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await CreateOrganizationOkAsync(owner);
        var (admin, _) = await AdminAsync();
        var url = $"/api/v1/admin/organizations/{organization.Id}/approve";

        Assert.Equal(HttpStatusCode.BadRequest, (await admin.PostAsync(url, null, Ct)).StatusCode);
        await AssertValidationProblemAsync(await admin.PostAsJsonAsync(url, new { kind = "Club" }, Ct), "name");
        await AssertValidationProblemAsync(await admin.PostAsJsonAsync(url, new { name = organization.Name }, Ct), "kind");
        await AssertValidationProblemAsync(await admin.PostAsJsonAsync(url, new { name = "ab", kind = "Club" }, Ct), "name");

        Assert.Equal(OrganizationStatus.Pending, (await StoredAsync(organization.Id)).Status);
    }

    [Fact]
    public async Task An_update_that_waited_for_an_approval_can_no_longer_rename()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await CreateOrganizationOkAsync(owner);

        var response = await WhileTheRowIsHeldAsync(
            organization.Id,
            o => (o.Status, o.ApprovedAt) = (OrganizationStatus.Approved, DateTimeOffset.UtcNow),
            () => UpdateOrganizationAsync(owner, organization.Id, new { name = "Grande pension connue" }));

        await AssertProblemAsync(response, HttpStatusCode.Conflict, "organization.review_required");
        Assert.Equal(organization.Name, (await StoredAsync(organization.Id)).Name);
    }

    [Fact]
    public async Task An_approval_that_waited_for_a_rename_is_refused()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await CreateOrganizationOkAsync(owner);
        var (admin, _) = await AdminAsync();

        var response = await WhileTheRowIsHeldAsync(
            organization.Id,
            o => o.Name = "Grande pension connue",
            () => ApproveOrganizationAsync(admin, organization.Id, organization.Name, "Club"));

        await AssertProblemAsync(response, HttpStatusCode.Conflict, "organization.changed_since_review");
        Assert.Equal(OrganizationStatus.Pending, (await StoredAsync(organization.Id)).Status);
    }

    [Fact]
    public async Task A_rejection_that_waited_for_the_closing_of_the_organisation_does_not_reopen_it()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await CreateOrganizationOkAsync(owner);
        var (admin, _) = await AdminAsync();

        var response = await WhileTheRowIsHeldAsync(
            organization.Id,
            o => o.Status = OrganizationStatus.Closed,
            () => admin.PostAsync($"/api/v1/admin/organizations/{organization.Id}/reject", null, Ct));

        await AssertProblemAsync(response, HttpStatusCode.Conflict, "organization.closed");
        Assert.Equal(OrganizationStatus.Closed, (await StoredAsync(organization.Id)).Status);
    }

    /// <summary>
    /// Runs <paramref name="write"/> while another transaction has made <paramref name="change"/> to the organisation and not
    /// committed it yet: the write waits for the row, then the change commits.
    /// </summary>
    private async Task<HttpResponseMessage> WhileTheRowIsHeldAsync(Guid id, Action<Organization> change, Func<Task<HttpResponseMessage>> write)
    {
        await using var scope = Factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<UzuDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync(Ct);
        change(await db.Organizations.SingleAsync(o => o.Id == id, Ct));
        await db.SaveChangesAsync(Ct);

        var pending = write();
        await WaitForLockWaitAsync("organizations");
        await transaction.CommitAsync(Ct);
        return await pending;
    }
}
