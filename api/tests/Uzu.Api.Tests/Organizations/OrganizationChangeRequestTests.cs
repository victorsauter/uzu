using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Uzu.Api.Features.Organizations;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace Uzu.Api.Tests.Organizations;

/// <summary>
/// V2 spec §4.14, ADR 0078: the owner of an organisation approved once files a request to change its name or kind, and may
/// withdraw it. Closing the organisation cancels it (see also <c>DemoDataTests</c>). The random races are in <c>WriteRaceTests</c>.
/// </summary>
public sealed class OrganizationChangeRequestTests(ApiFixture fixture) : OrganizationTestBase(fixture)
{
    private const string NewName = "Amicale canine du lac";

    private Task<OrganizationChangeRequest> StoredAsync(Guid requestId) =>
        WithDbAsync(db => db.OrganizationChangeRequests.AsNoTracking().SingleAsync(r => r.Id == requestId, Ct));

    private Task<int> CountAsync() => WithDbAsync(db => db.OrganizationChangeRequests.CountAsync(Ct));

    private Task SetStatusAsync(Guid requestId, OrganizationChangeRequestStatus status) =>
        WithDbAsync(db => db.OrganizationChangeRequests.Where(r => r.Id == requestId)
            .ExecuteUpdateAsync(s => s.SetProperty(r => r.Status, status), Ct));

    private Task SetStatusAsync(Guid organizationId, OrganizationStatus status) =>
        WithDbAsync(db => db.Organizations.Where(o => o.Id == organizationId)
            .ExecuteUpdateAsync(s => s.SetProperty(o => o.Status, status), Ct));

    /// <summary>The field of the page as sent, so that a leak under another shape would show too.</summary>
    private static async Task<JsonElement> ShownRequestAsync(HttpClient client, Guid organizationId) =>
        (await client.GetFromJsonAsync<JsonElement>($"/api/v1/organizations/{organizationId}", Json, Ct)).GetProperty("changeRequest");

    [Theory]
    [InlineData("  Amicale canine du lac ", null, "Amicale canine du lac", OrganizationKind.Club)]
    [InlineData(null, "Kennel", "Club canin du lac", OrganizationKind.Kennel)]
    [InlineData("Amicale canine du lac", "Kennel", "Amicale canine du lac", OrganizationKind.Kennel)]
    [InlineData("Club canin du lac", "Kennel", "Club canin du lac", OrganizationKind.Kennel)]
    public async Task The_owner_files_a_request_with_complete_values(string? name, string? kind, string requestedName, OrganizationKind requestedKind)
    {
        var (owner, session) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);

        var filed = await FileChangeOkAsync(owner, organization.Id, new { name, kind });

        Assert.Equal(
            ("Club canin du lac", OrganizationKind.Club, requestedName, requestedKind),
            (filed.PreviousName, filed.PreviousKind, filed.RequestedName, filed.RequestedKind));
        Assert.Equal((OrganizationChangeRequestStatus.Pending, (string?)null, (DateTimeOffset?)null), (filed.Status, filed.DecisionReason, filed.DecidedAt));
        var stored = await StoredAsync(filed.Id);
        Assert.Equal(filed, OrganizationChangeRequestResponse.From(stored));
        Assert.Equal((organization.Id, session.User.Id, (Guid?)null), (stored.OrganizationId, stored.RequestedById, stored.DecidedById));
        Assert.Equal(filed, (await GetOrganizationAsync(owner, organization.Id)).ChangeRequest);
    }

    [Fact]
    public async Task Until_the_answer_the_current_name_and_kind_stay_in_force_everywhere()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        await RegisterDeviceAsync(owner, "owner");
        var created = await CreateOrganizationAsync(
            owner, new { name = "Club canin du lac", kind = "Club", city = "Annecy", latitude = 45.8992, longitude = 6.1294 });
        var organization = (await created.Content.ReadFromJsonAsync<OrganizationDetailResponse>(Json, Ct))!;
        await ApproveAsync(organization.Id);
        var walk = await CreateWalkAsync(owner, ("organizationId", organization.Id));
        await WaitForNotificationsAsync();
        Factory.PushSender.Clear();

        await FileChangeOkAsync(owner, organization.Id, new { name = NewName, kind = "Kennel" });

        var (visitor, _) = await SignedInAsync("visitor", "Visitor");
        var places = string.Create(CultureInfo.InvariantCulture, $"/api/v1/places?lat={45.8992}&lng={6.1294}");
        var feed = string.Create(CultureInfo.InvariantCulture, $"/api/v1/feed?lat={walk.Location.Latitude}&lng={walk.Location.Longitude}");
        foreach (var path in new[] { $"/api/v1/organizations/{organization.Id}", "/api/v1/organizations?query=lac", "/api/v1/search?q=lac", places, $"/api/v1/walks/{walk.Id}", feed })
        {
            var body = await visitor.GetStringAsync(path, Ct);
            Assert.Contains("Club canin du lac", body, StringComparison.Ordinal);
            Assert.DoesNotContain(NewName, body, StringComparison.Ordinal);
            Assert.DoesNotContain("Kennel", body, StringComparison.Ordinal);
        }

        foreach (var path in new[] { "/api/v1/organizations?query=Amicale", "/api/v1/search?q=Amicale", places + "&kinds=Kennel" })
        {
            Assert.DoesNotContain(organization.Id.ToString(), await visitor.GetStringAsync(path, Ct), StringComparison.Ordinal);
        }

        var page = await GetOrganizationAsync(owner, organization.Id);
        Assert.Equal(("Club canin du lac", OrganizationKind.Club, OrganizationStatus.Approved), (page.Name, page.Kind, page.Status));
        Assert.Empty(await SentPushesAsync());
    }

    [Theory]
    [InlineData("ab")]
    [InlineData("   ab   ")]
    [InlineData("")]
    [InlineData("123456789012345678901234567890123456789012345678901234567890123456789012345678901")]
    public async Task The_name_follows_the_rule_of_the_creation(string name)
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);

        await AssertValidationProblemAsync(await FileChangeAsync(owner, organization.Id, new { name }), "name");

        Assert.Equal(0, await CountAsync());
    }

    [Theory]
    [InlineData(null, null)]
    [InlineData("  Club canin du lac ", null)]
    [InlineData(null, "Club")]
    [InlineData("Club canin du lac", "Club")]
    public async Task The_current_name_and_kind_are_refused(string? name, string? kind)
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);

        await AssertProblemAsync(
            await FileChangeAsync(owner, organization.Id, new { name, kind }), HttpStatusCode.Conflict, "organization_change.unchanged");

        Assert.Equal(0, await CountAsync());
    }

    [Fact]
    public async Task Only_the_owner_files_and_withdraws()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var (educator, _) = await SignedInAsync("educator", "Educator");
        await AddEducatorAsync(owner, organization.Id, educator);
        var (member, _) = await SignedInAsync("member", "Member");
        await AddMemberAsync(owner, organization.Id, member);
        var (visitor, _) = await SignedInAsync("visitor", "Visitor");
        var (admin, _) = await AdminAsync();
        HttpClient[] others = [educator, member, visitor, admin];

        foreach (var client in others)
        {
            await AssertProblemAsync(
                await FileChangeAsync(client, organization.Id, new { name = NewName }), HttpStatusCode.Forbidden, "organization.forbidden");
        }

        Assert.Equal(0, await CountAsync());
        var filed = await FileChangeOkAsync(owner, organization.Id, new { name = NewName });
        foreach (var client in others)
        {
            await AssertProblemAsync(
                await WithdrawChangeAsync(client, organization.Id, filed.Id), HttpStatusCode.Forbidden, "organization.forbidden");
        }

        Assert.Equal(OrganizationChangeRequestStatus.Pending, (await StoredAsync(filed.Id)).Status);
    }

    [Fact]
    public async Task An_organisation_the_reader_cannot_see_is_not_found()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await CreateOrganizationOkAsync(owner);
        var (visitor, _) = await SignedInAsync("visitor", "Visitor");

        foreach (var id in new[] { organization.Id, Guid.NewGuid() })
        {
            await AssertProblemAsync(await FileChangeAsync(visitor, id, new { name = NewName }), HttpStatusCode.NotFound, "organization.not_found");
            await AssertProblemAsync(await WithdrawChangeAsync(visitor, id, Guid.NewGuid()), HttpStatusCode.NotFound, "organization.not_found");
        }
    }

    [Theory]
    [InlineData(OrganizationStatus.Pending)]
    [InlineData(OrganizationStatus.Rejected)]
    public async Task An_organisation_never_approved_is_edited_directly(OrganizationStatus status)
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await CreateOrganizationOkAsync(owner);
        await SetStatusAsync(organization.Id, status);

        await AssertProblemAsync(
            await FileChangeAsync(owner, organization.Id, new { name = NewName }), HttpStatusCode.Conflict, "organization.not_approved");

        Assert.Equal(0, await CountAsync());
    }

    /// <summary>Approved once, not approved now: refused since, or waiting for a new validation.</summary>
    [Theory]
    [InlineData(OrganizationStatus.Rejected)]
    [InlineData(OrganizationStatus.Pending)]
    public async Task An_organisation_whose_approval_was_withdrawn_can_still_ask(OrganizationStatus status)
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        await SetStatusAsync(organization.Id, status);

        var filed = await FileChangeOkAsync(owner, organization.Id, new { name = NewName });

        Assert.Equal(filed, (await GetOrganizationAsync(owner, organization.Id)).ChangeRequest);
        Assert.Equal(HttpStatusCode.NoContent, (await WithdrawChangeAsync(owner, organization.Id, filed.Id)).StatusCode);
    }

    /// <summary>Its name is locked (<c>OrganizationApprovalTests</c>), so a request must be possible.</summary>
    [Fact]
    public async Task An_approved_organisation_without_an_approval_date_can_ask_too()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await CreateOrganizationOkAsync(owner);
        await SetStatusAsync(organization.Id, OrganizationStatus.Approved);

        await FileChangeOkAsync(owner, organization.Id, new { name = NewName });
    }

    [Fact]
    public async Task A_withdrawal_of_the_approval_keeps_the_waiting_request()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var filed = await FileChangeOkAsync(owner, organization.Id, new { name = NewName });
        var (admin, _) = await AdminAsync();

        await RejectAsync(admin, organization.Id);

        Assert.Equal(filed, (await GetOrganizationAsync(owner, organization.Id)).ChangeRequest);
    }

    [Fact]
    public async Task One_request_waits_at_a_time_and_a_withdrawn_one_makes_room_and_stays()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var first = await FileChangeOkAsync(owner, organization.Id, new { name = NewName });

        await AssertProblemAsync(
            await FileChangeAsync(owner, organization.Id, new { kind = "Kennel" }), HttpStatusCode.Conflict, "organization_change.already_pending");
        Assert.Equal(1, await CountAsync());

        Assert.Equal(HttpStatusCode.NoContent, (await WithdrawChangeAsync(owner, organization.Id, first.Id)).StatusCode);
        Assert.Null((await GetOrganizationAsync(owner, organization.Id)).ChangeRequest);
        var second = await FileChangeOkAsync(owner, organization.Id, new { kind = "Kennel" });

        // The withdrawn one keeps its values; nobody decided on it.
        var stored = await StoredAsync(first.Id);
        Assert.Equal(first with { Status = OrganizationChangeRequestStatus.Withdrawn }, OrganizationChangeRequestResponse.From(stored));
        Assert.Null(stored.DecidedById);
        Assert.Equal(second, (await GetOrganizationAsync(owner, organization.Id)).ChangeRequest);
        Assert.Equal(2, await CountAsync());
    }

    [Fact]
    public async Task A_waiting_request_of_one_organisation_does_not_prevent_one_for_another()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var first = await ApprovedOrganizationAsync(owner);
        var second = await ApprovedOrganizationAsync(owner, "Pension du lac");

        await FileChangeOkAsync(owner, first.Id, new { name = NewName });
        await FileChangeOkAsync(owner, second.Id, new { name = NewName });
    }

    [Fact]
    public async Task The_database_refuses_a_second_waiting_request()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        await FileChangeOkAsync(owner, organization.Id, new { name = NewName });

        Task InsertAsync(OrganizationChangeRequestStatus status) => WithDbAsync(async db =>
        {
            db.OrganizationChangeRequests.Add(new OrganizationChangeRequest
            {
                OrganizationId = organization.Id,
                PreviousName = organization.Name,
                PreviousKind = organization.Kind,
                RequestedName = NewName,
                RequestedKind = organization.Kind,
                Status = status,
            });
            await db.SaveChangesAsync(Ct);
        });

        foreach (var status in Enum.GetValues<OrganizationChangeRequestStatus>().Where(s => s != OrganizationChangeRequestStatus.Pending))
        {
            await InsertAsync(status);
        }

        var refusal = await Assert.ThrowsAsync<DbUpdateException>(() => InsertAsync(OrganizationChangeRequestStatus.Pending));
        Assert.Equal(OrganizationChangeRequest.PendingIndexName, Assert.IsType<PostgresException>(refusal.InnerException).ConstraintName);
    }

    [Fact]
    public async Task Repeating_a_withdrawal_changes_nothing()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var filed = await FileChangeOkAsync(owner, organization.Id, new { name = NewName });

        Assert.Equal(HttpStatusCode.NoContent, (await WithdrawChangeAsync(owner, organization.Id, filed.Id)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await WithdrawChangeAsync(owner, organization.Id, filed.Id)).StatusCode);

        Assert.Equal(
            filed with { Status = OrganizationChangeRequestStatus.Withdrawn },
            OrganizationChangeRequestResponse.From(await StoredAsync(filed.Id)));
    }

    [Theory]
    [InlineData(OrganizationChangeRequestStatus.Accepted)]
    [InlineData(OrganizationChangeRequestStatus.Declined)]
    [InlineData(OrganizationChangeRequestStatus.Cancelled)]
    public async Task A_request_that_no_longer_waits_is_neither_withdrawn_nor_shown(OrganizationChangeRequestStatus status)
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var filed = await FileChangeOkAsync(owner, organization.Id, new { name = NewName });
        await SetStatusAsync(filed.Id, status);

        await AssertProblemAsync(
            await WithdrawChangeAsync(owner, organization.Id, filed.Id), HttpStatusCode.Conflict, "organization_change.not_pending");

        Assert.Equal(status, (await StoredAsync(filed.Id)).Status);
        Assert.Null((await GetOrganizationAsync(owner, organization.Id)).ChangeRequest);
    }

    [Fact]
    public async Task An_unknown_request_or_one_of_another_organisation_is_not_found()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var other = await ApprovedOrganizationAsync(owner, "Pension du lac");
        var filed = await FileChangeOkAsync(owner, other.Id, new { name = NewName });

        foreach (var requestId in new[] { Guid.NewGuid(), filed.Id })
        {
            await AssertProblemAsync(
                await WithdrawChangeAsync(owner, organization.Id, requestId), HttpStatusCode.NotFound, "organization_change.not_found");
        }

        Assert.Equal(OrganizationChangeRequestStatus.Pending, (await StoredAsync(filed.Id)).Status);
    }

    [Fact]
    public async Task Only_the_owner_and_the_educators_see_the_waiting_request()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var (educator, _) = await SignedInAsync("educator", "Educator");
        await AddEducatorAsync(owner, organization.Id, educator);
        var (member, _) = await SignedInAsync("member", "Member");
        await AddMemberAsync(owner, organization.Id, member);
        var (candidate, _) = await SignedInAsync("candidate", "Candidate");
        await RequestMembershipOkAsync(candidate, organization.Id);
        var (visitor, _) = await SignedInAsync("visitor", "Visitor");
        var (admin, _) = await AdminAsync();
        Assert.Equal(JsonValueKind.Null, (await ShownRequestAsync(owner, organization.Id)).ValueKind);

        var filed = await FileChangeOkAsync(owner, organization.Id, new { name = NewName });

        foreach (var client in new[] { owner, educator })
        {
            var shown = await ShownRequestAsync(client, organization.Id);
            Assert.Equal((filed.Id, NewName), (shown.GetProperty("id").GetGuid(), shown.GetProperty("requestedName").GetString()));
        }

        foreach (var client in new[] { member, candidate, visitor, admin })
        {
            Assert.Equal(JsonValueKind.Null, (await ShownRequestAsync(client, organization.Id)).ValueKind);
        }

        // Members still open the page once the approval is withdrawn: the limit holds there too.
        await RejectAsync(admin, organization.Id);
        Assert.Equal(filed.Id, (await ShownRequestAsync(educator, organization.Id)).GetProperty("id").GetGuid());
        Assert.Equal(JsonValueKind.Null, (await ShownRequestAsync(member, organization.Id)).ValueKind);
        Assert.Equal(JsonValueKind.Null, (await ShownRequestAsync(admin, organization.Id)).ValueKind);
    }

    [Fact]
    public async Task A_closed_organisation_accepts_no_request_and_no_withdrawal()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var filed = await FileChangeOkAsync(owner, organization.Id, new { name = NewName });

        // An organisation that closes has no owner left (account deletion, demo removal): this owner exists only here.
        await SetStatusAsync(organization.Id, OrganizationStatus.Closed);
        await SetStatusAsync(filed.Id, OrganizationChangeRequestStatus.Cancelled);

        await AssertProblemAsync(
            await FileChangeAsync(owner, organization.Id, new { name = NewName }), HttpStatusCode.Conflict, "organization.closed");
        await AssertProblemAsync(
            await WithdrawChangeAsync(owner, organization.Id, filed.Id), HttpStatusCode.Conflict, "organization_change.not_pending");
    }

    [Fact]
    public async Task Deleting_the_account_of_the_only_owner_cancels_the_waiting_request_silently()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var withdrawn = await FileChangeOkAsync(owner, organization.Id, new { name = NewName });
        await WithdrawChangeAsync(owner, organization.Id, withdrawn.Id);
        var waiting = await FileChangeOkAsync(owner, organization.Id, new { name = NewName });
        var (member, _) = await SignedInAsync("member", "Member");
        await AddMemberAsync(owner, organization.Id, member);
        await RegisterDeviceAsync(member, "member");
        var (other, _) = await SignedInAsync("other", "Other");
        var untouched = await ApprovedOrganizationAsync(other, "Pension du lac");
        var otherRequest = await FileChangeOkAsync(other, untouched.Id, new { name = NewName });
        await WaitForNotificationsAsync();
        Factory.PushSender.Clear();

        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync("/api/v1/me", Ct)).StatusCode);

        // Both rows stay, without their author; only the waiting one changed.
        var cancelled = await StoredAsync(waiting.Id);
        Assert.Equal((OrganizationChangeRequestStatus.Cancelled, null, null), (cancelled.Status, cancelled.RequestedById, cancelled.DecidedAt));
        var earlier = await StoredAsync(withdrawn.Id);
        Assert.Equal((OrganizationChangeRequestStatus.Withdrawn, null), (earlier.Status, earlier.RequestedById));
        Assert.Equal(OrganizationChangeRequestStatus.Pending, (await StoredAsync(otherRequest.Id)).Status);
        Assert.Equal(JsonValueKind.Null, (await ShownRequestAsync(member, organization.Id)).ValueKind);
        Assert.Empty(await SentPushesAsync());
    }

    [Fact]
    public async Task Deleting_the_account_of_one_of_two_owners_keeps_the_request_waiting()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var (second, _) = await SignedInAsync("second", "Second");
        var membership = await AddMemberAsync(owner, organization.Id, second);

        // Only possible through the database: the API has no way to name a second owner.
        await WithDbAsync(db => db.Memberships.Where(m => m.Id == membership.Id)
            .ExecuteUpdateAsync(s => s.SetProperty(m => m.Role, MembershipRole.Owner), Ct));
        var filed = await FileChangeOkAsync(owner, organization.Id, new { name = NewName });

        Assert.Equal(HttpStatusCode.NoContent, (await owner.DeleteAsync("/api/v1/me", Ct)).StatusCode);

        Assert.Null((await StoredAsync(filed.Id)).RequestedById);
        Assert.Equal(filed, (await GetOrganizationAsync(second, organization.Id)).ChangeRequest);
    }

    [Fact]
    public async Task Suspending_the_owner_keeps_the_request_waiting()
    {
        var (owner, session) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var filed = await FileChangeOkAsync(owner, organization.Id, new { name = NewName });
        var (admin, _) = await AdminAsync();

        Assert.Equal(HttpStatusCode.OK, (await admin.PostAsync($"/api/v1/admin/users/{session.User.Id}/suspend", null, Ct)).StatusCode);

        var stored = await StoredAsync(filed.Id);
        Assert.Equal((OrganizationChangeRequestStatus.Pending, (Guid?)session.User.Id), (stored.Status, stored.RequestedById));
    }

    [Fact]
    public async Task A_filing_that_waited_for_the_closing_of_the_organisation_is_refused()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);

        var response = await WhileTheRowIsHeldAsync(
            organization.Id,
            o => o.Status = OrganizationStatus.Closed,
            () => FileChangeAsync(owner, organization.Id, new { name = NewName }));

        await AssertProblemAsync(response, HttpStatusCode.Conflict, "organization.closed");
        Assert.Equal(0, await CountAsync());
    }

    /// <summary>What an acceptance will do: the request is compared with the values in force once it is this request's turn.</summary>
    [Fact]
    public async Task A_filing_that_waited_for_a_rename_is_compared_with_the_new_name()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);

        var response = await WhileTheRowIsHeldAsync(
            organization.Id,
            o => o.Name = NewName,
            () => FileChangeAsync(owner, organization.Id, new { name = NewName }));

        await AssertProblemAsync(response, HttpStatusCode.Conflict, "organization_change.unchanged");
    }

    [Fact]
    public async Task A_withdrawal_that_waited_for_another_write_reads_the_status_after_it()
    {
        var (owner, _) = await SignedInAsync("owner", "Owner");
        var organization = await ApprovedOrganizationAsync(owner);
        var filed = await FileChangeOkAsync(owner, organization.Id, new { name = NewName });

        var response = await WhileTheRowIsHeldAsync(
            organization.Id,
            o => o.Name = NewName,
            () => WithdrawChangeAsync(owner, organization.Id, filed.Id),
            db => db.OrganizationChangeRequests.Where(r => r.Id == filed.Id)
                .ExecuteUpdateAsync(s => s.SetProperty(r => r.Status, OrganizationChangeRequestStatus.Accepted), Ct));

        await AssertProblemAsync(response, HttpStatusCode.Conflict, "organization_change.not_pending");
        Assert.Equal(OrganizationChangeRequestStatus.Accepted, (await StoredAsync(filed.Id)).Status);
    }
}
